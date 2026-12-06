// Screenshot every screen for every role. Usage: node shots.cjs <outDir>
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, Timestamp } = require('firebase/firestore');
const PROJECT = 'dispatchpro-appcentrik', APP = 'http://127.0.0.1:5173/';
const OUT = path.resolve(process.argv[2] || 'shots'); fs.mkdirSync(OUT, { recursive: true });
async function signUp(email) {
  const r = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123', returnSecureToken: true }) });
  return (await r.json()).localId;
}
(async () => {
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8080 } });
  const people = { admin: ['admin@acme.test', 'admin', 'Asha Mehta'], office: ['office@acme.test', 'office', 'Om Patil'],
    manager: ['mgr@acme.test', 'manager', 'Manoj Kale'], floor: ['floor@acme.test', 'floor', 'Farhan Shaikh'], superadmin: ['super@appcentrik.test', 'superadmin', 'AppCentrik'] };
  const uids = {}; for (const [k, [e]] of Object.entries(people)) uids[k] = await signUp(e);
  const now = Date.now(), ts = ms => Timestamp.fromMillis(ms), H = 3600e3;
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'tenants/acme'), { name: 'Moksh Laminates', city: 'Nashik', active: true, godownCreateOrders: true, deviceLimits: { admin: 50, office: 50, manager: 50, floor: 50 } });
    await setDoc(doc(db, 'tenants/beta'), { name: 'Shree Plywood', city: 'Pune', active: true });
    for (const [k, [email, role, name]] of Object.entries(people))
      await setDoc(doc(db, 'users', uids[k]), { name, email, role, tenantId: role === 'superadmin' ? '' : 'acme', tenantName: role === 'superadmin' ? '' : 'Moksh Laminates' });
    const custs = [['Sharma Interiors', '9876543210'], ['Kulkarni Furniture', '9123456780'], ['Patel Modular Kitchens', '9988776655'], ['Joshi Decor', '9765432109']];
    for (let i = 0; i < custs.length; i++) await setDoc(doc(db, `tenants/acme/customers/c${i}`), { name: custs[i][0], phone: custs[i][1], createdAt: ts(now - i * H), updatedAt: ts(now - i * H) });
    const lams = ['AHG 142 Walnut', 'MERINO 2210 SF', 'GREENLAM 5501', 'CENTURY 3345 Oak'];
    for (let i = 0; i < lams.length; i++) await setDoc(doc(db, `tenants/acme/laminates/l${i}`), { name: lams[i], createdAt: ts(now - i * H) });
    const tl = (a, by, t) => ({ action: a, by, time: ts(t) });
    const mk = (n, status, c, extra = {}) => setDoc(doc(db, `tenants/acme/orders/o${n}`), {
      orderId: `DP-2627-${String(n).padStart(4, '0')}`, status, orderType: 'regular', customer: { name: custs[c][0], phone: custs[c][1] }, source: 'Call', createdBy: 'Om Patil',
      items: [{ laminate: lams[n % 4], qty: 4 + n }, { laminate: lams[(n + 1) % 4], qty: 2 }], rollsPacked: 0, vehicleNo: '', notes: n % 2 ? ['Deliver before 5 pm'] : [],
      timeline: [tl('Order created', 'Om Patil', now - (n + 1) * H)], createdAt: ts(now - (n + 1) * H), ...extra });
    await mk(1, 'new', 0); await mk(2, 'new', 1);
    await mk(3, 'accepted', 2, { acceptedAt: ts(now - 2 * H) });
    await mk(4, 'prep', 3, { prepAt: ts(now - H) });
    await mk(5, 'ready', 0, { rollsPacked: 3, readyAt: ts(now - H / 2) });
    await mk(6, 'dispatched', 1, { rollsPacked: 2, vehicleNo: 'MH-15-AB-1234', dispatchedAt: ts(now - H / 4) });
    await mk(7, 'hold', 2, { heldAt: ts(now - 3 * H), heldBy: 'Om Patil' });
    await mk(8, 'project', 3, { orderType: 'project', source: 'Direct' });
    await mk(9, 'cancelled', 0, { cancelledAt: ts(now - 5 * H), cancelReason: 'Customer cancelled', cancelNotes: 'Ordered elsewhere' });
    await setDoc(doc(db, 'tenants/acme/notes/n1'), { text: 'AHG 142 — only 3 sheets left, reorder Monday', priority: 'urgent', createdByName: 'Asha Mehta', createdByUid: uids.admin, createdAt: ts(now - 2 * H) });
    await setDoc(doc(db, 'tenants/acme/notes/n2'), { text: 'Tempo driver on leave Saturday', priority: 'normal', createdByName: 'Om Patil', createdByUid: uids.office, createdAt: ts(now - 4 * H) });
    await setDoc(doc(db, 'errorLogs/e1'), { kind: 'order-write', msg: 'Failed to get document because the client is offline.', uid: uids.manager, name: 'Manoj Kale', tenantId: 'acme', role: 'manager', version: 'v1.3.36', ua: 'Android', at: ts(now - H) });
  });
  const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
  const fbjs = fs.readFileSync(path.join(__dirname, 'fb.js'));
  const errors = [];
  async function newPage(dark) {
    const ctx = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', viewport: { width: 390, height: 844 }, colorScheme: dark ? 'dark' : 'light' });
    await ctx.route('**/firebasejs/10.12.0/*', r => r.request().url().endsWith('/firebase-app.js')
      ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fbjs })
      : r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: "export * from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';" }));
    await ctx.route(/^http:\/\/127\.0\.0\.1:5173\/(index\.html)?(\?.*)?$/, async r => { const res = await r.fetch(); let body = await res.text();
      body = body.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:9099 http://127.0.0.1:8080 ws://127.0.0.1:8080"); r.fulfill({ response: res, body }); });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await ctx.route(/^https:\/\/asia-south1-dispatchpro-appcentrik\.cloudfunctions\.net\//, async r =>
      r.fulfill({ response: await r.fetch({ url: r.request().url().replace(/^https:\/\/[^/]+/, 'http://127.0.0.1:5001/dispatchpro-appcentrik/asia-south1') }) }));
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    p.on('dialog', d => d.dismiss());
    return p;
  }
  const shot = (p, name) => p.screenshot({ path: path.join(OUT, name + '.png'), fullPage: true });
  const login = await newPage(); await login.goto(APP); await login.waitForSelector('#loginBtn'); await login.waitForTimeout(400); await shot(login, '00-login');
  for (const role of ['admin', 'office', 'manager', 'floor', 'superadmin']) {
    const p = await newPage();
    await p.goto(APP); await p.fill('#loginEmail', people[role][0]); await p.fill('#loginPass', 'secret123'); await p.click('#loginBtn');
    await p.waitForSelector('#tab-0', { timeout: 20000 }); await p.waitForTimeout(1500);
    for (let i = 0; i < 8; i++) {
      if (!(await p.locator('#tab-' + i).count())) break; if (!(await p.locator('#tab-' + i).isVisible())) { await p.evaluate(n => document.getElementById('tab-' + n).click(), i); } else
      await p.click('#tab-' + i);
      await p.waitForTimeout(700);
      if (role === 'office' || role === 'admin') await p.evaluate(() => { try { doFilter('all'); } catch (e) {} });
      await p.waitForTimeout(300);
      const label = (await p.textContent('#tab-' + i)).replace(/[^A-Za-z]+/g, '').slice(0, 12);
      await shot(p, `${role}-${i}-${label}`);
      await p.evaluate(() => { try { closeForm(); } catch (e) {} try { closeDetail(); } catch (e) {} });
    }
    if (role === 'office') {
      await p.click('#tab-0'); await p.waitForTimeout(400);
      await p.evaluate(() => { try { doFilter('all'); } catch (e) {} });
      const card = p.locator('.order-card').first();
      if (await card.count()) { await card.click(); await p.waitForTimeout(600); await shot(p, 'office-detail'); await p.evaluate(() => { try { closeDetail(); } catch (e) {} }); }
      if (await p.locator('#fabBtn.visible').count()) { await p.click('#fabBtn'); await p.waitForTimeout(600); await shot(p, 'office-neworder');
        // What fits on one phone screen once a customer is picked (viewport only, not full page)
        await p.fill('#nof-search', 'Sharma'); await p.click('#nof-results >> text=Sharma Interiors', { timeout: 5000 }).catch(() => {});
        // Small phone / large text size: the sheet fills the screen, as on most staff phones
        await p.setViewportSize({ width: 400, height: 680 }); await p.evaluate(() => document.querySelector('#formModal .modal-sheet').scrollTop = 0);
        await p.waitForTimeout(400); await p.screenshot({ path: path.join(OUT, 'office-neworder-picked.png') });
        // Filled in, on Hold, at a typical phone height
        await p.setViewportSize({ width: 400, height: 860 });
        await p.fill('#item-lam-0', 'AHG 142 Walnut').catch(() => {}); await p.fill('#item-qty-0', '12').catch(() => {});
        for (const [k, lam, q] of [[1, 'MERINO 2210 SF', 10], [3, 'GREENLAM 5501', 8], [4, 'CENTURY 3345 Oak', 16]]) {
          if (k === 3) await p.click('text=+ New Site').catch(() => {}); else await p.click('text=+ Add laminate').catch(() => {});
          if (k === 4) await p.click('text=+ Add laminate').catch(() => {});
          await p.fill('#item-lam-' + k, lam).catch(() => {}); await p.fill('#item-qty-' + k, String(q)).catch(() => {});
        }
        await p.evaluate(() => { document.activeElement?.blur(); selectOrderHold(true); });
        await p.waitForTimeout(400); await p.screenshot({ path: path.join(OUT, 'office-neworder-hold.png') }); }
    }
    await p.context().close();
  }
  const dark = await newPage(true);
  await dark.goto(APP); await dark.fill('#loginEmail', people.manager[0]); await dark.fill('#loginPass', 'secret123'); await dark.click('#loginBtn');
  await dark.waitForSelector('#tab-0', { timeout: 20000 }); await dark.waitForTimeout(1500); await shot(dark, 'zz-manager-dark');
  console.log('saved to', OUT, '| page errors:', errors.length ? errors : 'none');
  await browser.close(); await env.cleanup();
})().catch(e => { console.error(e); process.exit(2); });
