/** Small first-party merchant directory used for search, domain lookup, and merchant-specific rules. Names are used only to identify the merchant; no logos or third-party assets. */
import { MORE_MERCHANTS } from "./merchants-more";

export interface Merchant { id: string; name: string; category: string; domains: string[]; aliases?: string[] }

const m = (id: string, name: string, category: string, domains: string[], aliases: string[] = []): Merchant => ({ id, name, category, domains, aliases });

export const MERCHANTS: Merchant[] = [
  m("amazon", "Amazon", "online_shopping", ["amazon.com"], ["amzn"]),
  m("whole_foods", "Whole Foods Market", "groceries", ["wholefoodsmarket.com"], ["wholefds"]),
  m("walmart", "Walmart", "superstores", ["walmart.com"], ["wal-mart", "wm supercenter"]),
  m("target", "Target", "superstores", ["target.com"]),
  m("costco", "Costco", "wholesale_clubs", ["costco.com"]),
  m("costco_gas", "Costco Gas", "gas", []),
  m("sams_club", "Sam's Club", "wholesale_clubs", ["samsclub.com"]),
  m("kroger", "Kroger", "groceries", ["kroger.com"]),
  m("safeway", "Safeway", "groceries", ["safeway.com"]),
  m("trader_joes", "Trader Joe's", "groceries", ["traderjoes.com"]),
  m("instacart", "Instacart", "online_groceries", ["instacart.com"]),
  m("starbucks", "Starbucks", "dining", ["starbucks.com"]),
  m("chipotle", "Chipotle", "dining", ["chipotle.com"]),
  m("mcdonalds", "McDonald's", "dining", ["mcdonalds.com"]),
  m("doordash", "DoorDash", "food_delivery", ["doordash.com"]),
  m("uber_eats", "Uber Eats", "food_delivery", ["ubereats.com"]),
  m("uber", "Uber", "rideshare", ["uber.com"]),
  m("lyft", "Lyft", "rideshare", ["lyft.com"]),
  m("shell", "Shell", "gas", ["shell.us", "shell.com"]),
  m("chevron", "Chevron", "gas", ["chevron.com"]),
  m("exxon", "Exxon Mobil", "gas", ["exxon.com"], ["exxonmobil", "mobil"]),
  m("delta", "Delta Air Lines", "flights", ["delta.com"]),
  m("united", "United Airlines", "flights", ["united.com"]),
  m("american_airlines", "American Airlines", "flights", ["aa.com"]),
  m("alaska_airlines", "Alaska Airlines", "flights", ["alaskaair.com"]),
  m("hawaiian_airlines", "Hawaiian Airlines", "flights", ["hawaiianairlines.com"]),
  m("jetblue", "JetBlue", "flights", ["jetblue.com"]),
  m("air_canada", "Air Canada", "flights", ["aircanada.com"]),
  m("british_airways", "British Airways", "flights", ["britishairways.com", "ba.com"]),
  m("aer_lingus", "Aer Lingus", "flights", ["aerlingus.com"]),
  m("iberia", "Iberia", "flights", ["iberia.com"]),
  m("air_france", "Air France", "flights", ["airfrance.us", "airfrance.com"]),
  m("klm", "KLM", "flights", ["klm.com", "klm.us"]),
  m("allegiant", "Allegiant", "flights", ["allegiantair.com"]),
  m("ihg", "IHG Hotels", "hotels", ["ihg.com"]),
  m("choice_hotels", "Choice Hotels", "hotels", ["choicehotels.com"]),
  m("hotels_com", "Hotels.com", "hotels", ["hotels.com"]),
  m("vrbo", "Vrbo", "vacation_rentals", ["vrbo.com"]),
  m("royal_caribbean", "Royal Caribbean", "cruises", ["royalcaribbean.com"]),
  m("celebrity_cruises", "Celebrity Cruises", "cruises", ["celebritycruises.com"]),
  m("silversea", "Silversea", "cruises", ["silversea.com"]),
  m("norwegian_cruise", "Norwegian Cruise Line", "cruises", ["ncl.com"]),
  m("southwest", "Southwest Airlines", "flights", ["southwest.com"]),
  m("marriott", "Marriott", "hotels", ["marriott.com"]),
  m("hilton", "Hilton", "hotels", ["hilton.com"]),
  m("hyatt", "Hyatt", "hotels", ["hyatt.com"]),
  m("airbnb", "Airbnb", "vacation_rentals", ["airbnb.com"]),
  m("expedia", "Expedia", "travel", ["expedia.com"]),
  m("booking", "Booking.com", "travel", ["booking.com"]),
  m("hertz", "Hertz", "car_rental", ["hertz.com"]),
  m("netflix", "Netflix", "streaming", ["netflix.com"]),
  m("spotify", "Spotify", "streaming", ["spotify.com"]),
  m("disney_plus", "Disney+", "streaming", ["disneyplus.com"]),
  m("hulu", "Hulu", "streaming", ["hulu.com"]),
  m("youtube_tv", "YouTube TV", "streaming", ["tv.youtube.com"]),
  m("ticketmaster", "Ticketmaster", "entertainment", ["ticketmaster.com"]),
  m("amc", "AMC Theatres", "entertainment", ["amctheatres.com"]),
  m("cvs", "CVS", "drugstores", ["cvs.com"]),
  m("walgreens", "Walgreens", "drugstores", ["walgreens.com"]),
  m("home_depot", "The Home Depot", "home_improvement", ["homedepot.com"]),
  m("lowes", "Lowe's", "home_improvement", ["lowes.com"]),
  m("best_buy", "Best Buy", "online_shopping", ["bestbuy.com"]),
  m("apple", "Apple", "online_shopping", ["apple.com"]),
  m("nike", "Nike", "online_shopping", ["nike.com"]),
  m("macys", "Macy's", "department_stores", ["macys.com"]),
  m("verizon", "Verizon", "utilities", ["verizon.com"]),
  m("att", "AT&T", "utilities", ["att.com"]),
  m("t_mobile", "T-Mobile", "utilities", ["t-mobile.com"]),
  m("comcast", "Xfinity", "utilities", ["xfinity.com"], ["comcast"]),
  m("peloton", "Peloton", "fitness", ["onepeloton.com"]),
  m("equinox", "Equinox", "fitness", ["equinox.com"]),
  m("fedex", "FedEx", "shipping", ["fedex.com"]),
  m("staples", "Staples", "office_supplies", ["staples.com"]),
];

