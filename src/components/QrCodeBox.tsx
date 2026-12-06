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
          dark: '#090A0D',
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
        className="flex items-center justify-center rounded-xl bg-[#EBEBE6] dark:bg-[#161922] border border-[#DCDCD4] dark:border-[#242834] text-xs text-[#5A606E] dark:text-[#9499A6] text-center p-4"
      >
        Unable to generate QR code
      </div>
    );
  }

  return (
    <div className="relative inline-flex items-center justify-center p-3 rounded-2xl bg-[#EBEBE6]/70 dark:bg-[#0D0F14] border border-[#DCDCD4] dark:border-[#242834] shrink-0">
      {/* Precision optical viewfinder registration corners */}
      <span aria-hidden="true" className="pointer-events-none absolute top-1.5 left-1.5 w-3 h-3 border-t-2 border-l-2 border-[#E11D48] rounded-tl-[4px]" />
      <span aria-hidden="true" className="pointer-events-none absolute top-1.5 right-1.5 w-3 h-3 border-t-2 border-r-2 border-[#111318]/40 dark:border-[#F5F5F2]/35 rounded-tr-[4px]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1.5 w-3 h-3 border-b-2 border-l-2 border-[#111318]/40 dark:border-[#F5F5F2]/35 rounded-bl-[4px]" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-1.5 w-3 h-3 border-b-2 border-r-2 border-[#E11D48] rounded-br-[4px]" />

      <div className="rounded-xl bg-white p-2 shadow-xs">
        <canvas ref={canvasRef} width={size} height={size} className="block rounded-md" />
      </div>
    </div>
  );
}
