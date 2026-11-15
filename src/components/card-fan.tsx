import { CardArt } from "./card-art";

export interface FanCard { id?: string | null; name: string; issuer: string; network?: string; last4?: string | null; illustrationOnly?: boolean }

/** Three overlapping cards, used as a decorative hero illustration. */
export function CardFan({ cards }: { cards: FanCard[] }) {
  const three = cards.slice(0, 3);
  const pose = ["-rotate-[10deg] -translate-x-[30%] translate-y-[12%]", "rotate-[2deg] translate-y-0", "rotate-[12deg] translate-x-[30%] translate-y-[14%]"];
  const order = three.length === 1 ? [1] : three.length === 2 ? [0, 2] : [0, 1, 2];
  return (
    <div aria-hidden className="relative mx-auto h-[170px] w-[300px] max-w-full">
      {three.map((c, i) => (
        <div key={i} className={`absolute left-1/2 top-2 -ml-[92px] w-[184px] transition-transform ${pose[order[i]]}`} style={{ zIndex: order[i] === 1 ? 3 : 1 }}>
          <CardArt {...c} size="fluid" />
        </div>
      ))}
    </div>
  );
}

export const SHOWCASE: FanCard[] = [
  { id: "amex-gold", name: "Gold Card", issuer: "Sample", network: "", illustrationOnly: true },
  { id: "chase-sapphire-preferred", name: "Travel Rewards", issuer: "Sample", network: "", illustrationOnly: true },
  { id: "capital-one-savor", name: "Cash Rewards", issuer: "Sample", network: "", illustrationOnly: true },
];
