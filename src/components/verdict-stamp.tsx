import type { Verdict } from "@/domain/card-detail";

const COLOR: Record<Verdict["tone"], string> = { good: "text-good", warn: "text-warn", danger: "text-danger", neutral: "text-muted" };

/** A rubber-stamp badge for the fee verdict ("Worth it", "Not yet"). */
export function VerdictStamp({ verdict, size = 84 }: { verdict: Pick<Verdict, "stamp" | "tone">; size?: number }) {
  return (
    <div role="img" aria-label={`Verdict: ${verdict.stamp}`} className={`grid shrink-0 -rotate-12 place-items-center rounded-full border-[2.5px] border-dashed border-current ${COLOR[verdict.tone]}`} style={{ width: size, height: size }}>
      <div className="grid place-items-center rounded-full border-[1.5px] border-current p-1 text-center" style={{ width: size - 14, height: size - 14 }}>
        <span className="text-[12px] font-black uppercase leading-tight tracking-wide">{verdict.stamp}</span>
      </div>
    </div>
  );
}
