# Device limits: Cloud Functions

Each login can be used on a set number of devices (Super Admin → Businesses → Device limits,
and per person under Users). Two callable functions in `asia-south1`, used by `index.html`:

- `registerDevice({ deviceId, label, evict? })` checks the limit in a transaction on
  `userDevices/{uid}` and returns a login (custom token) stamped with the device ID, or
  `{ status: 'full', devices }` so the app can ask which device to log out.
- `removeDevice({ uid, deviceId })` for the person themself, their business's admin, or Super Admin.

`firestore.rules` refuses any request whose stamp is not on the user's list
(`deviceOk()`), and nobody can write `userDevices` from the app.

## One-time setup (owner, on the Mac)

1. The project must be on the Blaze plan (it is).
2. Let the functions sign logins. In Google Cloud console → IAM, find the
   **Default compute service account** (`482641616008-compute@developer.gserviceaccount.com`)
   and add the role **Service Account Token Creator**. Without it, `registerDevice` fails
   with "Permission iam.serviceAccounts.signBlob denied" and the app falls back to
   unstamped logins (phase 1 still works; phase 2 would block logins).
3. Set a budget alert: Google Cloud console → Billing → Budgets & alerts.

## Deploy

From a clone of the repo:

```bash
git pull
cd functions && npm install && cd ..
npx firebase-tools deploy --only functions --project dispatchpro-appcentrik
npx firebase-tools deploy --only firestore:rules --project dispatchpro-appcentrik
```

The first functions deploy may ask about an Artifact Registry cleanup policy: accept the
default (keeps storage costs near zero).

## Rollout phases

- **Phase 1 (this release):** `strictDevices()` in `firestore.rules` returns `false`. Devices
  are stamped as they open the app; logins without a stamp still work, so nobody is locked
  out while phones update. A device that was logged out elsewhere is already refused.
- **Phase 2:** after about a week, when Super Admin → Users shows devices for everyone who
  uses the app, change `strictDevices()` to `return true;`, run the rules tests and deploy the
  rules again. From then on a login without a stamp gets no data at all.

## Test

The browser tests start the Functions emulator with Auth and Firestore
(`cd e2e && npm run emulators`). Run `npm install` in `functions/` first.
