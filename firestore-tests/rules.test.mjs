// DispatchPro — Firestore rules tests
// Run from the repo root:
//   cd firestore-tests && npm install && npm test
// (needs Java 11+; starts the Firestore emulator automatically)

import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, getDocs,
  runTransaction, serverTimestamp,
} from 'firebase/firestore';

let env;
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'dispatchpro-rules-test',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const tenants = { acme: { name: 'Acme', active: true }, beta: { name: 'Beta', active: true }, dead: { name: 'Dead', active: false } };
    for (const [id, d] of Object.entries(tenants)) await setDoc(doc(db, 'tenants', id), d);
    const users = {
      super:   { role: 'superadmin', tenantId: '' },
      adminA:  { role: 'admin',   tenantId: 'acme' },
      officeA: { role: 'office',  tenantId: 'acme' },
      mgrA:    { role: 'manager', tenantId: 'acme' },
      floorA:  { role: 'floor',   tenantId: 'acme' },
      spareA:  { role: 'office',  tenantId: 'acme' },
      disabledA: { role: 'office', tenantId: 'acme', disabled: true },
      adminB:  { role: 'admin',   tenantId: 'beta' },
      mgrB:    { role: 'manager', tenantId: 'beta' },
      ghostUser: { role: 'office', tenantId: 'ghost' },
      deadUser:{ role: 'admin',   tenantId: 'dead' },
    };
    for (const [uid, d] of Object.entries(users)) await setDoc(doc(db, 'users', uid), { name: uid, email: `${uid}@x.test`, ...d });
    const o = (status) => ({ orderId: 'DP-2627-0001', status, customer: { name: "Sharma's", phone: '9876543210' }, items: [], timeline: [] });
    for (const s of ['new', 'accepted', 'prep', 'ready']) await setDoc(doc(db, 'tenants/acme/orders', 'o_' + s), o(s));
    await setDoc(doc(db, 'tenants/beta/orders', 'b1'), o('new'));
    await setDoc(doc(db, 'tenants/dead/orders', 'd1'), o('new'));
    await setDoc(doc(db, 'tenants/ghost/orders', 'g1'), o('new')); // tenant with no tenant doc
    await setDoc(doc(db, 'tenants/acme/customers', 'c1'), { name: 'Cust', phone: '9876543210' });
    await setDoc(doc(db, 'tenants/acme/notes', 'n_office'), { text: 'x', priority: 'normal', createdByUid: 'officeA' });
    await setDoc(doc(db, 'tenants/acme/notes', 'n_office2'), { text: 'y', priority: 'normal', createdByUid: 'officeA' });
  });
});
after(async () => { await env?.cleanup(); });

// ── Isolation & identity ──────────────────────────────────────────────────────
test('logged-out visitors cannot read anything', async () => {
  await assertFails(getDoc(doc(anon(), 'users/adminA')));
  await assertFails(getDoc(doc(anon(), 'tenants/acme/orders/o_new')));
});
test('user can read own profile', () => assertSucceeds(getDoc(doc(as('officeA'), 'users/officeA'))));
test('user cannot read another user profile', () => assertFails(getDoc(doc(as('officeA'), 'users/adminA'))));
test('user cannot promote themselves', async () => {
  await assertFails(updateDoc(doc(as('officeA'), 'users/officeA'), { role: 'admin' }));
  await assertFails(updateDoc(doc(as('adminA'), 'users/adminA'), { role: 'superadmin' }));
  await assertFails(updateDoc(doc(as('adminA'), 'users/adminA'), { tenantId: 'beta' }));
});
test('cannot read another tenant\'s orders', async () => {
  await assertFails(getDoc(doc(as('officeA'), 'tenants/beta/orders/b1')));
  await assertFails(getDocs(collection(as('adminA'), 'tenants/beta/orders')));
});
test('member can read own tenant orders', () => assertSucceeds(getDocs(collection(as('floorA'), 'tenants/acme/orders'))));

