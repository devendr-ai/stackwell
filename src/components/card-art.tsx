import { Nfc } from "lucide-react";
import { cardImageUrl } from "@/catalog/card-images";
import { CardPhoto } from "./card-photo";

/**
 * Card visuals. When an issuer-published image is configured for a catalog card (see catalog/card-images.ts)
 * it is shown, loaded from the issuer's servers. Otherwise, and whenever that image fails to load, the card
 * falls back to Stackwell's own illustration: a color theme, a generic chip, and plain text, with no logos.
 */
type Theme = { from: string; to: string; ink?: "light" | "dark"; glow?: string };

const THEMES: Record<string, Theme> = {
  "amex-gold": { from: "#f4d98b", to: "#b8862b", ink: "dark", glow: "#fff3c4" },
  "amex-platinum": { from: "#e9edf2", to: "#9aa3ae", ink: "dark", glow: "#ffffff" },
  "amex-blue-cash-preferred": { from: "#2f6fd8", to: "#123a86" },
  "amex-blue-cash-everyday": { from: "#69b7f2", to: "#2a6fc0" },
  "amex-delta-gold": { from: "#1a2c5b", to: "#8a2334", glow: "#e7b563" },
  "chase-sapphire-preferred": { from: "#1c4fb5", to: "#0a1f55", glow: "#5a9bff" },
  "chase-sapphire-reserve": { from: "#2a3246", to: "#0b0f1c", glow: "#7f8fb5" },
  "chase-freedom-unlimited": { from: "#2f8fd3", to: "#11487e" },
  "chase-freedom-flex": { from: "#27b1c4", to: "#15598c" },
  "amazon-prime-visa": { from: "#22344f", to: "#0c1524", glow: "#4fb3ff" },
  "capital-one-venture-x": { from: "#3a3f4c", to: "#111318", glow: "#9aa3b5" },
  "capital-one-venture": { from: "#27507f", to: "#122a48" },
  "capital-one-savor": { from: "#f08a3c", to: "#a8431a", glow: "#ffd0a1" },
  "capital-one-quicksilver": { from: "#dfe3e8", to: "#8f98a4", ink: "dark" },
  "citi-double-cash": { from: "#2ca6a0", to: "#145b72" },
  "citi-custom-cash": { from: "#1f7a8c", to: "#0f3d57", glow: "#6fe0d0" },
  "citi-strata-premier": { from: "#4a5a86", to: "#1b2444", glow: "#9fb1ff" },
  "citi-costco-anywhere": { from: "#3b3f47", to: "#15171c", glow: "#e2504a" },
  "wells-fargo-active-cash": { from: "#d0403a", to: "#7c1712", glow: "#ffcf5c" },
  "wells-fargo-autograph": { from: "#7a4bd6", to: "#34207a", glow: "#c7a8ff" },
  "discover-it-cash-back": { from: "#f59b3a", to: "#c2551a", glow: "#ffe0a8" },
  "boa-customized-cash": { from: "#c8323f", to: "#6a1322", glow: "#ff9aa5" },
};

function fallback(seed: string): Theme {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return { from: `hsl(${h} 62% 46%)`, to: `hsl(${(h + 35) % 360} 68% 24%)`, glow: `hsl(${(h + 20) % 360} 90% 75%)` };
}

const SIZES = { sm: "w-[68px] rounded-[7px]", md: "w-[150px] rounded-xl", lg: "w-[264px] rounded-2xl", fluid: "w-full rounded-2xl" } as const;

type ArtProps = { id?: string | null; name: string; issuer: string; network?: string; last4?: string | null; size?: keyof typeof SIZES; className?: string; illustrationOnly?: boolean };

export function CardArt(props: ArtProps) {
  const src = props.illustrationOnly ? null : cardImageUrl(props.id);
  const illustration = <Illustration {...props} />;
  if (!src) return illustration;
  const { size = "md", className = "" } = props;
  return <CardPhoto src={src} alt={`${props.issuer} ${props.name} card`} className={`${SIZES[size].split(" ")[0]} ${className.replace(/ring-\S+/g, "")}`} fallback={illustration} />;
}

function Illustration({ id, name, issuer, network, last4, size = "md", className = "" }: ArtProps) {
  const t = (id && THEMES[id]) || fallback(name + issuer);
  const dark = t.ink === "dark";
  const ink = dark ? "#1b1d24" : "#ffffff";
  const small = size === "sm";
  const big = size === "lg" || size === "fluid";
  return (
    <div
      role="img"
      aria-label={`${name} card illustration`}
      className={`relative shrink-0 overflow-hidden ${SIZES[size]} ${className}`}
      style={{ aspectRatio: "1.586", color: ink, background: `linear-gradient(135deg, ${t.from}, ${t.to})`, boxShadow: small ? "0 1px 3px rgb(0 0 0 / .25)" : "0 10px 24px -10px rgb(0 0 0 / .45), inset 0 1px 0 rgb(255 255 255 / .25)" }}
    >
      <div aria-hidden className="absolute -right-[25%] -top-[55%] h-[150%] w-[80%] rounded-full opacity-40 blur-xl" style={{ background: t.glow ?? "#ffffff" }} />
      <div aria-hidden className="absolute -bottom-[60%] -left-[20%] h-[120%] w-[70%] rounded-full opacity-20" style={{ background: dark ? "#000" : "#fff" }} />
      <div aria-hidden className="absolute inset-0 opacity-[0.08]" style={{ backgroundImage: "repeating-linear-gradient(115deg, currentColor 0 1px, transparent 1px 9px)" }} />
      {/* chip */}
      <div aria-hidden className={`absolute rounded-[18%] ${small ? "left-[10%] top-[30%] h-[26%] w-[20%]" : "left-[8%] top-[34%] h-[22%] w-[16%]"}`} style={{ background: "linear-gradient(135deg, #f6e3a1, #b99138)", boxShadow: "inset 0 0 0 1px rgb(0 0 0 / .18)" }}>
        {!small && <div className="absolute inset-[18%] rounded-[12%] border border-black/20" />}
      </div>
      {!small && (
        <>
          <div className={`absolute left-[8%] top-[9%] max-w-[70%] truncate font-semibold uppercase tracking-[0.12em] opacity-90 ${big ? "text-[11px]" : "text-[7.5px]"}`}>{issuer}</div>
          <Nfc aria-hidden className={`absolute right-[7%] top-[8%] opacity-80 ${big ? "h-5 w-5" : "h-3 w-3"}`} />
          <div className={`absolute bottom-[9%] left-[8%] right-[30%] ${big ? "" : "leading-tight"}`}>
            <div className={`num tracking-[0.18em] opacity-90 ${big ? "text-[13px]" : "text-[8px]"}`}>•••• {last4 || "••••"}</div>
            <div className={`truncate font-semibold ${big ? "mt-0.5 text-[15px]" : "text-[8.5px]"}`}>{name}</div>
          </div>
          {network && <div className={`absolute bottom-[9%] right-[7%] font-bold italic tracking-wide opacity-90 ${big ? "text-[13px]" : "text-[8px]"}`}>{network}</div>}
        </>
      )}
    </div>
  );
}
