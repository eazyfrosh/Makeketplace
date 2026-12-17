import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const base = process.env.EAZYTOOL_TEST_URL ?? 'http://127.0.0.1:3112';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const output = path.resolve('../output/banking-transaction-delete');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of [390, 1440]) {
    let attempts = 0, removed = false;
    const errors = [], unexpectedWrites = [];
    const transaction = { id: 'fictional-receipt', userId: 'profile-a', accountId: 'current-a', type: 'transfer_bank', direction: 'debit', amount: 100, fee: 5, currency: 'USD', status: 'completed', reference: 'FICTIONAL-DELETE-TEST', description: 'Fictional demo transfer', createdAt: '2026-12-16T10:00:00.000Z' };
    const account = { id: 'current-a', userId: 'profile-a', type: 'current', name: 'Current Account', balance: 895, currency: 'USD', isPrimary: true, status: 'active' };
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    await context.addInitScript(() => {
      if (window !== window.top) return;
      const user = { id: 'profile-a', uid: 'profile-a', email: 'demo@example.test', name: 'Demo Member', role: 'customer', createdAt: '2026-12-01T00:00:00Z' };
      localStorage.setItem('nexova_users', JSON.stringify([user])); sessionStorage.setItem('nexova_demo_session', user.uid);
      localStorage.setItem('nexova_banking_session', 'fictional-session');
      for (const id of ['banking', 'banking-transactions']) localStorage.setItem('eazytool_pointing_auto_v1:' + id, 'shown');
      for (const key of ['eazytool_telegram_channel_dismissed_until', 'eazytool_subscription_invite_dismissed_until']) localStorage.setItem(key, String(Date.now() + 86400000));
      localStorage.setItem('eazytool_analytics_consent_v1', 'rejected'); localStorage.setItem('eazytool_marketing_consent_v1', 'rejected');
    });
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url());
      if (url.origin !== base) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.pathname === '/api/banking/transactions/fictional-receipt' && req.method() === 'DELETE') {
        assert.equal(req.headers()['x-banking-session'], 'fictional-session'); attempts++;
        await new Promise(resolve => setTimeout(resolve, 700));
        if (attempts === 1) return route.fulfill({ status: 500, json: { error: 'Fictional deletion failed. Please try again.' } });
        removed = true;
        return route.fulfill({ json: { deletedTransactionId: transaction.id, novaBankSynced: false, syncWarning: 'Deleted in EazyTool. NovaBank synchronization is pending.' } });
      }
      if (req.method() !== 'GET') { unexpectedWrites.push(url.pathname); return route.fulfill({ status: 503, json: {} }); }
      if (url.pathname === '/api/subscriptions/status') return route.fulfill({ json: { isSubscribed: true, isAdmin: false, planName: 'All Access', expiresAt: '2099-01-01', includedTools: ['*'] } });
      if (url.pathname === '/api/subscriptions/access') return route.fulfill({ json: { allowed: true } });
      if (url.pathname === '/api/banking/auth/status') return route.fulfill({ json: { hasAccount: true, sessionValid: true } });
      if (url.pathname === '/api/banking/account') return route.fulfill({ json: { account, accounts: [account], transactions: removed ? [] : [transaction], card: {}, hasPin: false, novaBankSynced: !removed, syncWarning: removed ? 'Synchronization pending.' : null, profile: { firstName: 'Demo', lastName: 'Member', email: 'demo@example.test' } } });
      return route.fulfill({ json: {} });
    });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto(base + '/platform/banking-platform/transactions');
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'Delete transaction', exact: true }).click();
      await dialog.getByText(/account balance stays unchanged/).waitFor();
      await dialog.getByRole('button', { name: 'Keep transaction', exact: true }).click();
      assert.equal(attempts, 0);
      await dialog.getByRole('button', { name: 'Delete transaction', exact: true }).click();
      await dialog.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
      assert.equal(await dialog.getByRole('button', { name: 'Deleting…', exact: true }).isDisabled(), true);
      await page.keyboard.press('Escape');
      assert.equal(await dialog.isVisible(), true);
      await page.getByText('Fictional deletion failed. Please try again.', { exact: true }).waitFor();
      assert.equal(removed, false);
      assert.equal(await dialog.isVisible(), true);
      await page.screenshot({ path: path.join(output, `confirm-${width}.png`) });
      const bounds = await dialog.boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
      await dialog.getByRole('button', { name: 'Confirm deletion', exact: true }).click();
      await page.getByText('No transactions found', { exact: true }).waitFor();
      await page.getByText('Deleted in EazyTool. NovaBank synchronization is pending.', { exact: true }).waitFor();
      await page.reload();
      await page.getByText('No transactions found', { exact: true }).waitFor();
      assert.equal(account.balance, 895); assert.equal(attempts, 2);
      assert.deepEqual(errors, []); assert.deepEqual(unexpectedWrites, []);
      console.log(`PASS ${width}px: cancellation, failed deletion, retry, busy lock, unchanged balance, pending sync and removal after reload.`);
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
