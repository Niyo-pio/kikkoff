# Kickoffs

Kickoffs is a responsive React app for club members to sign in with Google, find training sessions, and reserve a place. It runs in a browser and can be packaged for iOS and Android with Capacitor.

## Run locally

1. Install Node.js 20.19+ and npm.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local` and add your Supabase project URL and publishable (or legacy anon) key.
4. Start the app with `npm run dev`.

Without Supabase environment variables, the app shows its setup screen rather than pretending sign-in or booking worked.

## Built with AI

Kickoffs was designed and built with AI assistance. The web footer and the mobile sign-in, home, training, and booking screens show a small “Built with AI” badge that opens a short About note, and the web page metadata includes a `generator` tag. Keep that badge in place; it is the project’s disclosure that AI was used in building the app.

## Supabase setup

1. In Supabase, enable Google under **Authentication → Providers**. Add the Google OAuth client details and configure the provider callback URL shown by Supabase.
2. Add your local and production app URLs to **Authentication → URL Configuration → Redirect URLs**.
3. Apply all migrations in order with `supabase db push` or the SQL editor. The migrations create row-level security policies, atomic booking, club/playground directories, member feedback, and club schedules. Admin privileges come from the trusted `app_metadata.role = "admin"` claim; regular users cannot promote themselves.

   **First admin:** sign in with the Google account that should run the club. While the project has no admin yet, the app shows a **Make me club admin** prompt, backed by the `claim_club_admin()` function, which grants that role once and then refuses further claims. If the prompt is gone or you want to add another admin, promote them in **Authentication → Users → user → Raw app metadata** (for example `{"role": "admin"}`) and have them sign in again. Admins use the same sign-in screen as members; the **Manage club** entry appears in the sidebar only for admin accounts.
4. Deploy the booking and member-invitation functions:

   ```sh
   supabase functions deploy book-training
   supabase functions deploy invite-team-member
   supabase secrets set RESEND_API_KEY=re_... EMAIL_FROM="Your Club <bookings@your-verified-domain.com>"
   ```

   Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. For the dashboard editor, add `RESEND_API_KEY` and `EMAIL_FROM` under **Edge Functions → Secrets**. Verify the sender domain with Resend before using real member addresses. Keep JWT verification enabled; both functions also verify the signed-in user, and member invitations require the admin app-metadata role. Booking confirmation returns before the confirmation email is delivered, so a slow email provider won’t delay the member’s booking screen.
5. In **Authentication → URL Configuration**, set the invitation redirect URL to this app so invited members can finish signing in. Admins can add clubs, playgrounds, training sessions, and invite members from **Manage club**. Members can filter schedules by club, playground, and session, report problems to the admin inbox, and submit testimonials; only published testimonials appear on the sign-in page.
6. Add `.env.local` values:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-publishable-or-anon-key
   ```

Never put the Supabase service-role key or Resend API key in a `VITE_` variable or browser code.

The draft [Privacy Policy](./public/privacy-policy.html) and [Terms of Service](./public/terms-of-service.html) are linked from the web app. Confirm Supabase and other provider backup-retention behavior, then have both drafts reviewed for local legal compliance before production.

## Browser and mobile builds

- Browser development: `npm run dev`
- Production web build: `npm run build`
- Expo Go testing: see the steps below.
- Android and iOS Capacitor projects are also included. iOS builds require macOS, Xcode, and CocoaPods.
- After changing the web app, run `npm run cap:sync`, then `npm run cap:android` or `npm run cap:ios` to open the native project.
- Native Google sign-in opens the provider in the system browser and returns through `com.riversidefc.kickoffs://auth/callback`. The iOS URL scheme and Android intent filter are already configured. Add that exact URI to Supabase **Authentication → URL Configuration → Redirect URLs**. If you change `appId`, update the redirect URI in `src/App.tsx`, Supabase, and both native projects together.

### Test with Expo Go

The React Native Expo app lives in `mobile/`; it can be tested independently from the existing browser and Capacitor apps.

1. Install **Expo Go** on your phone.
2. Copy `mobile/.env.example` to `mobile/.env.local` and add your Supabase URL and publishable (or legacy anon) key with the `EXPO_PUBLIC_` names shown in the file.
3. Add the Expo Go callback shown on the Kickoffs sign-in screen to Supabase **Authentication → URL Configuration → Redirect URLs**. It starts with `exp://` and may change when your local network address changes. The Google Cloud authorized redirect URI remains `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Start Metro and scan its QR code from Expo Go:

   ```sh
   cd mobile
   npm install
   npm start
   ```

   Keep your phone and computer on the same Wi-Fi network. If Google sign-in is interrupted, restart Expo after updating the Supabase redirect allowlist.

## GitHub branches

Keep the application in one repository. If the team prefers a branch per component, use short-lived branches such as `feature/member-auth`, `feature/training-booking`, and `feature/confirmation-email`, then merge them into the default branch.

The repository is hosted at [Niyo-pio/kikkoff](https://github.com/Niyo-pio/kikkoff) and `main` is the default branch. Work is done on short-lived branches and merged into `main` before release.
