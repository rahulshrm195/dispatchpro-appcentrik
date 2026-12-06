---
name: app-audit
description: Audit, harden and clean up an AppCentrik client app (new or existing), using the checklists built on DispatchPro. Use when asked to "audit this app", "analyse this repo", "is this ready for a client", "security check", "reduce Firebase reads/costs", "unslop", "work through the backlog", or when starting on a new AppCentrik app.
---

# AppCentrik app audit

A repeatable review for small paid client apps. These are usually single-file
PWAs or small web apps on Firebase (Auth + Firestore), hosted on GitHub Pages.
It came from DispatchPro (v1.3.27 to v1.3.37). Every item below was a real
problem there or a real fix.

## How to run it

1. **Understand before judging.** Read the project's CLAUDE.md, README and
   BACKLOG.md if present. Find:
   - the hosting and the release path (what makes a change go live);
   - the user roles;
   - the data model (collections and who writes which fields);
   - the security rules.
   Note anything the owner has said is live and paid.
2. **Baseline.** Before changing anything:
   - get the app running locally against emulators (see `checklists/testing.md`);
   - take screenshots of every screen for every role.
   Fix nothing you can't test.
3. **Walk the checklists** in this order and note each item as:
   **OK** / **Fix (code)** / **Owner action (console)** / **N/A (why)**.
   1. `checklists/security.md`: auth, rules, XSS, CSP, secrets, exposed files
   2. `checklists/data-and-cost.md`: Firestore reads, listeners, caching, indexes, billing
   3. `checklists/reliability.md`: failed writes, offline, races, error reporting, date and timezone traps
   4. `checklists/privacy.md`: India DPDP Act notice, retention, deletion
   5. `checklists/unslop.md`: emoji and icon clutter, copy, duplication, dead code, visual consistency
   6. `checklists/release.md`: versioning, changelog, rules-before-app deploy order, PR and merge rules
4. **Write the findings as a numbered BACKLOG.md**, grouped by those headings.
   Each item says what's wrong, where (`file:line`), and the fix. Ask the owner
   which to do first. Questions with options and a recommended choice work well
   with this owner.
5. **Fix in small releases.** For each release:
   - bump the version and add a plain-English changelog entry (what staff will notice);
   - tighten the rules and add rules tests for any new field or collection;
   - extend the browser tests for the change;
   - re-shoot the screenshots if the UI changed.
6. **Report.** Give a short table of what was done, what needs the owner in a
   console (with exact click paths), and what was N/A and why. Never call
   something done unless a test or screenshot shows it.

## House rules that apply to every AppCentrik app

- Live client apps: a merge to `main` is a production deploy. Test first.
- **Deploy security rules before the app code that needs them.** The owner deploys
  rules from their Mac:
  ```bash
  npx firebase-tools deploy --only firestore:rules --project <id>
  ```
  Wait for "rules deployed" before opening the PR.
- When the owner asks for a PR, open it **and merge it** (if the repo's CLAUDE.md
  says so), then confirm the live version number.
- The owner isn't a developer. Give console steps as exact click paths, and give
  commands in their own copyable blocks.
- Keep personal details out of anything sent to outside services.

## Patterns worth reusing

DispatchPro's `index.html` has working versions of these:
- `writeOrder()`: status writes with double-tap guard, clear error toast, and "already X — by Y"
- `logError()` + `errorLogs` rules + 90-day purge: lightweight crash and failed-save reporting
- `readSyncStore` / `writeSyncStore` / `patchSyncStore`: localStorage delta-sync to cut reads
- `esc()` / `jsArg()`: HTML and JS-argument escaping for template-string UIs
- `icon()`, `itemListHtml()`, `emptyState()`, `plural()`, `showToast(msg, 'error')`: UI helpers that replace emoji and copy-paste
- `e2e/`: Playwright against the Firebase emulators, with production CSP intact
