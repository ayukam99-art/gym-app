-- Gym Management Platform - Supabase Schema & RLS Policies
-- Shared by both `admin/` (Owner CRM PWA) and `customer/` (Customer Fitness PWA)

create extension if not exists "pgcrypto";

-- 1. Settings (single row or keyed by id = 'default')
create table if not exists public.settings (
  id text primary key default 'default',
  gym_name text not null default 'My Gym',
  owner_name text default '',
  phone text default '',
  whatsapp text default '',
  address text default '',
  currency_symbol text not null default '₹',
  reminder_days_before integer not null default 3,
  gym_code text not null default 'GYM1234',
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  welcome_template text not null default 'Welcome to {{gym_name}}, {{name}}! Your {{package}} plan is active until {{expiry_date}}. Let''s crush your goals!',
  expiry_template text not null default 'Hi {{name}}, your {{package}} membership at {{gym_name}} expires on {{expiry_date}}. Renew soon to keep your streak going!',
  receipt_template text not null default 'Hi {{name}}, we received your payment of {{amount}} at {{gym_name}}. Your {{package}} membership is active until {{expiry_date}}. Thank you!',
  updated_at timestamptz not null default now()
);

-- Migration helpers for existing deployments
alter table public.settings add column if not exists gym_code text not null default 'GYM1234';
alter table public.settings add column if not exists theme text not null default 'dark';
alter table public.settings add column if not exists welcome_template text not null default 'Welcome to {{gym_name}}, {{name}}! Your {{package}} plan is active until {{expiry_date}}. Let''s crush your goals!';
alter table public.settings add column if not exists expiry_template text not null default 'Hi {{name}}, your {{package}} membership at {{gym_name}} expires on {{expiry_date}}. Renew soon to keep your streak going!';
alter table public.settings add column if not exists receipt_template text not null default 'Hi {{name}}, we received your payment of {{amount}} at {{gym_name}}. Your {{package}} membership is active until {{expiry_date}}. Thank you!';

-- 2. Packages
create table if not exists public.packages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  duration_days integer not null check (duration_days > 0),
  price numeric(10, 2) not null default 0,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Members
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  phone text not null,
  email text,
  gender text check (gender in ('male', 'female', 'other')),
  age integer check (age between 1 and 120),
  weight_kg numeric(6, 2) check (weight_kg > 0 and weight_kg <= 1000),
  height_cm numeric(5, 2) check (height_cm > 0 and height_cm <= 300),
  package_id uuid references public.packages(id) on delete set null,
  package_name text,
  start_date date not null default current_date,
  expiry_date date not null,
  status text not null default 'active' check (status in ('active', 'expired', 'frozen')),
  notes text,
  created_at timestamptz not null default now()
);

alter table public.members add column if not exists age integer;
alter table public.members add column if not exists weight_kg numeric(6, 2);
alter table public.members add column if not exists height_cm numeric(5, 2);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'members'
    )
  then
    alter publication supabase_realtime add table public.members;
  end if;
end
$$;

-- 4. Payments
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  member_name text,
  package_id uuid references public.packages(id) on delete set null,
  amount numeric(10, 2) not null default 0,
  payment_method text not null default 'upi' check (payment_method in ('cash', 'upi', 'card', 'bank_transfer')),
  payment_date date not null default current_date,
  notes text,
  created_at timestamptz not null default now()
);

-- 5. Workout Plans (one active plan per member)
create table if not exists public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null unique references public.members(id) on delete cascade,
  title text not null default 'Strength & Hypertrophy',
  days jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 6. Diet Plans (one active plan per member)
create table if not exists public.diet_plans (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null unique references public.members(id) on delete cascade,
  title text not null default 'Balanced Diet',
  daily_calories integer not null default 2000,
  protein_g integer not null default 120,
  carbs_g integer not null default 200,
  fat_g integer not null default 60,
  meals jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 7. Daily Member Progress (exercise & meal check-offs stored online)
create table if not exists public.member_progress (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  progress_date date not null default current_date,
  completed_exercises jsonb not null default '{}'::jsonb,
  completed_meals jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (member_id, progress_date)
);

-- 8. Gym attendance scanner and daily check-ins
create table if not exists public.attendance_scanners (
  id boolean primary key default true check (id),
  token uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  attendance_date date not null default (timezone('Asia/Kolkata', now()))::date,
  checked_in_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (member_id, attendance_date)
);

create index if not exists attendance_date_checked_in_at_idx
  on public.attendance (attendance_date, checked_in_at desc);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'attendance'
    )
  then
    alter publication supabase_realtime add table public.attendance;
  end if;
