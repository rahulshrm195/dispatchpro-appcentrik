# DispatchPro — notes for Claude

Single-file PWA (`index.html`, Firebase Auth + Firestore), hosted on GitHub Pages
from `main` at dispatchpro.appcentrik.in. This is a **live, paid client app** —
every merge to `main` goes straight to production.

## Pull requests — standing instruction from the owner
- When the owner asks for a PR, **open it and then merge it yourself** via
  `gh api repos/{owner}/{repo}/pulls/{n}/merge -X PUT -f merge_method=merge`.
  Do not leave it for the owner to click "Merge".
- Only merge after the change has been tested (see below). If tests fail or
  something is uncertain, open the PR, do not merge, and explain why.
- After merging, confirm `APP_VERSION` on `main` matches the release.

## Releasing an app change
- Bump `APP_VERSION` / `APP_BUILD` and add a `CHANGELOG` entry at the top of the
  array in `index.html` (format: `v1.3.NN`).
- The What's New tab is visible to the Super Admin only; staff see the version
  next to "DispatchPro" in the top bar and on the login screen.
- `sw.js` is network-first, so no cache-name bump is needed.

## Firestore rules
- `firestore.rules` is deployed separately (not by merging). Test first:
  `cd firestore-tests && npm install && npm test` (needs Java 11+).
- The owner deploys with
  `npx firebase-tools deploy --only firestore:rules --project dispatchpro-appcentrik`
  from a clone of the repo on their Mac.
- Any app change that writes new fields or collections must be checked against
  the rules (manager/floor updates are restricted to specific fields).

## Cloud Functions (device limits)
- `functions/` holds `registerDevice` / `removeDevice` (asia-south1). Every login is
  stamped with a device ID and the rules check it (`deviceOk()`). See `functions/README.md`
  for the owner's deploy steps, the IAM role it needs and the phase 1 → phase 2 switch.
- The owner deploys functions from the Mac:
  `npx firebase-tools deploy --only functions --project dispatchpro-appcentrik`.
- Rules note: don't use `? :` on values that may be null in rules; write
  `(a && b) || (!a && c)`. A ternary let unstamped logins through in the emulator.

## Testing app changes
- Browser tests: `e2e/` (see `e2e/README.md`). Real `index.html` in Chromium
  against the Auth and Firestore emulators with the rules and CSP enforced. Run
  `npm test` there before any release and update text selectors when UI wording
  changes. `npm run shots` screenshots every screen for every role.

## Audits and reviews
- Use the `/app-audit` skill (`.claude/skills/app-audit/`). It holds the
  checklists for security, Firestore cost, reliability, privacy, unslop,
  release and testing. Copy that folder into other AppCentrik repos to reuse it.
