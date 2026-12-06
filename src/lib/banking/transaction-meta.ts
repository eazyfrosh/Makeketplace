import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Landmark,
  type LucideIcon,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";

import type { TransactionStatus, TransactionType } from "@/lib/banking/types";

export const transactionIcons: Record<TransactionType, LucideIcon> = {
  transfer_internal: ArrowLeftRight,
  transfer_bank: Landmark,
  transfer_international: Landmark,
  deposit: ArrowDownLeft,
  withdrawal: ArrowUpRight,
  card_payment: Wallet,
  admin_adjustment: ShieldCheck,
  demo_adjustment: Sparkles,
  bill_payment: Wallet,
  loan_disbursement: ArrowDownLeft,
  loan_repayment: ArrowUpRight,
  investment: Landmark,
  interest: ArrowDownLeft,
  currency_conversion: ArrowLeftRight,
};

export const transactionLabels: Record<TransactionType, string> = {
  transfer_internal: "Internal transfer",
  transfer_bank: "Bank transfer",
  transfer_international: "International transfer",
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  card_payment: "Card payment",
  admin_adjustment: "Admin adjustment",
  demo_adjustment: "Demo adjustment",
  bill_payment: "Bill payment",
  loan_disbursement: "Loan disbursement",
  loan_repayment: "Loan repayment",
  investment: "Investment",
  interest: "Interest",
  currency_conversion: "Currency conversion",
};

export const statusColors: Record<
  TransactionStatus,
  "warning" | "success" | "destructive" | "secondary"
> = {
  pending: "warning",
  completed: "success",
  failed: "destructive",
  cancelled: "secondary",
  scheduled: "warning",
  reversed: "secondary",
};