// ── Deactivation ──────────────────────────────────────────────────────────────
test('deactivated user: can read own profile (for login message) but no tenant data', async () => {
  await assertSucceeds(getDoc(doc(as('disabledA'), 'users/disabledA')));
  await assertFails(getDoc(doc(as('disabledA'), 'tenants/acme/orders/o_new')));
});
test('deactivated tenant: can read tenant doc (for login message) but no data', async () => {
  await assertSucceeds(getDoc(doc(as('deadUser'), 'tenants/dead')));
  await assertFails(getDoc(doc(as('deadUser'), 'tenants/dead/orders/d1')));
});

test('tenant with no tenant doc is treated as active (no accidental lockout)', async () => {
  await assertSucceeds(getDoc(doc(as('ghostUser'), 'tenants/ghost/orders/g1')));
  await assertFails(getDoc(doc(as('ghostUser'), 'tenants/acme/orders/o_new')));
});

// ── Admin team management ─────────────────────────────────────────────────────
test('admin lists own team, not other tenants', async () => {
  await assertSucceeds(getDocs(query(collection(as('adminA'), 'users'), where('tenantId', '==', 'acme'))));
  await assertFails(getDocs(query(collection(as('adminA'), 'users'), where('tenantId', '==', 'beta'))));
});
test('admin adds user to own tenant only, never as superadmin', async () => {
  const base = { name: 'N', email: 'n@x.test', tenantName: 'Acme', createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(as('adminA'), 'users/new1'), { ...base, role: 'office', tenantId: 'acme' }));
  await assertFails(setDoc(doc(as('adminA'), 'users/new2'), { ...base, role: 'superadmin', tenantId: 'acme' }));
  await assertFails(setDoc(doc(as('adminA'), 'users/new3'), { ...base, role: 'office', tenantId: 'beta' }));
  await assertFails(setDoc(doc(as('officeA'), 'users/new4'), { ...base, role: 'office', tenantId: 'acme' }));
});
test('admin renames / deactivates team member, but not self, and cannot change roles', async () => {
  await assertSucceeds(updateDoc(doc(as('adminA'), 'users/spareA'), { name: 'Renamed' }));
  await assertSucceeds(updateDoc(doc(as('adminA'), 'users/spareA'), { disabled: true }));
  await assertFails(updateDoc(doc(as('adminA'), 'users/spareA'), { role: 'admin' }));
  await assertFails(updateDoc(doc(as('adminA'), 'users/adminA'), { disabled: true }));
  await assertFails(updateDoc(doc(as('adminB'), 'users/officeA'), { disabled: true }));
});

