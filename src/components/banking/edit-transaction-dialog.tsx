"use client";

import * as React from "react";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TransactionNote } from "./transaction-note";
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
import type { Transaction, TransactionDeleteResult, TransactionEditResult, TransactionNoteType, TransactionStatus } from "@/lib/banking/types";
import { parseTransactionEdits, transactionDateFields, transactionTimestamp, TRANSACTION_NOTE_MAX_LENGTH, type TransactionEdits } from "@/lib/banking/transaction-edit";

const statuses: TransactionStatus[] = ["pending", "completed", "failed", "cancelled", "scheduled", "reversed"];

export function EditTransactionDialog({
  transaction,
  onSave,
  onSaved,
  onDelete,
  onDeleted,
}: {
  transaction: Transaction;
  /** Performs the actual update (admin route or self-service route) and returns the saved transaction. */
  onSave: (updates: TransactionEdits) => Promise<TransactionEditResult>;
  onSaved: (updated: Transaction) => void;
  onDelete: () => Promise<TransactionDeleteResult>;
  onDeleted: (transactionId: string) => void;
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
  const [note, setNote] = React.useState(transaction.note ?? "");
  const [noteType, setNoteType] = React.useState<TransactionNoteType>(transaction.noteType ?? "note");
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const pending = React.useRef(false);

  function changeOpen(next: boolean) {
    if (pending.current) return;
    if (next) {
      setConfirmDelete(false);
      setDescription(transaction.description);
      setCounterparty(transaction.counterparty ?? "");
      setReference(transaction.reference);
      setStatus(transaction.status);
      setAmount(String(transaction.amount));
      setDirection(transaction.direction);
      setFee(String(transaction.fee ?? 0));
      setNote(transaction.note ?? "");
      setNoteType(transaction.noteType ?? "note");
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
      const edits = parseTransactionEdits({ description, counterparty, reference, status, amount: Number(amount), direction, fee: Number(fee), note, noteType, ...(createdAt ? { createdAt } : {}) });
      pending.current = true; setSaving(true);
      const result = await onSave(edits);
      onSaved(result.transaction);
      if (result.novaBankSynced) toast.success("Transaction updated on EazyTool and NovaBank.");
      else toast.warning(result.syncWarning || "Saved in EazyTool. Reopen the Banking Platform to retry NovaBank synchronization.");
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update transaction.");
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (pending.current) return;
    pending.current = true; setSaving(true); setDeleting(true);
    try {
      const result = await onDelete();
      setOpen(false);
      if (result.novaBankSynced) toast.success("Transaction deleted from EazyTool and NovaBank. Balance unchanged.");
      else toast.warning(result.syncWarning || "Deleted in EazyTool. NovaBank synchronization is pending.");
      onDeleted(result.deletedTransactionId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete this transaction.");
    } finally { pending.current = false; setSaving(false); setDeleting(false); }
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
          <DialogTitle>{confirmDelete ? "Delete transaction?" : "Edit transaction receipt"}</DialogTitle>
          <DialogDescription>{confirmDelete ? "Remove this receipt from EazyTool and NovaBank history. The account balance stays unchanged. This cannot be undone." : "Update the transaction details, date, time and fee."}</DialogDescription>
        </DialogHeader>
        {confirmDelete ? <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <p className="break-words font-medium">{transaction.description}</p>
          <p className="mt-1 break-all text-muted-foreground">Reference: {transaction.reference}</p>
          <p className="mt-2">{transaction.currency} {transaction.amount.toFixed(2)}</p>
        </div> : <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3">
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
          <div className="space-y-3 rounded-2xl border border-border/60 bg-muted/20 p-4">
            <div>
              <Label htmlFor="edit-tx-note-type">Message type</Label>
              <Select value={noteType} onValueChange={(value) => setNoteType(value as TransactionNoteType)} disabled={saving}>
                <SelectTrigger id="edit-tx-note-type" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="note">Note</SelectItem><SelectItem value="warning">Warning</SelectItem></SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-tx-note">{noteType === "warning" ? "Warning message" : "Note"} (optional)</Label>
              <Textarea id="edit-tx-note" rows={4} maxLength={TRANSACTION_NOTE_MAX_LENGTH} value={note} onChange={(event) => setNote(event.target.value)} disabled={saving} placeholder={noteType === "warning" ? "Write a warning for this transaction…" : "Add a helpful note for this transaction…"} aria-describedby="edit-tx-note-help edit-tx-note-count" />
              <div className="mt-2 flex items-start justify-between gap-3 text-xs text-muted-foreground">
                <p id="edit-tx-note-help">Shown on this transaction’s EazyTool receipt. Leave blank to remove it.</p>
                <span id="edit-tx-note-count" className="shrink-0">{note.length}/{TRANSACTION_NOTE_MAX_LENGTH}</span>
              </div>
            </div>
            {note.trim() && <div className="space-y-2"><p className="text-xs font-medium text-muted-foreground">Receipt preview</p><TransactionNote note={note} noteType={noteType} /></div>}
          </div>
        </fieldset>}
        <DialogFooter className="gap-2 sm:justify-between">
          {confirmDelete ? <>
            <Button variant="outline" onClick={() => setConfirmDelete(false)} disabled={saving}>Keep transaction</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={saving}><Trash2 className="size-4" />{deleting ? "Deleting…" : "Confirm deletion"}</Button>
          </> : <>
          <Button variant="outline" className="text-destructive" onClick={() => setConfirmDelete(true)} disabled={saving}><Trash2 className="size-4" />Delete transaction</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
          </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
