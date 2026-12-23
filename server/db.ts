import { and, desc, eq, gte, isNotNull, lte, ne, sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../drizzle/schema";
import {
  appSettings,
  baiaSettings,
  feedPeriods,
  feedings,
  type InsertFeeding,
  users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";
import { calculateFeedingMetrics } from "./feedingMetrics";

const globalForDb = globalThis as typeof globalThis & {
  __tratocontrolePgClient?: ReturnType<typeof postgres>;
  __tratocontroleDb?: PostgresJsDatabase<typeof schema>;
};

function isLocalDatabaseUrl(connectionString: string) {
  try {
    const parsed = new URL(connectionString);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function isUniqueViolation(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  return candidate.code === "23505" || candidate.cause?.code === "23505";
}

export async function getDb() {
  if (!globalForDb.__tratocontroleDb && process.env.DATABASE_URL) {
    try {
      const connectionString = process.env.DATABASE_URL;
      const client =
        globalForDb.__tratocontrolePgClient ??
        postgres(connectionString, {
          // Disable prepared statements for compatibility with Supabase Transaction Pooler (port 6543).
          prepare: false,
          max: 5,
          idle_timeout: 20,
          connect_timeout: 10,
          ssl: isLocalDatabaseUrl(connectionString) ? false : "require",
        });
      globalForDb.__tratocontrolePgClient = client;
      globalForDb.__tratocontroleDb = drizzle(client, { schema });
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      globalForDb.__tratocontroleDb = undefined;
    }
  }
  return globalForDb.__tratocontroleDb ?? null;
}

export async function upsertUser(user: typeof users.$inferInsert): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  const values: typeof users.$inferInsert = { openId: user.openId };
  const updateSet: Record<string, unknown> = { updatedAt: new Date() };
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
  await db
    .insert(users)
    .values(values)
    .onConflictDoUpdate({ target: users.openId, set: updateSet });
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
  return db
    .select({
      id: users.id,
      username: users.username,
      name: users.name,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(isNotNull(users.username), ne(users.role, "admin")))
    .orderBy(users.username);
}

export async function createLocalUser(
  username: string,
  passwordHash: string,
  role: "user" | "viewer" = "user",
) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const existing = await getLocalUserByUsername(username);
  if (existing) throw new Error("USERNAME_TAKEN");
  try {
    const result = await db
      .insert(users)
      .values({
        openId: `local_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`,
        username,
        passwordHash,
        name: username,
        role,
      })
      .returning({ id: users.id });
    return Number(result[0].id);
  } catch (error) {
    if (isUniqueViolation(error)) throw new Error("USERNAME_TAKEN");
    throw error;
  }
}

export async function deleteLocalUser(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.delete(users).where(and(eq(users.id, id), isNotNull(users.username), ne(users.role, "admin")));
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
  const admins = await db
    .select({ count: sql<number>`COUNT(*)::int` })
    .from(users)
    .where(eq(users.role, "admin"));
  if (Number(admins[0]?.count ?? 0) === 0) {
    await db
      .update(users)
      .set({ role: "admin", updatedAt: new Date() })
      .where(eq(users.openId, openId));
  }
}

export async function getFeedPricePerKg() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db
    .select({ feedPricePerKg: appSettings.feedPricePerKg })
    .from(appSettings)
    .where(eq(appSettings.id, 1))
    .limit(1);
  return Number(rows[0]?.feedPricePerKg ?? 0);
}

export async function setFeedPricePerKg(feedPricePerKg: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db
    .insert(appSettings)
    .values({ id: 1, feedPricePerKg, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appSettings.id,
      set: { feedPricePerKg, updatedAt: new Date() },
    });
}

export async function listBaiaHeadCounts() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db.select().from(baiaSettings).orderBy(baiaSettings.baia);
  const configured = new Map(rows.map(row => [Number(row.baia), Number(row.headCount)]));
  return Array.from({ length: 12 }, (_, index) => ({
    baia: index + 1,
    headCount: configured.get(index + 1) ?? 0,
  }));
}

export async function getBaiaHeadCount(baia: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db
    .select({ headCount: baiaSettings.headCount })
    .from(baiaSettings)
    .where(eq(baiaSettings.baia, baia))
    .limit(1);
  const headCount = Number(rows[0]?.headCount ?? 0);
  return headCount > 0 ? headCount : null;
}

export type BaiaHeadCountInput = { baia: number; headCount: number };

export async function replaceBaiaHeadCounts(values: BaiaHeadCountInput[]) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const now = new Date();
  await db.transaction(async tx => {
    for (const value of values) {
      await tx
        .insert(baiaSettings)
        .values({ ...value, updatedAt: now })
        .onConflictDoUpdate({
          target: baiaSettings.baia,
          set: { headCount: value.headCount, updatedAt: now },
        });
    }
    await tx.execute(
      sql`UPDATE "feedings" AS f SET "headCount" = b."headCount", "updatedAt" = now() FROM "baia_settings" AS b WHERE f."baia" = b."baia" AND f."headCount" IS NULL AND b."headCount" > 0`,
    );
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
  const now = new Date();
  await db.transaction(async tx => {
    for (const period of periods) {
      await tx
        .insert(feedPeriods)
        .values({ ...period, updatedAt: now })
        .onConflictDoUpdate({
          target: feedPeriods.type,
          set: {
            startDate: period.startDate,
            endDate: period.endDate,
            feedPricePerKg: period.feedPricePerKg,
            updatedAt: now,
          },
        });
    }
  });
}

export async function findFeedPeriod(date: string) {
  const periods = await listFeedPeriods();
  return periods.find(
    period => period.startDate <= date && (!period.endDate || period.endDate >= date),
  );
}

export async function refreshFeedingPricesFromPeriods() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.transaction(async tx => {
    await tx.execute(
      sql`UPDATE "feedings" SET "feedPricePerKg" = 0, "feedType" = NULL, "updatedAt" = now()`,
    );
    await tx.execute(
      sql`UPDATE "feedings" AS f SET "feedPricePerKg" = p."feedPricePerKg", "feedType" = p."type", "updatedAt" = now() FROM "feed_periods" AS p WHERE f."date" >= p."startDate" AND (p."endDate" IS NULL OR f."date" <= p."endDate")`,
    );
  });
}

export async function createFeeding(input: InsertFeeding) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  if (input.clientId) {
    const existing = await db
      .select({ id: feedings.id })
      .from(feedings)
      .where(eq(feedings.clientId, input.clientId))
      .limit(1);
    if (existing[0]) return Number(existing[0].id);

    const inserted = await db
      .insert(feedings)
      .values(input)
      .onConflictDoNothing({ target: feedings.clientId })
      .returning({ id: feedings.id });
    if (inserted[0]) return Number(inserted[0].id);

    const afterConflict = await db
      .select({ id: feedings.id })
      .from(feedings)
      .where(eq(feedings.clientId, input.clientId))
      .limit(1);
    if (afterConflict[0]) return Number(afterConflict[0].id);
  }
  const result = await db
    .insert(feedings)
    .values(input)
    .returning({ id: feedings.id });
  return Number(result[0].id);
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
  const query = db
    .select()
    .from(feedings)
    .orderBy(desc(feedings.date), desc(feedings.time), desc(feedings.id))
    .limit(500);
  return condition ? query.where(condition) : query;
}

export async function getFeedingSummary(filters: FeedingFilters = {}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const condition = feedingConditions(filters);
  const query = db
    .select({
      id: feedings.id,
      date: feedings.date,
      baia: feedings.baia,
      feedAmount: feedings.feedAmount,
      feedPricePerKg: feedings.feedPricePerKg,
      headCount: feedings.headCount,
    })
    .from(feedings)
    .orderBy(feedings.id);
  const rows = condition ? await query.where(condition) : await query;
  return calculateFeedingMetrics(
    rows.map(row => ({
      ...row,
      id: Number(row.id),
      baia: Number(row.baia),
      feedAmount: Number(row.feedAmount),
      feedPricePerKg: Number(row.feedPricePerKg),
      headCount: row.headCount === null ? null : Number(row.headCount),
    })),
  );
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
  await db
    .update(feedings)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(feedings.id, id));
}

export async function deleteFeeding(id: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.delete(feedings).where(eq(feedings.id, id));
}
