# Security checklist

For browser-only apps on Firebase, the security rules are the server. Most generic
"web security" lists (SQL injection, CSRF, cookies, CORS, server env vars) don't
apply. Say N/A and why, rather than inventing work.

## Authentication and access
- [ ] Every collection has rules; nothing is `allow read, write: if true` or "any signed-in user".
- [ ] Roles come from a server-side profile doc (`users/{uid}`), never from the client.
- [ ] Users can't change their own role, tenant or `disabled` flag. Admins can only touch their own tenant.
- [ ] Field-level limits: low-privilege roles can only change their step's fields (`changedOnly([...])`) and only make the allowed status move (`statusMove(from, to)`).
- [ ] Deactivated users and inactive tenants are blocked **in the rules**, not just in the UI.
- [ ] Multi-tenant: every rule checks `member(t)`; one tenant can never read another.
- [ ] Rules tests exist (`@firebase/rules-unit-testing`) and cover each role, allowed and denied.
- [ ] Minimum password length is 8 or more in the app. The owner also sets it in Firebase Auth → Settings → Password policy.
- [ ] A "Forgot password?" flow exists and gives the same message whether or not the email exists.
- [ ] Email-enumeration protection is on (Firebase Auth → Settings → User actions; on by default for projects since Sept 2023).

## Server-side validation (rules)
- [ ] Types and sizes are checked for every written field: strings `is string && size() <= N`, lists `size() <= N`, enums `in [...]`, numbers in range.
- [ ] The rules use `.get(field, default)` so existing documents still pass.
- [ ] Inputs have a matching `maxlength`, so staff never hit a confusing denial.
- [ ] A forced oversized write from the browser console is refused (test it).

## XSS
- [ ] Every value put into `innerHTML` or a template string goes through `esc()`, **including** laminate and product names, labels, notes, vehicle numbers, and names in charts or tooltips.
- [ ] Values put inside inline `onclick="fn('...')"` use a JS-safe encoder (`jsArg`). Prefer `data-` attributes.
- [ ] A test seeds `<img src=x onerror=...>` into every free-text field, opens every screen for every role, and checks it shows as text and never runs.

## Browser hardening (GitHub Pages can't set headers, so use meta tags)
- [ ] Content-Security-Policy meta: `default-src 'self'`, scripts only from self plus gstatic (and the reCAPTCHA origin if App Check is on), `connect-src` limited to the Firebase hosts, `object-src 'none'`, `base-uri 'self'`.
- [ ] Referrer-Policy meta: `strict-origin-when-cross-origin`.
- [ ] Frame guard: hide the page first, then try to break out (`if (top !== self) { hide; try { top.location = location } catch {} }`). Chrome silently blocks the break-out, so hiding is the real protection.
- [ ] No third-party CDNs for app code: self-host libraries (e.g. `vendor/chart-x.y.z.umd.js`) or pin them with SRI.
- [ ] The test suite runs with the production CSP and checks for zero "Refused to…" console errors.

## Secrets and exposure
- [ ] A Firebase web `apiKey` is public by design. That's not a leak. **Owner action:** restrict it (Google Cloud console → APIs & Services → Credentials → Browser key → websites `yourdomain/*`, `project.firebaseapp.com/*`).
- [ ] Scan git history for real secrets (service-account JSON, private keys, tokens):
  ```bash
  git log -p | grep -iE "private_key|BEGIN .*PRIVATE|secret|token|password" | head
  ```
- [ ] GitHub Pages publishes **every tracked file**. Exclude internal notes, tests and rules with `_config.yml` `exclude:`, which needs Jekyll, so remove `.nojekyll`. Verify with a local Jekyll build that the app files come out byte-identical.
- [ ] Public repo? Check there's nothing sensitive in it. Otherwise make it private (Pages on a private repo needs GitHub Pro).
- [ ] **Owner action:** GitHub → Settings → Pages → tick "Enforce HTTPS".

## Abuse
- [ ] App Check (reCAPTCHA v3) is wired in. Ship it switched off behind a site-key constant and give the owner the steps.
- [ ] Firebase Auth's built-in sign-in throttling covers login rate limiting. Don't build your own.
- [ ] Budget alert in Google Cloud Billing (see data-and-cost.md).
