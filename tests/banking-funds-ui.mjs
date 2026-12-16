import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fundsFixture } from './helpers/banking-funds-fixture.mjs';
const base = process.env.EAZYTOOL_TEST_URL ?? 'http://127.0.0.1:3112';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const output = path.resolve('../output/banking-funds'); await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
 for (const width of [390, 1440]) {
  const h = fundsFixture({ durable: true }), errors = [], writes = [];
  const context = await browser.newContext({ viewport: { width, height: 1000 } });
  await context.addInitScript(() => {
    if (window !== window.top) return;
    const user = { id: 'profile-a', uid: 'profile-a', email: 'demo@example.test', name: 'Demo Member', role: 'customer', createdAt: '2026-12-01T00:00:00Z' };
    localStorage.setItem('nexova_users', JSON.stringify([user])); sessionStorage.setItem('nexova_demo_session', user.uid); localStorage.setItem('nexova_banking_session', 'fictional-session');
    for (const id of ['banking', 'banking-settings']) localStorage.setItem('eazytool_pointing_auto_v1:' + id, 'shown');
    for (const key of ['eazytool_telegram_channel_dismissed_until', 'eazytool_subscription_invite_dismissed_until']) localStorage.setItem(key, String(Date.now() + 86400000));
    localStorage.setItem('eazytool_analytics_consent_v1', 'rejected'); localStorage.setItem('eazytool_marketing_consent_v1', 'rejected');
  });
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname === '/api/banking/account/adjust-balance' && req.method() === 'POST') {
      assert.equal(req.headers()['x-banking-session'], 'fictional-session');
      const response = await h.route.POST(new Request(req.url(), { method: 'POST', body: req.postData() }));
      return route.fulfill({ status: response.status, contentType: 'application/json', body: await response.text() });
    }
    if (req.method() !== 'GET') { writes.push(url.pathname); return route.fulfill({ status: 503, json: {} }); }
    if (url.pathname === '/api/subscriptions/status') return route.fulfill({ json: { isSubscribed: true, isAdmin: false, planName: 'All Access', expiresAt: '2099-01-01', includedTools: ['*'] } });
    if (url.pathname === '/api/subscriptions/access') return route.fulfill({ json: { allowed: true } });
    if (url.pathname === '/api/banking/auth/status') return route.fulfill({ json: { hasAccount: true, sessionValid: true } });
    if (url.pathname === '/api/banking/account') return route.fulfill({ json: {
      account: h.records.get('bankingAccounts/current-a'), accounts: [...h.records].filter(([key, value]) => key.startsWith('bankingAccounts/') && value.userId === 'profile-a').map(([, value]) => value),
      transactions: [...h.records].filter(([key]) => key.startsWith('bankingTransactions/')).map(([, value]) => value), card: {}, hasPin: false, novaBankSynced: h.state.synced, profile: { firstName: 'Demo', lastName: 'Member', email: 'demo@example.test', photoURL: '' },
    } });
    return route.fulfill({ json: {} });
  });
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(base + '/platform/banking-platform/settings');
    const section = page.getByRole('region', { name: 'Demo funds', exact: true });
    const choose = async name => { await page.getByRole('combobox', { name: 'Account balance', exact: true }).click(); await page.getByRole('option', { name: new RegExp(name) }).click(); };
    await choose('Savings Account');
    await section.getByLabel('Amount', { exact: true }).fill('50'); await section.getByLabel('Reason', { exact: true }).fill('Fictional savings test');
    await section.getByRole('button', { name: 'Add demo funds', exact: true }).click();
    await section.getByText(/Available: \$50.00/).waitFor();
    const savings = [...h.records.values()].find(record => record.type === 'savings'); assert.equal(savings.balance, 50); assert.equal(h.records.get('bankingAccounts/current-a').balance, 100);
    await section.getByRole('combobox', { name: 'Direction', exact: true }).click(); await page.getByRole('option', { name: 'Remove funds', exact: true }).click();
    await section.getByLabel('Amount', { exact: true }).fill('10'); await section.getByLabel('Reason', { exact: true }).fill('Fictional withdrawal');
    await section.getByRole('button', { name: 'Remove demo funds', exact: true }).click(); await section.getByText(/Available: \$40.00/).waitFor();
    await choose('Fixed Account');
    await section.getByRole('combobox', { name: 'Direction', exact: true }).click(); await page.getByRole('option', { name: 'Add funds', exact: true }).click();
    await section.getByLabel('Amount', { exact: true }).fill('25'); await section.getByLabel('Reason', { exact: true }).fill('Fictional fixed funds');
    h.state.synced = false;
    await section.getByRole('button', { name: 'Add demo funds', exact: true }).click(); await page.getByText('Synchronization pending.', { exact: true }).waitFor();
    await section.getByText(/Available: \$25.00/).waitFor();
    await page.reload(); await choose('Fixed Account'); await section.getByText(/Available: \$25.00/).waitFor();
    assert.equal(h.records.get('bankingAccounts/' + savings.id).balance, 40); assert.equal(h.records.get('bankingAccounts/current-a').balance, 100);
    assert.equal([...h.records.keys()].filter(key => key.startsWith('bankingTransactions/')).length, 3);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await section.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(output, `funds-${width}.png`) });
    assert.deepEqual(errors, []); assert.deepEqual(writes, []);
    console.log(`PASS ${width}px: savings add/remove, separate fixed balance, saved account selection, reload, pending sync warning and no real writes.`);
  } finally { await context.close(); }
 }
} finally { await browser.close(); }
