/**
 * Stackwell's own flat illustrations, in the "stacked cards" style: coral, amber and salmon cards, gold coins,
 * and small sparkles. Decorative only (aria-hidden); every screen states its meaning in text.
 */
const C = { coral: "#E8532F", salmon: "#FF8A65", amber: "#FFC75F", cream: "#FFF4EC", gold: "#F5B83D", ink: "#8F5A00", rose: "#F4B9A3", mint: "#7FD8B8" };

function Spark({ x, y, s = 1, fill = C.amber }: { x: number; y: number; s?: number; fill?: string }) {
  return <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 -6l1.6 4.4L6 0l-4.4 1.6L0 6l-1.6-4.4L-6 0l4.4-1.6z" fill={fill} />;
}

function Coin({ x, y, r = 9 }: { x: number; y: number; r?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r} fill={C.amber} />
      <circle r={r * 0.72} fill="none" stroke={C.gold} strokeWidth={r * 0.14} />
      <path d={`M0 ${-r * 0.42}v${r * 0.84}`} stroke={C.ink} strokeWidth={r * 0.17} strokeLinecap="round" />
    </g>
  );
}

function StackedCards({ x = 0, y = 0, s = 1 }: { x?: number; y?: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="0" y="0" width="120" height="76" rx="12" fill={C.amber} transform="rotate(-12 60 38)" />
      <rect x="10" y="16" width="120" height="76" rx="12" fill={C.salmon} transform="rotate(4 70 54)" />
      <rect x="16" y="34" width="120" height="76" rx="12" fill={C.cream} stroke="#F6D6C6" />
      <rect x="30" y="52" width="24" height="18" rx="4" fill={C.coral} />
      <rect x="30" y="84" width="62" height="7" rx="3.5" fill={C.rose} />
      <rect x="100" y="84" width="22" height="7" rx="3.5" fill="#F6D6C6" />
    </g>
  );
}

/** Large scene for heroes: a stack of cards with coins rising and sparkles. */
export function HeroArt({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 260" aria-hidden className={className}>
      <circle cx="210" cy="140" r="110" fill="#FFE1CF" />
      <circle cx="285" cy="70" r="46" fill="#FFF0C9" />
      <StackedCards x={95} y={70} s={1.45} />
      <Coin x={290} y={70} r={18} />
      <Coin x={322} y={118} r={12} />
      <Coin x={262} y={34} r={9} />
      <Spark x={70} y={70} s={1.6} />
      <Spark x={330} y={200} s={1.2} fill={C.salmon} />
      <Spark x={110} y={222} s={1} fill={C.mint} />
      <Spark x={240} y={22} s={0.9} fill={C.salmon} />
    </svg>
  );
}

export type EmptyKind = "cards" | "offers" | "benefits" | "analytics" | "connections" | "notifications" | "search";

/** Small scene for empty states, one per kind of page. */
export function EmptyArt({ kind = "cards", className = "" }: { kind?: EmptyKind; className?: string }) {
  return (
    <svg viewBox="0 0 160 110" aria-hidden className={className}>
      <ellipse cx="80" cy="98" rx="56" ry="7" fill="#F6DCCD" />
      {kind === "cards" && (<><StackedCards x={24} y={2} s={0.72} /><Coin x={132} y={22} r={9} /><Spark x={18} y={20} /></>)}
      {kind === "offers" && (
        <>
          <StackedCards x={14} y={14} s={0.6} />
          <g transform="translate(98 16) rotate(18)">
            <path d="M0 0h34l14 16-14 16H0z" fill={C.coral} />
            <circle cx="36" cy="16" r="4" fill={C.cream} />
            <text x="6" y="21" fontSize="13" fontWeight="700" fill={C.cream}>%</text>
          </g>
          <Spark x={146} y={70} fill={C.amber} />
        </>
      )}
      {kind === "benefits" && (
        <>
          <rect x="48" y="40" width="64" height="50" rx="6" fill={C.salmon} />
          <rect x="44" y="30" width="72" height="16" rx="5" fill={C.coral} />
          <rect x="76" y="30" width="8" height="60" fill={C.amber} />
          <path d="M80 30c-10-14-26-10-20 0M80 30c10-14 26-10 20 0" fill="none" stroke={C.amber} strokeWidth="5" strokeLinecap="round" />
          <Coin x={128} y={34} r={9} /><Spark x={30} y={34} /><Spark x={138} y={76} s={0.8} fill={C.mint} />
        </>
      )}
      {kind === "analytics" && (
        <>
          <rect x="30" y="16" width="100" height="74" rx="10" fill={C.cream} stroke="#F6D6C6" />
          <rect x="44" y="58" width="12" height="22" rx="3" fill={C.amber} />
          <rect x="62" y="46" width="12" height="34" rx="3" fill={C.salmon} />
          <rect x="80" y="34" width="12" height="46" rx="3" fill={C.coral} />
          <rect x="98" y="52" width="12" height="28" rx="3" fill={C.mint} />
          <Coin x={134} y={22} r={9} /><Spark x={22} y={28} />
        </>
      )}
      {kind === "connections" && (
        <>
          <rect x="16" y="34" width="52" height="34" rx="7" fill={C.salmon} />
          <rect x="92" y="34" width="52" height="34" rx="7" fill={C.coral} />
          <path d="M68 51h24" stroke={C.amber} strokeWidth="5" strokeDasharray="5 5" strokeLinecap="round" />
          <circle cx="80" cy="51" r="9" fill={C.amber} /><path d="M76 51l3 3 5-6" stroke={C.ink} strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <Spark x={30} y={20} /><Spark x={136} y={84} s={0.8} fill={C.mint} />
        </>
      )}
      {kind === "notifications" && (
        <>
          <path d="M80 18c-16 0-26 12-26 28v18l-8 12h68l-8-12V46c0-16-10-28-26-28z" fill={C.salmon} />
          <circle cx="80" cy="82" r="7" fill={C.coral} />
          <circle cx="104" cy="26" r="9" fill={C.coral} /><text x="100.5" y="30.5" fontSize="12" fontWeight="700" fill={C.cream}>!</text>
          <Spark x={36} y={30} /><Spark x={132} y={66} s={0.8} fill={C.mint} />
        </>
      )}
      {kind === "search" && (
        <>
          <StackedCards x={20} y={10} s={0.55} />
          <circle cx="110" cy="48" r="20" fill="none" stroke={C.coral} strokeWidth="7" />
          <path d="M124 62l14 14" stroke={C.coral} strokeWidth="8" strokeLinecap="round" />
          <Spark x={142} y={24} />
        </>
      )}
    </svg>
  );
}
