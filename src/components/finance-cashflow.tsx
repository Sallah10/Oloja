import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AmountText } from "@/components/ui/amount-text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { Text } from "@/components/ui/text";
import { formatMoney, toMinorUnits } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { CashChannel, CashDirection, FinanceSummary } from "@/lib/types";

const IN_CATEGORIES = [
  { key: "SALES_EXTRA", label: "Other sales" },
  { key: "DEBT_PAYMENT", label: "Debt payment" },
  { key: "CAPITAL", label: "Capital added" },
  { key: "OTHER_INCOME", label: "Other in" },
] as const;

const OUT_CATEGORIES = [
  { key: "RESTOCK", label: "Restock" },
  { key: "RENT", label: "Rent" },
  { key: "TRANSPORT", label: "Transport" },
  { key: "UTILITIES", label: "Utilities" },
  { key: "SALARY", label: "Salary" },
  { key: "PERSONAL", label: "Personal" },
  { key: "OTHER_EXPENSE", label: "Other out" },
] as const;

const CHANNELS: { key: CashChannel; label: string }[] = [
  { key: "CASH", label: "Cash" },
  { key: "TRANSFER", label: "Transfer" },
  { key: "POS", label: "POS" },
];

export type FinanceEntryInput = {
  direction: CashDirection;
  category: string;
  channel: CashChannel;
  amountMinor: number;
  note?: string;
};

export function FinanceCard({
  summary,
  canLog,
  onLog,
}: {
  summary: FinanceSummary | null;
  canLog: boolean;
  onLog: () => void;
}) {
  return (
    <Card className="p-4">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2.5">
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent-tint">
            <Ionicons name="swap-vertical" size={18} color="#1F5D3C" />
          </View>
          <View>
            <Text weight="semibold" className="text-base text-ink">
              Money in & out
            </Text>
            <Text className="text-xs text-ink-faint">This month&apos;s cashflow</Text>
          </View>
        </View>
        {canLog ? (
          <Pressable
            accessibilityRole="button"
            onPress={onLog}
            className="rounded-full border border-line bg-paper px-3 py-2 active:opacity-75">
            <Text weight="semibold" className="text-xs text-accent-deep">
              Log money
            </Text>
          </Pressable>
        ) : null}
      </View>

      {summary ? (
        <View className="mt-4">
          <View className="flex-row gap-3">
            <FlowStat label="Money in" amount={summary.inflowTotalMinor} tone="accent" />
            <FlowStat label="Money out" amount={summary.outflowTotalMinor} tone="danger" />
          </View>
          <View className="mt-3 flex-row items-center justify-between border-t border-line pt-3">
            <Text className="text-xs text-ink-faint">Net this period</Text>
            <Text
              weight="bold"
              className="text-base tabular-nums"
              style={{ color: summary.netMinor >= 0 ? "#1F5D3C" : "#AC4431" }}>
              {summary.netMinor < 0 ? "-" : ""}
              {formatMoney(Math.abs(summary.netMinor))}
            </Text>
          </View>
        </View>
      ) : (
        <Text className="mt-3 text-sm leading-5 text-ink-soft">
          Track what comes in and what goes out, alongside your shop sales.
        </Text>
      )}
    </Card>
  );
}

function FlowStat({ label, amount, tone }: { label: string; amount: number; tone: "accent" | "danger" }) {
  return (
    <View className="flex-1 rounded-2xl bg-paper px-3 py-3">
      <Text className="text-xs text-ink-faint">{label}</Text>
      <AmountText amount={amount} size="base" tone={tone === "danger" ? "debt" : "default"} className="mt-1" />
    </View>
  );
}

