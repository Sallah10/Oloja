import { Router } from "express";
import { z } from "zod";

import { HttpError, asyncHandler } from "../lib/http-error.js";
import { runIdempotent } from "../lib/idempotency.js";
import { TenantScopedClient, tenantScoped } from "../lib/scoped.js";
import { AuthedRequest, NOT_VIEW, requireAuth, requireRole } from "../middleware/auth.js";

export const financeRouter = Router();

financeRouter.use(requireAuth);

function scopedFor(req: AuthedRequest) {
  return tenantScoped(req.auth.tenantId);
}

const IN_CATEGORIES = ["SALES_EXTRA", "DEBT_PAYMENT", "CAPITAL", "OTHER_INCOME"] as const;
const OUT_CATEGORIES = [
  "RESTOCK",
  "RENT",
  "TRANSPORT",
  "UTILITIES",
  "SALARY",
  "PERSONAL",
  "OTHER_EXPENSE",
] as const;
const ALL_CATEGORIES = new Set<string>([...IN_CATEGORIES, ...OUT_CATEGORIES]);

const entrySchema = z
  .object({
    direction: z.enum(["IN", "OUT"]),
    category: z.string().trim().min(1).max(40),
    channel: z.enum(["CASH", "TRANSFER", "POS"]),
    amountMinor: z.number().int().positive(),
    note: z.string().trim().max(240).optional(),
    occurredAt: z.string().datetime().optional(),
    idempotencyKey: z.string().min(8).max(128).optional(),
  })
  .superRefine((value, ctx) => {
    if (!ALL_CATEGORIES.has(value.category)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["category"],
        message: "Unknown category",
      });
    }
    const inCat = (IN_CATEGORIES as readonly string[]).includes(value.category);
    if (value.direction === "IN" && !inCat) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["category"],
        message: "Category does not match money-in direction",
      });
    }
    if (value.direction === "OUT" && inCat) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["category"],
        message: "Category does not match money-out direction",
      });
    }
  });

type PeriodKey = "week" | "month" | "quarter" | "all";

function parsePeriod(value: unknown): PeriodKey {
  return value === "week" || value === "month" || value === "quarter" || value === "all"
    ? value
    : "month";
}

function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function periodStart(period: PeriodKey): Date | null {
  if (period === "all") return null;
  const now = new Date();
  const start = startOfDay(now);
  if (period === "week") {
    start.setDate(start.getDate() - 6);
    return start;
  }
  if (period === "month") {
    start.setDate(1);
    return start;
  }
  // quarter: current calendar quarter start
  const qMonth = Math.floor(start.getMonth() / 3) * 3;
  start.setMonth(qMonth, 1);
  return start;
}

function occurredWhere(start: Date | null) {
  return start ? { gte: start } : undefined;
}

const entrySelect = {
  id: true,
  direction: true,
  category: true,
  channel: true,
  amountMinor: true,
  note: true,
  occurredAt: true,
  createdAt: true,
} as const;

async function sumCash(
  scoped: TenantScopedClient,
  direction: "IN" | "OUT",
  start: Date | null,
) {
  const agg = await scoped.cashEntry.aggregate({
    where: { direction, occurredAt: occurredWhere(start) },
    _sum: { amountMinor: true },
  });
  return agg._sum.amountMinor ?? 0;
}

