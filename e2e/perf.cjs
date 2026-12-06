// Large-data timing: 3,000 customers + 3,000 orders in the last 7 days, admin views.
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, writeBatch, Timestamp } = require('firebase/firestore');
const PROJECT = 'dispatchpro-appcentrik', APP = 'http://127.0.0.1:5173/';
(async () => {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const r = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@big.test', password: 'secret123', returnSecureToken: true }) });
  const uid = (await r.json()).localId;
  const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8080 } });
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    let b = writeBatch(db), n = 0;
    const put = async (ref, data) => { b.set(ref, data); if (++n % 450 === 0) { await b.commit(); b = writeBatch(db); } };
    await put(doc(db, 'tenants/big'), { name: 'Big Co', active: true });
    await put(doc(db, 'users', uid), { name: 'Big Admin', email: 'admin@big.test', role: 'admin', tenantId: 'big', tenantName: 'Big Co' });
    const now = Date.now();
    for (let i = 0; i < 3000; i++) await put(doc(db, `tenants/big/customers/c${i}`), { name: `Customer ${String(i).padStart(4, '0')} Interiors`, phone: String(9000000000 + i), createdAt: Timestamp.fromMillis(now - i * 6e4), updatedAt: Timestamp.fromMillis(now - i * 6e4) });
    for (let i = 0; i < 300; i++) await put(doc(db, `tenants/big/laminates/l${i}`), { name: `LAM ${i}`, createdAt: Timestamp.fromMillis(now - i * 6e4) });
    for (let i = 0; i < 3000; i++) {
      const t = Timestamp.fromMillis(now - (i % 6) * 86400e3 - i * 1000);
      const st = i % 10 === 0 ? 'cancelled' : 'dispatched';
      await put(doc(db, `tenants/big/orders/o${i}`), { orderId: `DP-2627-${String(i).padStart(4, '0')}`, status: st, createdAt: t, dispatchedAt: st === 'dispatched' ? t : null, cancelledAt: st === 'cancelled' ? t : null,
        customer: { name: `Customer ${String(i % 3000).padStart(4, '0')} Interiors`, phone: String(9000000000 + (i % 3000)) }, source: 'Call', createdBy: 'Om', items: [{ laminate: `LAM ${i % 300}`, qty: 1 + (i % 9) }], timeline: [], notes: [] });
    }
    await b.commit();
  });
  const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
  const ctx = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', viewport: { width: 400, height: 860 } });
  const fbjs = fs.readFileSync(path.join(__dirname, 'fb.js'));
  await ctx.route('**/firebasejs/10.12.0/*', r => r.request().url().endsWith('/firebase-app.js')
    ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fbjs })
    : r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: "export * from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';" }));
  await ctx.route(/^http:\/\/127\.0\.0\.1:5173\/(index\.html)?(\?.*)?$/, async r => { const res = await r.fetch(); let body = await res.text();
    body = body.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:9099 http://127.0.0.1:8080 ws://127.0.0.1:8080"); r.fulfill({ response: res, body }); });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/^https:\/\/asia-south1-dispatchpro-appcentrik\.cloudfunctions\.net\//, async r =>
    r.fulfill({ response: await r.fetch({ url: r.request().url().replace(/^https:\/\/[^/]+/, 'http://127.0.0.1:5001/dispatchpro-appcentrik/asia-south1') }) }));
  const page = await ctx.newPage();
  const logs = []; page.on('console', m => logs.push(m.text()));
  await page.goto(APP);
  await page.fill('#loginEmail', 'admin@big.test'); await page.fill('#loginPass', 'secret123');
  let t0 = Date.now(); await page.click('#loginBtn');
  await page.waitForFunction(() => /History: full sync/.test(window.__h || '') || true);
  await page.waitForSelector('#tab-4', { timeout: 30000 });
  for (let i = 0; i < 60 && !logs.some(l => /History:/.test(l)); i++) await page.waitForTimeout(250);
  console.log('login → data loaded:', Date.now() - t0, 'ms |', logs.filter(l => /sync/.test(l)).join(' | '));
  const timeTab = async (sel, label) => { const t = await page.evaluate(async s => { const a = performance.now(); document.querySelector(s).click(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return performance.now() - a; }, sel); console.log(`${label}: ${t.toFixed(0)} ms`); };
  await timeTab('#tab-0', 'Dashboard render');
  await timeTab('#tab-1', 'Orders tab render');
  await timeTab('#tab-2', 'Customers tab render (3000)');
  const k = await page.evaluate(async () => { const a = performance.now(); doCustSearch('0042'); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return performance.now() - a; });
  console.log(`Customer search keystroke: ${k.toFixed(0)} ms`);
  await timeTab('#tab-4', 'Reports render (7 days, ~3000 orders)');
  const rpt = (await page.textContent('#mainContent')).replace(/\s+/g, ' ');
  console.log('Reports summary:', rpt.match(/\d+ ?Total orders/)?.[0]);
  const s = await page.evaluate(async () => { const a = performance.now(); doCustSearch(''); return performance.now() - a; });
  logs.length = 0; await page.reload(); await page.waitForSelector('#tab-4', { timeout: 30000 });
  for (let i = 0; i < 60 && !logs.some(l => /History:/.test(l)); i++) await page.waitForTimeout(250);
  console.log('Reopen:', logs.filter(l => /sync/.test(l)).join(' | '));
  await browser.close(); await env.cleanup();
})().catch(e => { console.error(e); process.exit(2); });
