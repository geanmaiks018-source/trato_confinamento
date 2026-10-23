import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createFeeding, deleteFeeding, getFeedingSummary, listFeedings, updateFeeding } from "./db";
import { publicProcedure, router, adminProcedure } from "./_core/trpc";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";

const feedingFields = {
  clientId: z.string().min(10).max(64).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida."),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Informe um horário válido."),
  baia: z.number().int().min(1).max(12),
  initialWeight: z.number().finite().nonnegative(),
  finalWeight: z.number().finite().nonnegative(),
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
      return { success: true } as const;
    }),
  }),

  feedings: router({
    create: publicProcedure.input(feedingInput).mutation(async ({ input }) => {
      try {
        const id = await createFeeding({
          ...input,
          feedAmount: Number((input.initialWeight - input.finalWeight).toFixed(2)),
          observation: input.observation || null,
        });
        return { id, feedAmount: Number((input.initialWeight - input.finalWeight).toFixed(2)) };
      } catch (error) {
        return asDbError(error);
      }
    }),

    adminList: adminProcedure.input(filterInput.default({})).query(async ({ input }) => {
      try {
        return await listFeedings(input);
      } catch (error) {
        return asDbError(error);
      }
    }),

    adminSummary: adminProcedure.input(filterInput.default({})).query(async ({ input }) => {
      try {
        return await getFeedingSummary(input);
      } catch (error) {
        return asDbError(error);
      }
    }),

    adminUpdate: adminProcedure.input(z.object({ id: z.number().int().positive(), data: feedingInput })).mutation(async ({ input }) => {
      try {
        await updateFeeding(input.id, {
          ...input.data,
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
