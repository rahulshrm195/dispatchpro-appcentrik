// DispatchPro device limits.
//
// Each login is limited to a number of devices (per business and role, or per person).
// registerDevice gives a device a login stamped with its device ID; Firestore rules refuse
// any request whose stamp is not on that user's list in userDevices/{uid}. Only these
// functions write userDevices, so the limit can't be skipped from a browser.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

initializeApp();
setGlobalOptions({ region: 'asia-south1', maxInstances: 10 });
const db = getFirestore();

// Used until Super Admin sets the business's own limits
const DEFAULT_LIMITS = { admin: 2, office: 2, manager: 4, floor: 2 };
const ID_RE = /^[A-Za-z0-9-]{16,64}$/;

function deviceList(devices) {
  return Object.entries(devices || {})
    .map(([id, d]) => ({ id, label: d.label || 'Unknown device', lastSeen: d.lastSeen?.toMillis?.() || 0 }))
    .sort((a, b) => a.lastSeen - b.lastSeen);
}

async function loadAccount(uid) {
  const user = await db.doc(`users/${uid}`).get();
  if (!user.exists) throw new HttpsError('permission-denied', 'No DispatchPro account for this login.');
  const u = user.data();
  if (u.disabled === true) throw new HttpsError('permission-denied', 'deactivated');
  let tenant = {};
  if (u.tenantId) {
    const t = await db.doc(`tenants/${u.tenantId}`).get();
    tenant = t.exists ? t.data() : {};
    if (tenant.active === false) throw new HttpsError('permission-denied', 'tenant-inactive');
  }
  return { u, tenant };
}

function limitFor(u, tenant) {
  if (u.role === 'superadmin') return Infinity;
  if (Number.isInteger(u.deviceLimit) && u.deviceLimit > 0) return u.deviceLimit;
  const t = tenant.deviceLimits?.[u.role];
  if (Number.isInteger(t) && t > 0) return t;
  return DEFAULT_LIMITS[u.role] || 2;
}

// data: { deviceId, label, evict?: [deviceId, ...] }
// → { status: 'ok', token } or { status: 'full', limit, mustRemove, devices }
exports.registerDevice = onCall(async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Log in first.');
  const { deviceId, label, evict } = req.data || {};
  if (typeof deviceId !== 'string' || !ID_RE.test(deviceId)) throw new HttpsError('invalid-argument', 'Bad device ID.');
  const name = typeof label === 'string' ? label.slice(0, 60) : 'Unknown device';
  const evictIds = Array.isArray(evict) ? evict.filter(e => typeof e === 'string').slice(0, 20) : [];

  const { u, tenant } = await loadAccount(uid);
  const limit = limitFor(u, tenant);
  // A stamped login may only renew its own device. A device that was logged out
  // elsewhere must log in again with the password to get back in.
  const stamped = req.auth.token.deviceId;
  if (stamped && stamped !== deviceId) throw new HttpsError('permission-denied', 'device-mismatch');

  const ref = db.doc(`userDevices/${uid}`);
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const devices = { ...(snap.exists ? snap.data().devices : {}) };
    const now = Timestamp.now();
    if (devices[deviceId]) {
      devices[deviceId] = { ...devices[deviceId], label: name, lastSeen: now };
    } else {
      if (stamped) throw new HttpsError('permission-denied', 'device-removed');
      evictIds.forEach(id => delete devices[id]);
      const count = Object.keys(devices).length;
      if (count >= limit) {
        return { status: 'full', limit, mustRemove: count - limit + 1, devices: deviceList(devices) };
      }
      devices[deviceId] = { label: name, addedAt: now, lastSeen: now };
    }
    tx.set(ref, { uid, tenantId: u.tenantId || null, devices });
    return { status: 'ok' };
  });
  if (result.status !== 'ok') return result;
  return { status: 'ok', token: await getAuth().createCustomToken(uid, { deviceId }) };
});

// data: { uid, deviceId } — the user themself, their business's admin, or Super Admin
exports.removeDevice = onCall(async (req) => {
  const caller = req.auth?.uid;
  if (!caller) throw new HttpsError('unauthenticated', 'Log in first.');
  const { uid, deviceId } = req.data || {};
  if (typeof uid !== 'string' || typeof deviceId !== 'string' || !ID_RE.test(deviceId)) throw new HttpsError('invalid-argument', 'Bad request.');
  if (caller !== uid) {
    const [me, them] = await Promise.all([db.doc(`users/${caller}`).get(), db.doc(`users/${uid}`).get()]);
    const m = me.data() || {}, t = them.data() || {};
    const allowed = m.disabled !== true && (m.role === 'superadmin'
      || (m.role === 'admin' && m.tenantId && m.tenantId === t.tenantId));
    if (!allowed) throw new HttpsError('permission-denied', 'Not allowed.');
  }
  await db.doc(`userDevices/${uid}`).update({ [`devices.${deviceId}`]: FieldValue.delete() }).catch(e => {
    if (e.code !== 5) throw e; // 5 = no device list yet: nothing to remove
  });
  return { status: 'ok' };
});
