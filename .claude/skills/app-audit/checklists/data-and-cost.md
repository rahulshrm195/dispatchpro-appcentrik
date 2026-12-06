# Firestore reads and cost

DispatchPro went from about 190k reads a day to a fraction of that. Firestore charges
per document read, and the big costs are usually whole-collection listeners and
re-downloading closed records every time the app opens.

## Find the cost
- [ ] Ask for a screenshot of Firebase console → Firestore → Usage (reads, writes, deletes over 30 days).
- [ ] List every `onSnapshot` and `getDocs` call: which role runs it, how many docs it returns, and how often.
- [ ] Watch for listeners on whole collections (customers, products, history) that every role opens. Roles that don't need a collection shouldn't load it. Gate it on a feature switch.

## Fixes that worked
- [ ] **Live listeners only for open work** (e.g. orders not yet dispatched or cancelled). Closed records are fetched on demand.
- [ ] **Persistent cache:** `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })`, with a fallback to memory.
- [ ] **Delta sync in localStorage** for slow-changing lists:
  - keep `{docs, fullAt, mark}` per tenant and version;
  - on open, show the device copy, then query `updatedAt > mark` (or `createdAt` for append-only data);
  - do a full resync every 7 days;
  - take marks only from server-fetched docs (never from the phone clock or local estimates), floored at the window start.
- [ ] **Closed history:** cache the default window (e.g. 7 days) on the device. Each open, fetch only `dispatchedAt > markD` and `cancelledAt > markC`. Load older ranges on demand into memory only.
- [ ] **Pagination** for "Done" lists (`limit(20)` plus "Load 20 more"). Reset it when leaving the tab.
- [ ] **Reports** over long ranges query once per Apply, not live.
- [ ] Use `serverTimestamps: 'estimate'` when reading just-written docs, so new records don't show "null" times.
- [ ] Composite indexes: prefer single-field queries plus client-side filtering where the volume is small.

## Prove it
- [ ] Browser test with a large dataset (3,000 customers plus 3,000 orders): screen render times, search keystroke time, reads on reopen (should be ≤3 doc reads for history).
- [ ] Log reads per sync in the console (`History: delta sync, N doc reads`) so tests can assert them.

## Billing (owner actions)
- [ ] Find the plan: Firebase console → ⚙️ → Usage and billing (Spark is free; Blaze is pay-as-you-go).
- [ ] Monthly charges: console.cloud.google.com/billing → the billing account → **Reports** (by month) and **Transactions**.
- [ ] **Budget alert:** Billing → Budgets & alerts → Create budget, with emails at 50%, 90% and 100%.
- [ ] **Backups:** Firestore → Disaster recovery: daily backups plus point-in-time recovery.
