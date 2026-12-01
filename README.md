# Streak

A minimalist habit and task tracker with a daily completion streak, monthly history, and cloud sync through Supabase.

## Run locally

This is a static web app. Serve the repository root with any local web server, then open its URL in a browser. For example:

```sh
python3 -m http.server 8000
```

## Enable sign-in and cloud sync

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](supabase/schema.sql). If the tables already exist, run [`supabase/permissions.sql`](supabase/permissions.sql) to apply the required authenticated-role grants without recreating the tables or policies.
3. Copy the project URL and **anon/publishable key** from Project Settings → API into `config.js`.
4. Add your local app URL to Authentication → URL Configuration → Redirect URLs.
5. Open the app and request a sign-in link by email.

If upgrading an existing project to task times, run [`supabase/add-task-time.sql`](supabase/add-task-time.sql) in the SQL Editor before using the updated app.

The browser key is public by design; row-level security in the schema restricts each account to its own data. Never put a Supabase service-role key in this app.

Without Supabase configuration, the app displays setup instructions rather than saving data locally. Google Calendar integration is not included in this first version.

## Publish on GitHub Pages

The workflow in `.github/workflows/deploy-pages.yml` deploys the static app from the `main` branch. Enable Pages in **Settings → Pages** by selecting **GitHub Actions** as the build and deployment source, then run **Deploy to GitHub Pages** once from the **Actions** tab. Later pushes to `main` deploy automatically. The repository must be public on GitHub Free; private-repository Pages requires an eligible paid plan.

After deployment, add `https://arthurfouchy.github.io/habit-tracker/` to the Supabase Authentication redirect URL allowlist and use it as the Site URL if this is the primary app address.
