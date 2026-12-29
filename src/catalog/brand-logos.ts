/**
 * Company logos for merchants and banks, shown at the project owner's direction to identify each company.
 * Logos are trademarks of their owners and no license has been obtained. Nothing is stored in this repository:
 * the visitor's browser requests each icon from Google's public favicon service using only the company's
 * domain name. Set BRAND_LOGOS=off to show generated letter tiles instead.
 */
import { findMerchant } from "@/domain/merchants";

const BANK_DOMAINS: Record<string, string> = {
  "chase": "chase.com", "american express": "americanexpress.com", "capital one": "capitalone.com", "citi": "citi.com",
  "wells fargo": "wellsfargo.com", "discover": "discover.com", "bank of america": "bankofamerica.com", "us bank": "usbank.com", "u.s. bank": "usbank.com", "barclays": "barclaycardus.com",
};

export const brandLogosEnabled = () => process.env.BRAND_LOGOS !== "off";
const icon = (domain: string) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;

export function merchantLogoUrl(name: string): string | null {
  if (!brandLogosEnabled()) return null;
  const domain = findMerchant(name)?.domains[0];
  return domain ? icon(domain) : null;
}

export function bankLogoUrl(name: string): string | null {
  if (!brandLogosEnabled()) return null;
  // Banks name themselves loosely ("Citibank Online", "Chase Bank"), so match on the start of the name.
  const n = name.trim().toLowerCase().replace(/[^a-z ]/g, "");
  const key = Object.keys(BANK_DOMAINS).find((k) => n === k || n.startsWith(k) || (k === "citi" && n.startsWith("citibank")));
  const domain = key ? BANK_DOMAINS[key] : undefined;
  return domain ? icon(domain) : null;
}
