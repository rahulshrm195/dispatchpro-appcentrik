# DispatchPro — Backlog

The pending review list, written after v1.3.29 (5 Dec 2026). To resume in a new
Claude session, say: **"work through BACKLOG.md"**.

Already done: v1.3.28 fixed the earlier review's items 1–6, and v1.3.29 fixed items 7–9. Items 1–9 were:
apostrophes in names, duplicate order numbers, NaN in Reports, missing Hold and
Project orders, committed and deployed Firestore rules, tenant deactivation,
XSS, read costs, and Reports older than 60 days.

## 1. Code fixes (planned as v1.3.30)

- [x] *(Done in v1.3.32.)* **The Orders tab opens on yesterday between 00:00 and 05:30 IST.** The
  default `filterDate` uses UTC: `new Date().toISOString()` in `index.html`.
  Use `getTodayStr()` instead.
- [ ] **Status buttons fail silently.** Accept, Start Packing, Mark Ready and
  Dispatch call `updateDoc` with no try/catch. Show an error toast on failure,
  for example on a dropped connection or a rules denial.
- [ ] **Missing app icons.** `manifest.json` lists eight sizes (72–512), but `icons/`
  only has 192 and 512. Generate the missing sizes or trim the manifest.
- [ ] **Deleting a tenant doesn't delete its data.** The confirmation says
  everything is erased, but `tenants/{t}/orders`, `customers`, `laminates`,
  `notes` and `meta` stay in Firestore. Either delete them for real (batched)
  or reword the warning.

## 2. Data safety

- [ ] **Backups.** Turn on Firestore point-in-time recovery and/or scheduled
  backups in the Firebase or Google Cloud console.
- [ ] **No record of order edits.** An admin can edit a whole order and nothing
  records what changed. Consider adding edit entries to `timeline`.

## 3. Abuse and access

- [ ] **Firebase App Check is not set up.** Without it, anyone with the public
  config can run scripts against the project. The rules still limit what those
  scripts can do.
- [ ] **No "Forgot password" option.** Add `sendPasswordResetEmail` on the login
  screen.
- [ ] **Login hardening.** Review the Firebase Auth password policy and turn on
  email-enumeration protection.

## 4. Reliability in the godown

- [x] *(Done in v1.3.32: persistent cache is on; still test on a real phone with weak signal.)* **No offline cache.** Turn on Firestore's offline cache
  (`persistentLocalCache`), then test on a real phone with weak signal.
- [ ] **Two people acting on the same order.** Test what happens when two
  managers tap Accept on the same order at once, and make sure the second one
  gets a clear message.

## 5. Cost and monitoring

- [ ] **No budget alert.** Set one on the Blaze plan in Google Cloud Billing.
- [ ] **Check the v1.3.29 savings.** Watch reads per day in the Firebase console
  over the next week.
- [ ] **No error reporting.** Add lightweight error reporting, for example
  logging `window.onerror` and failed writes to a Firestore collection or a
  hosted service.

## 6. Business and legal

- [ ] **Personal data.** Customer phone numbers are covered by India's DPDP Act
  2023. Add a privacy note and decide on a data-retention policy.
- [ ] **Financial-year rollover.** Check that the order counter
  (`DP-YYYY-NNNN`, `meta/orderCounter.fy`) resets correctly on 1 April.

## 7. Usability

- [ ] **Real devices.** Test on the client's actual phones: older Android, small
  screens, and iPhone home-screen mode.
- [ ] **Large data.** Check Customers and Reports performance with a few
  thousand records.
