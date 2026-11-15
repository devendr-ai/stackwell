/** Stackwell wordmark with its own mark: three stacked bars. */
export function Brand({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-[17px] font-bold tracking-tight text-ink ${className}`}>
      <span aria-hidden className="grid h-8 w-8 place-items-center rounded-[10px]" style={{ background: "linear-gradient(135deg, #f28a5b, #c9482a)" }}>
        <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"><path d="M4 6h9M4 10h12M4 14h7" /></svg>
      </span>
      Stackwell
    </span>
  );
}
