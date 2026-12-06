# Testing setup (Firebase web apps)

Reference implementation: `e2e/` in the DispatchPro repo. Copy that folder into a
new app and change the project id, seed data and checks.

## Rules tests
- `@firebase/rules-unit-testing` with `node --test`, against the Firestore emulator.
- One test per role per rule: an allowed case (`assertSucceeds`) and a denied case (`assertFails`).
- Seed with `withSecurityRulesDisabled`.

## Browser tests (Playwright + emulators)
- `fbentry.js` re-exports the Firebase SDK, but wraps `getAuth`, `getFirestore` and `initializeFirestore` to connect to the emulators. Bundle it with esbuild into `fb.js`.
- Route the app's gstatic Firebase URLs: serve `fb.js` at `firebase-app.js`, and have the other module URLs `export * from` that same URL, so they all share one SDK instance.
- Serve the repo with a static server on 127.0.0.1:5173. Rewrite only the CSP `connect-src` in the HTML route to add the emulator ports.
- Launch Chromium with `--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights`. Otherwise it blocks loopback calls from a rewritten page.
- Use `serviceWorkers: 'block'`, `timezoneId: 'Asia/Kolkata'` and a phone viewport.
- Each run wipes the emulators through their REST endpoints and seeds fresh data:
  - users of every role;
  - records in every status;
  - hostile strings (XSS);
  - old records outside the cache window.
- Check:
  - each role's workflow end to end;
  - that the rules deny cross-role actions from a real page;
  - two phones racing on the same record;
  - XSS on every screen;
  - no CSP violations;
  - framing;
  - oversized forced writes;
  - read counts from console logs.
- `shots.cjs`: screenshot every tab for every role, plus key modals. Close modals between shots.

## Environment notes
- The emulators need Java 11+. Start them with `npx firebase emulators:start --only auth,firestore`.
- Collect page errors and console errors and print them at the end of the run.
