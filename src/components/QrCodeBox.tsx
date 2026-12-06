import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  size?: number;
}

export function QrCodeBox({ value, size = 188 }: QrCodeBoxProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;
    let cancelled = false;
    setError(false);

    QRCode.toCanvas(
      canvas,
      value,
      {
        width: size,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0B0E13',
          light: '#FFFFFF',
        },
      },
      (err) => {
        if (!cancelled && err) {
          setError(true);
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (error) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-lg bg-[#161B24] border border-[#232B3A] text-xs text-[#8C97A8] text-center p-4"
      >
        Unable to generate QR code
      </div>
    );
  }

  return (
    <div className="inline-flex items-center justify-center rounded-xl bg-white p-2.5 shrink-0">
      <canvas ref={canvasRef} width={size} height={size} className="block rounded-md" />
    </div>
  );
}
