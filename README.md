# UniLife

For production setup, data transfer and recovery, see [Deploy UniLife](DEPLOY.md).

UniLife is a personal KNUST planner for lectures, tasks, revision, focus sessions, gaming and routines. The timetable uses Africa/Accra throughout.

## Run locally

Use Node 22.12 or newer. In this directory run:

```powershell
npm install
npm run dev
```

Open http://localhost:5173. Leave the environment variables empty for local mode. Planner data and the active timer persist in this browser. Supabase mode uses a separate account workspace. Existing local records stay in local mode.

```powershell
npm test
npm run lint
npm run build
npm run preview
```

Run `npm run test:browser` after building to exercise the production app with headless Edge on Windows. Set `UNILIFE_BROWSER` to a Chromium executable to use a different browser.

Preview serves the production build at http://localhost:4173. For Android installation, serve the production build from an HTTPS host and open the URL in Chrome. On Windows use the browser's Install app menu. The service worker caches the application shell. Local mode supports offline use after the first successful online load. Supabase mode needs connectivity to load and save account data. Reminders rely on UniLife running and on browser permission for system notifications. Sleeping devices and suspended tabs can delay or suppress delivery.

## Supabase accounts

1. Create a Supabase project. Open its SQL editor and execute [the initial migration](supabase/migrations/20261124000000_unilife.sql). Alternatively run `supabase link --project-ref YOUR_REF` then `supabase db push` from the project directory using the Supabase CLI.
2. In Authentication, enable email/password and set the Site URL to your app URL. For local development add `http://localhost:5173` to allowed redirects. Add your real HTTPS origin when deploying.
3. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` to your project URL and `VITE_SUPABASE_PUBLISHABLE_KEY` to your project publishable key. Restart Vite. Keep server secrets out of all `VITE_` variables.
4. Create a UniLife account and confirm the email if required. Sign in to initialize your planner.

Profiles track initialization. Separate tables store events, tasks, sessions, topics and preferences. Every public planner table has owner-scoped policies and a foreign key to the authenticated user. To verify isolation after deploying, create two accounts, create an event as the first, and use the second account's authenticated client to attempt select, update and delete by its known ID. Each should affect zero rows. Attempt an insert using the first user's ID and expect a policy error. [Supabase RLS documentation](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Google Calendar architecture

The migration reserves private connection and event-link tables. Server utilities prepare OAuth state and PKCE, generate stable export IDs and detect concurrent changes. OAuth endpoints, the calendar selector and the sync worker remain to be implemented. Creating credentials alone will leave calendar sync unavailable.

The planned callback is `https://<project-ref>.supabase.co/functions/v1/google-calendar/callback`. For a local Supabase stack use `http://localhost:54321/functions/v1/google-calendar/callback`. Register the exact URI of the environment hosting the callback. The service must use the same string for the authorization request and code exchange. For separate environments, use separate OAuth clients or register each callback explicitly.

1. In Google Cloud create a project and enable Google Calendar API.
2. Configure Google Auth Platform branding and audience. For an external test app, add the intended Google account under test users.
3. Create a Web application OAuth client and add the callback above under Authorized redirect URIs.
4. Once the service exists, configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` and `GOOGLE_TOKEN_ENCRYPTION_KEY` as server-side secrets. The planned service should use authenticated start requests, expiring one-use state bound to the user, PKCE, offline consent and encrypted refresh-token storage.
5. Request `calendar.calendarlist.readonly` for calendar selection and `calendar.events` for event reads and writes. The user authorizes access to their Google account. [Google OAuth web-server flow](https://developers.google.com/identity/protocols/oauth2/web-server) · [Calendar scopes](https://developers.google.com/workspace/calendar/api/auth)

The sync worker should select one writable calendar per connection, use calendar ID and Google event ID as its remote identity, and use a deterministic Google ID derived from the UniLife event UUID on export. Pull updates with paging, retain the sync token only after applying every page, and restart a full pull on HTTP 410. Save local and remote revision baselines, and require a choice when both sides change. Preserve Google recurrence rules and exceptions, and protect seeded lecture rows. Use restricted server access to the private tables.

## Planner scope

The ten supplied lecture blocks repeat weekly. The two compulsory sessions are marked. Tuesday and Wednesday choir are tentative, Saturday is confirmed, and choir end times are left open. Basketball stays proposed. Wake-up and bedtime start at 06:00 and 23:00. Study and gaming blocks can be planned at times you choose.

This version edits weekly activities as series. Attendance and missed status are available, and missed or skipped blocks can suggest an open slot for a one-off replacement. Per-occurrence attendance, individually checkable subtasks, per-event reminder rules and background push remain future work. Local unit tests cover the exact timetable, recurrence, choir conflicts and timer calculations.