// ── Order lifecycle by role ───────────────────────────────────────────────────
const newOrder = (status) => ({ orderId: 'DP-X', status, customer: { name: 'C', phone: '1' }, items: [], timeline: [], createdAt: serverTimestamp() });
test('office creates orders as new/hold/project only; floor cannot create', async () => {
  await assertSucceeds(addDoc(collection(as('officeA'), 'tenants/acme/orders'), newOrder('new')));
  await assertSucceeds(addDoc(collection(as('officeA'), 'tenants/acme/orders'), newOrder('hold')));
  await assertSucceeds(addDoc(collection(as('adminA'), 'tenants/acme/orders'), newOrder('project')));
  await assertFails(addDoc(collection(as('officeA'), 'tenants/acme/orders'), newOrder('dispatched')));
  await assertFails(addDoc(collection(as('floorA'), 'tenants/acme/orders'), newOrder('new')));
});
const setGodownCreate = (t, on) => env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), 'tenants', t), { godownCreateOrders: on }));
test('godown staff cannot create orders, customers, laminates or use the counter while the switch is off (default)', async () => {
  const db = as('mgrA');
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), { ...newOrder('new'), orderType: 'regular' }));
  await assertFails(addDoc(collection(db, 'tenants/acme/customers'), { name: 'N', phone: '9000000009' }));
  await assertFails(addDoc(collection(db, 'tenants/acme/laminates'), { name: 'L' }));
  await assertFails(setDoc(doc(db, 'tenants/acme/meta/orderCounter'), { count: 99, fy: '2627' }));
  await setGodownCreate('acme', false);
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), newOrder('new')));
});
test('only superadmin can flip the godown switch', async () => {
  await assertFails(updateDoc(doc(as('adminA'), 'tenants/acme'), { godownCreateOrders: true }));
  await assertFails(updateDoc(doc(as('mgrA'), 'tenants/acme'), { godownCreateOrders: true }));
  await assertSucceeds(updateDoc(doc(as('super'), 'tenants/acme'), { godownCreateOrders: false }));
});
test('godown staff (manager) creates regular orders as New only — switch on', async () => {
  await setGodownCreate('acme', true);
  const db = as('mgrA');
  await assertSucceeds(addDoc(collection(db, 'tenants/acme/orders'), newOrder('new')));
  await assertSucceeds(addDoc(collection(db, 'tenants/acme/orders'), { ...newOrder('new'), orderType: 'regular' }));
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), newOrder('hold')));
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), newOrder('project')));
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), newOrder('accepted')));
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), { ...newOrder('new'), orderType: 'project' }));
  await assertFails(addDoc(collection(as('mgrB'), 'tenants/acme/orders'), newOrder('new')));
  // same transaction flow as office (counter + order)
  const metaRef = doc(db, 'tenants/acme/meta/orderCounter');
  const orderRef = doc(collection(db, 'tenants/acme/orders'));
  await assertSucceeds(runTransaction(db, async (tx) => {
    const m = await tx.get(metaRef);
    const n = m.exists() ? m.data().count + 1 : 1;
    tx.set(metaRef, { count: n, fy: '2627' });
    tx.set(orderRef, { ...newOrder('new'), orderType: 'regular' });
  }));
  await assertSucceeds(addDoc(collection(db, 'tenants/acme/customers'), { name: 'New', phone: '9000000001', createdAt: serverTimestamp() }));
  await assertSucceeds(addDoc(collection(db, 'tenants/acme/laminates'), { name: 'AHG 143', createdAt: serverTimestamp() }));
  await setGodownCreate('acme', false);
});
test('order number transaction works for office (the v1.3.28 create flow)', async () => {
  const db = as('officeA');
  const metaRef = doc(db, 'tenants/acme/meta/orderCounter');
  const orderRef = doc(collection(db, 'tenants/acme/orders'));
  await assertSucceeds(runTransaction(db, async (tx) => {
    const m = await tx.get(metaRef);
    const n = m.exists() ? m.data().count + 1 : 1;
    tx.set(metaRef, { count: n, fy: '2627' });
    tx.set(orderRef, newOrder('new'));
  }));
});
test('godown staff (manager): accept new, dispatch ready — nothing else', async () => {
  const db = as('mgrA');
  await assertFails(updateDoc(doc(db, 'tenants/acme/orders/o_new'), { status: 'dispatched', vehicleNo: 'X', dispatchedAt: serverTimestamp(), timeline: [] }));
  await assertFails(updateDoc(doc(db, 'tenants/acme/orders/o_new'), { status: 'accepted', acceptedAt: serverTimestamp(), timeline: [], customer: { name: 'hacked' } }));
  await assertSucceeds(updateDoc(doc(db, 'tenants/acme/orders/o_new'), { status: 'accepted', acceptedAt: serverTimestamp(), timeline: [{ action: 'Accepted' }] }));
  await assertSucceeds(updateDoc(doc(db, 'tenants/acme/orders/o_ready'), { status: 'dispatched', vehicleNo: 'MH-04-AB-1234', dispatchedAt: serverTimestamp(), timeline: [] }));
  await assertFails(updateDoc(doc(db, 'tenants/acme/orders/o_prep'), { status: 'cancelled' }));
});
test('godown floor: accepted→prep, prep→ready only', async () => {
  const db = as('floorA');
  await assertSucceeds(updateDoc(doc(db, 'tenants/acme/orders/o_accepted'), { status: 'prep', prepAt: serverTimestamp(), timeline: [] }));
  await assertSucceeds(updateDoc(doc(db, 'tenants/acme/orders/o_prep'), { status: 'ready', rollsPacked: 3, readyAt: serverTimestamp(), timeline: [] }));
  await assertFails(updateDoc(doc(db, 'tenants/acme/orders/o_ready'), { status: 'dispatched', vehicleNo: 'X', dispatchedAt: serverTimestamp(), timeline: [] }));
});
test('admin can cancel; nobody can delete orders', async () => {
  await assertSucceeds(updateDoc(doc(as('adminA'), 'tenants/acme/orders/o_ready'), { status: 'cancelled', cancelReason: 'Other' }));
  await assertFails(deleteDoc(doc(as('adminA'), 'tenants/acme/orders/o_ready')));
});

