"use client";
import type { Account, AccountType } from "@/lib/banking/types";
import { formatCurrency, maskAccountNumber } from "@/lib/banking/format";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function fundsAccountTarget(value: string) {
  return value.startsWith("type:") ? { accountType: value.slice(5) as AccountType } : { accountId: value };
}
export function FundsAccountSelect({ accounts, value, onChange, disabled }: { accounts: Account[]; value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const selected = accounts.find(account => account.id === value);
  const missing = ([['savings', 'Savings Account'], ['fixed_deposit', 'Fixed Account']] as const).filter(([type]) => !accounts.some(account => account.type === type));
  return <div className="min-w-0 space-y-2">
    <Label htmlFor="funds-account">Account balance</Label>
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id="funds-account" className="w-full min-w-0"><SelectValue placeholder="Choose an account" /></SelectTrigger>
      <SelectContent>
        {accounts.map(account => <SelectItem key={account.id} value={account.id} disabled={account.status !== 'active'}>{account.name} · {formatCurrency(account.balance, account.currency)}{account.status !== 'active' ? ` (${account.status})` : ''}</SelectItem>)}
        {missing.map(([type, name]) => <SelectItem key={type} value={`type:${type}`}>{name} · {formatCurrency(0, 'USD')}</SelectItem>)}
      </SelectContent>
    </Select>
    <p className="text-muted-foreground text-xs">{selected ? `${maskAccountNumber(selected.accountNumber)} · Available: ${formatCurrency(selected.balance, selected.currency)}` : 'This account starts at $0.00 and will be created when funds are added.'}</p>
  </div>;
}
