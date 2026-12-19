"use client";

import * as React from "react";
import Link from "next/link";
import { CreditCard, KeyRound, Loader2, Plus, ReceiptText, Snowflake, Sparkles, Sun, User } from "lucide-react";
import { toast } from "sonner";

import { useBankingAccount } from "@/lib/banking/use-account";
import { adjustOwnBalance, createBankingAccount, setAccountStatus, setPin, updateOwnProfile, updateBankingPhoto } from "@/lib/banking/client";
import { ProfilePhotoUpload } from "@/components/banking/profile-photo-upload";
import { FundsAccountSelect, fundsAccountTarget } from "@/components/banking/funds-account-select";
import { maskAccountNumber } from "@/lib/banking/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

export default function BankingSettingsPage() {
  const { data, loading, error, reload } = useBankingAccount();
  const [togglingAccount, setTogglingAccount] = React.useState(false);
  const [newAccountName, setNewAccountName] = React.useState("");
  const [creatingAccount, setCreatingAccount] = React.useState(false);

  const [profileInitialized, setProfileInitialized] = React.useState(false);
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [savingProfile, setSavingProfile] = React.useState(false);

  React.useEffect(() => {
    if (data?.profile && !profileInitialized) {
      setFirstName(data.profile.firstName ?? "");
      setLastName(data.profile.lastName ?? "");
      setProfileInitialized(true);
    }
  }, [data, profileInitialized]);

  const [currentPin, setCurrentPin] = React.useState("");
  const [newPin, setNewPin] = React.useState("");
  const [confirmPin, setConfirmPin] = React.useState("");
  const [savingPin, setSavingPin] = React.useState(false);

  const [demoDirection, setDemoDirection] = React.useState<"credit" | "debit">("credit");
  const [demoAccount, setDemoAccount] = React.useState("");
  const selectedAccount = demoAccount || data?.account.id || "";
  const [demoAmount, setDemoAmount] = React.useState("");
  const [demoReason, setDemoReason] = React.useState("");
  const [applyingDemoFunds, setApplyingDemoFunds] = React.useState(false);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) {
      toast.error("Enter your first and last name.");
      return;
    }
    setSavingProfile(true);
    try {
      await updateOwnProfile({ firstName: firstName.trim(), lastName: lastName.trim() });
      toast.success("Profile updated.");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function toggleAccount() {
    if (!data) return;
    const next = data.account.status === "frozen" ? "active" : "frozen";
    setTogglingAccount(true);
    try {
      const result = await setAccountStatus(next);
      if (result.novaBankSynced) toast.success(next === "frozen" ? "Account frozen on EazyTool and NovaBank." : "Account unfrozen on EazyTool and NovaBank.");
      else toast.warning(result.syncWarning || "Status saved in EazyTool. NovaBank synchronization is pending.");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update account.");
    } finally {
      setTogglingAccount(false);
    }
  }

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    const name = newAccountName.trim();
    if (name.length < 2 || name.length > 40) {
      toast.error("Account name must be between 2 and 40 characters.");
      return;
    }
    setCreatingAccount(true);
    try {
      await createBankingAccount(name);
      toast.success(`${name} created with a $0.00 balance.`);
      setNewAccountName("");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create account.");
    } finally {
      setCreatingAccount(false);
    }
  }

  async function handleChangePin(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}$/.test(newPin)) {
      toast.error("New PIN must be 4 digits.");
      return;
    }
    if (newPin !== confirmPin) {
      toast.error("New PINs don't match.");
      return;
    }
    if (data?.hasPin && !/^\d{4}$/.test(currentPin)) {
      toast.error("Enter your current PIN.");
      return;
    }
    setSavingPin(true);
    try {
      await setPin(newPin, data?.hasPin ? currentPin : undefined);
      toast.success("PIN updated.");
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update PIN.");
    } finally {
      setSavingPin(false);
    }
  }

  async function handleAddDemoFunds() {
    const amount = Number(demoAmount);
    if (!Number.isFinite(amount) || !(amount > 0) || !demoReason.trim() || !selectedAccount) {
      toast.error("Enter a positive amount and a reason.");
      return;
    }
    setApplyingDemoFunds(true);
    try {
      const result = await adjustOwnBalance({
        ...fundsAccountTarget(selectedAccount),
        direction: demoDirection,
        amount,
        description: demoReason.trim(),
      });
      setDemoAccount(result.transaction.accountId);
      if (result.novaBankSynced) {
        toast.success("Demo funds applied and synchronized with NovaBank.");
      } else {
        toast.warning(result.syncWarning ?? "Demo funds were saved, but NovaBank could not be updated yet.");
      }
      setDemoAmount("");
      setDemoReason("");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to apply demo funds.");
    } finally {
      setApplyingDemoFunds(false);
    }
  }

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <p className="text-muted-foreground">{error}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-semibold tracking-tight">Account settings</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        Manage your own account&apos;s security — this only affects your account, never anyone else&apos;s.
      </p>

      {loading ? (
        <Skeleton className="mt-8 h-40" />
      ) : (
        data && (
          <>
            {data.syncWarning && <div role="alert" className="mt-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm"><p>{data.syncWarning}</p><Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => void reload()}>Retry synchronization</Button></div>}
            <Card className="mt-8">
              <CardHeader>
                <CardTitle className="text-base">Profile</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="mb-5">
                  <ProfilePhotoUpload photoURL={data.profile.photoURL} name={`${data.profile.firstName ?? ""} ${data.profile.lastName ?? ""}`.trim()} onSave={async file => {
                    const result = await updateBankingPhoto(file);
                    if (result.novaBankSynced) toast.success(file ? "Picture updated on EazyTool and NovaBank." : "Profile picture removed.");
                    else toast.warning(result.syncWarning ?? "Picture saved. NovaBank synchronization is pending.");
                    await reload();
                  }} />
                </div>
                <form onSubmit={handleSaveProfile} className="flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="settings-first-name">First name</Label>
                      <Input id="settings-first-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                    </div>
                    <div>
                      <Label htmlFor="settings-last-name">Last name</Label>
                      <Input id="settings-last-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
                    </div>
                  </div>
                  <div>
                    <Label>Email</Label>
                    <Input value={data.profile.email ?? ""} disabled className="opacity-60" />
                    <p className="text-muted-foreground mt-1 text-xs">
                      Your banking sign-in email can&apos;t be changed here.
                    </p>
                  </div>
                  <Button type="submit" disabled={savingProfile} className="mt-1 w-fit">
                    <User className="size-3.5" />
                    {savingProfile ? "Saving…" : "Save profile"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="text-base">Your accounts</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {data.accounts.map((account) => (
                    <div key={account.id} className="border-border/60 flex items-center justify-between gap-3 rounded-xl border p-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {account.name} {account.isPrimary && <span className="text-muted-foreground font-normal">(primary)</span>}
                        </p>
                        <p className="text-muted-foreground mt-0.5 text-xs">
                          {maskAccountNumber(account.accountNumber)} · {account.status}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold">
                        {account.currency} {account.balance.toFixed(2)}
                      </p>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleCreateAccount} className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <Input
                    value={newAccountName}
                    onChange={(e) => setNewAccountName(e.target.value)}
                    placeholder="e.g. Savings Account"
                    maxLength={40}
                    aria-label="New account name"
                  />
                  <Button type="submit" disabled={creatingAccount} className="shrink-0">
                    <Plus className="size-3.5" />
                    {creatingAccount ? "Creating…" : "Add account to this profile"}
                  </Button>
                </form>
                <p className="text-muted-foreground mt-2 text-xs">These accounts share this banking profile&apos;s login and start at $0.00. For a separate name, email and password, choose “Create banking profile” above.</p>
              </CardContent>
            </Card>

            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="text-base">Account status</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <Badge variant={data.account.status === "active" ? "default" : "outline"} className="capitalize">
                  {data.account.status}
                </Badge>
                <p className="text-muted-foreground flex-1 text-sm">
                  Freezing blocks all transfers immediately — use this if you think your account may be
                  compromised. You can unfreeze it yourself at any time.
                </p>
                {data.account.status !== "closed" && (
                  <Button variant="outline" size="sm" disabled={togglingAccount} onClick={toggleAccount}>
                    {togglingAccount ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : data.account.status === "frozen" ? (
                      <Sun className="size-3.5" />
                    ) : (
                      <Snowflake className="size-3.5" />
                    )}
                    {data.account.status === "frozen" ? "Unfreeze account" : "Freeze account"}
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card className="mt-6">
              <CardHeader>
                <CardTitle className="text-base">Transaction PIN</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleChangePin} className="flex flex-col gap-3">
                  {data.hasPin && (
                    <div>
                      <Label htmlFor="settings-current-pin">Current PIN</Label>
                      <Input
                        id="settings-current-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={currentPin}
                        onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ""))}
                        placeholder="••••"
                        className="max-w-32 text-center text-lg tracking-[0.4em]"
                      />
                    </div>
                  )}
                  <div>
                    <Label htmlFor="settings-new-pin">{data.hasPin ? "New PIN" : "Set a PIN"}</Label>
                    <Input
                      id="settings-new-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                      placeholder="••••"
                      className="max-w-32 text-center text-lg tracking-[0.4em]"
                    />
                  </div>
                  <div>
                    <Label htmlFor="settings-confirm-pin">Confirm {data.hasPin ? "new" : ""} PIN</Label>
                    <Input
                      id="settings-confirm-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
                      placeholder="••••"
                      className="max-w-32 text-center text-lg tracking-[0.4em]"
                    />
                  </div>
                  <Button type="submit" disabled={savingPin} className="mt-1 w-fit">
                    <KeyRound className="size-3.5" />
                    {savingPin ? "Saving…" : data.hasPin ? "Change PIN" : "Set PIN"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="mt-6" role="region" aria-label="Demo funds">
              <CardHeader>
                <CardTitle className="text-base">Demo funds</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-muted-foreground text-sm">
                  Choose your Current, Savings or Fixed Account balance, then add or remove demo funds.
                  These are simulated balances for exploring transfers and transactions.
                </p>
                <div className="mt-4"><FundsAccountSelect accounts={data.accounts.length ? data.accounts : [data.account]} value={selectedAccount} onChange={setDemoAccount} disabled={applyingDemoFunds} /></div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <Label htmlFor="funds-direction">Direction</Label>
                    <Select value={demoDirection} onValueChange={(v) => setDemoDirection(v as "credit" | "debit")} disabled={applyingDemoFunds}>
                      <SelectTrigger id="funds-direction" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="credit">Add funds</SelectItem>
                        <SelectItem value="debit">Remove funds</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-0">
                    <Label htmlFor="funds-amount">Amount</Label>
                    <Input
                      id="funds-amount"
                      disabled={applyingDemoFunds}
                      type="number"
                      min="0"
                      step="0.01"
                      value={demoAmount}
                      onChange={(e) => setDemoAmount(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="min-w-0 sm:col-span-2">
                    <Label htmlFor="funds-reason">Reason</Label>
                    <Input
                      id="funds-reason"
                      disabled={applyingDemoFunds}
                      maxLength={2000}
                      value={demoReason}
                      onChange={(e) => setDemoReason(e.target.value)}
                      placeholder="e.g. Testing the transfer flow"
                    />
                  </div>
                  <Button disabled={applyingDemoFunds || !selectedAccount} onClick={handleAddDemoFunds} className="sm:col-span-2">
                    <Sparkles className="size-3.5" />
                    {applyingDemoFunds ? "Applying…" : demoDirection === "credit" ? "Add demo funds" : "Remove demo funds"}
                  </Button>
                </div>
              </CardContent>
            </Card>

            <div className="mt-6 rounded-xl border bg-muted/30 p-4">
              <p className="text-sm font-medium">Manage cards and transaction receipts</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Freeze or unblock a card from Cards. Open Transactions to edit receipt details, date, time or fee,
                and add an optional note or warning.
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Button asChild variant="outline" className="w-full sm:w-auto">
                  <Link href="/platform/banking-platform/cards">
                    <CreditCard className="size-4" />
                    Open Cards page
                  </Link>
                </Button>
                <Button asChild variant="outline" className="w-full sm:w-auto">
                  <Link href="/platform/banking-platform/transactions">
                    <ReceiptText className="size-4" />
                    Open Transactions page
                  </Link>
                </Button>
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
