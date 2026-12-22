import {
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["user", "admin", "viewer"]);
export const feedTypeEnum = pgEnum("feed_type", [
  "adaptacao",
  "crescimento",
  "terminacao",
]);

/** Core user table backing auth flow. */
export const users = pgTable("users", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  username: varchar("username", { length: 64 }).unique(),
  passwordHash: varchar("passwordHash", { length: 255 }),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: userRoleEnum("role").default("user").notNull(),
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn", { withTimezone: true }).defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const appSettings = pgTable("app_settings", {
  id: integer("id").primaryKey(),
  feedPricePerKg: doublePrecision("feedPricePerKg").notNull().default(0),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});

export type AppSetting = typeof appSettings.$inferSelect;
export type InsertAppSetting = typeof appSettings.$inferInsert;

export const baiaSettings = pgTable("baia_settings", {
  baia: integer("baia").primaryKey(),
  headCount: integer("headCount").notNull().default(0),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});

export type BaiaSetting = typeof baiaSettings.$inferSelect;
export type InsertBaiaSetting = typeof baiaSettings.$inferInsert;

export const feedPeriods = pgTable("feed_periods", {
  id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
  type: feedTypeEnum("type").notNull().unique(),
  startDate: varchar("startDate", { length: 10 }).notNull(),
  endDate: varchar("endDate", { length: 10 }),
  feedPricePerKg: doublePrecision("feedPricePerKg").notNull().default(0),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});

export type FeedPeriod = typeof feedPeriods.$inferSelect;
export type InsertFeedPeriod = typeof feedPeriods.$inferInsert;

export const feedings = pgTable(
  "feedings",
  {
    id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
    clientId: varchar("clientId", { length: 64 }),
    date: varchar("date", { length: 10 }).notNull(),
    time: varchar("time", { length: 5 }).notNull(),
    baia: integer("baia").notNull(),
    headCount: integer("headCount"),
    initialWeight: doublePrecision("initialWeight").notNull(),
    finalWeight: doublePrecision("finalWeight").notNull(),
    feedAmount: doublePrecision("feedAmount").notNull(),
    feedPricePerKg: doublePrecision("feedPricePerKg").notNull().default(0),
    feedType: feedTypeEnum("feedType"),
    observation: text("observation"),
    createdBy: integer("createdBy"),
    createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
  },
  table => [
    index("feedings_date_idx").on(table.date),
    index("feedings_baia_idx").on(table.baia),
    uniqueIndex("feedings_client_id_unique_idx").on(table.clientId),
  ],
);

export type Feeding = typeof feedings.$inferSelect;
export type InsertFeeding = typeof feedings.$inferInsert;