end
$$;

-- Enable Row Level Security (RLS)
alter table public.settings enable row level security;
alter table public.packages enable row level security;
alter table public.members enable row level security;
alter table public.payments enable row level security;
alter table public.workout_plans enable row level security;
alter table public.diet_plans enable row level security;
alter table public.member_progress enable row level security;
alter table public.attendance_scanners enable row level security;
alter table public.attendance enable row level security;

-- Helper: treat authenticated users with app_metadata.role = 'admin' as owners
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- Settings policies
drop policy if exists "Admin full access settings" on public.settings;
create policy "Admin full access settings" on public.settings
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Public read settings" on public.settings;
create policy "Public read settings" on public.settings
  for select using (auth.role() = 'authenticated');

-- Packages policies
drop policy if exists "Admin full access packages" on public.packages;
create policy "Admin full access packages" on public.packages
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Members read packages" on public.packages;
create policy "Members read packages" on public.packages
  for select using (auth.role() = 'authenticated');

-- Members policies
drop policy if exists "Admin full access members" on public.members;
create policy "Admin full access members" on public.members
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Members read own profile" on public.members;
create policy "Members read own profile" on public.members
  for select using (auth_user_id = auth.uid());

-- Payments policies
drop policy if exists "Admin full access payments" on public.payments;
create policy "Admin full access payments" on public.payments
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Members read own payments" on public.payments;
create policy "Members read own payments" on public.payments
  for select using (
    exists (
      select 1 from public.members m
      where m.id = payments.member_id and m.auth_user_id = auth.uid()
    )
  );

-- Workout plans policies
drop policy if exists "Admin full access workout_plans" on public.workout_plans;
create policy "Admin full access workout_plans" on public.workout_plans
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Members read own workout_plan" on public.workout_plans;
create policy "Members read own workout_plan" on public.workout_plans
  for select using (
    exists (
      select 1 from public.members m
      where m.id = workout_plans.member_id and m.auth_user_id = auth.uid()
    )
  );

-- Diet plans policies
drop policy if exists "Admin full access diet_plans" on public.diet_plans;
create policy "Admin full access diet_plans" on public.diet_plans
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Members read own diet_plan" on public.diet_plans;
create policy "Members read own diet_plan" on public.diet_plans
  for select using (
    exists (
      select 1 from public.members m
      where m.id = diet_plans.member_id and m.auth_user_id = auth.uid()
    )
  );

-- Member progress policies
drop policy if exists "Admin full access member_progress" on public.member_progress;
create policy "Admin full access member_progress" on public.member_progress
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Members manage own progress" on public.member_progress;
create policy "Members manage own progress" on public.member_progress
  for all using (
    exists (
      select 1 from public.members m
      where m.id = member_progress.member_id and m.auth_user_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.members m
      where m.id = member_progress.member_id and m.auth_user_id = auth.uid()
    )
  );

-- Attendance policies
drop policy if exists "Admin read attendance scanner" on public.attendance_scanners;
create policy "Admin read attendance scanner" on public.attendance_scanners
  for select using (public.is_admin());
drop policy if exists "Admin full access attendance" on public.attendance;
create policy "Admin full access attendance" on public.attendance
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Members read own attendance" on public.attendance;
create policy "Members read own attendance" on public.attendance
  for select using (
    exists (
      select 1 from public.members m
      where m.id = attendance.member_id and m.auth_user_id = auth.uid()
    )
  );

-- =============================================================================
-- GYM CODE VERIFICATION & SELF-REGISTRATION RPCs (for Customer Sign Up)
-- =============================================================================

create or replace function public.create_attendance_scanner()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token uuid;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  insert into public.attendance_scanners (id, token, updated_at)
  values (true, gen_random_uuid(), now())
  on conflict (id) do update
    set token = gen_random_uuid(),
        updated_at = now()
  returning token into v_token;

  return v_token;
end;
$$;

revoke all on function public.create_attendance_scanner() from public, anon;
grant execute on function public.create_attendance_scanner() to authenticated;

