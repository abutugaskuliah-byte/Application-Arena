"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

export default function QrImage({ value, size = 180, alt = "QR code tautan voting" }: { value: string; size?: number; alt?: string }) {
  const [src, setSrc] = useState<string>("");
  useEffect(() => {
    QRCode.toDataURL(value, { width: size * 2, margin: 2, color: { dark: "#1e1b4b", light: "#ffffff" } })
      .then(setSrc).catch(() => setSrc(""));
  }, [value, size]);
  if (!src) return <div className="skeleton rounded-2xl" style={{ width: size, height: size }} aria-label="Memuat QR code" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} width={size} height={size} className="rounded-2xl border border-slate-200 bg-white p-1 dark:border-slate-700" />;
}

export async function downloadQr(value: string, filename: string) {
  const url = await QRCode.toDataURL(value, { width: 1024, margin: 3 });
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
}
