/** Stackwell's own spend-category taxonomy. `parent` lets a broad rule ("travel") cover a narrower purchase ("flights"), never the reverse. */
export interface Category { id: string; label: string; parent?: string; hint?: string }

export const CATEGORIES: Category[] = [
  { id: "dining", label: "Dining & restaurants" },
  { id: "food_delivery", label: "Food delivery", parent: "dining" },
  { id: "groceries", label: "Groceries (supermarkets)", hint: "Excludes superstores and wholesale clubs at most issuers" },
  { id: "online_groceries", label: "Online groceries", parent: "groceries" },
  { id: "wholesale_clubs", label: "Wholesale clubs" },
  { id: "superstores", label: "Superstores" },
  { id: "gas", label: "Gas stations" },
  { id: "ev_charging", label: "EV charging" },
  { id: "travel", label: "Travel (general)", hint: "Issuer definitions of travel vary" },
  { id: "flights", label: "Flights", parent: "travel" },
  { id: "hotels", label: "Hotels", parent: "travel" },
  { id: "car_rental", label: "Car rental", parent: "travel" },
  { id: "vacation_rentals", label: "Vacation rentals", parent: "travel" },
  { id: "cruises", label: "Cruises", parent: "travel" },
  { id: "transit", label: "Transit & commuting" },
  { id: "rideshare", label: "Rideshare", parent: "transit" },
  { id: "streaming", label: "Streaming services" },
  { id: "entertainment", label: "Entertainment" },
  { id: "drugstores", label: "Drugstores" },
  { id: "online_shopping", label: "Online shopping" },
  { id: "home_improvement", label: "Home improvement" },
  { id: "department_stores", label: "Department stores" },
  { id: "utilities", label: "Phone, internet & utilities" },
  { id: "fitness", label: "Fitness & gyms" },
  { id: "office_supplies", label: "Office supplies" },
  { id: "shipping", label: "Shipping" },
  { id: "advertising", label: "Advertising" },
  { id: "rent", label: "Rent" },
  { id: "other", label: "Everything else" },
];

const byId = new Map(CATEGORIES.map((c) => [c.id, c]));

export const categoryLabel = (id: string) => byId.get(id)?.label ?? id.replace(/_/g, " ");
export const isKnownCategory = (id: string) => byId.has(id);

/** The category itself followed by its ancestors. */
export function categoryLineage(id: string): string[] {
  const out: string[] = [];
  let cur: string | undefined = id;
  while (cur && !out.includes(cur)) {
    out.push(cur);
    cur = byId.get(cur)?.parent;
  }
  return out;
}

/** True when a rule listing `ruleCategory` covers a purchase in `purchaseCategory`. */
export function categoryCovers(ruleCategory: string, purchaseCategory: string): boolean {
  return categoryLineage(purchaseCategory).includes(ruleCategory);
}