export function LogMoneySheet({
  open,
  onClose,
  onSubmit,
  saving,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: FinanceEntryInput) => void;
  saving: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [direction, setDirection] = useState<CashDirection>("OUT");
  const [category, setCategory] = useState<string>("RESTOCK");
  const [channel, setChannel] = useState<CashChannel>("CASH");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const categories = direction === "IN" ? IN_CATEGORIES : OUT_CATEGORIES;

  function switchDirection(next: CashDirection) {
    setDirection(next);
    setCategory(next === "IN" ? "SALES_EXTRA" : "RESTOCK");
    setError(null);
  }

  function resetAndClose() {
    setAmount("");
    setNote("");
    setError(null);
    onClose();
  }

  function submit() {
    const amountMinor = toMinorUnits(amount);
    if (amountMinor === null || amountMinor <= 0) {
      setError("Enter a valid amount");
      return;
    }
    setError(null);
    onSubmit({ direction, category, channel, amountMinor, note: note.trim() || undefined });
  }

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={resetAndClose}>
      <View className="flex-1 justify-end bg-ink/35">
        <Pressable className="flex-1" onPress={resetAndClose} />
        <View
          className="rounded-t-[28px] border border-line bg-paper px-5 pt-4"
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}>
          <View className="mb-4 items-center">
            <View className="h-1 w-10 rounded-full bg-line" />
          </View>
          <View className="flex-row items-center justify-between">
            <View>
              <Text weight="semibold" className="text-lg text-ink">
                Log money
              </Text>
              <Text className="mt-0.5 text-xs text-ink-faint">A quick note on cash moving in or out.</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={resetAndClose}
              className="h-9 w-9 items-center justify-center rounded-full bg-paper-card">
              <Ionicons name="close" size={18} color="#7A6E5A" />
            </Pressable>
          </View>

          <ScrollView className="mt-4 max-h-[420px]" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View className="flex-row gap-2">
              <DirectionPill label="Money in" active={direction === "IN"} tone="accent" onPress={() => switchDirection("IN")} />
              <DirectionPill label="Money out" active={direction === "OUT"} tone="danger" onPress={() => switchDirection("OUT")} />
            </View>

            <View className="mt-4">
              <Text weight="medium" className="mb-2 text-sm text-ink-soft">
                What for
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {categories.map((c) => (
                  <Chip key={c.key} label={c.label} selected={category === c.key} onPress={() => setCategory(c.key)} />
                ))}
              </View>
            </View>

            <View className="mt-4">
              <Text weight="medium" className="mb-2 text-sm text-ink-soft">
                How
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {CHANNELS.map((c) => (
                  <Chip key={c.key} label={c.label} selected={channel === c.key} onPress={() => setChannel(c.key)} />
                ))}
              </View>
            </View>

            <View className="mt-4">
              <Field
                label="Amount (N)"
                value={amount}
                onChangeText={(v) => {
                  setAmount(v);
                  setError(null);
                }}
                placeholder="0"
                keyboardType="decimal-pad"
                error={error ?? undefined}
              />
            </View>

            <View className="mt-3">
              <Field
                label="Note (optional)"
                value={note}
                onChangeText={setNote}
                placeholder="Short note"
              />
            </View>
          </ScrollView>

          <View className="mt-4">
            <Button
              title={direction === "IN" ? "Save money in" : "Save money out"}
              onPress={submit}
              busy={saving}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function DirectionPill({
  label,
  active,
  tone,
  onPress,
}: {
  label: string;
  active: boolean;
  tone: "accent" | "danger";
  onPress: () => void;
}) {
  const activeBg = tone === "danger" ? "bg-danger-tint border-danger" : "bg-accent-tint border-accent";
  const activeText = tone === "danger" ? "text-danger" : "text-accent-deep";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={`flex-1 items-center rounded-xl border px-3 py-3 active:opacity-75 ${active ? activeBg : "border-line bg-paper-card"}`}>
      <Text weight="semibold" className={`text-sm ${active ? activeText : "text-ink-soft"}`}>
        {label}
      </Text>
    </Pressable>
  );
}

export function BreakdownList({
  title,
  rows,
  empty,
  tone,
}: {
  title: string;
  rows: { key: string; label: string; amountMinor: number }[];
  empty: string;
  tone: "accent" | "danger";
}) {
  const total = rows.reduce((s, r) => s + r.amountMinor, 0);
  return (
    <Card className="p-4">
      <Text weight="semibold" className="text-base text-ink">
        {title}
      </Text>
      {rows.length === 0 ? (
        <Text className="mt-3 text-sm leading-5 text-ink-soft">{empty}</Text>
      ) : (
        <View className="mt-3 gap-3">
          {rows.map((row) => {
            const pct = total > 0 ? Math.max(6, Math.round((row.amountMinor / total) * 100)) : 0;
            return (
              <View key={row.key}>
                <View className="flex-row items-center justify-between">
                  <Text className="flex-1 pr-3 text-sm text-ink" numberOfLines={1}>
                    {row.label}
                  </Text>
                  <Text weight="semibold" className="text-sm tabular-nums text-ink">
                    {formatMoney(row.amountMinor)}
                  </Text>
                </View>
                <View className="mt-1.5 h-2 overflow-hidden rounded-full bg-paper">
                  <View
                    className={tone === "danger" ? "h-2 rounded-full bg-danger/70" : "h-2 rounded-full bg-accent/70"}
                    style={{ width: `${pct}%` }}
                  />
                </View>
              </View>
            );
          })}
        </View>
      )}
    </Card>
  );
}

