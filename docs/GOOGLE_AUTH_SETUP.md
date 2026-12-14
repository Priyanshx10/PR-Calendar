# Google sign-in setup

PR Calendar uses Auth.js with Google OAuth and encrypted, short-lived JWT sessions. No Google credential is stored in the repository.

## 1. Create Google OAuth credentials

In Google Cloud Console:

1. Create or select a project and configure the OAuth consent screen.
2. Create an OAuth client ID with application type **Web application**.
3. Add these authorized JavaScript origins:
   - `http://localhost:3000`
   - `https://pr-calendar.vercel.app`
4. Add these authorized redirect URIs:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://pr-calendar.vercel.app/api/auth/callback/google`

## 2. Configure environment variables

Set the following in Vercel → PR Calendar → Settings → Environment Variables for Production, Preview, and Development as appropriate:

- `AUTH_GOOGLE_ID`: Google OAuth client ID
- `AUTH_GOOGLE_SECRET`: Google OAuth client secret (encrypted)
- `AUTH_SECRET`: a unique random secret generated with `openssl rand -base64 32`
- `AUTH_URL`: `https://pr-calendar.vercel.app` for production

For local development, put the corresponding values in an untracked `.env.local` file. Never commit actual credentials.

## 3. Data and privacy boundary

Google sign-in identifies the account. Calendar entries are namespaced by the authenticated Google subject in browser localStorage, so separate accounts do not share the same local event list on the same browser. Events are not currently stored in a server database and will not sync across devices or browsers. Do not use this demo for sensitive or regulated data until server-side persistence, access controls, backups, and deletion workflows are added.

## 4. Verify

After setting the environment variables and redeploying:

1. Open the production site and choose **Continue with Google**.
2. Confirm the consent flow returns to PR Calendar.
3. Add an event, sign out, and sign in with another Google account; the first account's event must not appear.
4. Sign back in with the first account and confirm its event is still present in that browser.
