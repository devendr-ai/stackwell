import { findMerchant } from "./merchants";

/**
 * Nearby places from OpenStreetMap (Overpass API) mapped to Stackwell spending categories.
 * Card networks code merchants their own way, so this is a best guess and is labeled as one in the UI.
 */
export interface OsmElement { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }
export interface Place { id: string; name: string; category: string; merchantId: string | null; distanceM: number }

const AMENITY: Record<string, string> = {
  restaurant: "dining", cafe: "dining", fast_food: "dining", bar: "dining", pub: "dining", food_court: "dining", ice_cream: "dining", biergarten: "dining",
  fuel: "gas", charging_station: "ev_charging", pharmacy: "drugstores", cinema: "entertainment", theatre: "entertainment", arts_centre: "entertainment",
  car_rental: "car_rental", post_office: "shipping",
};
const SHOP: Record<string, string> = {
  supermarket: "groceries", grocery: "groceries", greengrocer: "groceries", butcher: "groceries", bakery: "groceries", deli: "groceries", health_food: "groceries",
  wholesale: "wholesale_clubs", department_store: "department_stores", general: "superstores", variety_store: "superstores",
  hardware: "home_improvement", doityourself: "home_improvement", garden_centre: "home_improvement", chemist: "drugstores",
  mobile_phone: "utilities", telecommunication: "utilities", office_supplies: "office_supplies", stationery: "office_supplies",
};
const TOURISM: Record<string, string> = { hotel: "hotels", motel: "hotels", guest_house: "hotels", hostel: "hotels" };
const LEISURE: Record<string, string> = { fitness_centre: "fitness", sports_centre: "fitness" };

export function osmCategory(tags: Record<string, string>): string {
  return AMENITY[tags.amenity] ?? SHOP[tags.shop] ?? TOURISM[tags.tourism] ?? LEISURE[tags.leisure] ?? "other";
}

/** Great-circle distance in metres. */
export function distanceM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = 6371000, rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad, dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

export function toPlaces(elements: OsmElement[], lat: number, lon: number, limit = 30): Place[] {
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const e of elements) {
    const tags = e.tags ?? {};
    const name = (tags.brand && tags.name?.startsWith(tags.brand) ? tags.name : tags.name ?? tags.brand)?.trim();
    const pLat = e.lat ?? e.center?.lat, pLon = e.lon ?? e.center?.lon;
    if (!name || pLat == null || pLon == null) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const merchant = findMerchant(tags.brand ?? name) ?? findMerchant(name);
    out.push({ id: `${e.type}/${e.id}`, name: name.slice(0, 80), category: merchant?.category ?? osmCategory(tags), merchantId: merchant?.id ?? null, distanceM: Math.round(distanceM(lat, lon, pLat, pLon)) });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM).slice(0, limit);
}

export function overpassQuery(lat: number, lon: number, radiusM = 350): string {
  const around = `around:${radiusM},${lat},${lon}`;
  return `[out:json][timeout:8];(nwr(${around})[name][amenity~"^(restaurant|cafe|fast_food|bar|pub|food_court|ice_cream|fuel|charging_station|pharmacy|cinema|theatre|car_rental)$"];nwr(${around})[name][shop];nwr(${around})[name][tourism~"^(hotel|motel|guest_house|hostel)$"];nwr(${around})[name][leisure="fitness_centre"];);out center 80;`;
}
