import { Linking, Share } from "react-native";

import { formatMoney } from "./money";

/**
 * Formats a Nigerian/local phone number for wa.me links.
 * Converts leading "0" (e.g. 08012345678) to "2348012345678" and strips "+".
 */
function formatWhatsAppPhone(phone?: string | null): string {
  if (!phone) return "";
  const digits = phone.replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0") && digits.length === 11) {
    return `234${digits.slice(1)}`;
  }
  return digits;
}

/**
 * Opens WhatsApp with a pre-filled message (direct to customer if phone is
 * available, or contact picker otherwise), falling back to the OS share sheet.
 */
export async function shareWhatsApp({
  phone,
  message,
}: {
  phone?: string | null;
  message: string;
}): Promise<void> {
  const target = formatWhatsAppPhone(phone);
  const url = target
    ? `https://wa.me/${target}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;

  try {
    const supported = await Linking.canOpenURL(url);
    if (supported) {
      await Linking.openURL(url);
      return;
    }
  } catch {
    // Fall through to system share sheet.
  }

  await Share.share({ message });
}

export function buildDebtReminderMessage({
  shopName,
  customerName,
  debtMinor,
}: {
  shopName?: string | null;
  customerName: string;
  debtMinor: number;
}): string {
  const shop = shopName?.trim() || "Oloja";
  return [
    `Hello ${customerName},`,
    `Friendly reminder from *${shop}*: your current balance is *${formatMoney(debtMinor)}*.`,
    `Thank you for your patronage!`,
  ].join("\n\n");
}

export function buildPaymentReceiptMessage({
  shopName,
  customerName,
  paidMinor,
  remainingMinor,
}: {
  shopName?: string | null;
  customerName: string;
  paidMinor: number;
  remainingMinor: number;
}): string {
  const shop = shopName?.trim() || "Oloja";
  const status =
    remainingMinor <= 0
      ? "Balance cleared — all paid up!"
      : `Remaining balance: *${formatMoney(remainingMinor)}*`;

  return [
    `*${shop}* — Payment Receipt`,
    `Customer: ${customerName}`,
    `Paid: *${formatMoney(paidMinor)}*`,
    status,
    `Thank you!`,
  ].join("\n");
}

export function buildSaleReceiptMessage({
  shopName,
  items,
  totalMinor,
  onCredit,
  customerName,
}: {
  shopName?: string | null;
  items: { name: string; quantity: number; lineTotalMinor: number }[];
  totalMinor: number;
  onCredit: boolean;
  customerName?: string | null;
}): string {
  const shop = shopName?.trim() || "Oloja";
  const lines = items.map(
    (item) => `• ${item.name} × ${item.quantity} — ${formatMoney(item.lineTotalMinor)}`,
  );

  return [
    `*${shop}* — Receipt`,
    customerName ? `Customer: ${customerName}` : null,
    ...lines,
    `Total: *${formatMoney(totalMinor)}* (${onCredit ? "On credit" : "Paid"})`,
    `Thank you for shopping with us!`,
  ]
    .filter(Boolean)
    .join("\n");
}
