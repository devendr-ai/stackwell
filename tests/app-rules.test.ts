import { describe, expect, it } from "vitest";
import { bonusEligibility, chase524, type HeldCard } from "@/domain/app-rules";

const card = (name: string, openedOn: string | null, o: Partial<HeldCard> = {}): HeldCard => ({ catalogCardId: null, name, issuerName: "X", openedOn, closedOn: null, ...o });
const ON = "2026-12-30";

describe("application rules", () => {
  it("counts personal cards opened in the last 24 months toward 5/24", () => {
    const held = [card("Gold", "2025-06-01"), card("Venture X", "2026-02-01"), card("Ink Business Cash", "2026-03-01"), card("Old card", "2023-01-01"), card("Mystery", null)];
    expect(chase524(held, ON)).toEqual({ count: 2, unknown: 1, over: false });
  });
  it("warns about Chase at 5/24, Sapphire overlap, and Amex once-per-card", () => {
    const five = Array.from({ length: 5 }, (_, i) => card(`Card ${i}`, "2026-01-0" + (i + 1)));
    expect(bonusEligibility({ id: "chase-freedom-flex", name: "Chase Freedom Flex", issuerName: "Chase" }, five, ON)?.tone).toBe("stop");
    expect(bonusEligibility({ id: "chase-sapphire-reserve", name: "Chase Sapphire Reserve", issuerName: "Chase" }, [card("Chase Sapphire Preferred", "2020-01-01")], ON)?.note).toMatch(/Sapphire/);
    expect(bonusEligibility({ id: "amex-gold", name: "Gold", issuerName: "American Express" }, [card("Gold", "2019-01-01", { catalogCardId: "amex-gold", closedOn: "2022-01-01" })], ON)?.tone).toBe("stop");
    expect(bonusEligibility({ id: "amex-gold", name: "Gold", issuerName: "American Express" }, [], ON)).toBeNull();
  });
});
