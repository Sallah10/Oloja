import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { useFeedback } from "@/components/feedback";
import { BreakdownList, ChannelSplit, LogMoneySheet, RecentMoneyList, type FinanceEntryInput } from "@/components/finance-cashflow";
import { AmountText } from "@/components/ui/amount-text";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SectionHeader } from "@/components/ui/section-header";
import { Text as T } from "@/components/ui/text";
import { useAuth } from "@/context/auth-context";
import { api } from "@/lib/api";
import {
  biggestDebtor,
  PERIOD_OPTIONS,
  periodStory,
  slowMovers,
  stockCounts,
  topDebtors,
  totalOwed,
  type MonthStory,
  type PeriodKey,
} from "@/lib/insights";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/cn";
import { CustomerSummary, FinanceSummary, ProductSummary, TransactionSummary } from "@/lib/types";

/**
 * The fifth tab: the month as one clear story. What sold, what made a real
 * margin, what's parked on the shelf, and who still owes you. Read-only, built
 * entirely from the same insights the other tabs tell.
 */
export default function ReportScreen() {
  const router = useRouter();
  const { tenant, canTransact } = useAuth();
  const feedback = useFeedback();
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState<PeriodKey>("month");
  const [logOpen, setLogOpen] = useState(false);

  const productsQuery = useQuery({
    queryKey: ["products"],
    queryFn: () => api<{ products: ProductSummary[] }>("/api/products"),
  });
  const customersQuery = useQuery({
    queryKey: ["customers"],
    queryFn: () => api<{ customers: CustomerSummary[] }>("/api/customers"),
  });
  const transactionsQuery = useQuery({
    queryKey: ["transactions"],
    queryFn: () => api<{ transactions: TransactionSummary[] }>("/api/transactions"),
  });
  const financeQuery = useQuery({
    queryKey: ["finance-summary", period],
    queryFn: () => api<FinanceSummary>(`/api/finance/summary?period=${period}`),
  });

  const logMoney = useMutation({
    mutationFn: (input: FinanceEntryInput) => api("/api/finance/entries", { method: "POST", body: input }),
    onSuccess: (_data, input) => {
      setLogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["finance-summary"] });
      feedback.show(input.direction === "IN" ? "Money in saved" : "Money out saved");
    },
    onError: (error) => {
      feedback.show(error instanceof Error ? error.message : "Couldn't save this entry", "error");
    },
  });

  const products = useMemo(() => productsQuery.data?.products ?? [], [productsQuery.data]);
  const customers = useMemo(() => customersQuery.data?.customers ?? [], [customersQuery.data]);
  const transactions = useMemo(
    () => transactionsQuery.data?.transactions ?? [],
    [transactionsQuery.data],
  );

  const story = useMemo(
    () => periodStory(transactions, products, period),
    [transactions, products, period],
  );
  const showChart = story.days.length <= 92;
  const stock = useMemo(() => stockCounts(products), [products]);
  const owed = useMemo(() => totalOwed(customers), [customers]);
  const owedCount = customers.filter((c) => c.debtMinor > 0).length;
  const movers = useMemo(() => slowMovers(transactions, products), [transactions, products]);
  const debtors = useMemo(() => topDebtors(customers), [customers]);
  const topDebtor = biggestDebtor(customers);
  const finance = financeQuery.data ?? null;

  const idle = !productsQuery.isLoading && products.length === 0 && transactions.length === 0;

  return (
    <Screen scroll>
      <ScreenHeader
        eyebrow={`Report · ${tenant?.name ?? ""}`}
        title="Your performance"
        subtitle={`The ledger's view of ${story.label} - what sold, what's left, and who still owes.`}
      />

      <View className="mt-4 flex-row gap-2">
        {PERIOD_OPTIONS.map((opt) => (
          <PeriodChip
            key={opt.key}
            label={opt.label}
            active={period === opt.key}
            onPress={() => setPeriod(opt.key)}
          />
        ))}
      </View>

      <View className="mt-5">
        <View className="rounded-3xl border border-accent-deep bg-accent-deep px-5 py-5 shadow-soft">
          <View className="flex-row items-center justify-between">
            <T weight="semibold" className="text-[13px] uppercase tracking-[1.6px] text-white/60">
              {story.label}
            </T>
            <View className="rounded-full bg-white/15 px-2.5 py-1">
              <T weight="semibold" className="text-xs text-white">
                {story.sales.count} sale{story.sales.count === 1 ? "" : "s"}
              </T>
            </View>
          </View>
          <AmountText amount={story.sales.amountMinor} tone="hero" size="2xl" className="mt-3" />
          <T className="mt-1 text-sm text-white/70">
            {story.sales.count === 0
              ? `Nothing recorded yet in ${story.label}`
              : `${story.sales.count} sale${story.sales.count === 1 ? "" : "s"} · average ${formatMoney(Math.round(story.sales.amountMinor / story.sales.count))}`}
          </T>

          {story.sales.amountMinor > 0 ? (
            <View className="mt-4 border-t border-white/15 pt-3">
              <View className="h-2 flex-row overflow-hidden rounded-full bg-white/10">
                <View className="bg-white/75" style={{ width: `${(100 * story.creditMinor) / story.sales.amountMinor}%` }} />
                <View className="flex-1 bg-white/25" />
              </View>
              <View className="mt-2 flex-row justify-between">
                <T className="text-xs text-white/60">
                  Cash {formatMoney(story.sales.amountMinor - story.creditMinor)}
                </T>
                <T className="text-xs text-white/60">On credit {formatMoney(story.creditMinor)}</T>
              </View>
              {story.paymentsMinor > 0 ? (
                <T className="mt-2 text-xs text-white/50">
                  Debts settled · {formatMoney(story.paymentsMinor)}
                </T>
              ) : null}
              {period !== "all" && (story.sales.amountMinor > 0 || story.previousMinor > 0) ? (
                <T className="mt-2 text-xs text-white/50">
                  vs the {story.windowDays} days before · {formatMoney(story.previousMinor)}
                </T>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      {showChart ? (
        <DayBars days={story.days} bestDayLabel={story.bestDay?.label ?? null} />
      ) : (
        <Card className="mt-4 px-4 py-3">
          <T className="text-sm leading-5 text-ink-soft">
            Daily bars stay off for this long a stretch - the totals above carry the story.
          </T>
        </Card>
      )}

      <View className="mt-4 flex-row gap-3">
        <View className="flex-1">
          <Card flat className="px-4 py-3.5">
            <T className="text-xs text-ink-faint">Profit so far</T>
            <AmountText amount={story.profitKnownMinor} size="lg" className="mt-1" />
            <T className="mt-1 text-xs leading-4 text-ink-soft">
              {story.unknownCostSaleCount > 0
                ? `${story.unknownCostSaleCount} sale${story.unknownCostSaleCount === 1 ? "" : "s"} without a cost not counted`
                : story.sales.count === 0
                  ? "Record sales and this fills in"
                  : "on items with a cost recorded"}
            </T>
          </Card>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.navigate("/customers")}
          className="flex-1 active:opacity-80">
          <Card flat className="px-4 py-3.5">
            <T className="text-xs text-ink-faint">Still owed</T>
            <AmountText amount={owed} size="lg" className="mt-1" />
            <T className="mt-1 text-xs leading-4 text-ink-soft">
              {owed === 0 ? "everyone is paid up" : `${owedCount} customer${owedCount === 1 ? "" : "s"} owe you`}
            </T>
          </Card>
        </Pressable>
      </View>

      <View className="mt-6">
        <View className="mb-2.5 flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <SectionHeader title="Money movement" />
            <T className="mt-1 text-xs text-ink-faint">Cash in, cash out, and where it went.</T>
          </View>
          {canTransact ? <Button title="Log money" onPress={() => setLogOpen(true)} size="sm" block={false} /> : null}
        </View>
        <Card className="p-4">
          <View className="flex-row gap-3">
            <FlowBlock label="Money in" amount={finance?.inflowTotalMinor ?? 0} tone="accent" />
            <FlowBlock label="Money out" amount={finance?.outflowTotalMinor ?? 0} tone="danger" />
          </View>
          <View className="mt-4 rounded-2xl bg-paper px-4 py-3">
            <View className="flex-row items-center justify-between">
              <T className="text-sm text-ink-soft">Net cashflow</T>
              <T
                weight="bold"
                className="text-lg tabular-nums"
                style={{ color: (finance?.netMinor ?? 0) >= 0 ? "#1F5D3C" : "#AC4431" }}>
                {(finance?.netMinor ?? 0) < 0 ? "-" : ""}
                {formatMoney(Math.abs(finance?.netMinor ?? 0))}
              </T>
            </View>
            <T className="mt-1 text-xs leading-4 text-ink-faint">
              Includes cash shop sales and debt payments, plus money you log here. Credit sales are not cash until paid.
            </T>
          </View>
        </Card>
      </View>

      <View className="mt-4 gap-3">
        <BreakdownList
          title="Where money came from"
          rows={finance?.inflowSources ?? []}
          empty="No money in recorded for this period yet."
          tone="accent"
        />
        <BreakdownList
          title="Where money went"
          rows={finance?.outflowCategories ?? []}
          empty="No money out logged for this period yet."
          tone="danger"
        />
        <ChannelSplit rows={finance?.channelSplit ?? []} />
        <RecentMoneyList entries={finance?.entries ?? []} />
      </View>

      <View className="mt-3 flex-row gap-3">
        <Card flat className="flex-1 flex-row items-center gap-2.5 px-4 py-3">
          <View className="h-9 w-9 items-center justify-center rounded-full bg-accent-tint">
            <Ionicons name="trending-up" size={16} color="#1F5D3C" />
          </View>
          <View className="flex-1">
            <T className="text-[13px] uppercase tracking-wide text-ink-faint">Best day</T>
            <T weight="semibold" className="text-sm leading-5 text-ink" numberOfLines={1}>
              {story.bestDay
                ? `${story.bestDay.label} · ${formatMoney(story.bestDay.amountMinor)}`
                : "No sales yet"}
            </T>
          </View>
        </Card>
        <Card flat className="flex-1 flex-row items-center gap-2.5 px-4 py-3">
          <View className="h-9 w-9 items-center justify-center rounded-full bg-gold-tint">
            <Ionicons name="moon-outline" size={16} color="#B98A2F" />
          </View>
          <View className="flex-1">
            <T className="text-[13px] uppercase tracking-wide text-ink-faint">Quiet days</T>
            <T weight="semibold" className="text-sm leading-5 text-ink" numberOfLines={1}>
              {story.quietDays} so far
            </T>
          </View>
        </Card>
      </View>

      {idle ? (
        <Card className="mt-6 p-4">
          <T className="text-sm leading-5 text-ink-soft">
            This report starts empty the same way the ledger does. Add a few products and record a
            first sale, and next month it tells the whole story on its own.
          </T>
        </Card>
      ) : (
        <>
          <View className="mt-6">
            <SectionHeader title="Shelf health" className="mb-2.5" />
            <Pressable accessibilityRole="button" onPress={() => router.navigate("/inventory")} className="active:opacity-80">
              <Card className="px-4 py-4">
                <View className="flex-row justify-between gap-3">
                  <ShelfStat label="On hand" value={String(stock.onHand)} tone="accent" />
                  <ShelfStat label="Running low" value={String(stock.low)} tone="gold" />
                  <ShelfStat label="Out of stock" value={String(stock.out)} tone="danger" />
                </View>
                {stock.low + stock.out > 0 ? (
                  <T className="mt-3 border-t border-line pt-3 text-xs leading-4 text-ink-soft">
                    The low ones below their alert level are on the Stock tab, ready to restock.
                  </T>
                ) : null}
              </Card>
            </Pressable>
          </View>

          <View className="mt-6">
            <SectionHeader title="Money parked on the shelf" className="mb-2.5" />
            {movers.length === 0 ? (
              <Card className="flex-row items-center gap-3 px-4 py-3.5">
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent-tint">
                  <Ionicons name="checkmark" size={18} color="#1F5D3C" />
                </View>
                <T className="flex-1 text-sm leading-5 text-ink-soft">
                  Everything you stock has sold in the last two weeks.
                </T>
              </Card>
            ) : (
              <View className="gap-2">
                {movers.map((m, index) => (
                  <Card key={m.name} className="flex-row items-center gap-3 px-4 py-3">
                    <View
                      className={
                        index === 0
                          ? "h-9 w-9 items-center justify-center rounded-xl bg-gold-tint"
                          : "h-9 w-9 items-center justify-center rounded-xl bg-paper"
                      }>
                      <Ionicons
                        name={index === 0 ? "leaf-outline" : "bed-outline"}
                        size={17}
                        color={index === 0 ? "#B98A2F" : "#B3A78D"}
                      />
                    </View>
                    <View className="min-w-0 flex-1">
                      <T weight="semibold" className="text-[16px] text-ink" numberOfLines={1}>
                        {m.name}
                      </T>
                      <T className="mt-0.5 text-xs text-ink-soft">
                        {m.lastSaleAt ? `Last sold ${formatDateTime(m.lastSaleAt)}` : "Never sold yet"}
                      </T>
                    </View>
                    <T weight="semibold" className="text-sm tabular-nums text-ink">
                      {m.stockQty} {m.stockQty === 1 ? "unit" : "units"}
                    </T>
                  </Card>
                ))}
              </View>
            )}
          </View>

          <View className="mt-6">
            <SectionHeader title="Who still owes" className="mb-2.5" />
            {topDebtor ? (
              <View className="gap-2.5">
                {debtors.map((c) => (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    onPress={() => router.push(`/customer/${c.id}`)}
                    className="active:opacity-80">
                    <Card className="flex-row items-center gap-3 px-4 py-3">
                      <Avatar name={c.name} />
                      <View className="min-w-0 flex-1">
                        <T weight="semibold" className="text-[16px] text-ink" numberOfLines={1}>
                          {c.name}
                        </T>
                        <T className="mt-0.5 text-xs text-ink-soft">
                          {topDebtor.id === c.id ? "owes the most" : "on the books"}
                        </T>
                      </View>
                      <AmountText amount={c.debtMinor} tone="debt" size="sm" />
                    </Card>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Card className="flex-row items-center gap-3 px-4 py-3.5">
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent-tint">
                  <Ionicons name="shield-checkmark-outline" size={18} color="#1F5D3C" />
                </View>
                <T className="flex-1 text-sm leading-5 text-ink-soft">
                  Nobody owes you money right now - the books are clean.
                </T>
              </Card>
            )}
          </View>
        </>
      )}

      <LogMoneySheet
        open={logOpen}
        onClose={() => setLogOpen(false)}
        onSubmit={(input) => logMoney.mutate(input)}
        saving={logMoney.isPending}
      />
    </Screen>
  );
}

function FlowBlock({ label, amount, tone }: { label: string; amount: number; tone: "accent" | "danger" }) {
  return (
    <View className="flex-1 rounded-2xl bg-paper px-4 py-3.5">
      <T className="text-xs text-ink-faint">{label}</T>
      <AmountText amount={amount} size="lg" tone={tone === "danger" ? "debt" : "default"} className="mt-1" />
    </View>
  );
}

function ShelfStat({ label, value, tone }: { label: string; value: string; tone: "accent" | "gold" | "danger" }) {
  const color =
    tone === "danger" ? "#AC4431" : tone === "gold" ? "#B98A2F" : "#1F5D3C";
  return (
    <View className="flex-1 items-center">
      <T weight="bold" className="text-2xl tabular-nums tracking-tight" style={{ color }}>
        {value}
      </T>
      <T className="mt-0.5 text-center text-[13px] leading-4 text-ink-soft">{label}</T>
    </View>
  );
}

function PeriodChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={cn(
        "rounded-full border px-4 py-2 active:opacity-75",
        active ? "border-accent-deep bg-accent-deep" : "border-line bg-paper-card",
      )}>
      <T weight="medium" className={cn("text-xs", active ? "text-white" : "text-accent-deep")}>
        {label}
      </T>
    </Pressable>
  );
}

/**
 * The month's sales as plain flexbox bars - one per day so far. Zero days stay
 * as a faint stub (they're the quiet days) and the best day stands in gold.
 * No chart library: flexbox rows keep this working on web and native alike.
 */
function DayBars({ days, bestDayLabel }: { days: MonthStory["days"]; bestDayLabel?: string | null }) {
  const max = Math.max(1, ...days.map((d) => d.amountMinor));
  const bestValue = Math.max(0, ...days.map((d) => d.amountMinor));
  const first = days[0]?.label ?? "";
  const last = days[days.length - 1]?.label ?? "";

  return (
    <Card className="mt-4 p-4">
      <View className="flex-row items-center justify-between">
        <T weight="semibold" className="text-base text-ink">
          Sales over the period
        </T>
        <T className="text-xs text-ink-faint">
          {days.length} day{days.length === 1 ? "" : "s"} so far
        </T>
      </View>
      <View className="mt-3 h-[110px] flex-row items-end gap-[2px]">
        {days.map((d) => {
          const pct = d.amountMinor === 0 ? 3 : Math.max(8, Math.round((d.amountMinor / max) * 100));
          return (
            <View key={d.label} className="flex-1 h-full items-center justify-end">
              <View
                className={cn(
                  "w-full rounded-t-[3px]",
                  bestValue > 0 && d.amountMinor === bestValue ? "bg-gold" : "bg-accent",
                  d.amountMinor === 0 && "opacity-25",
                )}
                style={{ height: `${pct}%`, minHeight: 3 }}
              />
            </View>
          );
        })}
      </View>
      <View className="mt-2 flex-row items-center justify-between">
        <T className="text-[11px] text-ink-faint">{first}</T>
        <View className="flex-row items-center gap-2">
          {bestDayLabel ? (
            <View className="flex-row items-center gap-1">
              <View className="h-2 w-2 rounded-full bg-gold" />
              <T className="text-[11px] text-ink-faint">{bestDayLabel}</T>
            </View>
          ) : null}
        </View>
        <T className="text-[11px] text-ink-faint">{last}</T>
      </View>
    </Card>
  );
}