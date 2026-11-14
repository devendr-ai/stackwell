import type { NormalizedCard, Program } from "@/domain/types";

/**
 * A catalog source. Adapters only fetch and normalize; they never write to the database.
 * Everything they return goes through the review queue (catalog/service.ts) before it is published.
 */
export interface CatalogSourceInfo {
  id: string;
  name: string;
  url: string | null;
  /** SPDX id or plain description of the terms the data is available under. */
  license: string;
  licenseStatus: "owned" | "permitted" | "unlicensed" | "unknown";
  notes: string;
}

export interface CatalogFetchResult {
  cards: NormalizedCard[];
  programs: Program[];
  issuers: { id: string; name: string }[];
  /** Human-readable problems found while normalizing (unknown categories, skipped records). */
  warnings: string[];
  /** Source revision identifier (commit SHA, file version) for provenance. */
  revision: string | null;
}

export interface CatalogAdapter {
  info: CatalogSourceInfo;
  /** Whether this source may be used right now, and why not when it may not. */
  availability(): { enabled: boolean; reason: string };
  fetch(): Promise<CatalogFetchResult>;
}

export class CatalogSourceDisabledError extends Error {}
