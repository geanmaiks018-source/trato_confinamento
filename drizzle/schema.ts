import { double, index, int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/** Core user table backing auth flow. */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  username: varchar("username", { length: 64 }),
  passwordHash: varchar("passwordHash", { length: 255 }),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin", "viewer"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const appSettings = mysqlTable("app_settings", {
  id: int("id").primaryKey(),
  feedPricePerKg: double("feedPricePerKg").notNull().default(0),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type AppSetting = typeof appSettings.$inferSelect;
export type InsertAppSetting = typeof appSettings.$inferInsert;

export const baiaSettings = mysqlTable("baia_settings", {
  baia: int("baia").primaryKey(),
  headCount: int("headCount").notNull().default(0),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type BaiaSetting = typeof baiaSettings.$inferSelect;
export type InsertBaiaSetting = typeof baiaSettings.$inferInsert;

export const feedPeriods = mysqlTable("feed_periods", {
  id: int("id").autoincrement().primaryKey(),
  type: mysqlEnum("type", ["adaptacao", "crescimento", "terminacao"]).notNull().unique(),
  startDate: varchar("startDate", { length: 10 }).notNull(),
  endDate: varchar("endDate", { length: 10 }),
  feedPricePerKg: double("feedPricePerKg").notNull().default(0),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type FeedPeriod = typeof feedPeriods.$inferSelect;
export type InsertFeedPeriod = typeof feedPeriods.$inferInsert;

export const feedings = mysqlTable(
  "feedings",
  {
    id: int("id").autoincrement().primaryKey(),
    clientId: varchar("clientId", { length: 64 }),
    date: varchar("date", { length: 10 }).notNull(),
    time: varchar("time", { length: 5 }).notNull(),
    baia: int("baia").notNull(),
    headCount: int("headCount"),
    initialWeight: double("initialWeight").notNull(),
    finalWeight: double("finalWeight").notNull(),
    feedAmount: double("feedAmount").notNull(),
    feedPricePerKg: double("feedPricePerKg").notNull().default(0),
    feedType: mysqlEnum("feedType", ["adaptacao", "crescimento", "terminacao"]),
    observation: text("observation"),
    createdBy: int("createdBy"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    dateIdx: index("feedings_date_idx").on(table.date),
    baiaIdx: index("feedings_baia_idx").on(table.baia),
  }),
);

export type Feeding = typeof feedings.$inferSelect;
export type InsertFeeding = typeof feedings.$inferInsert;
