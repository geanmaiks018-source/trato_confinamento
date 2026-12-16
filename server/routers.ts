import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createFeeding, createLocalUser, deleteFeeding, deleteLocalUser, findFeedPeriod, getBaiaHeadCount, getFeedPricePerKg, getFeeding, getFeedingSummary, getLocalUserByUsername, listBaiaHeadCounts, listFeedPeriods, listFeedings, listLocalUsers, refreshFeedingPricesFromPeriods, replaceBaiaHeadCounts, replaceFeedPeriods, setFeedPricePerKg, updateFeeding } from "./db";
import { publicProcedure, router, adminProcedure, protectedProcedure, viewerProcedure } from "./_core/trpc";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { createLocalSession, hashPassword, LOCAL_COOKIE_NAME, verifyPassword } from "./_core/localAuth";

const feedingFields = {
  clientId: z.string().min(10).max(64).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida."),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Informe um horário válido."),
  baia: z.number().int().min(1).max(12),
  initialWeight: z.number().finite().nonnegative(),
  finalWeight: z.number().finite().nonnegative(),
  headCount: z.number().int().positive().max(100000).optional().nullable(),
  feedPricePerKg: z.number().finite().nonnegative().optional(),
  feedType: z.enum(["adaptacao", "crescimento", "terminacao"]).optional().nullable(),
  observation: z.string().max(500).optional().nullable(),
};

const feedingInput = z.object(feedingFields).superRefine((input, ctx) => {
  if (input.initialWeight <= 0) {
    ctx.addIssue({ code: "custom", path: ["initialWeight"], message: "O peso inicial deve ser maior que zero." });
  }
  if (input.finalWeight > input.initialWeight) {
    ctx.addIssue({ code: "custom", path: ["finalWeight"], message: "O peso final não pode ser maior que o peso inicial." });
  }
});

const filterInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  baia: z.number().int().min(1).max(12).optional(),
});

function asDbError(error: unknown): never {
  console.error("[Feedings] Database error:", error);
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível acessar os lançamentos agora." });
}

