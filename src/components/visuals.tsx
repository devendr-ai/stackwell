import { BedDouble, Briefcase, Bus, Car, CircleDollarSign, Dumbbell, Fuel, Hammer, Home, Megaphone, Package, Pill, Plane, ShoppingBag, ShoppingCart, Store, Ticket, Tv, Utensils, Warehouse, Wifi, Zap, type LucideIcon } from "lucide-react";
import { merchantLogoUrl } from "@/catalog/brand-logos";
import { categoryLabel } from "@/domain/categories";
import { LogoImg } from "./logo-img";

const CAT: Record<string, [LucideIcon, number]> = {
  dining: [Utensils, 14], food_delivery: [Utensils, 28], groceries: [ShoppingCart, 145], online_groceries: [ShoppingCart, 160], wholesale_clubs: [Warehouse, 200], superstores: [Store, 215],
  gas: [Fuel, 35], ev_charging: [Zap, 95], travel: [Plane, 225], flights: [Plane, 235], hotels: [BedDouble, 265], car_rental: [Car, 190], vacation_rentals: [Home, 280], cruises: [Plane, 205],
  transit: [Bus, 175], rideshare: [Car, 255], streaming: [Tv, 330], entertainment: [Ticket, 310], drugstores: [Pill, 350], online_shopping: [ShoppingBag, 290], home_improvement: [Hammer, 25],
  department_stores: [Store, 300], utilities: [Wifi, 185], fitness: [Dumbbell, 120], office_supplies: [Briefcase, 240], shipping: [Package, 40], advertising: [Megaphone, 320], rent: [Home, 165], other: [CircleDollarSign, 230],
};

export const categoryHue = (id: string) => CAT[id]?.[1] ?? 230;

export function CategoryIcon({ id, size = "md" }: { id: string; size?: "sm" | "md" | "lg" }) {
  const [Icon, hue] = CAT[id] ?? CAT.other;
  const dims = size === "sm" ? "h-7 w-7 rounded-lg" : size === "lg" ? "h-12 w-12 rounded-2xl" : "h-9 w-9 rounded-xl";
  return (
    <span aria-hidden title={categoryLabel(id)} className={`grid shrink-0 place-items-center ${dims}`} style={{ background: `hsl(${hue} 85% 55% / 0.14)`, color: `hsl(${hue} 70% 42%)` }}>
      <Icon className={size === "sm" ? "h-3.5 w-3.5" : size === "lg" ? "h-6 w-6" : "h-[18px] w-[18px]"} strokeWidth={2.2} />
    </span>
  );
}

/** Merchant logo when one is known, otherwise a generated letter tile. */
export function MerchantAvatar({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  const src = merchantLogoUrl(name);
  const tile = <LetterTile name={name} size={size} />;
  return src ? <LogoImg src={src} alt={`${name} logo`} className={size === "lg" ? "h-12 w-12 rounded-2xl" : "h-10 w-10 rounded-xl"} fallback={tile} /> : tile;
}

function LetterTile({ name, size }: { name: string; size: "md" | "lg" }) {
  let h = 0;
  for (const ch of name) h = (h * 33 + ch.charCodeAt(0)) % 360;
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center font-bold text-white ${size === "lg" ? "h-12 w-12 rounded-2xl text-lg" : "h-10 w-10 rounded-xl text-[15px]"}`} style={{ background: `linear-gradient(135deg, hsl(${h} 70% 52%), hsl(${(h + 40) % 360} 70% 38%))` }}>
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export interface Slice { label: string; value: number; hue: number }

/** Donut chart with a text legend. The legend carries every value, so the chart is not the only source of the data. */
export function Donut({ slices, center, sub }: { slices: Slice[]; center: string; sub: string }) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;
  const R = 42, C = 2 * Math.PI * R;
  const arcs = slices.map((s, i) => ({ ...s, len: (s.value / total) * C, start: slices.slice(0, i).reduce((sum, x) => sum + (x.value / total) * C, 0) }));
  return (
    <div className="relative mx-auto h-44 w-44">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={`${sub}: ${slices.map((s) => `${s.label} ${Math.round((s.value / total) * 100)}%`).join(", ")}`}>
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--line)" strokeWidth="11" />
        {arcs.map((s) => <circle key={s.label} cx="50" cy="50" r={R} fill="none" stroke={`hsl(${s.hue} 75% 52%)`} strokeWidth="11" strokeDasharray={`${Math.max(0, s.len - 1.2)} ${C}`} strokeDashoffset={-s.start} />)}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center"><div><div className="num text-xl font-semibold">{center}</div><div className="text-[12px] text-muted">{sub}</div></div></div>
    </div>
  );
}

/** Small area chart of monthly values, newest on the right. The caller writes the key numbers out in text. */
export function Sparkline({ values, label, className = "" }: { values: number[]; label: string; className?: string }) {
  if (values.length < 2) return null;
  const w = 320, h = 64, pad = 4;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [pad + (i * (w - pad * 2)) / (values.length - 1), h - pad - (v / max) * (h - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label} className={`h-16 w-full overflow-visible ${className}`}>
      <defs><linearGradient id="spark-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#e8532f" stopOpacity="0.28" /><stop offset="1" stopColor="#e8532f" stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${lx},${h} L${pts[0][0]},${h} Z`} fill="url(#spark-fill)" />
      <path d={line} fill="none" stroke="#e8532f" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={lx} cy={ly} r="4" fill="#e8532f" stroke="var(--surface)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
