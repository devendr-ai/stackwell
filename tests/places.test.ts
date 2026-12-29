import { describe, expect, it } from "vitest";
import { osmCategory, toPlaces } from "@/domain/places";

describe("nearby places", () => {
  it("maps map tags to spending categories", () => {
    expect(osmCategory({ shop: "supermarket" })).toBe("groceries");
    expect(osmCategory({ amenity: "fast_food" })).toBe("dining");
    expect(osmCategory({ amenity: "fuel" })).toBe("gas");
    expect(osmCategory({ tourism: "hotel" })).toBe("hotels");
    expect(osmCategory({ shop: "clothes" })).toBe("other");
  });
  it("prefers a known merchant's category, drops unnamed and duplicate places, and sorts by distance", () => {
    const places = toPlaces([
      { type: "node", id: 1, lat: 47.6105, lon: -122.3422, tags: { name: "Starbucks", amenity: "cafe", brand: "Starbucks" } },
      { type: "node", id: 2, lat: 47.6098, lon: -122.3422, tags: { name: "Corner Deli", shop: "deli" } },
      { type: "way", id: 3, center: { lat: 47.6099, lon: -122.3423 }, tags: { name: "Corner Deli", shop: "deli" } },
      { type: "node", id: 4, lat: 47.61, lon: -122.34, tags: { amenity: "fuel" } },
    ], 47.6097, -122.3422);
    expect(places.map((p) => p.name)).toEqual(["Corner Deli", "Starbucks"]);
    expect(places[1]).toMatchObject({ merchantId: "starbucks", category: "dining" });
    expect(places[0].distanceM).toBeLessThan(20);
  });
});