export const appRouter = router({
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      if (ctx.req.headers.cookie?.includes(`${LOCAL_COOKIE_NAME}=`)) {
        ctx.res.clearCookie(LOCAL_COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      }
      return { success: true } as const;
    }),
    localLogin: publicProcedure.input(z.object({ username: z.string().trim().min(3).max(64), password: z.string().min(6).max(128) })).mutation(async ({ input, ctx }) => {
      const user = await getLocalUserByUsername(input.username.trim().toLowerCase());
      if (!user?.passwordHash || !verifyPassword(input.password, user.passwordHash)) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Usuário ou senha inválidos." });
      }
      const token = await createLocalSession(user.id);
      ctx.res.cookie(LOCAL_COOKIE_NAME, token, { ...getSessionCookieOptions(ctx.req), maxAge: 30 * 24 * 60 * 60 * 1000 });
      return { id: user.id, username: user.username, name: user.name, role: user.role };
    }),
    localUsers: adminProcedure.query(async () => listLocalUsers()),
    createLocalUser: adminProcedure.input(z.object({ username: z.string().trim().toLowerCase().min(3).max(64).regex(/^[\p{L}0-9._ -]+$/u, "Use letras, números, espaços, ponto, hífen ou sublinhado."), password: z.string().min(6).max(128), role: z.enum(["user", "viewer"]).default("user") })).mutation(async ({ input }) => {
      try {
        const id = await createLocalUser(input.username, hashPassword(input.password), input.role);
        return { id };
      } catch (error) {
        if (error instanceof Error && error.message === "USERNAME_TAKEN") throw new TRPCError({ code: "CONFLICT", message: "Esse usuário já existe." });
        throw error;
      }
    }),
    deleteLocalUser: adminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input }) => {
      await deleteLocalUser(input.id);
      return { success: true } as const;
    }),
  }),

  settings: router({
    currentFeedPrice: protectedProcedure.query(async () => ({ feedPricePerKg: await getFeedPricePerKg() })),
    feedPeriods: protectedProcedure.query(async () => listFeedPeriods()),
    baiaHeadCounts: protectedProcedure.query(async () => listBaiaHeadCounts()),
    setFeedPrice: adminProcedure.input(z.object({ feedPricePerKg: z.number().finite().nonnegative().max(100000) })).mutation(async ({ input }) => {
      await setFeedPricePerKg(Number(input.feedPricePerKg.toFixed(4)));
      return { feedPricePerKg: Number(input.feedPricePerKg.toFixed(4)) };
    }),
    setFeedPeriods: adminProcedure.input(z.object({ periods: z.array(z.object({ type: z.enum(["adaptacao", "crescimento", "terminacao"]), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), feedPricePerKg: z.number().finite().positive().max(100000) })).length(3) })).mutation(async ({ input }) => {
      const types = new Set(input.periods.map(period => period.type));
      if (types.size !== 3 || input.periods.some(period => period.endDate !== null && period.startDate > period.endDate)) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe as três fases com períodos válidos." });
      const ordered = [...input.periods].sort((a, b) => a.startDate.localeCompare(b.startDate));
      for (let index = 1; index < ordered.length; index += 1) if (ordered[index - 1].endDate === null || ordered[index - 1].endDate! >= ordered[index].startDate) throw new TRPCError({ code: "BAD_REQUEST", message: "Os períodos não podem se sobrepor." });
      await replaceFeedPeriods(input.periods.map(period => ({ ...period, feedPricePerKg: Number(period.feedPricePerKg.toFixed(4)) })));
      await refreshFeedingPricesFromPeriods();
      return { success: true } as const;
    }),
    setBaiaHeadCounts: adminProcedure.input(z.object({ baias: z.array(z.object({ baia: z.number().int().min(1).max(12), headCount: z.number().int().min(0).max(100000) })).length(12) })).mutation(async ({ input }) => {
      const baias = new Set(input.baias.map(item => item.baia));
      if (baias.size !== 12) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe uma configuração única para cada uma das 12 baias." });
      await replaceBaiaHeadCounts(input.baias);
      return { success: true } as const;
    }),
  }),

  feedings: router({
    create: publicProcedure.input(feedingInput).mutation(async ({ input }) => {
      try {
        const { headCount: _ignoredHeadCount, feedPricePerKg: _ignoredPrice, feedType: _ignoredType, ...data } = input;
        const configuredPeriod = await findFeedPeriod(input.date);
        const headCount = await getBaiaHeadCount(input.baia);
        const feedType = configuredPeriod?.type ?? null;
        const feedPricePerKg = configuredPeriod?.feedPricePerKg ?? 0;
        const feedAmount = Number((input.initialWeight - input.finalWeight).toFixed(2));
        const feedCost = Number((feedAmount * feedPricePerKg).toFixed(2));
        const id = await createFeeding({
          ...data,
          headCount,
          feedType,
          feedPricePerKg,
          feedAmount,
          observation: input.observation || null,
        });
        return { id, feedAmount, feedPricePerKg, feedType, headCount, feedCost };
      } catch (error) {
        return asDbError(error);
      }
    }),

    adminList: viewerProcedure.input(filterInput.default({})).query(async ({ input }) => {
      try {
        return await listFeedings(input);
      } catch (error) {
        return asDbError(error);
      }
    }),

    adminSummary: viewerProcedure.input(filterInput.default({})).query(async ({ input }) => {
      try {
        return await getFeedingSummary(input);
      } catch (error) {
        return asDbError(error);
      }
    }),

    adminUpdate: adminProcedure.input(z.object({ id: z.number().int().positive(), data: feedingInput })).mutation(async ({ input }) => {
      try {
        const { headCount: _ignoredHeadCount, feedPricePerKg: _ignoredPrice, feedType: _ignoredType, ...data } = input.data;
        const configuredPeriod = await findFeedPeriod(input.data.date);
        const existing = await getFeeding(input.id);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Lançamento não encontrado." });
        const headCount = existing.baia === input.data.baia && existing.headCount !== null ? existing.headCount : await getBaiaHeadCount(input.data.baia);
        await updateFeeding(input.id, {
          ...data,
          headCount,
          feedPricePerKg: configuredPeriod?.feedPricePerKg ?? 0,
          feedType: configuredPeriod?.type ?? null,
          feedAmount: Number((input.data.initialWeight - input.data.finalWeight).toFixed(2)),
          observation: input.data.observation || null,
        });
        return { success: true } as const;
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        return asDbError(error);
      }
    }),

    adminDelete: adminProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input }) => {
      try {
        await deleteFeeding(input.id);
        return { success: true } as const;
      } catch (error) {
        return asDbError(error);
      }
    }),
  }),
});

export type AppRouter = typeof appRouter;
