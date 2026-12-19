export type AccountStatus = "active" | "frozen" | "closed";
export type AccountType = "current" | "savings" | "fixed_deposit";

export interface Account {
  id: string;
  userId: string;
  type: AccountType;
  name: string;
  accountNumber: string;
  balance: number;
  currency: string;
  isPrimary: boolean;
  status: AccountStatus;
  statusRevision?: number;
  createdAt: string;
}

export interface AccountStatusResult {
  status: AccountStatus;
  novaBankSynced: boolean;
  syncWarning: string | null;
}

export type TransactionType =
  | "transfer_internal"
  | "transfer_bank"
  | "transfer_international"
  | "deposit"
  | "withdrawal"
  | "card_payment"
  | "bill_payment"
  | "loan_disbursement"
  | "loan_repayment"
  | "investment"
  | "interest"
  | "currency_conversion"
  | "admin_adjustment"
  | "demo_adjustment";

export type TransactionStatus = "pending" | "completed" | "failed" | "cancelled" | "scheduled" | "reversed";
export type TransactionNoteType = "note" | "warning";

export interface Transaction {
  id: string;
  userId: string;
  accountId: string;
  type: TransactionType;
  direction: "credit" | "debit";
  amount: number;
  currency: string;
  status: TransactionStatus;
  reference: string;
  description: string;
  counterparty?: string;
  counterpartyAccount?: string;
  recipientBank?: string;
  fee?: number;
  note?: string;
  noteType?: TransactionNoteType;
  /** Server-assigned provenance for receipts originally created on NovaBank. */
  novaBankTransactionId?: string;
  novaBankUserId?: string;
  novaBankAccountId?: string;
  createdAt: string;
}

export interface TransactionEditResult {
  transaction: Transaction;
  novaBankSynced: boolean;
  syncWarning: string | null;
}

export type CardType = "virtual" | "physical";
export type CardNetwork = "visa" | "mastercard" | "verve";
export type CardStatus = "active" | "frozen" | "blocked";

export interface TransactionDeleteResult {
  deletedTransactionId: string;
  novaBankSynced: boolean;
  syncWarning: string | null;
}

export interface BankCard {
  id: string;
  userId: string;
  accountId: string;
  type: CardType;
  network: CardNetwork;
  cardholderName: string;
  cardNumber: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
  pin: string;
  status: CardStatus;
  dailyLimit: number;
  monthlyLimit: number;
  color: string;
  createdAt: string;
}

/** Server-side only — never returned by any GET route. */
export interface BankingProfile {
  photoURL?: string;
  photoUpdatedAt?: string;
  /** EazyTool owner of this separate banking login. Absent on legacy profiles. */
  ownerUserId?: string;
  userId: string;
  transactionPin: string | null;
  /** The banking-specific sign-in credential — set once at sign-up, distinct from the Nexova account's own login. Absent until the licensee signs up for banking access. */
  email: string | null;
  passwordHash: string | null;
  firstName: string | null;
  lastName: string | null;
  createdAt: string;
  updatedAt: string;
}
