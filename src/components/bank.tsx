import { bankLogoUrl } from "@/catalog/brand-logos";
import { LogoImg } from "./logo-img";

/** Bank logo when one is known, otherwise a generated monogram (used for sandbox and custom banks). */
export function BankAvatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const src = bankLogoUrl(name);
  const tile = <Monogram name={name} size={size} />;
  return src ? <LogoImg src={src} alt={`${name} logo`} className={size === "lg" ? "h-14 w-14 rounded-2xl" : "h-11 w-11 rounded-xl"} fallback={tile} /> : tile;
}

function Monogram({ name, size }: { name: string; size: "md" | "lg" }) {
  let h = 0;
  for (const ch of name) h = (h * 29 + ch.charCodeAt(0)) % 360;
  const initials = name.replace(/[^A-Za-z ]/g, "").split(/\s+/).filter((w) => !["of", "the", "and"].includes(w.toLowerCase())).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center font-bold tracking-tight text-white ${size === "lg" ? "h-14 w-14 rounded-2xl text-lg" : "h-11 w-11 rounded-xl text-[15px]"}`} style={{ background: `linear-gradient(135deg, hsl(${h} 65% 48%), hsl(${(h + 30) % 360} 70% 30%))` }}>
      {initials}
    </span>
  );
}
