import { describe, expect, it } from "vitest";
import { calculateFeedingMetrics } from "./feedingMetrics";

describe("calculateFeedingMetrics", () => {
  it("conta a quantidade de cabeças uma única vez por baia em cada dia", () => {
    const result = calculateFeedingMetrics([
      { id: 1, date: "2026-12-10", baia: 1, feedAmount: 10, feedPricePerKg: 2, headCount: 10 },
      { id: 2, date: "2026-12-10", baia: 1, feedAmount: 20, feedPricePerKg: 2, headCount: 10 },
      { id: 3, date: "2026-12-10", baia: 2, feedAmount: 5, feedPricePerKg: 2, headCount: 5 },
      { id: 4, date: "2026-12-11", baia: 1, feedAmount: 15, feedPricePerKg: 2, headCount: 10 },
    ]);

    expect(result.total).toBe(50);
    expect(result.totalCost).toBe(100);
    expect(result.count).toBe(4);
    expect(result.daysWithHeadcount).toBe(2);
    expect(result.costPerHeadPerDay).toBeCloseTo((70 / 15 + 30 / 10) / 2, 8);
    expect(result.byBaia).toEqual([
      { baia: 1, total: 45, count: 3, headCount: 10, headCountVaries: false, costPerHeadPerDay: (60 / 10 + 30 / 10) / 2, daysWithHeadcount: 2 },
      { baia: 2, total: 5, count: 1, headCount: 5, headCountVaries: false, costPerHeadPerDay: 10 / 5, daysWithHeadcount: 1 },
    ]);
  });

  it("não calcula custo por cabeça quando os lançamentos não têm snapshot", () => {
    const result = calculateFeedingMetrics([
      { date: "2026-12-10", baia: 1, feedAmount: 10, feedPricePerKg: 3, headCount: null },
    ]);

    expect(result.totalCost).toBe(30);
    expect(result.costPerHeadPerDay).toBeNull();
    expect(result.daysWithHeadcount).toBe(0);
    expect(result.byBaia[0]?.costPerHeadPerDay).toBeNull();
  });

  it("sinaliza quando a quantidade histórica da baia variou no período", () => {
    const result = calculateFeedingMetrics([
      { date: "2026-12-10", baia: 1, feedAmount: 10, feedPricePerKg: 2, headCount: 10 },
      { date: "2026-12-11", baia: 1, feedAmount: 12, feedPricePerKg: 2, headCount: 12 },
    ]);

    expect(result.byBaia[0]).toMatchObject({ headCount: null, headCountVaries: true, daysWithHeadcount: 2 });
  });
});
