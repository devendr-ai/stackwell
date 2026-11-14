import type { Program } from "@/domain/types";

/**
 * Reward programs and Stackwell's default point valuations (cents per point).
 * Valuations are our own conservative estimates, not facts; users can override every one.
 */
export const PROGRAMS: Program[] = [
  { id: "cash", name: "Cash back", kind: "cash", unitLabel: "cash back", defaultCpp: 1 },
  { id: "chase_ur", name: "Chase Ultimate Rewards", kind: "transferable", unitLabel: "points", defaultCpp: 1.25 },
  { id: "amex_mr", name: "Amex Membership Rewards", kind: "transferable", unitLabel: "points", defaultCpp: 1.2 },
  { id: "capone_miles", name: "Capital One Miles", kind: "transferable", unitLabel: "miles", defaultCpp: 1.2 },
  { id: "citi_ty", name: "Citi ThankYou", kind: "transferable", unitLabel: "points", defaultCpp: 1.1 },
  { id: "wf_rewards", name: "Wells Fargo Rewards", kind: "transferable", unitLabel: "points", defaultCpp: 1 },
  { id: "bilt", name: "Bilt Rewards", kind: "transferable", unitLabel: "points", defaultCpp: 1.25 },
  { id: "usbank_points", name: "U.S. Bank Rewards", kind: "other", unitLabel: "points", defaultCpp: 1 },
  { id: "boa_points", name: "Bank of America Points", kind: "other", unitLabel: "points", defaultCpp: 1 },
  { id: "delta", name: "Delta SkyMiles", kind: "airline", unitLabel: "miles", defaultCpp: 1.1 },
  { id: "united", name: "United MileagePlus", kind: "airline", unitLabel: "miles", defaultCpp: 1.1 },
  { id: "aa", name: "American AAdvantage", kind: "airline", unitLabel: "miles", defaultCpp: 1.2 },
  { id: "southwest", name: "Southwest Rapid Rewards", kind: "airline", unitLabel: "points", defaultCpp: 1.2 },
  { id: "alaska", name: "Atmos Rewards (Alaska)", kind: "airline", unitLabel: "miles", defaultCpp: 1.2 },
  { id: "jetblue", name: "JetBlue TrueBlue", kind: "airline", unitLabel: "points", defaultCpp: 1.2 },
  { id: "marriott", name: "Marriott Bonvoy", kind: "hotel", unitLabel: "points", defaultCpp: 0.7 },
  { id: "hilton", name: "Hilton Honors", kind: "hotel", unitLabel: "points", defaultCpp: 0.5 },
  { id: "hyatt", name: "World of Hyatt", kind: "hotel", unitLabel: "points", defaultCpp: 1.5 },
  { id: "ihg", name: "IHG One Rewards", kind: "hotel", unitLabel: "points", defaultCpp: 0.5 },
  { id: "other_points", name: "Other points", kind: "other", unitLabel: "points", defaultCpp: 1 },
];

export const programById = (id: string) => PROGRAMS.find((p) => p.id === id);