// ── Server-side validation ────────────────────────────────────────────────────
test('validation: junk or oversized orders, customers and notes are refused', async () => {
  const db = as('officeA');
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), { ...newOrder('new'), customer: { name: 'x'.repeat(121), phone: '1' } }));
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), { ...newOrder('new'), items: Array(201).fill({ laminate: 'A', qty: 1 }) }));
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), { ...newOrder('new'), vehicleNo: 'x'.repeat(31) }));
  await assertFails(addDoc(collection(db, 'tenants/acme/orders'), { ...newOrder('new'), customer: 'not a map' }));
  await assertFails(updateDoc(doc(as('adminA'), 'tenants/acme/orders/o_ready'), { status: 'teleported' }));
  await assertFails(updateDoc(doc(as('floorA'), 'tenants/acme/orders/o_prep'), { status: 'ready', rollsPacked: -5, readyAt: serverTimestamp(), timeline: [] }));
  await assertFails(addDoc(collection(db, 'tenants/acme/customers'), { name: 'C', phone: 'x'.repeat(21) }));
  await assertFails(addDoc(collection(db, 'tenants/acme/notes'), { text: 'x'.repeat(2001), priority: 'normal', createdByUid: 'officeA' }));
  await assertFails(addDoc(collection(db, 'tenants/acme/notes'), { text: 't', priority: 'nuclear', createdByUid: 'officeA' }));
  await assertSucceeds(addDoc(collection(db, 'tenants/acme/orders'), { ...newOrder('new'), items: [{ laminate: 'A', qty: 1 }], notes: ['n'], vehicleNo: '', source: 'Call', createdBy: 'Om', orderType: 'regular' }));
});

// ── Error logs ────────────────────────────────────────────────────────────────
const errLog = (uid, extra = {}) => ({ uid, name: 'n', role: 'floor', tenantId: 'acme', kind: 'crash', message: 'boom',
  code: '', stack: '', extra: '{}', version: 'v1', ua: 'ua', at: serverTimestamp(), ...extra });
test('errorLogs: staff file reports about themselves; only superadmin reads', async () => {
  await assertSucceeds(addDoc(collection(as('floorA'), 'errorLogs'), errLog('floorA')));
  await assertFails(addDoc(collection(as('floorA'), 'errorLogs'), errLog('adminA')));              // pretending to be someone else
  await assertFails(addDoc(collection(as('floorA'), 'errorLogs'), errLog('floorA', { evil: 'x' }))); // extra fields
  await assertFails(addDoc(collection(as('floorA'), 'errorLogs'), errLog('floorA', { message: 'x'.repeat(501) })));
  await assertFails(addDoc(collection(anon(), 'errorLogs'), errLog('nobody')));
  await assertFails(getDocs(collection(as('adminA'), 'errorLogs')));
  await assertSucceeds(getDocs(collection(as('super'), 'errorLogs')));
});

