"use client";
import { useState, type ReactNode } from "react";

/** A remote company logo on a white tile. Falls back to the generated tile if the image fails to load. */
export function LogoImg({ src, alt, className, fallback }: { src: string; alt: string; className: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden border border-line bg-white ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small remote icon, deliberately not proxied through our server */}
      <img src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-[64%] w-[64%] object-contain" />
    </span>
  );
}
