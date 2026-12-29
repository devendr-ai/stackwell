/** Stackwell mark: a wallet with a coin rising out of it (money coming back to you). */
export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={className}>
      <rect width="64" height="64" rx="16" fill="#FFF1E6" />
      <circle cx="40" cy="19" r="9" fill="#FFC75F" />
      <path d="M40 14v10M37 17h4.5a2 2 0 010 4H38" stroke="#8F5A00" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <rect x="10" y="26" width="44" height="28" rx="8" fill="#E8532F" />
      <rect x="38" y="35" width="16" height="10" rx="4" fill="#FF8A65" />
      <circle cx="44" cy="40" r="2.4" fill="#FFF4EC" />
    </svg>
  );
}

export function Brand({ className = "", size = 34 }: { className?: string; size?: number }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-[18px] font-bold tracking-tight text-ink ${className}`}>
      <LogoMark size={size} className="drop-shadow-[0_2px_4px_rgb(232_83_47/0.25)]" />
      Stackwell
    </span>
  );
}
