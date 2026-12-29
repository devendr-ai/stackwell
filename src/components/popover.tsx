"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Small dropdown panel built on <details>. Closes on a click or tap outside, on Escape (focus returns to the
 * trigger), and with its own Cancel button. Opening one closes any other, since that click lands outside it.
 */
export function Popover({ trigger, triggerLabel, triggerClassName, children }: { trigger: ReactNode; triggerLabel: string; triggerClassName: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (refocus: boolean) => {
      const d = ref.current;
      if (!d?.open) return;
      d.open = false;
      if (refocus) d.querySelector("summary")?.focus();
    };
    const onPointer = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(true); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, []);

  return (
    <details ref={ref} className="relative">
      <summary aria-label={triggerLabel} title={triggerLabel} className={`list-none [&::-webkit-details-marker]:hidden ${triggerClassName}`}>{trigger}</summary>
      <div role="dialog" aria-label={triggerLabel} className="absolute right-0 z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-3 shadow-xl">
        {children}
        <button type="button" onClick={() => { if (ref.current) { ref.current.open = false; ref.current.querySelector("summary")?.focus(); } }} className="btn btn-ghost btn-sm mt-2 w-full">Cancel</button>
      </div>
    </details>
  );
}
