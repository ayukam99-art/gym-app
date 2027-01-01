# Gym Management Platform

This repository contains two independent Vite/React apps backed by a shared Supabase project:

- `admin/` — Gym Owner CRM
- `customer/` — Member portal
- `supabase/schema.sql` — Shared database schema, RPCs, and row-level security policies

## Local setup

For each app, copy its example environment file and enter the values for your Supabase project:

```sh
cp admin/.env.example admin/.env
cp customer/.env.example customer/.env
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in both files. The legacy `VITE_SUPABASE_ANON_KEY` is also supported. `VITE_SENTRY_DSN` and `VITE_SUPPORT_WHATSAPP` are optional.

These are browser applications: every `VITE_*` value is included in the client bundle. Use only a Supabase publishable/anon key, never a `service_role` or secret key. Keep `.env` files out of Git.

Run either app from its directory:

```sh
cd admin
npm ci
npm run dev
```

The customer app uses the same commands from `customer/`.

## Cloudflare Pages

Create **two Pages projects** connected to this repository:

| App | Root directory | Build command | Build output directory |
| --- | --- | --- | --- |
| Admin | `admin` | `npm run build` | `dist` |
| Customer | `customer` | `npm run build` | `dist` |

For each project, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as build environment variables for both Production and Preview deployments. Add the optional `VITE_SENTRY_DSN` and `VITE_SUPPORT_WHATSAPP` values as needed. Rebuild after changing these values.

Both apps rely on Cloudflare Pages' built-in SPA fallback (do not add a wildcard redirect that can shadow static assets) and include baseline security headers plus cache rules in `public/_headers`. HTML and service-worker files are revalidated so deployed updates can be detected; hashed assets are immutable. When a new version is available, users can click **Update app** to reload it. The customer QR scanner needs HTTPS and camera permission; Cloudflare Pages provides HTTPS.

## Supabase release checklist

1. Apply the latest `supabase/schema.sql` in the intended Supabase project before deploying.
2. Confirm Row Level Security is enabled and policies/RPC permissions are present.
3. In Supabase Auth URL Configuration, set the deployed app URLs as allowed redirect URLs and configure the production site URL appropriately.
4. Assign the admin account its `app_metadata.role = 'admin'` role; do not grant admin access through editable user metadata.
5. Test customer signup, profile updates, payments, attendance QR generation/scanning, and admin permissions against the production project.

## Production builds

Run `npm ci && npm run build` separately from `admin/` and `customer/`. Production builds fail when the required Supabase URL or publishable/anon key is missing.
