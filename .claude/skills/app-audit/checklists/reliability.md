# Reliability checklist

## Writes
- [ ] Every `updateDoc`, `setDoc` and `addDoc` is in try/catch with a visible error message. Silent failures were the most common bug.
- [ ] Status-changing buttons ignore double taps (a Set of busy ids) and disable while saving.
- [ ] On `permission-denied`, re-read the doc and tell the user what happened ("DP-0002 is already Accepted (by Ravi)") instead of a generic error.
- [ ] Counters (order numbers) are incremented in the **same transaction** as the record they label. Two people saving at once must never get the same number.
- [ ] Edits are recorded (a timeline entry saying what changed: "AHG 142 10→12, added X ×5").
- [ ] Destructive actions (delete business) need the exact name typed, and the wording says honestly what is and isn't deleted.

## Error reporting
- [ ] `logError(kind, err, extra)` writes to an `errorLogs` collection:
  - capped per phone per day;
  - fixed fields and size limits in the rules;
  - only the super admin can read or delete.
- [ ] Hook `window` `error` and `unhandledrejection` events.
- [ ] Every `onSnapshot` has an error callback, and every background `getDocs` catch reports the failure: `logError` plus a red toast once per session (`reportLoadError(kind, e, msg)`). A load that fails with only a `console.log` shows staff an incomplete list, or wrong report totals, as if it were complete. Grep for `console.log(` inside catch blocks and for `onSnapshot(` calls with no second callback.
- [ ] Test it: force a load to fail (deactivate the user after login, then open a tab that fetches on first open) and expect the red message. Also assert that no other page logged a load error during the run, to catch false alarms such as listeners closing on logout.
- [ ] The super admin has an Errors tab. Old reports are purged (90 days) to match the privacy notice.

## Time and dates (India)
- [ ] Never use `new Date().toISOString()` for "today". It's UTC, so 00:00–05:30 IST shows yesterday. Use a local date helper.
- [ ] Financial year rolls over on 1 April (IST). Test 31 Mar 23:59 and 1 Apr 00:01 for any FY-based numbering.
- [ ] Run tests with `timezoneId: 'Asia/Kolkata'`.

## Offline and devices
- [ ] Persistent Firestore cache is on. Test on a real phone with weak signal.
- [ ] The service worker is network-first for the app shell and never caches Firebase or googleapis requests.
- [ ] The manifest icon sizes listed actually exist.
- [ ] Notifications: handle `denied` (show how to fix) and `default` (offer to turn on). Never nag when granted.
- [ ] Real-device pass: older Android, small screen, iPhone home-screen mode.

## Tenancy and settings
- [ ] Per-tenant feature switches live on the tenant doc. Listen to them live, default to off, and enforce them in the rules too (e.g. `godownCanCreate(t)`).
- [ ] Turning a switch off closes any open form that depended on it.