// ── Customers, laminates, notes ───────────────────────────────────────────────
test('customers: office adds (godown staff only with switch on), only admin renames, phone locked', async () => {
  await assertSucceeds(addDoc(collection(as('officeA'), 'tenants/acme/customers'), { name: 'New', phone: '9000000000', createdAt: serverTimestamp() }));
  await assertFails(addDoc(collection(as('floorA'), 'tenants/acme/customers'), { name: 'New', phone: '9000000002' }));
  await assertFails(updateDoc(doc(as('mgrA'), 'tenants/acme/customers/c1'), { name: 'X' }));
  await assertFails(updateDoc(doc(as('officeA'), 'tenants/acme/customers/c1'), { name: 'X' }));
  await assertSucceeds(updateDoc(doc(as('adminA'), 'tenants/acme/customers/c1'), { name: 'Renamed' }));
  await assertSucceeds(updateDoc(doc(as('adminA'), 'tenants/acme/customers/c1'), { name: 'Renamed 2', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as('adminA'), 'tenants/acme/customers/c1'), { name: 'R3', updatedAt: serverTimestamp(), phone: '9111111111' }));
  await assertFails(updateDoc(doc(as('adminA'), 'tenants/acme/customers/c1'), { phone: '9111111111' }));
});
test('laminates: office/admin add (godown staff only with switch on), floor cannot', async () => {
  await assertSucceeds(addDoc(collection(as('officeA'), 'tenants/acme/laminates'), { name: 'AHG 142', createdAt: serverTimestamp() }));
  await assertFails(addDoc(collection(as('floorA'), 'tenants/acme/laminates'), { name: 'X' }));
});
test('notes: create as self, edit own only, admin may delete any, godown read-only', async () => {
  await assertSucceeds(addDoc(collection(as('officeA'), 'tenants/acme/notes'), { text: 't', priority: 'urgent', createdByUid: 'officeA', createdAt: serverTimestamp() }));
  await assertFails(addDoc(collection(as('officeA'), 'tenants/acme/notes'), { text: 't', priority: 'normal', createdByUid: 'adminA' }));
  await assertFails(addDoc(collection(as('mgrA'), 'tenants/acme/notes'), { text: 't', priority: 'normal', createdByUid: 'mgrA' }));
  await assertSucceeds(getDocs(collection(as('mgrA'), 'tenants/acme/notes')));
  await assertSucceeds(updateDoc(doc(as('officeA'), 'tenants/acme/notes/n_office'), { text: 'edited', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as('adminA'), 'tenants/acme/notes/n_office'), { text: 'admin edit' }));
  await assertSucceeds(deleteDoc(doc(as('adminA'), 'tenants/acme/notes/n_office2')));
});

// ── Super admin ───────────────────────────────────────────────────────────────
test('superadmin manages tenants and users; tenant admin cannot', async () => {
  await assertSucceeds(getDocs(collection(as('super'), 'tenants')));
  await assertSucceeds(setDoc(doc(as('super'), 'tenants/gamma'), { name: 'Gamma', city: 'Nashik', active: true }));
  await assertSucceeds(updateDoc(doc(as('super'), 'tenants/gamma'), { active: false }));
  await assertSucceeds(getDocs(query(collection(as('super'), 'users'), where('tenantId', '==', 'acme'))));
  await assertFails(getDocs(collection(as('adminA'), 'tenants')));
  await assertFails(updateDoc(doc(as('adminA'), 'tenants/acme'), { active: true }));
});

// ── Device limits (v1.3.44) ───────────────────────────────────────────────────
// Logins carry a deviceId claim stamped by the registerDevice function; the device
// must be on the user's list in userDevices/{uid}.
const asDevice = (uid, deviceId) => env.authenticatedContext(uid, { deviceId }).firestore();
test('device lists: seeded', () => env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'userDevices/officeA'), { uid: 'officeA', tenantId: 'acme', devices: { 'dev-office-1': { label: 'Phone' } } });
  await setDoc(doc(db, 'userDevices/adminB'), { uid: 'adminB', tenantId: 'beta', devices: {} });
}));
test('device: a listed device can read its business data', () =>
  assertSucceeds(getDoc(doc(asDevice('officeA', 'dev-office-1'), 'tenants/acme/orders/o_new'))));
