import type { DetectedUsbDevice, UsbVideoInput } from '../types';

const KNOWN_USB_VENDORS: Record<number, string> = {
  0x2b0e: 'Nothing Technology',
  0x18d1: 'Google / Android ADB',
  0x05c6: 'Qualcomm / Nothing ADB',
  0x04e8: 'Samsung Electronics',
  0x2717: 'Xiaomi',
  0x2a70: 'OnePlus',
  0x22b8: 'Motorola',
  0x0fce: 'Sony Mobile',
  0x12d1: 'Huawei',
  0x05ac: 'Apple Inc.',
  0x0b05: 'ASUS',
  0x2ae5: 'Fairphone',
  0x2d95: 'vivo',
  0x22d9: 'OPPO / Realme',
};

interface WebUsbInterfaceAlternate {
  interfaceClass: number;
  interfaceSubclass: number;
  interfaceProtocol: number;
}

interface WebUsbInterface {
  alternates: WebUsbInterfaceAlternate[];
}

interface WebUsbConfiguration {
  interfaces: WebUsbInterface[];
}

interface WebUsbDeviceLike {
  vendorId: number;
  productId: number;
  productName?: string;
  manufacturerName?: string;
  serialNumber?: string;
  usbVersionMajor?: number;
  usbVersionMinor?: number;
  opened: boolean;
  configuration?: WebUsbConfiguration | null;
  configurations?: WebUsbConfiguration[];
}

interface NavigatorWithUsb extends Navigator {
  usb?: {
    getDevices: () => Promise<WebUsbDeviceLike[]>;
    requestDevice: (options: { filters: Array<Record<string, number>> }) => Promise<WebUsbDeviceLike>;
    addEventListener: (type: string, listener: () => void) => void;
    removeEventListener: (type: string, listener: () => void) => void;
  };
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithUsb).usb);
}

function mapUsbDevice(device: WebUsbDeviceLike): DetectedUsbDevice {
  const configs = device.configurations || (device.configuration ? [device.configuration] : []);
  let hasAdbInterface = false;
  for (const cfg of configs) {
    for (const iface of cfg.interfaces || []) {
      for (const alt of iface.alternates || []) {
        if (alt.interfaceClass === 0xff && alt.interfaceSubclass === 0x42 && alt.interfaceProtocol === 0x01) {
          hasAdbInterface = true;
        }
      }
    }
  }

  const vendorLabel = KNOWN_USB_VENDORS[device.vendorId] || `USB Vendor 0x${device.vendorId.toString(16).padStart(4, '0')}`;
  const productName = device.productName || (device.vendorId === 0x2b0e ? 'Nothing Phone (3a) Pro' : 'USB Mobile Device');
  const manufacturerName = device.manufacturerName || vendorLabel;
  const isNothingDevice =
    device.vendorId === 0x2b0e ||
    /nothing|a059/i.test(`${productName} ${manufacturerName}`);

  return {
    id: `${device.vendorId}-${device.productId}-${device.serialNumber || 'unknown'}`,
    productName,
    manufacturerName,
    serialNumber: device.serialNumber || 'Unavailable (Authorize USB Debugging)',
    vendorId: device.vendorId,
    productId: device.productId,
    vendorLabel,
    hasAdbInterface,
    usbVersion: `${device.usbVersionMajor ?? 2}.${device.usbVersionMinor ?? 0}`,
    opened: device.opened,
    isNothingDevice,
  };
}

export async function getAuthorizedUsbPhones(): Promise<DetectedUsbDevice[]> {
  const usb = (navigator as NavigatorWithUsb).usb;
  if (!usb) return [];
  try {
    const list = await usb.getDevices();
    return list.map(mapUsbDevice);
  } catch {
    return [];
  }
}

export async function requestUsbPhoneDevice(): Promise<DetectedUsbDevice | null> {
  const usb = (navigator as NavigatorWithUsb).usb;
  if (!usb) {
    throw new Error('WebUSB is only available in Chromium browsers (Chrome, Edge, Brave, Arc).');
  }

  const device = await usb.requestDevice({
    filters: [
      { classCode: 0xff, subclassCode: 0x42, protocolCode: 0x01 }, // Standard Android ADB
      { vendorId: 0x2b0e }, // Nothing Technology (Phone 3a Pro)
      { vendorId: 0x05c6 }, // Qualcomm / Nothing
      { vendorId: 0x18d1 }, // Google
      { vendorId: 0x04e8 }, // Samsung
      { vendorId: 0x2717 }, // Xiaomi
      { vendorId: 0x2a70 }, // OnePlus
      { vendorId: 0x22d9 }, // OPPO / Realme
      { vendorId: 0x22b8 }, // Motorola
      { vendorId: 0x05ac }, // Apple
    ],
  });

  return mapUsbDevice(device);
}

export function subscribeUsbChanges(callback: () => void): () => void {
  const usb = (navigator as NavigatorWithUsb).usb;
  if (!usb) return () => {};
  usb.addEventListener('connect', callback);
  usb.addEventListener('disconnect', callback);
  return () => {
    usb.removeEventListener('connect', callback);
    usb.removeEventListener('disconnect', callback);
  };
}

export async function enumerateUsbVideoInputs(): Promise<UsbVideoInput[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d, index) => ({
      deviceId: d.deviceId,
      label: d.label || `USB / Video Input ${index + 1}`,
    }));
}