// Regional chains and more brands.
MERCHANTS.push(...MORE_MERCHANTS.filter((x) => !MERCHANTS.some((y) => y.id === x.id)));

const byId = new Map(MERCHANTS.map((x) => [x.id, x]));
export const merchantById = (id: string | null | undefined) => (id ? byId.get(id) : undefined);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Resolve free text or a hostname to a known merchant. Returns undefined rather than guessing. */
export function findMerchant(input: string): Merchant | undefined {
  const raw = input.trim().toLowerCase();
  if (!raw) return undefined;
  const host = raw.replace(/^https?:\/\//, "").split(/[/?#]/)[0].replace(/^www\./, "");
  if (host.includes(".")) {
    const hit = MERCHANTS.find((x) => x.domains.some((d) => host === d || host.endsWith("." + d)));
    if (hit) return hit;
  }
  const q = norm(raw);
  if (!q) return undefined;
  return (
    MERCHANTS.find((x) => norm(x.name) === q || x.id.replace(/_/g, " ") === q) ??
    // "FRED-MEYER #0123" → Fred Meyer; a short name only matches as a whole word ("Max" must not match "Maximilien").
    MERCHANTS.find((x) => {
      if (q.length < 3) return false;
      const n = norm(x.name);
      const word = (hay: string, needle: string) => hay === needle || hay.startsWith(needle + " ") || (needle.length >= 6 && hay.startsWith(needle));
      return word(q, n) || (q.length >= 4 && n.startsWith(q)) || (x.aliases ?? []).some((a) => { const na = norm(a); return na.length >= 4 ? q.includes(na) : word(q, na); });
    })
  );
}

export function searchMerchants(query: string, limit = 8): Merchant[] {
  const q = norm(query);
  if (!q) return [];
  return MERCHANTS.filter((x) => norm(x.name).includes(q) || (x.aliases ?? []).some((a) => norm(a).includes(q))).slice(0, limit);
}
