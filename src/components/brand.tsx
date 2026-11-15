/** Stackwell wordmark with its own mark: three stacked bars. */
export function Brand({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 text-[17px] font-bold tracking-tight ${tone === "light" ? "text-white" : "text-ink"} ${className}`}>
      <span aria-hidden className="grid h-8 w-8 place-items-center rounded-[10px]" style={{ background: "linear-gradient(135deg, #5b6bff, #19c3a0)" }}>
        <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"><path d="M4 6h9M4 10h12M4 14h7" /></svg>
      </span>
      Stackwell
    </span>
  );
}
