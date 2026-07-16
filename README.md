# Budget Ngani

A responsive household budget tracker designed for quick iPhone entry and a wider desktop workspace. Budget Ngani tracks payday-cycle category limits, account balances, expenses, transfers, review items, reconciliation adjustments, and cycle summaries.

Use Node.js 22 for local development. The build helper automatically uses Node 22 when a newer local Node version is detected.

## Local preview

```bash
npm install
npm run dev
```

Without Firebase variables, the app opens in local preview mode with realistic sample data. Preview changes stay in that browser and can be reset from Settings.

## Connect Firebase

1. Create a Firebase project on the Spark plan.
2. Enable Firestore in production mode.
3. In Authentication, enable Email/Password and Email link sign-in.
4. Add the Firebase Hosting domain to Authentication's authorized domains.
5. Copy `.env.example` to `.env.local` and fill in the web-app configuration, owner email, and final HTTPS site URL.
6. Replace `REPLACE_WITH_OWNER_EMAIL` in `firestore.rules` with the same lowercase email address.
7. Sign in to Firebase once, then deploy the rules and static site.

```bash
npx firebase login
npm run deploy
```

The deployment command builds the production output in `dist/client`, publishes
the Firestore rules, and deploys Firebase Hosting to the project selected in
`.firebaserc`. To deploy only one part later, use `npm run deploy:hosting` or
`npm run deploy:rules`.

After the owner signs in with an email link, Settings can attach a six-digit
owner PIN to the same verified Firebase account. The PIN is stored by Firebase
Authentication and can then be used as the faster Home Screen sign-in method.

## Home Screen app

The web manifest uses standalone display mode, so adding the production site to
an iPhone or iPad Home Screen opens Budget Ngani as an app instead of a browser
bookmark. Existing Home Screen shortcuts may need to be removed and added again
after a deployment that changes the manifest.

## Checks

```bash
npm test
npm run lint
npm run build
```

All monetary values are stored as integer centavos. Dates are recorded in Asia/Manila time.
