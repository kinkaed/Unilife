# Deploy UniLife on Render and Neon

This project is a migration copy. The original UniLife folder and its local browser storage are the rollback source. Local development continues to use browser storage with `npm run dev`. Optional legacy Supabase mode still uses the original frontend settings.

## First deployment

1. Create a **Free** Neon project and database. In the connection dialog copy the pooled connection URI as `DATABASE_URL` and the direct URI as `DIRECT_URL`. Keep both values private. Connections use TLS with certificate verification.
2. Create or select a **private** GitHub repository. Push this project's `main` branch to that repository. For an existing repository with history, merge the migration on a branch from its current history. Do not force-push.
3. In Render, choose **New → Blueprint**, authorize access to the repository, and select `main`. The blueprint declares one **Free** web service. Enter both Neon URLs in Render's secret fields before deploying. The same service serves the frontend and API, so no separate frontend URL or cross-origin configuration is required.
4. Open the assigned HTTPS URL. Render supplies the public origin automatically. Set `APP_ORIGIN` to the exact HTTPS origin only when using a custom domain. `VITE_HOSTED` is a build-time switch. Render sets `PORT`.
5. Look for `Neon schema applied` in startup logs, then check `/healthz` for HTTP 200. Register, sign in, create and edit a task, sign out, and verify the task after signing back in and after a service restart. Use a second account to check that its planner cannot see or change the first account's records.

Hosted accounts use scrypt password hashes and server-managed sessions in Neon. The browser receives a Secure, HttpOnly session cookie over HTTPS. The legacy Supabase account system remains available in development. Hosted registration currently has no verification email or password reset. Google Calendar remains unconnected.

## Transfer browser records

Run this copy with `npm run dev -- --port 5173 --strictPort` after stopping the original dev server. Open the same localhost address and browser profile used with the original app, then go to **Settings → Download planner backup**. Keep that file private. Sign into the hosted app and use **Settings → Import planner backup**. The import is transactional and preserves existing destination rows. It keeps source IDs for new records and skips exact duplicate events, including default timetable events already present. Browser records did not have database timestamps, so Neon assigns timestamps when it imports them. Active timer state remains device-local. Compare record counts and sample dates before relying on the hosted copy.

Existing Supabase sign-ins do not automatically transfer to the new account system. If you used a configured Supabase instance, sign into legacy mode and download the planner from Settings after it loads, then create a hosted account and import the backup. This browser import does not preserve Supabase account IDs or database timestamps. Contact the maintainer before cutting over any existing database where those identities or timestamps must be preserved.

## Redeploy and recover

Pushing to `main` triggers a Render build. The startup migration takes a PostgreSQL advisory lock and runs in one transaction. Add future migrations as backward-compatible changes so a prior app build can still start. Before schema changes, create a Neon branch or take an encrypted backup using `pg_dump --format=custom --schema=unilife` with the direct connection in your private environment.

For an app regression, roll back to a prior healthy Render deploy. For a database incident, restore to a new Neon branch or database, verify affected records and sign-ins, then replace **both** connection URLs in Render and redeploy. Preserve the affected database for comparison. The original localhost copy remains independently usable.

A free Render service can sleep after 15 minutes and take about a minute to wake. Render grants 750 free instance hours per workspace per month. Neon Free currently lists 100 compute-unit hours and 1 GB per project. Check workspace usage and billing settings before publishing. [Render free service limits](https://render.com/docs/free) · [Neon Free limits](https://neon.com/changelog)