export function ChannelSplit({ rows }: { rows: FinanceSummary["channelSplit"] }) {
  const max = Math.max(1, ...rows.map((r) => r.inMinor + r.outMinor));
  return (
    <Card className="p-4">
      <Text weight="semibold" className="text-base text-ink">
        By channel
      </Text>
      {rows.length === 0 ? (
        <Text className="mt-3 text-sm leading-5 text-ink-soft">No money recorded in this period yet.</Text>
      ) : (
        <View className="mt-3 gap-3">
          {rows.map((row) => (
            <View key={row.channel} className="flex-row items-center gap-3">
              <View className="w-20">
                <Text className="text-sm text-ink" numberOfLines={1}>
                  {row.label}
                </Text>
              </View>
              <View className="flex-1 gap-1">
                <View className="h-2 overflow-hidden rounded-full bg-paper">
                  <View className="h-2 rounded-full bg-accent/70" style={{ width: `${Math.max(row.inMinor > 0 ? 6 : 0, (row.inMinor / max) * 100)}%` }} />
                </View>
                <View className="h-2 overflow-hidden rounded-full bg-paper">
                  <View className="h-2 rounded-full bg-danger/60" style={{ width: `${Math.max(row.outMinor > 0 ? 6 : 0, (row.outMinor / max) * 100)}%` }} />
                </View>
              </View>
              <View className="w-24 items-end">
                <Text className="text-[11px] tabular-nums text-ink-soft">in {formatMoney(row.inMinor)}</Text>
                <Text className="text-[11px] tabular-nums text-ink-soft">out {formatMoney(row.outMinor)}</Text>
              </View>
            </View>
          ))}
        </View>
      )}
      <View className="mt-3 flex-row gap-4 border-t border-line pt-3">
        <LegendDot color="#1F5D3C" label="In" />
        <LegendDot color="#AC4431" label="Out" />
      </View>
    </Card>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
      <Text className="text-[11px] text-ink-faint">{label}</Text>
    </View>
  );
}

export function RecentMoneyList({ entries }: { entries: FinanceSummary["entries"] }) {
  return (
    <Card className="p-4">
      <Text weight="semibold" className="text-base text-ink">
        Recent entries
      </Text>
      {entries.length === 0 ? (
        <Text className="mt-3 text-sm leading-5 text-ink-soft">
          Money you log will appear here. Shop sales and debt payments are already counted above.
        </Text>
      ) : (
        <View className="mt-3 gap-3">
          {entries.map((e) => (
            <View key={e.id} className="flex-row items-center gap-3">
              <View className={`h-9 w-9 items-center justify-center rounded-full ${e.direction === "IN" ? "bg-accent-tint" : "bg-danger-tint"}`}>
                <Ionicons
                  name={e.direction === "IN" ? "arrow-down" : "arrow-up"}
                  size={16}
                  color={e.direction === "IN" ? "#1F5D3C" : "#AC4431"}
                />
              </View>
              <View className="flex-1">
                <Text weight="medium" className="text-sm text-ink" numberOfLines={1}>
                  {categoryLabel(e.category)}
                </Text>
                <Text className="text-[11px] text-ink-faint">
                  {formatDateTime(e.occurredAt)} · {channelLabel(e.channel)}
                  {e.note ? ` · ${e.note}` : ""}
                </Text>
              </View>
              <Text
                weight="semibold"
                className="text-sm tabular-nums"
                style={{ color: e.direction === "IN" ? "#1F5D3C" : "#AC4431" }}>
                {e.direction === "IN" ? "+" : "-"}
                {formatMoney(e.amountMinor)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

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
  const labels: Record<string, string> = { CASH: "Cash", TRANSFER: "Transfer", POS: "POS" };
  return labels[key] ?? key;
}