test('device: a removed (unlisted) device can read nothing, not even its profile', async () => {
  await assertFails(getDoc(doc(asDevice('officeA', 'dev-gone'), 'tenants/acme/orders/o_new')));
  await assertFails(getDoc(doc(asDevice('officeA', 'dev-gone'), 'users/officeA')));
});
test('device: a stamp with no device list at all is refused', () =>
  assertFails(getDoc(doc(asDevice('mgrA', 'dev-x'), 'tenants/acme/orders/o_new'))));
test('device: a removed device can still read its own list (to show why it was logged out)', () =>
  assertSucceeds(getDoc(doc(asDevice('officeA', 'dev-gone'), 'userDevices/officeA'))));
test('device: staff cannot read another person\'s device list', () =>
  assertFails(getDoc(doc(as('mgrA'), 'userDevices/officeA'))));
test('device: admin lists own business device lists, not another business\'s', async () => {
  await assertSucceeds(getDocs(query(collection(as('adminA'), 'userDevices'), where('tenantId', '==', 'acme'))));
  await assertFails(getDocs(query(collection(as('adminA'), 'userDevices'), where('tenantId', '==', 'beta'))));
});
test('device: nobody writes device lists from the app (only the Cloud Function)', async () => {
  await assertFails(setDoc(doc(as('officeA'), 'userDevices/officeA'), { uid: 'officeA', tenantId: 'acme', devices: { a: {}, b: {}, c: {} } }));
  await assertFails(updateDoc(doc(as('adminA'), 'userDevices/officeA'), { devices: {} }));
  await assertFails(setDoc(doc(as('super'), 'userDevices/officeA'), { devices: {} }));
});
test('device: admin cannot change device limits (tenant) or a person\'s own limit', async () => {
  await assertFails(updateDoc(doc(as('adminA'), 'tenants/acme'), { deviceLimits: { admin: 50 } }));
  await assertFails(updateDoc(doc(as('adminA'), 'users/officeA'), { deviceLimit: 50 }));
  await assertSucceeds(updateDoc(doc(as('super'), 'users/spareA'), { deviceLimit: 3 }));
});

// Phase 2: strictDevices() returns true
test('device (strict rules): unstamped logins get nothing; listed devices work', async () => {
  const strictRules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
    .replace(/function strictDevices\(\) \{\s*return false;/, 'function strictDevices() {\n      return true;');
  if (!strictRules.includes('return true;')) throw new Error('strict switch not found');
  const strict = await initializeTestEnvironment({ projectId: 'dispatchpro-rules-strict', firestore: { rules: strictRules } });
  try {
    await strict.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'tenants/acme'), { name: 'Acme', active: true });
      await setDoc(doc(db, 'users/officeA'), { name: 'o', email: 'o@x.test', role: 'office', tenantId: 'acme' });
      await setDoc(doc(db, 'tenants/acme/orders/o1'), { status: 'new' });
      await setDoc(doc(db, 'userDevices/officeA'), { uid: 'officeA', tenantId: 'acme', devices: { 'dev-1': { label: 'Phone' } } });
    });
    await assertFails(getDoc(doc(strict.authenticatedContext('officeA').firestore(), 'tenants/acme/orders/o1')));
    await assertFails(getDoc(doc(strict.authenticatedContext('officeA').firestore(), 'users/officeA')));
    await assertSucceeds(getDoc(doc(strict.authenticatedContext('officeA', { deviceId: 'dev-1' }).firestore(), 'tenants/acme/orders/o1')));
    await assertFails(getDoc(doc(strict.authenticatedContext('officeA', { deviceId: 'dev-2' }).firestore(), 'tenants/acme/orders/o1')));
  } finally { await strict.cleanup(); }
});
