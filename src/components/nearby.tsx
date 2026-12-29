"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { ChevronRight, LocateFixed, MapPin } from "lucide-react";
import { nearbyBestCards, type NearbyPlace } from "@/app/(app)/quick-actions";
import { CardPhoto } from "./card-photo";

function Thumb({ card }: { card: NonNullable<NearbyPlace["card"]> }) {
  const art = <div className="grid w-full place-items-center rounded-lg text-[10px] font-semibold text-white" style={{ aspectRatio: "1.586", background: "linear-gradient(135deg,#f0683f,#8f2a12)" }}>{card.issuer}</div>;
  return card.image ? <CardPhoto src={card.image} alt={`${card.name} card`} className="w-full" fallback={art} /> : art;
}

/** Best card for stores around you. Asks the browser for location only when the button is pressed. */
export function Nearby() {
  const [places, setPlaces] = useState<NearbyPlace[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [locating, setLocating] = useState(false);

  const locate = () => {
    if (!navigator.geolocation) { setError("This browser cannot share location."); return; }
    setError(null); setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); start(async () => { const r = await nearbyBestCards(pos.coords.latitude, pos.coords.longitude); setPlaces(r.places); setError(r.error ?? null); }); },
      (err) => { setLocating(false); setError(err.code === err.PERMISSION_DENIED ? "Location is turned off for this site. Allow it in your browser settings, or search a store instead." : "Could not get your location. Try again."); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };
  const busy = locating || pending;

  return (
    <div>
      <div className="card flex items-center gap-3 p-4">
        <span aria-hidden className="icon-tile grid h-10 w-10 shrink-0 place-items-center rounded-xl"><MapPin className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1"><div className="font-semibold">Stores near you</div><div className="text-[13px] text-muted">Your location is used once to find nearby stores and is not saved.</div></div>
        <button type="button" onClick={locate} disabled={busy} aria-label="Find stores near me" className="btn btn-primary shrink-0 px-3"><LocateFixed className={`h-4 w-4 ${busy ? "animate-pulse" : ""}`} /> {busy ? "Finding…" : places ? "Refresh" : "Use location"}</button>
      </div>
      <div aria-live="polite">
        {error && <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{error}</p>}
        {places && places.length === 0 && !error && <p className="mt-3 text-sm text-muted">No named stores found nearby. Search a store instead.</p>}
        {places && places.length > 0 && (
          <ul className="card mt-3 divide-y divide-line overflow-hidden">{places.map((p) => (
            <li key={p.id}>
              <Link href={`/recommend?merchant=${encodeURIComponent(p.name)}&category=${p.category}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                <div className="min-w-0 flex-1">
                  <div className="display truncate text-[17px] font-bold">{p.name}</div>
                  <div className="mt-1 flex items-center gap-2 text-[12.5px] text-muted">
                    {p.card && <span className="num rounded-full bg-good-soft px-2 py-0.5 font-semibold text-good">{p.card.effectivePct.toFixed(p.card.effectivePct % 1 ? 2 : 0)}%</span>}
                    <span className="truncate">{p.categoryLabel} · {p.distanceM < 1000 ? `${p.distanceM} m` : `${(p.distanceM / 1000).toFixed(1)} km`}</span>
                  </div>
                </div>
                {p.card && <div className="w-[92px] shrink-0"><Thumb card={p.card} /></div>}
                <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>))}
          </ul>
        )}
        {places && places.length > 0 && <p className="mt-2 text-[12px] text-muted">Store categories are a best guess from OpenStreetMap. A card network can code a store differently.</p>}
      </div>
    </div>
  );
}
