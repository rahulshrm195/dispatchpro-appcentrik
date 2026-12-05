# DispatchPro
### Laminate Order Management SaaS — by AppCentrik

A mobile-first PWA for managing laminate orders from creation to dispatch.

## Roles
- **Super Admin** — AppCentrik (you) — manage all tenants
- **Admin** — Business owner — manage users, view reports
- **Office Staff** — Create orders
- **Godown Manager** — Accept & dispatch orders
- **Godown Floor** — Pack orders, mark ready

## Tech Stack
- Firebase Auth + Firestore
- Vanilla JS PWA (single file)
- GitHub Pages hosting

## Setup
1. Push to GitHub repo
2. Enable GitHub Pages (root, main branch)
3. Add custom domain in repo settings
4. Create super admin in Firebase Auth console + Firestore `users` collection

## First Login Setup (Firebase Console)
1. Firebase Auth → Add user (your email + password)
2. Firestore → `users` collection → New doc with your UID:
   - name: "Rahul"
   - email: "your@email.com"
   - role: "superadmin"
   - tenantId: ""
   - tenantName: "AppCentrik"
3. Login → Create first tenant → Add users

## Domain
Hosted at: dispatchpro.appcentrik.in (or per-client subdomains)

## Firestore Security Rules
`firestore.rules` holds the server-side access rules (tenant isolation, roles,
deactivated users/tenants). The app's own role checks run in the browser only —
these rules are what actually protect client data.

Test before deploying (needs Node 18+ and Java 11+):
```bash
cd firestore-tests && npm install && npm test
```

Deploy (Firebase CLI, logged in to the `dispatchpro-appcentrik` project):
```bash
npx firebase-tools deploy --only firestore:rules --project dispatchpro-appcentrik
```
Firebase Console → Firestore → Rules keeps a history, so a deploy can be rolled back there.

## App Check (switched off until a key is added)
App Check makes Firebase accept requests only from this web app, not from scripts
that copy its public config.
1. Google Cloud console → **Security → reCAPTCHA** → *Create key*: type **Website**,
   domain `dispatchpro.appcentrik.in`, reCAPTCHA **v3** (score-based). Copy the **site key**.
2. Firebase console → **App Check** → *Apps* → the web app → **reCAPTCHA v3** → paste the
   **secret key** shown with the site key → Save.
3. Put the **site key** in `APP_CHECK_SITE_KEY` in `index.html` (it is public; safe to commit), release.
4. Watch Firebase console → App Check → **Metrics** for a few days; when almost all
   requests are "verified", press **Enforce** for Cloud Firestore (and Authentication).
   Don't enforce before that, or older app versions still on phones will be blocked.

## Error reports
Crashes and failed saves from staff phones are written to the `errorLogs` collection
(max 20 per phone per day) and listed in **Super Admin → Errors**.
