# Unslop checklist

"Slop" is what makes an app look stitched together. Usual signs: emoji
everywhere, every screen styled by hand, copy-pasted markup, chatty or
inconsistent wording. Fix it without changing workflows. Staff should only notice
that it looks calmer and reads better.

## Before you start
- [ ] Take screenshots of every screen for every role, with realistic sample data
  (`e2e/shots.cjs` pattern). Make contact sheets and look at them all together.
  Slop shows when you see the screens side by side.
- [ ] Measure:
  - emoji count in the source (outside the changelog);
  - number of `style="` attributes;
  - functions defined but never referenced;
  - CSS classes never used.

## Visual
- [ ] Replace emoji used as icons (tab bar, empty states, buttons) with one line-icon set: inline SVG, `stroke="currentColor"`, a single `icon(name)` helper. Credit the icon source's licence in a comment.
- [ ] Buttons are text-only unless the icon adds meaning. Remove `→` arrows and ✓/▶/✅ prefixes.
- [ ] Toggle groups (A/B choices) share one style and one helper (`.seg-btn.on` plus `setSeg`), not a different colour per toggle.
- [ ] Header action buttons don't stretch (`flex: 0 0 auto`).
- [ ] Notes, alerts and info boxes use shared callout classes (`.callout-note/ok/err/info`), not one-off inline colours.
- [ ] Error toasts look different from success toasts (red, shown longer). Fix toast timers so a new toast isn't hidden early by an old timer.
- [ ] Badges sit next to their icon whatever the number of tabs (`left: calc(50% + 6px)`, not `right: 22%`).
- [ ] Don't introduce new layouts or colours in a cleanup pass. Use the existing tokens (`--accent`, `--text2`, …).

## Copy
- [ ] Short, plain and specific. "Enter the vehicle number", not "⚠ Please enter vehicle number!".
- [ ] Errors say what to do next: "…wasn't saved. Check your connection and try again."
- [ ] Correct plurals everywhere via a `plural(n, word)` helper (no "1 orders").
- [ ] One name per concept across the app. Pick the owner's word ("Businesses" over "Tenants", "Team" over "Users") and use it in tabs, titles, toasts and buttons.
- [ ] Empty states say what will appear and how: "Packed orders show up here".
- [ ] No filler like "Built with ❤️", "All caught up!" or exclamation marks.

## Code
- [ ] Collapse copy-pasted render blocks into helpers (e.g. three order-item lists became one `itemListHtml(items, {large, total})`).
- [ ] Delete dead functions and unused CSS (check that nothing builds class names dynamically first).
- [ ] Comments explain *why* (cost, races, time zones, privacy promises), not *what*. Delete ones that restate the next line ("// Update local cache", "// Delete tenant doc").
- [ ] No over-defensive code: `typeof` checks or guards on values that can't be missing in context. Keep `?.` and `|| ''` for Firestore data, since older docs can lack fields. An empty `catch {}` is fine only for best-effort cleanup; anything else must report.
- [ ] Code follows the patterns already in the repo, not a pasted-in generic style.
- [ ] Keep escaping intact while refactoring. Rerun the XSS test.
- [ ] Syntax-check the module script after big edits:
  ```bash
  node --check extracted.mjs
  ```

## After
- [ ] Update test selectors and toast regexes for the new wording. Run the full suite.
- [ ] Re-shoot every screen. Send the owner a before/after image of 4–5 key screens.
- [ ] Add a changelog entry in staff language.
