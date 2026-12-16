export type FeedingMetricRow = {
  id?: number;
  date: string;
  baia: number;
  feedAmount: number;
  feedPricePerKg: number;
  headCount: number | null;
};

export type FeedingSummaryMetrics = {
  total: number;
  count: number;
  average: number;
  totalCost: number;
  costPerHeadPerDay: number | null;
  daysWithHeadcount: number;
  byBaia: Array<{
    baia: number;
    total: number;
    count: number;
    headCount: number | null;
    headCountVaries: boolean;
    costPerHeadPerDay: number | null;
    daysWithHeadcount: number;
  }>;
};

type DayStats = {
  totalCost: number;
  headsByBaia: Map<number, number>;
  costByBaia: Map<number, number>;
};

function addToMap(map: Map<number, number>, key: number, value: number) {
  map.set(key, (map.get(key) ?? 0) + value);
}

/**
 * Calculates consumption/cost metrics without multiplying headcount by the
 * number of feedings. Each baia contributes its headcount only once per day.
 */
export function calculateFeedingMetrics(rows: FeedingMetricRow[]): FeedingSummaryMetrics {
  const total = rows.reduce((sum, row) => sum + Number(row.feedAmount || 0), 0);
  const totalCost = rows.reduce((sum, row) => sum + Number(row.feedAmount || 0) * Number(row.feedPricePerKg || 0), 0);
  const daily = new Map<string, DayStats>();
  const byBaia = new Map<number, { total: number; count: number; headCounts: Set<number> }>();

  for (const row of rows) {
    const baia = Number(row.baia);
    const amount = Number(row.feedAmount || 0);
    const cost = amount * Number(row.feedPricePerKg || 0);
    const day = daily.get(row.date) ?? { totalCost: 0, headsByBaia: new Map(), costByBaia: new Map() };
    day.totalCost += cost;
    addToMap(day.costByBaia, baia, cost);
    if (row.headCount !== null && Number(row.headCount) > 0) day.headsByBaia.set(baia, Number(row.headCount));
    daily.set(row.date, day);

    const baiaStats = byBaia.get(baia) ?? { total: 0, count: 0, headCounts: new Set<number>() };
    baiaStats.total += amount;
    baiaStats.count += 1;
    if (row.headCount !== null && Number(row.headCount) > 0) baiaStats.headCounts.add(Number(row.headCount));
    byBaia.set(baia, baiaStats);
  }

  const dailyCostPerHead = Array.from(daily.values())
    .map(day => {
      const heads = Array.from(day.headsByBaia.values()).reduce((sum, value) => sum + value, 0);
      return heads > 0 ? day.totalCost / heads : null;
    })
    .filter((value): value is number => value !== null);

  const dailyByBaia = new Map<number, number[]>();
  for (const day of daily.values()) {
    for (const [baia, cost] of day.costByBaia.entries()) {
      const headCount = day.headsByBaia.get(baia);
      if (!headCount || headCount <= 0) continue;
      const values = dailyByBaia.get(baia) ?? [];
      values.push(cost / headCount);
      dailyByBaia.set(baia, values);
    }
  }

  return {
    total,
    count: rows.length,
    average: rows.length ? total / rows.length : 0,
    totalCost,
    costPerHeadPerDay: dailyCostPerHead.length ? dailyCostPerHead.reduce((sum, value) => sum + value, 0) / dailyCostPerHead.length : null,
    daysWithHeadcount: dailyCostPerHead.length,
    byBaia: Array.from(byBaia.entries())
      .sort(([baiaA], [baiaB]) => baiaA - baiaB)
      .map(([baia, stats]) => {
        const dailyValues = dailyByBaia.get(baia) ?? [];
        const headCounts = Array.from(stats.headCounts);
        return {
          baia,
          total: stats.total,
          count: stats.count,
          headCount: headCounts.length === 1 ? headCounts[0] : null,
          headCountVaries: headCounts.length > 1,
          costPerHeadPerDay: dailyValues.length ? dailyValues.reduce((sum, value) => sum + value, 0) / dailyValues.length : null,
          daysWithHeadcount: dailyValues.length,
        };
      }),
  };
}