create or replace function public.mark_attendance(input_token uuid)
returns table (status text, checked_in_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_member_id uuid;
  v_attendance_date date := (timezone('Asia/Kolkata', now()))::date;
  v_checked_in_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.attendance_scanners s
    where s.id = true and s.token = input_token
  ) then
    raise exception 'Invalid attendance QR code. Ask your gym to display the current scanner.';
  end if;

  select m.id into v_member_id
  from public.members m
  where m.auth_user_id = v_user_id
  limit 1;

  if v_member_id is null then
    raise exception 'No member profile is linked to this account';
  end if;

  insert into public.attendance (member_id, attendance_date, checked_in_at)
  values (v_member_id, v_attendance_date, now())
  on conflict (member_id, attendance_date) do nothing
  returning attendance.checked_in_at into v_checked_in_at;

  if found then
    return query select 'marked'::text, v_checked_in_at;
    return;
  end if;

  select a.checked_in_at into v_checked_in_at
  from public.attendance a
  where a.member_id = v_member_id
    and a.attendance_date = v_attendance_date;

  return query select 'already_marked'::text, v_checked_in_at;
end;
$$;

revoke all on function public.mark_attendance(uuid) from public, anon;
grant execute on function public.mark_attendance(uuid) to authenticated;

create or replace function public.update_customer_profile(
  input_full_name text,
  input_phone text,
  input_email text,
  input_age integer,
  input_weight_kg numeric,
  input_height_cm numeric,
  input_gender text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if nullif(trim(input_full_name), '') is null then
    raise exception 'Full name is required';
  end if;
  if nullif(trim(input_phone), '') is null then
    raise exception 'Phone number is required';
  end if;
  if input_age is not null and (input_age < 1 or input_age > 120) then
    raise exception 'Age must be between 1 and 120';
  end if;
  if input_weight_kg is not null and (input_weight_kg <= 0 or input_weight_kg > 1000) then
    raise exception 'Weight must be greater than 0 and no more than 1000 kg';
  end if;
  if input_height_cm is not null and (input_height_cm <= 0 or input_height_cm > 300) then
    raise exception 'Height must be greater than 0 and no more than 300 cm';
  end if;
  if input_gender is not null and input_gender not in ('male', 'female', 'other') then
    raise exception 'Invalid gender';
  end if;

  update public.members
  set full_name = trim(input_full_name),
      phone = trim(input_phone),
      email = nullif(trim(coalesce(input_email, '')), ''),
      age = input_age,
      weight_kg = input_weight_kg,
      height_cm = input_height_cm,
      gender = input_gender
  where auth_user_id = v_user_id;

  if not found then
    raise exception 'No member profile is linked to this account';
  end if;
end;
$$;

revoke all on function public.update_customer_profile(text, text, text, integer, numeric, numeric, text) from public, anon;
grant execute on function public.update_customer_profile(text, text, text, integer, numeric, numeric, text) to authenticated;

create or replace function public.verify_gym_code(input_code text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.settings s
    where s.id = 'default'
      and nullif(trim(s.gym_code), '') is not null
      and upper(trim(s.gym_code)) = upper(trim(coalesce(input_code, '')))
  );
$$;

grant execute on function public.verify_gym_code(text) to anon, authenticated;

create or replace function public.register_customer_member(
  input_code text,
  input_full_name text,
  input_phone text,
  input_email text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_member_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.verify_gym_code(input_code) then
    raise exception 'Invalid gym code. Please ask your gym owner for the correct code.';
  end if;

  select id into v_member_id
  from public.members
  where auth_user_id = v_user_id
  limit 1;

  if v_member_id is not null then
    return v_member_id;
  end if;

  insert into public.members (
    auth_user_id,
    full_name,
    phone,
    email,
    package_name,
    start_date,
    expiry_date,
    status,
    notes
  )
  values (
    v_user_id,
    coalesce(nullif(trim(input_full_name), ''), 'New Member'),
    coalesce(nullif(trim(input_phone), ''), ''),
    nullif(trim(coalesce(input_email, '')), ''),
    'Pending Assignment',
    current_date,
    current_date,
    'active',
    'Signed up via Customer App'
  )
  returning id into v_member_id;

  return v_member_id;
end;
$$;

grant execute on function public.register_customer_member(text, text, text, text) to authenticated;

-- Seed default settings row
insert into public.settings (id, gym_name, reminder_days_before, gym_code)
values ('default', 'My Gym', 3, 'GYM1234')
on conflict (id) do nothing;

-- Reload PostgREST schema cache so new columns & RPCs work immediately
notify pgrst, 'reload schema';

-- =============================================================================
-- IMPORTANT: GRANT ADMIN ROLE TO YOUR SUPABASE AUTH USER
-- Replace 'owner@yourgym.com' with your actual Auth user email and run once:
--
-- update auth.users
-- set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
-- where email = 'owner@yourgym.com';
--
-- After running this, sign out and sign back in to refresh your JWT token.
-- =============================================================================
