"use client";

import { getAuthHeaders } from "@/lib/licensing/client-auth";
import type { Account, AccountType, AccountStatus, BankCard, Transaction, TransactionEditResult } from "@/lib/banking/types";
import type { TransactionEdits } from "@/lib/banking/transaction-edit";
import type { DemoChatAction } from "@/lib/banking/demo-support-types";

const BANKING_SESSION_KEY = "nexova_banking_session";

export function demoSupportRequest<T>(query = "", action?: DemoChatAction): Promise<T> {
  return api<T>(`/api/banking/demo-support${query}`, { cache: "no-store", signal: AbortSignal.timeout(15000), ...(action ? { method: "POST", body: JSON.stringify(action) } : {}) });
}

export function getBankingSessionToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(BANKING_SESSION_KEY);
}

export function setBankingSessionToken(token: string): void {
  window.localStorage.setItem(BANKING_SESSION_KEY, token);
}

export function clearBankingSessionToken(): void {
  window.localStorage.removeItem(BANKING_SESSION_KEY);
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = await getAuthHeaders();
  const sessionToken = getBankingSessionToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...headers,
      ...(sessionToken ? { "x-banking-session": sessionToken } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data as T;
}

export function getAuthStatus(): Promise<{ hasAccount: boolean; sessionValid: boolean }> {
  return api("/api/banking/auth/status");
}

export async function registerBankingAccount(input: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}): Promise<{ existing: boolean }> {
  const { token, existing = false } = await api<{ token: string; existing?: boolean }>("/api/banking/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
  setBankingSessionToken(token);
  return { existing };
}

export async function loginBankingAccount(input: { email: string; password: string }): Promise<void> {
  const { token } = await api<{ token: string }>("/api/banking/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
  setBankingSessionToken(token);
}

export type RedactedCard = Omit<BankCard, "cardNumber" | "cvv" | "pin">;

export function getAccount(): Promise<{
  account: Account;
  accounts: Account[];
  card: RedactedCard;
  transactions: Transaction[];
  hasPin: boolean;
  profile: { email: string | null; firstName: string | null; lastName: string | null; photoURL?: string };
  novaBankSynced: boolean;
  syncWarning: string | null;
}> {
  return api("/api/banking/account");
}

export function createBankingAccount(name: string): Promise<{ account: Account }> {
  return api("/api/banking/accounts", { method: "POST", body: JSON.stringify({ name }) });
}

export function updateOwnProfile(input: {
  firstName: string;
  lastName: string;
}): Promise<{ firstName: string; lastName: string }> {
  return api("/api/banking/profile", { method: "PATCH", body: JSON.stringify(input) });
}

export async function updateBankingPhoto(file: File | null): Promise<{ photoURL: string; novaBankSynced: boolean; syncWarning: string | null }> {
  const headers = await getAuthHeaders();
  const token = getBankingSessionToken();
  const form = new FormData();
  if (file) form.set("file", file);
  const response = await fetch("/api/banking/profile/photo", {
    method: file ? "POST" : "DELETE",
    headers: { ...headers, ...(token ? { "x-banking-session": token } : {}) },
    ...(file ? { body: form } : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "Your picture could not be saved. Please try again.");
  return result;
}

export function setPin(pin: string, currentPin?: string): Promise<{ ok: true }> {
  return api("/api/banking/pin", { method: "POST", body: JSON.stringify({ pin, currentPin }) });
}

export function setAccountStatus(status: Extract<AccountStatus, "active" | "frozen">): Promise<import("./types").AccountStatusResult> {
  return api("/api/banking/account/status", { method: "PATCH", body: JSON.stringify({ status }) });
}

export function adjustOwnBalance(input: {
  accountId?: string;
  accountType?: AccountType;
  direction: "credit" | "debit";
  amount: number;
  description: string;
}): Promise<{
  balance: number;
  transaction: Transaction;
  novaBankSynced: boolean;
  syncWarning: string | null;
}> {
  return api("/api/banking/account/adjust-balance", { method: "POST", body: JSON.stringify(input) });
}

export function editOwnTransaction(
  txId: string,
  updates: TransactionEdits,
): Promise<TransactionEditResult> {
  return api(`/api/banking/transactions/${txId}`, { method: "PATCH", body: JSON.stringify(updates) });
}

export function deleteOwnTransaction(txId: string): Promise<import("./types").TransactionDeleteResult> {
  return api(`/api/banking/transactions/${encodeURIComponent(txId)}`, { method: "DELETE" });
}

export function transfer(input: {
  kind: "internal" | "bank" | "international";
  amount: number;
  pin: string;
  recipientName: string;
  recipientAccount: string;
  recipientBank?: string;
  note?: string;
}): Promise<{ reference: string; status: string; fee: number }> {
  return api("/api/banking/transfer", { method: "POST", body: JSON.stringify(input) });
}

export function revealCard(pin: string): Promise<{ cardNumber: string; cvv: string; pin: string }> {
  return api("/api/banking/cards/reveal", { method: "POST", body: JSON.stringify({ pin }) });
}

export function freezeCard(): Promise<{ status: string }> {
  return api("/api/banking/cards/freeze", { method: "POST" });
}

export function replaceCard(): Promise<{ ok: true }> {
  return api("/api/banking/cards/replace", { method: "POST" });
}

export function getNovabankSsoUrl(): Promise<{ redirectUrl: string }> {
  return api("/api/banking/sso/novabank");
}

export interface BankingLoginDetails {
  email: string;
  passwordSaved: boolean;
  configured: boolean;
  hasPin: boolean;
}
export function getBankingLoginDetails(profileId: string): Promise<BankingLoginDetails> {
  return api("/api/banking/credentials", { cache: "no-store", headers: { "x-banking-profile": profileId } });
}
export function revealBankingPassword(profileId: string, pin: string): Promise<{ email: string; password: string }> {
  return api("/api/banking/credentials", { method: "POST", cache: "no-store", headers: { "x-banking-profile": profileId }, body: JSON.stringify({ pin }) });
}
