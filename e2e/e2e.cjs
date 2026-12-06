// End-to-end: real index.html in Chromium, against the Auth, Firestore and Functions emulators with firestore.rules enforced.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, updateDoc, getDocs, collection, Timestamp } = require('firebase/firestore');

const PROJECT = 'dispatchpro-appcentrik';
const APP = 'http://127.0.0.1:5173/';
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); };

async function signUp(email) {
  const r = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret123', returnSecureToken: true }) });
  return (await r.json()).localId;
}

(async () => {
  // reset emulators
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });

  const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8080 } });
  const people = {
    admin: ['admin@acme.test', 'admin', 'acme', 'Asha Admin'],
    office: ['office@acme.test', 'office', 'acme', 'Om Office'],
    office2: ['office2@acme.test', 'office', 'acme', 'Neha Office'],
    mgr: ['mgr@acme.test', 'manager', 'acme', 'Manoj Godown'],
    mgr2: ['mgr2@acme.test', 'manager', 'acme', 'Ravi Godown'],
    floor: ['floor@acme.test', 'floor', 'acme', 'Farhan Floor'],
    dsouza: ['dsouza@acme.test', 'office', 'acme', "Dev D'Souza"],
    beta: ['admin@beta.test', 'admin', 'beta', 'Beta Admin'],
    sup: ['super@appcentrik.test', 'superadmin', '', 'AppCentrik'],
    lim: ['lim@acme.test', 'office', 'acme', 'Lata Limit'],   // device limit tests (own limit 2)
    lim2: ['lim2@acme.test', 'office', 'acme', 'Lalit Limit'], // function-level tests (own limit 1)
  };
  const uids = {};
  for (const [k, [email]] of Object.entries(people)) uids[k] = await signUp(email);
  const twoDaysAgo = Timestamp.fromMillis(Date.now() - 48 * 3600e3);
  const tenDaysAgo = Date.now() - 10 * 86400e3;
  const oldMs = Date.now() - 200 * 86400e3, oldTs = Timestamp.fromMillis(oldMs);
  const istDate = ms => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const XSS_NAME = '<img src=x onerror="window.__xss=1">Evil & Co';
  const noXss = async (page) => page.evaluate(() => window.__xss === undefined && document.querySelectorAll('img[src="x"], svg[onload]').length === 0 ? true : String(window.__xss));
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    // High limits so the many fresh logins in this suite never hit the device limit
    await setDoc(doc(db, 'tenants/acme'), { name: 'Acme Laminates', active: true, deviceLimits: { admin: 50, office: 50, manager: 50, floor: 50 } });
    await setDoc(doc(db, 'tenants/beta'), { name: 'Beta Laminates', active: false });
    for (const [k, [email, role, tenantId, name]] of Object.entries(people))
      await setDoc(doc(db, 'users', uids[k]), { name, email, role, tenantId, tenantName: tenantId === 'acme' ? 'Acme Laminates' : 'Beta Laminates',
        ...(k === 'lim' ? { deviceLimit: 2 } : k === 'lim2' ? { deviceLimit: 1 } : {}) });
    await setDoc(doc(db, 'tenants/acme/customers/c1'), { name: "Sharma's Interiors", phone: '9876543210' });
    await setDoc(doc(db, 'tenants/acme/customers/c2'), { name: 'Plain Co', phone: '9123456780' });
    await setDoc(doc(db, 'tenants/acme/laminates/l1'), { name: "O'BRIEN OAK" });
    const base = { source: 'Call', createdBy: 'Om Office', rollsPacked: 0, vehicleNo: '', notes: [], timeline: [], createdAt: twoDaysAgo };
    await setDoc(doc(db, 'tenants/acme/orders/yProj'), { ...base, orderId: 'DP-2627-0901', status: 'project', orderType: 'project', customer: { name: 'Plain Co', phone: '9123456780' }, items: [{ laminate: 'P1', qty: 4 }] });
    await setDoc(doc(db, 'tenants/acme/orders/yHold'), { ...base, orderId: 'DP-2627-0902', status: 'hold', customer: { name: 'Plain Co', phone: '9123456780' }, items: [{ laminate: 'H1', qty: 2 }] });
    await setDoc(doc(db, 'tenants/acme/orders/dDisp'), { ...base, orderId: 'DP-2627-0903', status: 'dispatched', dispatchedAt: twoDaysAgo,
      customer: { name: "Sharma's Interiors", phone: '9876543210' },
      items: [{ laminate: 'X', qty: 10 }, { type: 'separator', label: 'Site 2' }, { laminate: 'Y', qty: 5 }] });
    // Item 7 — hostile text everywhere it can be typed
    await setDoc(doc(db, 'tenants/acme/customers/c3'), { name: XSS_NAME, phone: '9000000001' });
    await setDoc(doc(db, 'tenants/acme/notes/n1'), { text: '<img src=x onerror="window.__xss=5">note', priority: 'urgent', createdByName: '<b>Asha</b>', createdByUid: uids.admin, createdAt: twoDaysAgo });
    // Item 9 — a closed order far outside the 60-day window (also hostile)
    await setDoc(doc(db, 'tenants/acme/orders/oOld'), { ...base, orderId: 'DP-2526-0500', status: 'dispatched', createdAt: oldTs, dispatchedAt: oldTs,
      customer: { name: XSS_NAME, phone: '9000000001' }, notes: ['<script>window.__xss=2</script><b>bold</b>'],
      items: [{ laminate: '<img src=x onerror="window.__xss=3">', qty: 7 }], vehicleNo: '<svg onload="window.__xss=4">' });
    // Item 8 — 22 dispatched orders from 10 days ago (Done tab must page them)
    for (let i = 0; i < 22; i++)
      await setDoc(doc(db, `tenants/acme/orders/bulk${i}`), { ...base, orderId: `DP-2627-07${String(i).padStart(2,'0')}`, status: 'dispatched',
        createdAt: Timestamp.fromMillis(tenDaysAgo - i * 60e3), dispatchedAt: Timestamp.fromMillis(tenDaysAgo - i * 60e3),
        customer: { name: 'Plain Co', phone: '9123456780' }, items: [{ laminate: 'B', qty: 1 }] });
  });

  const browser = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights'] });
  const fbjs = fs.readFileSync(path.join(__dirname, 'fb.js'));
  const errors = [];
  const logs = {};
  const logHas = (label, re) => (logs[label] || []).some(l => re.test(l));
  async function newPage(label) {
    const ctx = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', viewport: { width: 400, height: 860 } });
    // Firebase from the real gstatic URL (allowed by the app's CSP), redirected to the emulators
    await ctx.route('**/firebasejs/10.12.0/*', r => r.request().url().endsWith('/firebase-app.js')
      ? r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fbjs })
      : r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: "export * from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';" }));
    // Same CSP as production, plus the local emulator ports
    await ctx.route(/^http:\/\/127\.0\.0\.1:5173\/(index\.html)?(\?.*)?$/, async r => {
      const res = await r.fetch(); let body = await res.text();
      body = body.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:9099 http://127.0.0.1:8080 ws://127.0.0.1:8080");
      if (!body.includes("connect-src 'self' http://127.0.0.1:9099 http://127.0.0.1:8080 ws://127.0.0.1:8080 https://asia-south1-dispatchpro-appcentrik.cloudfunctions.net")) throw new Error('functions host missing from CSP');
      if (!body.includes('127.0.0.1:9099')) throw new Error('CSP rewrite failed');
      r.fulfill({ response: res, body });
    });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    // Cloud Functions → the Functions emulator
    await ctx.route(/^https:\/\/asia-south1-dispatchpro-appcentrik\.cloudfunctions\.net\//, async r => {
      const url = r.request().url().replace(/^https:\/\/[^/]+/, `http://127.0.0.1:5001/${PROJECT}/asia-south1`);
      r.fulfill({ response: await r.fetch({ url }) });
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`[${label}] pageerror: ${e.message}`));
    logs[label] = [];
    page.on('console', m => logs[label].push(m.text()));
    page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(`[${label}] console: ${m.text()}`); });
    page.on('dialog', d => d.message().includes('create a new order') ? d.dismiss() : d.accept());
    return page;
  }
  async function login(page, who) {
    await page.goto(APP);
    await page.fill('#loginEmail', people[who][0]);
    await page.fill('#loginPass', 'secret123');
    await page.click('#loginBtn');
  }
  const toast = async (page, re) => {
    try { await page.waitForFunction(r => new RegExp(r).test(document.getElementById('toast').textContent), re.source, { timeout: 15000 }); }
    catch(e) { throw new Error(`No toast matching ${re}; toast shows "${await page.textContent('#toast')}"`); }
    return page.textContent('#toast'); };
  async function fillOrder(page, custSearch, custText, items) {
    await page.click('#fabBtn');
    const hit = page.locator('#nof-results > div', { hasText: custText }).first();
    for (let t = 0; t < 20 && !(await hit.isVisible()); t++) { await page.fill('#nof-search', ''); await page.fill('#nof-search', custSearch); await page.waitForTimeout(300); }
    await hit.click();
    for (let k = 0; k < items.length; k++) {
      const idx = k === 0 ? 0 : 2 * k; // each extra item is added after a "New Site" separator
      if (k > 0) await page.getByText('+ New Site').click();
      await page.fill(`#item-lam-${idx}`, items[k][0]);
      if (items[k][2]) await page.locator(`#lam-sug-${idx} .lam-suggestion`).first().dispatchEvent('mousedown');
      await page.fill(`#item-qty-${idx}`, String(items[k][1]));
    }
  }

  // ── Office: create order for an apostrophe customer + apostrophe laminate (fix 1)
  const office = await newPage('office');
  await login(office, 'office');
  await office.waitForSelector('#fabBtn.visible');
  await fillOrder(office, 'sharma', "Sharma's Interiors", [["o'b", 10, true], ['PLAIN LAM', 5]]);
  check('Fix 1: apostrophe customer can be selected in New Order', (await office.textContent('#nof-selected-label')) === "Sharma's Interiors · 9876543210");
  check("Fix 1: apostrophe laminate suggestion fills the field", (await office.inputValue('#item-lam-0')) === "O'BRIEN OAK");
  await office.click('#submitOrderBtn');
  const t1 = await toast(office, /created|Failed|Could not|wasn't|already/);
  check('Order created under new rules (transaction)', /DP-2627-0001 created/.test(t1), t1);

  // ── Concurrency: two office users submit at the same instant (fix 2)
  const office2 = await newPage('office2');
  await login(office2, 'office2');
  await office2.waitForSelector('#fabBtn.visible');
  await fillOrder(office, 'plain', 'Plain Co', [['RACE A', 1]]);
  await fillOrder(office2, 'plain', 'Plain Co', [['RACE B', 1]]);
  await Promise.all([office.click('#submitOrderBtn'), office2.click('#submitOrderBtn')]);
  const [ta, tb] = await Promise.all([toast(office, /DP-2627-000[23]|Failed|Could not|wasn't|already/), toast(office2, /DP-2627-000[23]|Failed|Could not|wasn't|already/)]);
  let ids = [];
  await env.withSecurityRulesDisabled(async (ctx) => { ids = (await getDocs(collection(ctx.firestore(), 'tenants/acme/orders'))).docs.map(d => d.data().orderId); });
  check('Fix 2: simultaneous orders get different numbers', new Set(ids).size === ids.length && ids.includes('DP-2627-0002') && ids.includes('DP-2627-0003'), `${ta} | ${tb}`);

  // ── Item 7: hostile customer name + note render as text for office
  await office.click('#tab-2');
  await office.waitForFunction(() => document.getElementById('mainContent').textContent.includes('Evil & Co'), null, { timeout: 15000 });
  const custTxt = await office.textContent('#mainContent');
  check('Item 7: hostile customer name shows as plain text (Customers)', custTxt.includes('<img src=x onerror="window.__xss=1">Evil & Co'));
  check('Item 7: no injected element/script ran (Customers)', (await noXss(office)) === true, String(await noXss(office)));
  await office.click('#tab-3');
  await office.waitForFunction(() => document.getElementById('mainContent').textContent.includes('note'), null, { timeout: 15000 });
  const noteTxt = await office.textContent('#mainContent');
  check('Item 7: hostile note + author show as plain text (Notes)', noteTxt.includes('<img src=x onerror="window.__xss=5">note') && noteTxt.includes('<b>Asha</b>'));
  check('Item 7: no injected element/script ran (Notes)', (await noXss(office)) === true);
  await office.click('#tab-0');

  // ── Office: undispatched project order from 2 days ago still listed (fix 4)
  await office.evaluate(() => doFilter('project'));
  check('Fix 4: office sees older undispatched Project order', (await office.textContent('#mainContent')).includes('DP-2627-0901'));

  // ── Reads: reopening the app only syncs changes
  check('Reads: first open does a full customer sync', logHas('office', /customers: full sync/));
  logs.office.length = 0;
  await office.reload();
  await office.waitForSelector('#fabBtn.visible', { timeout: 15000 });
  await office.waitForFunction(() => document.getElementById('mainContent').textContent.includes('DP-2627-0001'), null, { timeout: 15000 });
  await office.waitForTimeout(1500);
  const deltaLine = (logs.office.find(l => /customers: delta sync/.test(l)) || '');
  check('Reads: reopen uses delta sync for customers (≤2 doc reads)', /delta sync, [0-2] doc reads/.test(deltaLine), deltaLine);
  const oLine = logs.office.find(l => /History:/.test(l)) || '';
  check('Reads: office reopen delta-syncs closed orders (≤3 doc reads)', /History: delta sync, [0-3] doc reads/.test(oLine), oLine);
  check('Reads: reopen uses delta sync for laminates', logHas('office', /laminates: delta sync/), (logs.office.find(l => /laminates:/.test(l)) || ''));
  const datePill = (await office.textContent('#tbActions .tb-pill:not(.today)')).trim();
  check('Fix: Orders tab opens on today after reopen (local date, not UTC)', datePill === 'Today', datePill);
  check('Reads: orders still shown after reopen', (await office.textContent('#mainContent')).includes('DP-2627-0001'));

  // ── Admin: orders, reports, users
  const admin = await newPage('admin');
  await login(admin, 'admin');
  await admin.waitForSelector('#tab-1');
  await admin.click('#tab-1');
  await admin.waitForTimeout(800);
  const adminOrders = await admin.textContent('#mainContent');
  check('Fix 4: admin "All" shows older Hold and Project orders', adminOrders.includes('DP-2627-0901') && adminOrders.includes('DP-2627-0902'));
  await admin.click('#tab-4');
  await admin.waitForTimeout(800);
  const rpt = await admin.textContent('#mainContent');
  const sheetsData = await admin.evaluate(() => Chart.getChart(document.getElementById('chartSheets'))?.data.datasets[0].data);
  check('Fix 3: Reports page has no NaN anywhere', !/NaN/.test(rpt));
  check('Fix 3: Sheets chart values are all numbers', Array.isArray(sheetsData) && sheetsData.every(Number.isFinite) && sheetsData.some(v => v > 0), JSON.stringify(sheetsData));
  check("Fix 3: Top 5 by sheets counts Sharma's correctly (10+5 seeded + 15 new = 30)", /Sharma's Interiors\s*30/.test(rpt.replace(/\s+/g, ' ')));
  await admin.click('#tab-3');
  await admin.locator('.user-card', { hasText: "Dev D'Souza" }).getByText('Edit', { exact: true }).click();
  check("Fix 1: Edit user opens with apostrophe name intact", (await admin.inputValue('#edit-user-name')) === "Dev D'Souza");
  await admin.fill('#edit-user-name', "Dev D'Souza Jr");
  await admin.click('#saveEditUserBtn');
  check('Admin rename user allowed by rules', /Name updated/.test(await toast(admin, /Name updated|Failed|Could not|wasn't|already/)));
  await admin.locator('.user-card', { hasText: "Dev D'Souza Jr" }).getByText('Deactivate').click();
  check('Fix 1: Deactivate on apostrophe name works + allowed by rules', /deactivated/.test(await toast(admin, /deactivated|Could not/)));

  // ── Godown pipeline under the rules, incl. Mark Ready on apostrophe customer (fix 1)
  const mgr = await newPage('mgr');
  await login(mgr, 'mgr');
  await mgr.locator('.order-card', { hasText: 'DP-2627-0001' }).getByText('Accept Order').click();
  check('Godown Staff accept allowed by rules', /accepted/.test(await toast(mgr, /accepted|Failed|Could not|wasn't|already/)));
  const floor = await newPage('floor');
  await login(floor, 'floor');
  await floor.locator('.kiosk-card', { hasText: 'DP-2627-0001' }).getByText('Start Packing').click();
  check('Floor start packing allowed by rules', /Packing started/.test(await toast(floor, /Packing started|Failed|Could not|wasn't|already/)));
  await floor.click('#tab-1');
  await floor.locator('.kiosk-card', { hasText: 'DP-2627-0001' }).getByText('Mark Ready for Dispatch').click();
  check("Fix 1: Mark Ready confirm opens for apostrophe customer", (await floor.textContent('#formContent')).includes("Sharma's Interiors"));
  await floor.getByText('Yes, Mark Ready').click();
  check('Floor mark ready allowed by rules', /Marked ready/.test(await toast(floor, /Marked ready|Failed|Could not|wasn't|already/)));
  await mgr.click('#tab-2');
  const card = mgr.locator('.order-card', { hasText: 'DP-2627-0001' });
  await card.locator('input').fill('MH-15-AB-1234');
  await card.getByRole('button', { name: 'Dispatch', exact: true }).click();
  check('Godown Staff dispatch allowed by rules', /Dispatched/.test(await toast(mgr, /Dispatched|Failed|Could not|wasn't|already/)));

  // ── Item 8: Done tab loads only the latest 20, newest first, Load more pages on
  await mgr.click('#tab-3');
  await mgr.waitForFunction(() => document.querySelectorAll('#mainContent .order-card').length >= 20, null, { timeout: 15000 });
  const done1 = await mgr.evaluate(() => ({ n: document.querySelectorAll('#mainContent .order-card').length, txt: document.getElementById('appScreen').textContent,
    first: document.querySelector('#mainContent .order-card .oc-id')?.textContent }));
  check('Item 8: Done tab shows only latest 20 + Load more', done1.n === 20 && /Latest 20/.test(done1.txt) && /Load 20 more/.test(done1.txt), `${done1.n} cards`);
  check('Item 8: Done tab newest dispatch first', done1.first === 'DP-2627-0001', done1.first);
  await mgr.getByText('Load 20 more').click();
  await mgr.waitForFunction(() => /25 completed/.test(document.getElementById('appScreen').textContent), null, { timeout: 15000 });
  const done2 = await mgr.evaluate(() => ({ n: document.querySelectorAll('#mainContent .order-card').length, txt: document.getElementById('appScreen').textContent }));
  check('Item 8: Load more brings the rest (25 dispatched)', done2.n === 25 && /25 completed/.test(done2.txt) && !/Load 20 more/.test(done2.txt), `${done2.n} cards`);
  check('Item 7: hostile name/laminate on Done card shown as text', done2.txt.includes('Evil & Co') && done2.txt.includes('<img src=x onerror="window.__xss=3">') && (await noXss(mgr)) === true);
  await mgr.evaluate(() => openDetail('oOld'));
  const det = await mgr.textContent('#detailContent');
  check('Item 7: order detail shows hostile note/vehicle as text, nothing runs', det.includes('<script>window.__xss=2</script><b>bold</b>') && det.includes('<svg onload="window.__xss=4">') && (await noXss(mgr)) === true);

  // ── v1.3.30: Godown Staff create an order (new customer + new laminate)
  await mgr.evaluate(() => closeDetail());
  await mgr.click('#tab-0'); await mgr.waitForTimeout(400);
  check('v1.3.31: switch OFF by default — no + button for Godown Staff', !(await mgr.isVisible('#fabBtn.visible')));
  check('Reads: Godown Staff skip customers/laminates while switch is off', !logHas('mgr', /customers:|laminates:/));
  const sup = await newPage('sup');
  await login(sup, 'sup');
  await sup.waitForSelector('#godown-create-acme', { timeout: 15000 });
  check('v1.3.31: Super Admin sees the switch as OFF', (await sup.textContent('#godown-create-acme')).trim() === 'OFF');
  await sup.click('#godown-create-acme');
  check('v1.3.31: Super Admin turns switch ON', /can now create/.test(await toast(sup, /can now|can no longer|Could not/)) && (await sup.textContent('#godown-create-acme')).trim() === 'ON');
  await mgr.waitForSelector('#fabBtn.visible', { timeout: 10000 }).catch(() => {});
  check('v1.3.30/31: + button appears live for Godown Staff on New tab (no reload)', await mgr.isVisible('#fabBtn.visible'));
  await mgr.waitForTimeout(800);
  check('Reads: Godown Staff load customers once switch turns on', logHas('mgr', /customers: full sync/));
  await mgr.click('#tab-1'); await mgr.waitForTimeout(200);
  check('v1.3.30: + button hidden on other Godown Staff tabs', !(await mgr.isVisible('#fabBtn.visible')));
  await mgr.click('#tab-0'); await mgr.waitForTimeout(200);
  await mgr.click('#fabBtn');
  check('v1.3.30: Order Type and Hold choices hidden for Godown Staff',
    !(await mgr.isVisible('#ordertype-group')) && !(await mgr.isVisible('#hold-group')) && await mgr.isVisible('#source-group'));
  await mgr.fill('#nof-search', 'Godown Walkin');
  await mgr.getByText('as a new customer').click();
  await mgr.fill('#nof-cphone', '+91 95555-00001');
  check('Phone box cleans +91 / spaces / dashes while typing', (await mgr.inputValue('#nof-cphone')) === '9555500001', await mgr.inputValue('#nof-cphone'));
  await mgr.fill('#item-lam-0', 'MGR NEW LAM');
  await mgr.fill('#item-qty-0', '6');
  await mgr.click('#submitOrderBtn');
  const tm = await toast(mgr, /created|Failed|Could not|wasn't|already/);
  check('v1.3.30: Godown Staff order created under rules', /DP-2627-0004 created/.test(tm), tm);
  let mo = null, mc = null, ml = null;
  await mgr.waitForTimeout(800);
  await env.withSecurityRulesDisabled(async (ctx) => {
    const fs = ctx.firestore();
    mo = (await getDocs(collection(fs, 'tenants/acme/orders'))).docs.map(d => d.data()).find(o => o.orderId === 'DP-2627-0004');
    mc = (await getDocs(collection(fs, 'tenants/acme/customers'))).docs.map(d => d.data()).find(c => c.phone === '9555500001');
    ml = (await getDocs(collection(fs, 'tenants/acme/laminates'))).docs.map(d => d.data()).find(l => l.name === 'MGR NEW LAM');
  });
  check('v1.3.30: order saved as New, regular, created by Godown Staff', mo?.status === 'new' && mo?.orderType === 'regular' && mo?.createdBy === 'Manoj Godown', JSON.stringify({ s: mo?.status, t: mo?.orderType, by: mo?.createdBy }));
  check('v1.3.30: new customer + new laminate saved', mc?.name === 'Godown Walkin' && !!ml);
  await mgr.waitForFunction(() => document.getElementById('mainContent').textContent.includes('DP-2627-0004'), null, { timeout: 10000 }).catch(() => {});
  check("v1.3.30: order appears in Godown Staff New tab, ready to accept", (await mgr.locator('.order-card', { hasText: 'DP-2627-0004' }).getByText('Accept Order').count()) === 1);
  await office.click('#tab-0'); await office.evaluate(() => doFilter('all')); await office.waitForTimeout(500);
  check('v1.3.30: office sees the Godown Staff order', (await office.textContent('#mainContent')).includes('DP-2627-0004'));
  // Switch OFF again: + disappears live, open form is closed, server refuses a forced create
  await mgr.click('#fabBtn');
  await sup.click('#godown-create-acme');
  check('v1.3.31: Super Admin turns switch OFF', /can no longer/.test(await toast(sup, /can no longer|Could not/)));
  await mgr.waitForFunction(() => !document.getElementById('fabBtn').classList.contains('visible'), null, { timeout: 10000 }).catch(() => {});
  check('v1.3.31: + button disappears live when switched off', !(await mgr.isVisible('#fabBtn.visible')));
  check('v1.3.31: open New Order form closed with a message', /turned off/.test(await toast(mgr, /turned off|Failed|Could not|wasn't|already/)) && !(await mgr.evaluate(() => document.getElementById('formModal').classList.contains('open'))));
  await mgr.evaluate(() => openNewOrder());
  check('v1.3.31: opening the form anyway is blocked in the app', /turned off/.test(await mgr.textContent('#toast')) && !(await mgr.evaluate(() => document.getElementById('formModal').classList.contains('open'))));

  // ── Office: project dispatch + hold release under rules
  await office.evaluate(() => openDetail('yProj'));
  await office.getByText('Mark as Dispatched').click();
  await office.click('#projDispatchBtn');
  check('Office project dispatch allowed by rules', /marked as dispatched/.test(await toast(office, /marked as dispatched|Could not|wasn't/)));
  await office.click('#tab-1');
  await office.evaluate(() => openDetail('yHold'));
  await office.getByText('Release to Godown Staff').click();
  check('Office release hold allowed by rules', /Released/.test(await toast(office, /Released|Could not/)));

  // ── Item 8: office sees today's dispatches (closed orders now come from history, not the live listener)
  await office.click('#tab-0');
  await office.evaluate(() => doFilter('dispatched'));
  await office.waitForTimeout(500);
  const offDisp = await office.textContent('#mainContent');
  check("Item 8: office Dispatched filter shows today's dispatches", offDisp.includes('DP-2627-0001') && offDisp.includes('DP-2627-0901'), offDisp.replace(/\s+/g,' ').slice(0,300) + ' || ' + logs.office.filter(l=>/History|Move|error/i.test(l)).join(' | '));
  // ── Item 9: office picks a date 200 days ago → closed orders for that day are fetched
  await office.evaluate(d => doDateFilter(d), istDate(oldMs));
  await office.waitForFunction(() => document.getElementById('mainContent').textContent.includes('DP-2526-0500'), null, { timeout: 15000 }).catch(() => {});
  check('Item 9: office date filter loads an order from 200 days ago', (await office.textContent('#mainContent')).includes('DP-2526-0500'));
  check('Item 7: nothing injected ran in office views', (await noXss(office)) === true);

  // ── Deactivated tenant / deactivated user see a clear message
  const beta = await newPage('beta');
  await login(beta, 'beta');
  await beta.waitForFunction(() => document.getElementById('loginErr').textContent.length > 0, null, { timeout: 15000 });
  check('Deactivated tenant: login blocked with message', /inactive/.test(await beta.textContent('#loginErr')));
  const ds = await newPage('dsouza');
  await login(ds, 'dsouza');
  await ds.waitForFunction(() => document.getElementById('loginErr').textContent.length > 0, null, { timeout: 15000 });
  check('Deactivated user: login blocked with message', /deactivated/.test(await ds.textContent('#loginErr')));

  await office.screenshot({ path: path.join(__dirname, 'office.png') });
  // Reopen admin: closed orders now come from the saved session copy (timestamp JSON fix)
  logs.admin.length = 0;
  await admin.reload();
  await admin.waitForSelector('#tab-4', { timeout: 15000 });
  await admin.waitForTimeout(4000);
  const aLine = logs.admin.find(l => /History:/.test(l)) || '';
  check('Reads: admin reopen delta-syncs closed orders (≤3 doc reads)', /History: delta sync, [0-3] doc reads/.test(aLine) && !logHas('admin', /load error/), logs.admin.filter(l => /History|error/i.test(l)).join(' | '));
  await admin.click('#tab-4'); await admin.waitForTimeout(1200);
  const rpt2 = (await admin.textContent('#mainContent')).replace(/\s+/g, ' ');
  check('Admin Reports still counts orders dispatched during the session (7 orders, Sharma 30 sheets)', /7 ?Total orders/.test(rpt2) && /Sharma's Interiors 30/.test(rpt2), rpt2.slice(0, 120));
  await admin.click('#tab-0'); await admin.waitForTimeout(500);
  const dash = (await admin.textContent('#mainContent')).replace(/\s+/g, ' ');
  check('Admin Dashboard pipeline shows 2 dispatched today (regular + project)', /Dispatched 2\b/.test(dash), dash.match(/Dispatched \d+/)?.[0]);
  // ── Reads: customer detail fetches that customer's whole history on demand
  await admin.click('#tab-2'); await admin.waitForTimeout(500);
  await admin.locator('.cust-item', { hasText: 'Evil & Co' }).click();
  await admin.waitForFunction(() => document.getElementById('detailContent').textContent.includes('DP-2526-0500'), null, { timeout: 15000 }).catch(() => {});
  const cd = await admin.textContent('#detailContent');
  check("Reads: customer detail loads a 200-day-old order on demand", cd.includes('DP-2526-0500') && !/loading older orders/.test(cd));
  await admin.evaluate(() => closeDetail());

  // ── Item 9: Reports range older than 60 days fetches the missing orders
  await admin.click('#tab-4'); await admin.waitForTimeout(600);
  await admin.evaluate(() => openReportDates()); await admin.waitForSelector('#rpt-from');
  await admin.fill('#rpt-from', istDate(oldMs - 86400e3));
  await admin.evaluate(() => applyReportDates());
  await admin.waitForFunction(() => /30 ?Total orders/.test(document.getElementById('mainContent').textContent.replace(/\s+/g, ' ')), null, { timeout: 15000 }).catch(() => {});
  const rpt3 = (await admin.textContent('#mainContent')).replace(/\s+/g, ' ');
  check('Item 9: Reports for a 200-day range include the old order (30 orders)', /30 ?Total orders/.test(rpt3), rpt3.match(/\d+ ?Total orders/)?.[0]);
  check('Item 7: hostile names in Reports top-5 shown as text, nothing runs', rpt3.includes('Evil & Co') && (await noXss(admin)) === true);
  await admin.screenshot({ path: path.join(__dirname, 'reports.png'), fullPage: true });

  // ── Logout clears on-device data
  await admin.evaluate(() => doLogout());
  await admin.waitForSelector('#loginEmail', { state: 'visible', timeout: 15000 });
  const leftover = await admin.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('sync_')).length + Object.keys(sessionStorage).length);
  check('Logout clears on-device synced data', leftover === 0, String(leftover));

  const permErrors = errors.filter(e => /permission|insufficient/i.test(e));
  check('No permission-denied errors in any role during normal use', permErrors.length === 0, permErrors.join(' || '));

  // ════ v1.3.34 backlog round (deliberate denials happen below, after the no-permission-errors check) ════
  const orderIdOf = async (orderId) => { let id = null; await env.withSecurityRulesDisabled(async ctx => {
    id = (await getDocs(collection(ctx.firestore(), 'tenants/acme/orders'))).docs.find(d => d.data().orderId === orderId)?.id; }); return id; };
  const orderData = async (id) => { let d = null; await env.withSecurityRulesDisabled(async ctx => {
    d = (await getDocs(collection(ctx.firestore(), 'tenants/acme/orders'))).docs.find(x => x.id === id)?.data(); }); return d; };

  // Two Godown Staff accept the same order at the same moment
  const mgr2 = await newPage('mgr2');
  await login(mgr2, 'mgr2');
  const id2 = await orderIdOf('DP-2627-0002');
  await mgr.click('#tab-0'); await mgr2.waitForSelector('.order-card', { timeout: 15000 });
  await mgr.waitForFunction(() => document.getElementById('mainContent').textContent.includes('DP-2627-0002'), null, { timeout: 15000 });
  await mgr2.waitForFunction(() => document.getElementById('mainContent').textContent.includes('DP-2627-0002'), null, { timeout: 15000 });
  await Promise.all([mgr.evaluate(id => acceptOrder(id), id2), mgr2.evaluate(id => acceptOrder(id), id2)]);
  await mgr.waitForTimeout(1500);
  const [t1m, t2m] = [await mgr.textContent('#toast'), await mgr2.textContent('#toast')];
  const wins = [t1m, t2m].filter(t => /Order accepted/.test(t)).length;
  const loser = [t1m, t2m].find(t => /already/.test(t)) || '';
  check('Backlog: simultaneous Accept — exactly one succeeds', wins === 1, `${t1m} | ${t2m}`);
  check('Backlog: the other phone sees "already Accepted — by <name>"', /DP-2627-0002 is already Accepted \(by (Manoj|Ravi) Godown\)/.test(loser), loser);
  const d2 = await orderData(id2);
  check('Backlog: order accepted once in its timeline', (d2.timeline || []).filter(t => /Accepted/.test(t.action)).length === 1);

  // Double tap on Accept
  const id3 = await orderIdOf('DP-2627-0003');
  await mgr.evaluate(id => { acceptOrder(id); acceptOrder(id); }, id3);
  await mgr.waitForTimeout(1500);
  const d3 = await orderData(id3);
  check('Backlog: double tap on Accept saves once, no false warning', d3.status === 'accepted' && (d3.timeline || []).filter(t => /Accepted/.test(t.action)).length === 1 && !/already|wasn't saved|changed by/.test(await mgr.textContent('#toast')), await mgr.textContent('#toast'));

  // Errors reach Super Admin: a denied write + a crash on the floor phone
  await floor.evaluate(id => startPrep(id), await orderIdOf('DP-2627-0004'));
  await floor.waitForTimeout(800);
  check('Backlog: denied write explains itself (no silent failure)', /changed by someone else|can't do this/.test(await floor.textContent('#toast')), await floor.textContent('#toast'));
  await floor.evaluate(() => setTimeout(() => { throw new Error('e2e crash test'); }, 0));
  await floor.waitForTimeout(1500);
  await sup.click('#tab-2');
  await sup.waitForFunction(() => /e2e crash test/.test(document.getElementById('mainContent').textContent), null, { timeout: 15000 }).catch(() => {});
  const errTxt = await sup.textContent('#mainContent');
  check('Backlog: Super Admin Errors tab shows the crash and the denied write', /crash — .*e2e crash test/.test(errTxt) && /order-denied/.test(errTxt) && /Farhan Floor/.test(errTxt), errTxt.replace(/\s+/g, ' ').slice(0, 200));

  // Tenant delete wording
  await sup.click('#tab-0'); await sup.waitForTimeout(300);
  await sup.evaluate(() => confirmDeleteTenant('beta', 'Beta Laminates'));
  check('Backlog: delete-tenant warning says order data is kept', /are kept/.test(await sup.textContent('#detailContent')));
  await sup.evaluate(() => closeDetail());

  // Order edit history
  const id4 = await orderIdOf('DP-2627-0004');
  await office.evaluate(id => openEditOrder(id), id4);
  await office.fill('#item-qty-0', '9');
  await office.click('#saveEditOrderBtn');
  await toast(office, /Order updated|Failed|Could not|wasn't|already/);
  const d4 = await orderData(id4);
  const lastAct = (d4.timeline || []).slice(-1)[0]?.action || '';
  check('Backlog: order edit recorded with what changed', lastAct === 'Order edited — MGR NEW LAM 6→9', lastAct);

  // Forgot password
  const fp = await newPage('fp');
  await fp.goto(APP);
  await fp.click('#forgotBtn');
  check('Backlog: forgot password asks for the email first', /Enter your email/.test(await fp.textContent('#loginErr')));
  await fp.fill('#loginEmail', 'office@acme.test'); await fp.click('#forgotBtn');
  await fp.waitForSelector('#loginInfo', { state: 'visible', timeout: 10000 });
  await fp.fill('#loginEmail', 'nobody@acme.test'); await fp.click('#forgotBtn');
  await fp.waitForTimeout(1500);
  const oob = await (await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
  const resets = (oob.oobCodes || []).filter(c => c.requestType === 'PASSWORD_RESET').map(c => c.email);
  check('Backlog: reset email sent for a real account, same message for unknown', resets.includes('office@acme.test') && /If nobody@acme.test has a DispatchPro account/.test(await fp.textContent('#loginInfo')), JSON.stringify(resets));


  // ── Security round ──────────────────────────────────────────────────────────
  const allLogs = Object.values(logs).flat();
  const cspHits = allLogs.filter(l => /Content Security Policy|Refused to (load|connect|execute|frame)/.test(l));
  check('Security: no CSP violations across all sessions', cspHits.length === 0, cspHits.slice(0, 3).join(' | '));
  check('Security: Chart.js served from the app itself (no cdnjs)', !allLogs.some(l => /cdnjs/.test(l)) && await admin.evaluate(() => typeof Chart === 'function' && [...document.scripts].some(s => /vendor\/chart-4\.4\.1/.test(s.src))));
  const XSS = '<img src=x onerror="window.__xss=1">';
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();
    for (const [k, st] of [['n', 'new'], ['r', 'ready'], ['p', 'prep'], ['a', 'accepted']]) await setDoc(doc(f, 'tenants/acme/orders/xss_' + k), {
      orderId: 'DP-XSS-' + k, status: st, customer: { name: XSS, phone: '1' }, source: 'Call', createdBy: XSS, orderType: 'regular',
      items: [{ laminate: XSS, qty: 1 }, { type: 'separator', label: XSS }, { laminate: 'B', qty: 2 }], rollsPacked: 1, vehicleNo: '', notes: [XSS], timeline: [], createdAt: Timestamp.now() });
  });
  const xm = await newPage('xss-mgr'); await login(xm, 'mgr'); await xm.waitForSelector('#tab-0', { timeout: 15000 });
  const xf = await newPage('xss-floor'); await login(xf, 'floor'); await xf.waitForSelector('#tab-0', { timeout: 15000 });
  await xm.waitForTimeout(1500);
  for (const [pg, n] of [[xm, 4], [xf, 2], [office, 3]]) for (let i = 0; i < n; i++) { if (await pg.locator('#tab-' + i).count()) { await pg.click('#tab-' + i); await pg.waitForTimeout(400); } }
  const shown = (await xm.textContent('body')).includes('<img src=x') || (await xf.textContent('body')).includes('<img src=x');
  const fired = await Promise.all([xm, xf, office].map(pg => pg.evaluate(() => !!window.__xss)));
  check('Security: XSS payload in names/laminates/labels is shown as text, never run', shown && !fired.some(Boolean), JSON.stringify({ shown, fired }));
  // Clickjacking: the app refuses to render inside another site's frame
  const fr = await newPage('frame');
  await fr.route('https://evil.test/', r => r.fulfill({ contentType: 'text/html', body: '<iframe id=f src="http://127.0.0.1:5173/" width=400 height=400></iframe>' }));
  await fr.goto('https://evil.test/'); await fr.waitForTimeout(2500);
  check('Security: app breaks out of / blanks inside a foreign frame', fr.url() === APP || await fr.frames()[1]?.evaluate(() => getComputedStyle(document.documentElement).display === 'none').catch(() => false));
  // Server-side validation: a forced oversized write from a logged-in browser is refused
  const big = await office.evaluate(async () => { const a = await import('https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js'); const fsdb = a.getFirestore(a.getApp());
    if (!a.getAuth(a.getApp()).currentUser) return 'not-signed-in';
    try { await a.addDoc(a.collection(fsdb, 'tenants', 'acme', 'customers'), { name: 'x'.repeat(500), phone: '1', createdAt: a.serverTimestamp() }); return 'saved'; } catch (e) { return e.code; } }).catch(e => 'eval-error: ' + e.message);
  check('Security: oversized customer name refused by the server', big === 'permission-denied', big);

  // Privacy link + 90-day error-log cleanup
  const pv = await newPage('privacy'); await pv.goto(APP);
  const href = await pv.getAttribute('a[href="privacy.html"]', 'href').catch(() => null);
  await pv.goto(APP + 'privacy.html');
  const ptxt = await pv.textContent('body');
  check('Privacy: login screen links to a filled-in privacy notice', href === 'privacy.html' && /Privacy Notice/.test(ptxt) && !/\[|DRAFT/.test(ptxt) && /8 years/.test(ptxt));
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore();
    await setDoc(doc(f, 'errorLogs/old1'), { kind: 'test', msg: 'old', at: Timestamp.fromMillis(Date.now() - 100 * 86400e3) });
    await setDoc(doc(f, 'errorLogs/new1'), { kind: 'test', msg: 'recent', at: Timestamp.fromMillis(Date.now() - 5 * 86400e3) });
  });
  await sup.locator('.tab-btn, [id^=tab-]', { hasText: 'Errors' }).first().click();
  await sup.evaluate(() => refreshErrorLogs());
  await sup.waitForTimeout(2500);
  let left = [];
  await env.withSecurityRulesDisabled(async (ctx) => { left = (await getDocs(collection(ctx.firestore(), 'errorLogs'))).docs.map(d => d.id); });
  check('Privacy: error reports older than 90 days are deleted, recent ones kept', !left.includes('old1') && left.includes('new1'), JSON.stringify(left));

  // v1.3.38: a failed load says so in red instead of silently showing an incomplete list.
  // Deactivate the admin after login, then open Team (fetched on first open): the rules refuse it.
  const lf = await newPage('load-fail'); await login(lf, 'admin'); await lf.waitForSelector('#tab-0', { timeout: 15000 });
  await lf.waitForTimeout(1500);
  await env.withSecurityRulesDisabled(async (ctx) => { await updateDoc(doc(ctx.firestore(), 'users', uids.admin), { disabled: true }); });
  await lf.locator('[id^=tab-]', { hasText: 'Team' }).first().click();
  const lft = await toast(lf, /Couldn't load/).catch(() => '');
  const lfRed = await lf.evaluate(() => document.getElementById('toast').classList.contains('error'));
  await env.withSecurityRulesDisabled(async (ctx) => { await updateDoc(doc(ctx.firestore(), 'users', uids.admin), { disabled: false }); });
  check('Reliability: failed load shows a red message with what to do', /reopen the app/.test(lft) && lfRed, lft);
  // v1.3.41: New Order chips (tap to switch), items fill the sheet, footer pinned to the bottom
  const nf = await newPage('neworder'); await login(nf, 'office'); await nf.waitForSelector('#tab-0', { timeout: 15000 });
  await nf.evaluate(() => openNewOrder()); await nf.waitForSelector('#ordertype-group');
  const chipText = id => nf.textContent(id).then(t => t.trim());
  // The chips stay put when the Hold / Project notes appear (sheet top is fixed, notes are in the footer)
  const yOf = () => nf.evaluate(() => ['ordertype-group', 'hold-group'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top)));
  const steady = [];
  for (const h of [680, 860]) {
    await nf.setViewportSize({ width: 400, height: h }); await nf.waitForTimeout(300);
    const before = await yOf();
    await nf.click('#hold-group'); await nf.waitForTimeout(300); const onHold = await yOf();
    await nf.click('#hold-group'); await nf.waitForTimeout(300); const back = await yOf();
    await nf.click('#ordertype-group'); await nf.waitForTimeout(300); const proj = (await yOf())[0];
    await nf.click('#ordertype-group'); await nf.waitForTimeout(300);
    steady.push(JSON.stringify(before) === JSON.stringify(onHold) && JSON.stringify(before) === JSON.stringify(back) && proj === before[0] ? 'ok' : `${h}: ${before}/${onHold}/${back}/${proj}`);
  }
  check('v1.3.40: New Order chips stay in place when Hold / Project notes appear', steady.every(x => x === 'ok'), steady.join(' '));
  await nf.setViewportSize({ width: 400, height: 860 });
  // Tap-to-switch behaviour
  await nf.click('#ordertype-group');
  const proj = await chipText('#chip-type') === 'Project' && await nf.evaluate(() => document.getElementById('ordertype-group').classList.contains('proj'))
    && !(await nf.isVisible('#source-group')) && !(await nf.isVisible('#hold-group')) && await nf.isVisible('#nof-project-note');
  await nf.click('#ordertype-group');
  const reg = await chipText('#chip-type') === 'Regular' && await nf.isVisible('#source-group') && await nf.isVisible('#hold-group') && !(await nf.isVisible('#nof-project-note'));
  await nf.click('#hold-group');
  const hold = await chipText('#chip-hold') === 'Hold' && await nf.evaluate(() => document.getElementById('hold-group').classList.contains('hold'))
    && (await nf.textContent('#submitOrderBtn')).trim() === 'Save on Hold' && await nf.isVisible('#nof-hold-note');
  await nf.click('#ordertype-group'); // Project wins over Hold
  const projOverHold = !(await nf.isVisible('#nof-hold-note')) && (await nf.textContent('#submitOrderBtn')).trim() === 'Create Order';
  await nf.click('#ordertype-group');
  await nf.click('#source-group');
  const src = await chipText('#chip-source') === 'Call' && await nf.inputValue('#nof-source') === 'Call';
  check('v1.3.41: New Order chips switch Type / Source / Status, colour Project and Hold, and set the footer', proj && reg && hold && projOverHold && src,
    JSON.stringify({ proj, reg, hold, projOverHold, src }));
  // Customer pick hides search and focuses the first laminate; × brings search back
  await nf.fill('#nof-search', 'Plain'); await nf.click('#nof-results >> text=Plain Co');
  const picked = !(await nf.isVisible('#nof-search')) && await nf.evaluate(() => document.activeElement?.id === 'item-lam-0');
  await nf.click('#nof-selected button');
  const cleared = await nf.isVisible('#nof-search');
  check('v1.3.39: picking a customer hides search and focuses the first laminate; × brings search back', picked && cleared, JSON.stringify({ picked, cleared }));
  // Running count, and the footer stays on screen with a long list
  await nf.fill('#nof-search', 'Plain'); await nf.click('#nof-results >> text=Plain Co');
  await nf.fill('#item-lam-0', 'AHG 142'); await nf.fill('#item-qty-0', '12');
  for (let k = 1; k < 9; k++) { await nf.click('text=+ Add laminate'); await nf.fill(`#item-lam-${k}`, 'LAM ' + k); await nf.fill(`#item-qty-${k}`, '2'); }
  await nf.waitForFunction(() => document.getElementById('nof-items-count').textContent === '9 items · 28 sheets', null, { timeout: 5000 }).catch(() => {});
  const count = (await nf.textContent('#nof-items-count')).trim();
  const footOk = await nf.evaluate(() => { const b = document.getElementById('submitOrderBtn').getBoundingClientRect(); return b.bottom <= innerHeight && b.top > innerHeight - 140; });
  check('v1.3.41: item count shows and Create Order stays pinned at the bottom with 9 items', count === '9 items · 28 sheets' && footOk, JSON.stringify({ count, footOk }));
  // The chips still drive what gets saved: Hold + Call
  if (await chipText('#chip-hold') !== 'Hold') await nf.click('#hold-group');
  await nf.click('#submitOrderBtn');
  const ht = await toast(nf, /saved on hold|Failed|Could not|wasn't|already/);
  const heldId = (ht.match(/DP-\d{4}-\d{4}/) || [])[0];
  let held = null;
  await env.withSecurityRulesDisabled(async (ctx) => { const d = (await getDocs(collection(ctx.firestore(), 'tenants/acme/orders'))).docs.map(x => x.data()).find(o => o.orderId === heldId); held = d && { status: d.status, source: d.source, items: d.items.length }; });
  check('v1.3.41: order saved from the chips has status hold and source Call', held && held.status === 'hold' && held.source === 'Call' && held.items === 9, ht + ' ' + JSON.stringify(held));

  // v1.3.42: one banner on every tab: title/count/buttons lifted into it, same height everywhere
  const bannerAudit = async (pg) => pg.evaluate(async () => {
    const out = [];
    for (let i = 0; i < window._tabs.length; i++) {
      if (window._tabs[i].action) continue;
      switchTab(i); await new Promise(r => setTimeout(r, 250));
      out.push({ tab: window._tabs[i].label, title: document.getElementById('tbTitle').textContent.trim(),
        h: Math.round(document.getElementById('topbar').getBoundingClientRect().height),
        leftover: !!document.querySelector('#mainContent .page-header'),
        logout: getComputedStyle(document.getElementById('tbLogout')).display !== 'none' });
    }
    switchTab(0); return out;
  });
  const audits = {};
  for (const who of ['office', 'admin', 'mgr', 'floor', 'sup']) {
    const pg = await newPage('banner-' + who); await login(pg, who); await pg.waitForSelector('#tab-0', { timeout: 15000 }); await pg.waitForTimeout(1200);
    audits[who] = await bannerAudit(pg); await pg.context().close();
  }
  const allTabs = Object.values(audits).flat();
  const heights = [...new Set(allTabs.map(t => t.h))];
  const badTabs = allTabs.filter(t => !t.title || t.leftover).map(t => t.tab);
  check('v1.3.42: every tab of every role has its title in the banner and no leftover page header', badTabs.length === 0 && allTabs.length >= 15, `${allTabs.length} tabs; bad: ${badTabs.join(', ')}`);
  check('v1.3.42: the banner is the same height on every tab of every role', heights.length === 1, JSON.stringify(heights));
  const logoutWrong = Object.entries(audits).flatMap(([who, tabs]) => tabs.filter((t, i) => t.logout !== (i === 0)).map(t => `${who}/${t.tab}`));
  check('v1.3.43: Log out shows on each role\'s first tab only (Dashboard for admin)', logoutWrong.length === 0 && audits.admin[0].tab === 'Dashboard' && audits.admin[0].logout, logoutWrong.join(', '));
  // Orders date button: past date shows a Today button that jumps back
  await office.evaluate(d => { switchTab(0); doDateFilter(d); }, istDate(Date.now())); await office.waitForTimeout(400);
  const todayPill = (await office.textContent('#tbActions .tb-pill:not(.today)')).trim();
  await office.evaluate(d => doDateFilter(d), istDate(tenDaysAgo)); await office.waitForTimeout(400);
  const pastPill = (await office.textContent('#tbActions .tb-pill:not(.today)')).trim();
  await office.click('#tbActions .tb-pill.today'); await office.waitForTimeout(400);
  const backToday = (await office.textContent('#tbActions .tb-pill:not(.today)')).trim() === 'Today' && !(await office.locator('#tbActions .tb-pill.today').count());
  check('v1.3.42: Orders date button reads Today, shows the past date with a Today button, and jumps back', todayPill === 'Today' && /^\d{1,2} [A-Z][a-z]{2}/.test(pastPill) && backToday, JSON.stringify({ todayPill, pastPill, backToday }));
  // Orders search in the banner keeps focus while the list re-renders on every keystroke
  await office.click('#tbActions [aria-label="Search"]');
  await office.keyboard.type('plain', { delay: 60 });
  const os = await office.evaluate(() => ({ focus: document.activeElement?.id, val: document.getElementById('tbSearch').value, searching: document.getElementById('topbar').classList.contains('searching'),
    cards: [...document.querySelectorAll('#mainContent .order-card')].map(c => c.textContent).filter(t => !/Plain Co/.test(t)).length }));
  await office.click('#tbSearchRow [aria-label="Close search"]');
  const osClosed = await office.evaluate(() => !document.getElementById('topbar').classList.contains('searching') && document.getElementById('tbSearch').value === '');
  check('v1.3.42: Orders search in the banner filters as you type without losing focus, and × closes it', os.focus === 'tbSearch' && os.val === 'plain' && os.searching && os.cards === 0 && osClosed, JSON.stringify({ ...os, osClosed }));
  // Customers search: count, highlighted match, hostile name stays text; switching tab clears it
  const custTab = await office.evaluate(() => window._tabs.findIndex(t => t.label === 'Customers'));
  await office.evaluate(i => switchTab(i), custTab); await office.waitForTimeout(300);
  await office.click('#tbActions [aria-label="Search"]'); await office.keyboard.type('evil', { delay: 40 });
  const cs = await office.evaluate(() => ({ meta: document.querySelector('#custList .list-meta')?.textContent, mark: document.querySelector('#custList mark')?.textContent, items: document.querySelectorAll('#custList .cust-item').length }));
  const csSafe = await noXss(office);
  await office.evaluate(() => switchTab(0)); await office.waitForTimeout(300);
  const csCleared = await office.evaluate(() => !document.getElementById('topbar').classList.contains('searching') && document.getElementById('tbSearch').value === '');
  check('v1.3.42: Customers search shows "1 of N customers", highlights the match safely, and clears on tab switch', /^1 of \d+ customers$/.test(cs.meta || '') && cs.mark === 'Evil' && cs.items === 1 && csSafe === true && csCleared, JSON.stringify({ ...cs, csSafe, csCleared }));
  // Reports date sheet: This month applies and closes the sheet
  const ra = await newPage('reports-banner'); await login(ra, 'admin'); await ra.waitForSelector('#tab-0', { timeout: 15000 });
  const rptTab = await ra.evaluate(() => window._tabs.findIndex(t => t.label === 'Reports'));
  await ra.evaluate(i => switchTab(i), rptTab); await ra.waitForTimeout(400);
  await ra.click('#tbActions .tb-pill'); await ra.click('#formContent >> text=This month'); await ra.waitForTimeout(500);
  const rp = await ra.evaluate(() => ({ open: document.getElementById('formModal').classList.contains('open'), pill: document.querySelector('#tbActions .tb-pill')?.textContent.trim() }));
  const monthStart = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).replace(/^\d+/, '1');
  check('v1.3.42: Reports date button opens the sheet; This month applies and closes it', !rp.open && rp.pill.startsWith(monthStart + ' –'), JSON.stringify({ ...rp, monthStart }));
  // Log out asks Yes / No: No keeps the session, Yes signs out
  await ra.evaluate(() => switchTab(0)); await ra.waitForTimeout(300);
  await ra.click('#tbLogout');
  const askText = (await ra.textContent('#formContent .modal-title')).trim();
  await ra.click('#formContent >> text=No'); await ra.waitForTimeout(400);
  const afterNo = await ra.evaluate(() => ({ open: document.getElementById('formModal').classList.contains('open'), app: document.getElementById('appScreen').classList.contains('active') }));
  await ra.click('#tbLogout'); await ra.click('#formContent >> text=Yes, log out');
  await ra.waitForSelector('#loginScreen.active', { timeout: 15000 }).catch(() => {});
  const loggedOut = await ra.evaluate(() => document.getElementById('loginScreen').classList.contains('active') && !document.getElementById('appScreen').classList.contains('active'));
  check('v1.3.43: Log out asks Yes / No; No keeps you logged in, Yes logs out', askText === 'Log out of DispatchPro?' && !afterNo.open && afterNo.app && loggedOut, JSON.stringify({ askText, ...afterNo, loggedOut }));

  // ── v1.3.44 Device limits ─────────────────────────────────────────────────
  const devList = async (who) => { let d = {}; await env.withSecurityRulesDisabled(async ctx => {
    const s = await getDoc(doc(ctx.firestore(), 'userDevices', uids[who])); d = s.exists() ? s.data().devices || {} : {}; }); return d; };
  const devId = (pg) => pg.evaluate(() => localStorage.getItem('dp_device_id'));
  const inApp = (pg) => pg.evaluate(() => document.getElementById('appScreen').classList.contains('active'));
  const loginErr = async (pg) => { await pg.waitForSelector('#loginScreen.active', { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(900); return (await pg.textContent('#loginErr')).trim(); };
  const REMOVED = 'This login was used on another device, so this device was logged out.';
  const dA = await newPage('dev-A'); await login(dA, 'lim'); await dA.waitForSelector('#tab-0', { timeout: 20000 });
  const dB = await newPage('dev-B'); await login(dB, 'lim'); await dB.waitForSelector('#tab-0', { timeout: 20000 });
  const [idA, idB] = [await devId(dA), await devId(dB)];
  let dl = await devList('lim');
  check('v1.3.44: two devices log in on a 2-device login and both are on its list', Object.keys(dl).length === 2 && !!dl[idA] && !!dl[idB] && /^Linux PC · Chrome$/.test(dl[idA].label), JSON.stringify(Object.values(dl).map(d => d.label)));
  // Third device: picker with the oldest preselected; Cancel changes nothing
  const dC = await newPage('dev-C'); await login(dC, 'lim');
  await dC.waitForSelector('#devPick', { timeout: 20000 });
  const pk = await dC.evaluate(() => ({ title: document.querySelector('#formContent .modal-title').textContent, rows: document.querySelectorAll('#devPick .dev-row').length,
    checked: document.querySelector('#devPick input:checked')?.value, type: document.querySelector('#devPick input').type, app: document.getElementById('appScreen').classList.contains('active') }));
  check('v1.3.44: a 3rd device gets "This login can be used on 2 devices" with the oldest device selected', pk.title === 'This login can be used on 2 devices' && pk.rows === 2 && pk.checked === idA && pk.type === 'radio' && !pk.app, JSON.stringify(pk));
  await dC.click('#formContent >> text=Cancel'); await dC.waitForTimeout(1000);
  const afterCancel = await dC.evaluate(() => ({ login: document.getElementById('loginScreen').classList.contains('active'), sheet: document.getElementById('formModal').classList.contains('open'), btn: document.getElementById('loginBtn').textContent.trim() }));
  dl = await devList('lim');
  check('v1.3.44: Cancel returns to the login screen and logs nobody out', afterCancel.login && !afterCancel.sheet && afterCancel.btn === 'Sign In' && Object.keys(dl).length === 2 && await inApp(dA) && await inApp(dB), JSON.stringify(afterCancel));
  // Continue: C gets in, A (the oldest) is logged out within seconds with the reason shown
  await dC.click('#loginBtn'); await dC.waitForSelector('#devPick', { timeout: 20000 });
  await dC.click('#devPickBtn'); await dC.waitForSelector('#tab-0', { timeout: 20000 });
  const idC = await devId(dC);
  const aMsg = await loginErr(dA);
  dl = await devList('lim');
  check('v1.3.44: Continue logs in the new device and logs the old one out with the reason', await inApp(dC) && !(await inApp(dA)) && aMsg === REMOVED && Object.keys(dl).sort().join() === [idB, idC].sort().join(), JSON.stringify({ aMsg, list: Object.keys(dl).length }));
  // Logging back in on A needs the picker again (the limit still holds)
  await login(dA, 'lim'); await dA.waitForSelector('#devPick', { timeout: 20000 });
  check('v1.3.44: the logged-out device must go through the limit again to get back in', !(await inApp(dA)));
  await dA.click('#formContent >> text=Cancel'); await dA.waitForTimeout(500);
  // Admin, Team tab: count and Remove
  const dAdm = await newPage('dev-admin'); await login(dAdm, 'admin'); await dAdm.waitForSelector('#tab-0', { timeout: 20000 });
  const teamTab = await dAdm.evaluate(() => window._tabs.findIndex(t => t.label === 'Team'));
  await dAdm.evaluate(i => switchTab(i), teamTab);
  const limCard = dAdm.locator('.user-card', { hasText: 'Lata Limit' });
  await limCard.locator('.dev-link').waitFor({ timeout: 15000 });
  const countTxt = (await limCard.locator('.dev-link').textContent()).trim();
  await limCard.locator('.dev-link').click();
  const sheetRows = await dAdm.locator('#detailContent .dev-row').count();
  await dAdm.locator('#detailContent .dev-row').filter({ has: dAdm.locator('small') }).last().locator('.dev-remove').click(); // B was used longest ago → listed last
  await dAdm.waitForTimeout(1500);
  const bMsg = await loginErr(dB);
  dl = await devList('lim');
  const countAfter = (await limCard.locator('.dev-link').textContent()).trim();
  check('v1.3.44: Team tab shows "2 of 2 devices"; Remove logs that phone out', countTxt === '2 of 2 devices' && sheetRows === 2 && bMsg === REMOVED && Object.keys(dl).join() === idC && countAfter === '1 of 2 devices', JSON.stringify({ countTxt, sheetRows, bMsg, countAfter }));
  // Manual log out frees the slot
  await dC.click('#tbLogout'); await dC.click('#formContent >> text=Yes, log out');
  await dC.waitForSelector('#loginScreen.active', { timeout: 15000 }).catch(() => {});
  await dC.waitForTimeout(800);
  dl = await devList('lim');
  check('v1.3.44: Log out frees the device\'s slot and shows no "logged out elsewhere" message', Object.keys(dl).length === 0 && (await dC.textContent('#loginErr')).trim() === '', JSON.stringify(Object.keys(dl)));
  // Super Admin: business limits and a person's own limit; lowering a limit asks for 2 removals
  const dD = await newPage('dev-D'); await login(dD, 'lim'); await dD.waitForSelector('#tab-0', { timeout: 20000 });
  const dE = await newPage('dev-E'); await login(dE, 'lim'); await dE.waitForSelector('#tab-0', { timeout: 20000 });
  const dS = await newPage('dev-super'); await login(dS, 'sup'); await dS.waitForSelector('#tab-0', { timeout: 20000 });
  const acmeCard = dS.locator('.tenant-card', { hasText: 'Acme Laminates' });
  await acmeCard.locator('.dev-limits').waitFor({ timeout: 15000 });
  const limitsTxt = (await acmeCard.locator('.dev-limits').textContent()).replace(/\s+/g, ' ').trim();
  await acmeCard.locator('.dev-limits button').click();
  await dS.fill('#dl-floor', '3'); await dS.click('#formContent >> text=Save');
  await toast(dS, /Device limits saved/);
  let acmeLimits; await env.withSecurityRulesDisabled(async ctx => { acmeLimits = (await getDoc(doc(ctx.firestore(), 'tenants/acme'))).data().deviceLimits; });
  check('v1.3.44: Super Admin sees and edits a business\'s device limits', /Admin 50 · Office 50 · Godown Staff 50 · Floor 50/.test(limitsTxt) && acmeLimits.floor === 3 && acmeLimits.admin === 50, limitsTxt + ' ' + JSON.stringify(acmeLimits));
  await acmeCard.getByText('Users', { exact: true }).click();
  const supLim = dS.locator('#detailContent .user-card', { hasText: 'Lata Limit' });
  await supLim.locator('.dev-link').waitFor({ timeout: 15000 });
  const supCount = (await supLim.locator('.dev-link').textContent()).trim();
  await supLim.locator('.dev-link').click();
  await dS.fill('#dev-user-limit', '1'); await dS.click('#detailContent >> text=Save limit');
  await toast(dS, /Limit set to 1 device/);
  const dF = await newPage('dev-F'); await login(dF, 'lim'); await dF.waitForSelector('#devPick', { timeout: 20000 });
  const pk2 = await dF.evaluate(() => ({ intro: document.querySelector('#formContent .dev-intro').textContent, checked: document.querySelectorAll('#devPick input:checked').length, type: document.querySelector('#devPick input').type, title: document.querySelector('#formContent .modal-title').textContent }));
  await dF.click('#devPickBtn'); await dF.waitForSelector('#tab-0', { timeout: 20000 });
  const [dMsg, eMsg] = [await loginErr(dD), await loginErr(dE)];
  dl = await devList('lim');
  check('v1.3.44: per-person limit lowered to 1: a new device must log out both others', supCount === '2 of 2 devices' && pk2.title === 'This login can be used on 1 device' && /Choose 2 to log out/.test(pk2.intro) && pk2.checked === 2 && pk2.type === 'checkbox' && dMsg === REMOVED && eMsg === REMOVED && Object.keys(dl).join() === await devId(dF), JSON.stringify({ supCount, ...pk2, dMsg, eMsg }));
  // Server-side guarantees, called directly like a script would
  const FN = `http://127.0.0.1:5001/${PROJECT}/asia-south1`;
  const idTok = async (email) => (await (await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'secret123', returnSecureToken: true }) })).json()).idToken;
  const fn = async (name, tok, data) => (await (await fetch(`${FN}/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ data }) })).json());
  const t2 = await idTok('lim2@acme.test');
  const both = await Promise.all(['race-device-0001-aaaa', 'race-device-0002-bbbb'].map(id => fn('registerDevice', t2, { deviceId: id, label: 'Script' })));
  const winner = both.find(r => r.result?.status === 'ok'), raceLoser = both.find(r => r.result?.status === 'full');
  check('v1.3.44: two devices registering at the same moment for the last slot: exactly one gets in', !!winner && !!raceLoser, JSON.stringify(both.map(r => r.result?.status || r.error?.message)));
  const stamped = (await (await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: winner.result.token, returnSecureToken: true }) })).json()).idToken;
  const fsGet = async (tok) => (await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/tenants/acme/orders/yHold`, { headers: { authorization: 'Bearer ' + tok } })).status;
  const winnerId = Object.keys(await devList('lim2'))[0];
  const readListed = await fsGet(stamped);
  await fn('removeDevice', t2, { uid: uids.lim2, deviceId: winnerId });
  const readRemoved = await fsGet(stamped);
  const reReg = await fn('registerDevice', stamped, { deviceId: winnerId, label: 'Script' });
  const spoof = await fn('removeDevice', t2, { uid: uids.lim, deviceId: await devId(dF) });
  const otherAdmin = await fn('removeDevice', await idTok('office@acme.test'), { uid: uids.lim, deviceId: await devId(dF) });
  check('v1.3.44: a removed device is refused by Firestore and can\'t re-register without the password; staff can\'t remove others\' devices',
    readListed === 200 && readRemoved === 403 && reReg.error?.message === 'device-removed' && spoof.error?.status === 'PERMISSION_DENIED' && otherAdmin.error?.status === 'PERMISSION_DENIED',
    JSON.stringify({ readListed, readRemoved, reReg: reReg.error?.message, spoof: spoof.error?.status, otherAdmin: otherAdmin.error?.status }));
  let devErrs = []; await env.withSecurityRulesDisabled(async ctx => { devErrs = (await getDocs(collection(ctx.firestore(), 'errorLogs'))).docs.map(d => d.data()).filter(e => e.kind === 'device-register').map(e => e.message); });
  check('v1.3.44: every device registration in the run reached the server (no fallbacks logged)', devErrs.length === 0, devErrs.slice(0, 3).join(' | '));

  // No other page hit a load error during the whole run (catches false alarms, e.g. on logout)
  const KINDS = /^(tenant-listener|orders-listener|move-to-history|history-load|done-listener|customers-load|laminates-load|users-load|notes-listener|laminate-save|customer-history|devices-load):/;
  const falseAlarms = Object.entries(logs).filter(([l]) => l !== 'load-fail').flatMap(([l, ls]) => ls.filter(x => KINDS.test(x)).map(x => `[${l}] ${x}`));
  check('Reliability: no load errors reported during normal use', falseAlarms.length === 0, falseAlarms.slice(0, 5).join(' | '));
  console.log(`\n${results.filter(r => r.ok).length}/${results.length} passed (incl. backlog round)`);
  if (errors.length) console.log('\nOther browser errors:\n' + errors.join('\n'));
  console.log(`\n${results.filter(r => r.ok).length}/${results.length} passed`);
  await browser.close(); await env.cleanup();
  process.exit(results.every(r => r.ok) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
