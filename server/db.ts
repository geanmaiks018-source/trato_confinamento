import { and, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { appSettings, baiaSettings, feedPeriods, feedings, InsertFeeding, users } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { calculateFeedingMetrics } from "./feedingMetrics";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: typeof users.$inferInsert): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  const values: typeof users.$inferInsert = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = user[field] ?? null;
    }
  }
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  values.lastSignedIn ??= new Date();
  if (Object.keys(updateSet).length === 0) updateSet.lastSignedIn = new Date();
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function getUserById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return result[0];
}

export async function getLocalUserByUsername(username: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.username, username)).limit(1);
  return result[0];
}

export async function listLocalUsers() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select({ id: users.id, username: users.username, name: users.name, role: users.role, createdAt: users.createdAt }).from(users).where(isNotNull(users.username)).orderBy(users.username);
}

export async function createLocalUser(username: string, passwordHash: string, role: "user" | "viewer" = "user") {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const existing = await getLocalUserByUsername(username);
  if (existing) throw new Error("USERNAME_TAKEN");
  const result = await db.insert(users).values({
    openId: `local_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`,
    username,
    passwordHash,
    name: username,
    role,
  });
  return Number(result[0].insertId);
}

export async function deleteLocalUser(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.delete(users).where(and(eq(users.id, id), isNotNull(users.username)));
}

/**
 * Bootstrap the application's first administrator. The platform may not expose
 * OWNER_OPEN_ID in every deployment, so the first authenticated account becomes
 * the owner of the application's admin panel. Once an admin exists, roles are
 * never elevated by this fallback.
 */
export async function ensureFirstUserAdmin(openId: string) {
  const db = await getDb();
  if (!db) return;
  const admins = await db.select({ count: sql<number>`COUNT(*)` }).from(users).where(eq(users.role, "admin"));
  if (Number(admins[0]?.count ?? 0) === 0) {
    await db.update(users).set({ role: "admin" }).where(eq(users.openId, openId));
  }
}

export async function getFeedPricePerKg() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select({ feedPricePerKg: appSettings.feedPricePerKg }).from(appSettings).where(eq(appSettings.id, 1)).limit(1);
  return Number(rows[0]?.feedPricePerKg ?? 0);
}

export async function setFeedPricePerKg(feedPricePerKg: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.insert(appSettings).values({ id: 1, feedPricePerKg }).onDuplicateKeyUpdate({ set: { feedPricePerKg } });
}

export async function listBaiaHeadCounts() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(baiaSettings).orderBy(baiaSettings.baia);
  const configured = new Map(rows.map(row => [Number(row.baia), Number(row.headCount)]));
  return Array.from({ length: 12 }, (_, index) => ({ baia: index + 1, headCount: configured.get(index + 1) ?? 0 }));
}

export async function getBaiaHeadCount(baia: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select({ headCount: baiaSettings.headCount }).from(baiaSettings).where(eq(baiaSettings.baia, baia)).limit(1);
  const headCount = Number(rows[0]?.headCount ?? 0);
  return headCount > 0 ? headCount : null;
}

export type BaiaHeadCountInput = { baia: number; headCount: number };

export async function replaceBaiaHeadCounts(values: BaiaHeadCountInput[]) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.transaction(async tx => {
    for (const value of values) {
      await tx.insert(baiaSettings).values(value).onDuplicateKeyUpdate({ set: { headCount: value.headCount } });
    }
    await tx.execute(sql`UPDATE feedings AS f INNER JOIN baia_settings AS b ON f.baia = b.baia SET f.headCount = b.headCount WHERE f.headCount IS NULL AND b.headCount > 0`);
  });
}

export type FeedPeriodInput = {
  type: "adaptacao" | "crescimento" | "terminacao";
  startDate: string;
  endDate: string | null;
  feedPricePerKg: number;
};

export async function listFeedPeriods() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.select().from(feedPeriods).orderBy(feedPeriods.startDate);
}

export async function replaceFeedPeriods(periods: FeedPeriodInput[]) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  for (const period of periods) {
    await db.insert(feedPeriods).values(period).onDuplicateKeyUpdate({
      set: { startDate: period.startDate, endDate: period.endDate, feedPricePerKg: period.feedPricePerKg },
    });
  }
}

export async function findFeedPeriod(date: string) {
  const periods = await listFeedPeriods();
  return periods.find(period => period.startDate <= date && (!period.endDate || period.endDate >= date));
}

export async function refreshFeedingPricesFromPeriods() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.execute(sql`UPDATE feedings SET feedPricePerKg = 0, feedType = NULL`);
  await db.execute(sql`UPDATE feedings AS f INNER JOIN feed_periods AS p ON f.date >= p.startDate AND (p.endDate IS NULL OR f.date <= p.endDate) SET f.feedPricePerKg = p.feedPricePerKg, f.feedType = p.type`);
}

export async function createFeeding(input: InsertFeeding) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  if (input.clientId) {
    const existing = await db.select({ id: feedings.id }).from(feedings).where(eq(feedings.clientId, input.clientId)).limit(1);
    if (existing[0]) return Number(existing[0].id);
  }
  const result = await db.insert(feedings).values(input);
  return Number(result[0].insertId);
}

export type FeedingFilters = {
  date?: string;
  fromDate?: string;
  toDate?: string;
  baia?: number;
};

function feedingConditions(filters: FeedingFilters) {
  const conditions = [];
  if (filters.date) conditions.push(eq(feedings.date, filters.date));
  if (filters.fromDate) conditions.push(gte(feedings.date, filters.fromDate));
  if (filters.toDate) conditions.push(lte(feedings.date, filters.toDate));
  if (filters.baia) conditions.push(eq(feedings.baia, filters.baia));
  return conditions.length ? and(...conditions) : undefined;
}

export async function listFeedings(filters: FeedingFilters = {}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const condition = feedingConditions(filters);
  const query = db.select().from(feedings).orderBy(desc(feedings.date), desc(feedings.time), desc(feedings.id)).limit(500);
  return condition ? query.where(condition) : query;
}

export async function getFeedingSummary(filters: FeedingFilters = {}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const condition = feedingConditions(filters);
  const query = db.select({ id: feedings.id, date: feedings.date, baia: feedings.baia, feedAmount: feedings.feedAmount, feedPricePerKg: feedings.feedPricePerKg, headCount: feedings.headCount }).from(feedings).orderBy(feedings.id);
  const rows = condition ? await query.where(condition) : await query;
  return calculateFeedingMetrics(rows.map(row => ({ ...row, id: Number(row.id), baia: Number(row.baia), feedAmount: Number(row.feedAmount), feedPricePerKg: Number(row.feedPricePerKg), headCount: row.headCount === null ? null : Number(row.headCount) })));
}

export async function getFeeding(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(feedings).where(eq(feedings.id, id)).limit(1);
  return rows[0];
}

export async function updateFeeding(id: number, input: Partial<InsertFeeding>) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.update(feedings).set(input).where(eq(feedings.id, id));
}

export async function deleteFeeding(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.delete(feedings).where(eq(feedings.id, id));
}
