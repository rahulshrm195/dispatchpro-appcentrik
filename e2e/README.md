# DispatchPro browser tests

Runs the real `index.html` in Chromium against the Firebase Auth, Firestore and
Functions emulators, with `firestore.rules` enforced. Nothing touches the live project.
Needs Node 18+, Java 11+ (for the emulators) and Python 3.

```bash
(cd functions && npm install)                # Cloud Functions for the Functions emulator
cd e2e && npm install && npm run build      # build fb.js once (emulator-wired Firebase SDK)
npm run emulators                            # terminal 1
npm run serve                                # terminal 2 (serves the repo on 127.0.0.1:5173)
npm test                                     # terminal 3: ~80 checks, ends with "N/N passed"
npm run shots                                # screenshots of every screen for every role → e2e/shots/
npm run perf                                 # timings with 3,000 customers + 3,000 orders
```

On a Mac without Playwright's browser yet: `npx playwright install chromium`.

How it works:
- `fbentry.js` wraps `getAuth` / `getFirestore` / `initializeFirestore` so they
  connect to the emulators. esbuild bundles it into `fb.js`.
- The scripts serve `fb.js` at the real gstatic `firebase-app.js` URL (the other
  Firebase module URLs re-export it), so the app's Content Security Policy is
  tested unchanged. Only `connect-src` gets the local emulator ports added.
- Calls to the Cloud Functions URL are routed to the Functions emulator.
- Chromium is started with local-network checks off. Otherwise it blocks calls to
  127.0.0.1 from a page the test rewrote.
- Each run wipes the emulators and seeds its own data.

When you change UI text, update the matching `getByText(...)` or toast regex in
`e2e.cjs`.
