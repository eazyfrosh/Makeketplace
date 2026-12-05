"use client";

import * as React from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Transaction, TransactionStatus } from "@/lib/banking/types";
import { parseTransactionEdits, transactionDateFields, transactionTimestamp, type TransactionEdits } from "@/lib/banking/transaction-edit";

const statuses: TransactionStatus[] = ["pending", "completed", "failed", "cancelled"];

export function EditTransactionDialog({
  transaction,
  onSave,
  onSaved,
}: {
  transaction: Transaction;
  /** Performs the actual update (admin route or self-service route) and returns the saved transaction. */
  onSave: (updates: TransactionEdits) => Promise<Transaction>;
  onSaved: (updated: Transaction) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [description, setDescription] = React.useState(transaction.description);
  const [counterparty, setCounterparty] = React.useState(transaction.counterparty ?? "");
  const [reference, setReference] = React.useState(transaction.reference);
  const [status, setStatus] = React.useState<TransactionStatus>(transaction.status);
  const [amount, setAmount] = React.useState(String(transaction.amount));
  const [direction, setDirection] = React.useState<"credit" | "debit">(transaction.direction);
  const [fee, setFee] = React.useState(String(transaction.fee ?? 0));
  const [date, setDate] = React.useState(() => transactionDateFields(transaction.createdAt).date);
  const [time, setTime] = React.useState(() => transactionDateFields(transaction.createdAt).time);
  const [timezone, setTimezone] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const pending = React.useRef(false);

  function changeOpen(next: boolean) {
    if (pending.current) return;
    if (next) {
      setDescription(transaction.description);
      setCounterparty(transaction.counterparty ?? "");
      setReference(transaction.reference);
      setStatus(transaction.status);
      setAmount(String(transaction.amount));
      setDirection(transaction.direction);
      setFee(String(transaction.fee ?? 0));
      const current = transactionDateFields(transaction.createdAt);
      setDate(current.date); setTime(current.time);
      setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    }
    setOpen(next);
  }

  async function handleSave() {
    if (pending.current) return;
    try {
      if (!amount.trim() || !fee.trim()) { toast.error("Enter an amount and a fee. Use 0 for no fee."); return; }
      const current = transactionDateFields(transaction.createdAt);
      // Leave the original instant (including milliseconds/DST offset) untouched unless edited.
      const createdAt = date === current.date && time === current.time ? undefined : transactionTimestamp(date, time);
      const edits = parseTransactionEdits({ description, counterparty, reference, status, amount: Number(amount), direction, fee: Number(fee), ...(createdAt ? { createdAt } : {}) });
      pending.current = true; setSaving(true);
      const updated = await onSave(edits);
      toast.success("Transaction updated.");
      onSaved(updated);
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update transaction.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">
          <Pencil className="size-3.5" /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit transaction receipt</DialogTitle>
          <DialogDescription>Update the transaction details, date, time and fee.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs">
            Changes to the amount, direction or fee update the demo account balance by the difference.
            Fees are deducted from the balance.
          </p>
          <div>
            <Label htmlFor="edit-tx-description">Description</Label>
            <Input id="edit-tx-description" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="edit-tx-amount">Amount</Label>
              <Input
                id="edit-tx-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="edit-tx-direction">Direction</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as "credit" | "debit")}>
                <SelectTrigger className="w-full" id="edit-tx-direction">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="credit">Credit</SelectItem>
                  <SelectItem value="debit">Debit</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <Label htmlFor="edit-tx-date">Transaction date</Label>
              <Input id="edit-tx-date" type="date" min="0001-01-01" max="9999-12-31" value={date} onChange={(event) => setDate(event.target.value)} disabled={saving} aria-describedby="edit-tx-timezone" />
            </div>
            <div className="min-w-0">
              <Label htmlFor="edit-tx-time">Transaction time</Label>
              <Input id="edit-tx-time" type="time" step="1" value={time} onChange={(event) => setTime(event.target.value)} disabled={saving} aria-describedby="edit-tx-timezone" />
            </div>
          </div>
          <p id="edit-tx-timezone" className="text-xs text-muted-foreground">Date and time use your device’s timezone{timezone ? ` (${timezone})` : ""}.</p>
          <div>
            <Label htmlFor="edit-tx-fee">Fee ({transaction.currency})</Label>
            <Input id="edit-tx-fee" type="number" min="0" step="0.01" inputMode="decimal" value={fee} onChange={(event) => setFee(event.target.value)} disabled={saving} />
            <p className="mt-1 text-xs text-muted-foreground">Enter 0 for no fee.</p>
          </div>
          <div>
            <Label htmlFor="edit-tx-counterparty">Counterparty</Label>
            <Input id="edit-tx-counterparty" value={counterparty} onChange={(e) => setCounterparty(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="edit-tx-reference">Reference</Label>
            <Input id="edit-tx-reference" value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="edit-tx-status">Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as TransactionStatus)}>
              <SelectTrigger className="w-full" id="edit-tx-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statuses.map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