financeRouter.get(
  "/finance/summary",
  asyncHandler(async (req, res) => {
    const scoped = scopedFor(req as AuthedRequest);
    const period = parsePeriod(req.query.period);
    const start = periodStart(period);
    const occurredAt = occurredWhere(start);
    const createdAt = occurredWhere(start); // transactions use createdAt

    const [cashIn, cashOut, cashInByCategory, cashOutByCategory, cashByChannel, shopSales, shopPayments, entries] =
      await Promise.all([
        sumCash(scoped, "IN", start),
        sumCash(scoped, "OUT", start),
        scoped.cashEntry.groupBy({
          by: ["category"],
          where: { direction: "IN", occurredAt },
          _sum: { amountMinor: true },
        }),
        scoped.cashEntry.groupBy({
          by: ["category"],
          where: { direction: "OUT", occurredAt },
          _sum: { amountMinor: true },
        }),
        scoped.cashEntry.groupBy({
          by: ["channel", "direction"],
          where: { occurredAt },
          _sum: { amountMinor: true },
        }),
        scoped.transaction.aggregate({
          where: { type: "SALE", onCredit: false, createdAt },
          _sum: { amountMinor: true },
        }),
        scoped.transaction.aggregate({
          where: { type: "PAYMENT", createdAt },
          _sum: { amountMinor: true },
        }),
        scoped.cashEntry.findMany({
          where: { occurredAt },
          select: entrySelect,
          orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
          take: 60,
        }),
      ]);

    const shopSalesCashMinor = shopSales._sum.amountMinor ?? 0;
    const shopPaymentsMinor = shopPayments._sum.amountMinor ?? 0;
    const inflowTotalMinor = shopSalesCashMinor + shopPaymentsMinor + cashIn;
    const outflowTotalMinor = cashOut;

    const inflowSources: { key: string; label: string; amountMinor: number }[] = [];
    if (shopSalesCashMinor > 0) {
      inflowSources.push({ key: "SHOP_SALES", label: "Shop sales (cash)", amountMinor: shopSalesCashMinor });
    }
    if (shopPaymentsMinor > 0) {
      inflowSources.push({ key: "DEBT_PAYMENTS", label: "Debt payments received", amountMinor: shopPaymentsMinor });
    }
    for (const row of cashInByCategory) {
      inflowSources.push({
        key: row.category,
        label: categoryLabel(row.category),
        amountMinor: row._sum.amountMinor ?? 0,
      });
    }
    inflowSources.sort((a, b) => b.amountMinor - a.amountMinor);

    const outflowCategories = cashOutByCategory
      .map((row) => ({
        key: row.category,
        label: categoryLabel(row.category),
        amountMinor: row._sum.amountMinor ?? 0,
      }))
      .sort((a, b) => b.amountMinor - a.amountMinor);

    const channelMap = new Map<string, { channel: string; label: string; inMinor: number; outMinor: number }>();
    for (const row of cashByChannel) {
      const existing = channelMap.get(row.channel) ?? {
        channel: row.channel,
        label: channelLabel(row.channel),
        inMinor: 0,
        outMinor: 0,
      };
      const amount = row._sum.amountMinor ?? 0;
      if (row.direction === "IN") existing.inMinor += amount;
      else existing.outMinor += amount;
      channelMap.set(row.channel, existing);
    }
    // Shop-derived inflows have no recorded channel; show them honestly so totals reconcile.
    if (shopSalesCashMinor + shopPaymentsMinor > 0) {
      channelMap.set("SHOP", {
        channel: "SHOP",
        label: "Shop (untracked channel)",
        inMinor: shopSalesCashMinor + shopPaymentsMinor,
        outMinor: 0,
      });
    }
    const channelSplit = Array.from(channelMap.values()).sort(
      (a, b) => b.inMinor + b.outMinor - (a.inMinor + a.outMinor),
    );

    res.json({
      period,
      start: start?.toISOString() ?? null,
      inflowTotalMinor,
      outflowTotalMinor,
      netMinor: inflowTotalMinor - outflowTotalMinor,
      shopSalesCashMinor,
      shopPaymentsMinor,
      manualInMinor: cashIn,
      manualOutMinor: cashOut,
      inflowSources,
      outflowCategories,
      channelSplit,
      entries,
    });
  }),
);

financeRouter.post(
  "/finance/entries",
  requireRole(...NOT_VIEW),
  asyncHandler(async (req, res) => {
    const scoped = scopedFor(req as AuthedRequest);
    const auth = (req as AuthedRequest).auth;
    const { idempotencyKey, ...input } = entrySchema.parse(req.body);

    const entry = await runIdempotent(scoped, auth.tenantId, idempotencyKey, "POST", "/api/finance/entries", async (tx) => {
      return tx.cashEntry.create({
        data: {
          tenantId: auth.tenantId,
          direction: input.direction,
          category: input.category,
          channel: input.channel,
          amountMinor: input.amountMinor,
          note: input.note,
          occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
        },
        select: entrySelect,
      });
    });

    res.status(201).json({ entry });
  }),
);

financeRouter.get(
  "/finance/categories",
  asyncHandler(async (_req, res) => {
    res.json({
      in: IN_CATEGORIES.map((key) => ({ key, label: categoryLabel(key) })),
      out: OUT_CATEGORIES.map((key) => ({ key, label: categoryLabel(key) })),
      channels: (["CASH", "TRANSFER", "POS"] as const).map((key) => ({ key, label: channelLabel(key) })),
    });
  }),
);

function categoryLabel(key: string): string {
  const labels: Record<string, string> = {
    SALES_EXTRA: "Other sales",
    DEBT_PAYMENT: "Debt payment (other)",
    CAPITAL: "Capital added",
    OTHER_INCOME: "Other money in",
    RESTOCK: "Restock / goods",
    RENT: "Rent",
    TRANSPORT: "Transport",
    UTILITIES: "Utilities",
    SALARY: "Salary / wages",
    PERSONAL: "Personal",
    OTHER_EXPENSE: "Other expense",
  };
  return labels[key] ?? key;
}

function channelLabel(key: string): string {
  const labels: Record<string, string> = {
    CASH: "Cash",
    TRANSFER: "Transfer",
    POS: "POS",
    SHOP: "Shop (untracked channel)",
  };
  return labels[key] ?? key;
}