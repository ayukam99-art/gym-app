# Gym Owner CRM (`admin/`)

Owner CRM & Management Progressive Web App (PWA) for the **Gym Management Platform**, built with **Vite + React + TypeScript + Tailwind CSS** and connected to **Supabase**.

---

## What Has Been Built

### 1. Project & PWA Setup
- **Vite + React + TypeScript** configuration (`vite.config.ts`, `tsconfig.json`, `package.json`).
- **Tailwind CSS** styling (`tailwind.config.js`, `postcss.config.js`, `src/index.css`).
- **Independent PWA Manifest** via `vite-plugin-pwa`:
  - App name: `Gym Owner CRM` (`short_name: Gym CRM`)
  - Theme color: `#0f172a`
  - Prompt-based service worker updates (`registerType: 'prompt'`) with an **Update app** action
  - Placeholder icons in `public/pwa-192x192.png` and `public/pwa-512x512.png`
- **Cloudflare Pages SPA Routing**: `public/_redirects` with `/* /index.html 200`.

### 2. Backend & Monitoring (`src/lib/`)
- **`src/lib/supabase.ts`**: Supabase client configured with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY`). Production builds fail when required Supabase configuration is missing.
- **`src/lib/sentry.ts`**: Optional Sentry error tracking + Session Replay (initializes only when `VITE_SENTRY_DSN` is set).

### 3. Types & Utilities (`src/types/`, `src/utils/`)
- **`src/types/index.ts`**: `GymPackage`, `Member`, `Payment`, and `GymSettings` interfaces.
- **`src/types/plans.ts`**: `DayOfWeek`, `ExerciseItem`, `WorkoutDayPlan`, `MemberWorkoutPlan`, `MealItem`, and `MemberDietPlan`.
- **`src/utils/whatsapp.ts`**: Normalizes phone numbers and opens WhatsApp (`wa.me`) with pre-filled messages for membership renewals and payment receipts.
- **`src/utils/csvExport.ts`**: Client-side CSV export helper for payments and reports.

### 4. Shared Components (`src/components/`)
- **`Layout.tsx`**: Responsive app shell with desktop sidebar, mobile header, and mobile bottom navigation (with safe-area padding).
- **`ReportUiIssueButton.tsx`**: 1-tap WhatsApp UI diagnostic reporter (URL, viewport size, timestamp, user agent).
- **`members/MemberFormModal.tsx`**: Modal to add/edit members with auto-calculated expiry dates based on the selected package.
- **`members/RenewPaymentModal.tsx`**: Records a renewal payment, extends membership expiry, and optionally sends a WhatsApp payment receipt.
- **`members/MemberWorkoutEditor.tsx`**: Day-by-day (Mon–Sun) workout plan builder per member (exercises, sets, reps, rest).
- **`members/MemberDietEditor.tsx`**: Diet chart editor per member with daily calorie/macro targets and meal items.

### 5. Pages (`src/pages/`)
- **`Login.tsx`**: Email/password Supabase Auth login (with local demo fallback).
- **`Dashboard.tsx`**: KPI cards (Total Members, Active Members, Expiring in 7 days, Monthly Revenue), expiring-soon list, and recent payments.
- **`Members.tsx`**: Searchable member directory with quick actions to renew payment, send WhatsApp messages, edit member details, or delete.
- **`WorkoutPlans.tsx`** and **`DietPlans.tsx`**: Member plan overviews with existing-plan previews and dedicated editors.
- **`Packages.tsx`**: Create, view, and delete membership packages.
- **`Payments.tsx`**: Payment ledger with total collected summary and CSV export.
- **`Reports.tsx`**: Daily and monthly revenue summaries with CSV export.
- **`Attendance.tsx`**: Daily check-in list with member search and live updates.
- **`Settings.tsx`**: Gym profile settings plus a persistent, printable customer attendance QR scanner. The printed code stays active until the admin manually regenerates it.

### 6. Database Schema (`../supabase/schema.sql`)
Shared with the `customer/` app:
- Tables: `settings`, `packages`, `members`, `payments`, `workout_plans`, `diet_plans`, `attendance_scanners`, `attendance`
- Member profiles include age, weight, and height; customers update their own profile through the `update_customer_profile` RPC.
- Attendance uses the admin-only `create_attendance_scanner` and authenticated `mark_attendance` RPCs. Apply the latest schema in the Supabase SQL Editor before using scanner/check-in features.
- Helper: `public.is_admin()` (checks `app_metadata.role = 'admin'`)
- RLS policies: admins have full access; authenticated members can read their own profile, payments, workout plan, diet plan, and attendance, plus `settings` and `packages`.

### 7. Environment Variables
- Copy `.env.example` to `.env` for local development. `.env` is ignored by Git and must not be committed:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
  - `VITE_SENTRY_DSN` (optional)
  - `VITE_SUPPORT_WHATSAPP` (optional)

---

## Fixes Applied
- Fixed `@types/react-dom` version compatibility (`^18.3.1`) in `package.json`.
- Updated `src/lib/supabase.ts` to support `VITE_SUPABASE_PUBLISHABLE_KEY` in addition to `VITE_SUPABASE_ANON_KEY`.

---

## Getting Started

```bash
cd admin
cp .env.example .env
npm ci
npm run dev
```

The admin app runs on `http://localhost:5173`.

To build for production (Cloudflare Pages):

```bash
npm run build
```

Output directory: `dist/`
