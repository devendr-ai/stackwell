import { describe, expect, it } from "vitest";
import { pruneHidden, rankDoNext, type DoNextItem } from "@/domain/do-next";

const item = (p: Partial<DoNextItem>): DoNextItem => ({ key: "k", kind: "credit", title: "", detail: "", valueCents: null, daysLeft: null, action: { label: "", href: "/" }, hideable: true, ...p });

describe("do next ranking", () => {
  it("puts broken sync first, then bigger money sooner", () => {
    const r = rankDoNext([
      item({ key: "lulu", valueCents: 7500, daysLeft: 1 }),
      item({ key: "uber", valueCents: 1500, daysLeft: 10 }),
      item({ key: "sync", kind: "reconnect", hideable: false }),
      item({ key: "fee", kind: "renewal", valueCents: 30000, daysLeft: 40 }),
    ]);
    expect(r.map((x) => x.key)).toEqual(["sync", "fee", "lulu", "uber"]);
  });
  it("skips hidden items but never hides broken sync", () => {
    const r = rankDoNext([item({ key: "a" }), item({ key: "sync", kind: "reconnect", hideable: false })], { a: "2026-12-01", sync: "2026-12-01" });
    expect(r.map((x) => x.key)).toEqual(["sync"]);
  });
  it("prunes hide records older than a year", () => {
    expect(pruneHidden({ old: "2025-11-01", recent: "2026-06-01" }, "2026-12-30")).toEqual({ recent: "2026-06-01" });
  });
});
