"use client";
import { useState, type ReactNode } from "react";

/** Shows an issuer-hosted card image; if it fails to load, renders the fallback illustration instead. */
export function CardPhoto({ src, alt, className, fallback }: { src: string; alt: string; className: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <span className={`relative block shrink-0 ${className}`} style={{ aspectRatio: "1.586" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- remote issuer image, deliberately not proxied or optimized through our server */}
      <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="absolute inset-0 h-full w-full object-contain drop-shadow-[0_6px_10px_rgb(0_0_0/0.22)]" />
    </span>
  );
}
