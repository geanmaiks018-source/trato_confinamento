import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createFeeding, createLocalUser, deleteFeeding, deleteLocalUser, getFeedPricePerKg, getFeedingSummary, getLocalUserByUsername, listFeedings, listLocalUsers, setFeedPricePerKg, updateFeeding } from "./db";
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
  feedPricePerKg: z.number().finite().nonnegative().optional(),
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
    setFeedPrice: adminProcedure.input(z.object({ feedPricePerKg: z.number().finite().nonnegative().max(100000) })).mutation(async ({ input }) => {
      await setFeedPricePerKg(Number(input.feedPricePerKg.toFixed(4)));
      return { feedPricePerKg: Number(input.feedPricePerKg.toFixed(4)) };
    }),
  }),

  feedings: router({
    create: publicProcedure.input(feedingInput).mutation(async ({ input }) => {
      try {
        const feedPricePerKg = input.feedPricePerKg ?? await getFeedPricePerKg();
        const feedAmount = Number((input.initialWeight - input.finalWeight).toFixed(2));
        const feedCost = Number((feedAmount * feedPricePerKg).toFixed(2));
        const id = await createFeeding({
          ...input,
          feedPricePerKg,
          feedAmount,
          observation: input.observation || null,
        });
        return { id, feedAmount, feedPricePerKg, feedCost };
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
        const { feedPricePerKg: _ignoredPrice, ...data } = input.data;
        await updateFeeding(input.id, {
          ...data,
          feedAmount: Number((input.data.initialWeight - input.data.finalWeight).toFixed(2)),
          observation: input.data.observation || null,
        });
        return { success: true } as const;
      } catch (error) {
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
