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
  gym_lat double precision,
  gym_lng double precision,
  check_in_radius_meters integer not null default 100,
  require_location_for_qr boolean not null default true,
  permanent_qr_token text default gen_random_uuid()::text,
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  welcome_template text not null default 'Welcome to {{gym_name}}, {{name}}! Your {{package}} plan is active until {{expiry_date}}. Let''s crush your goals!',
  expiry_template text not null default 'Hi {{name}}, your {{package}} membership at {{gym_name}} expires on {{expiry_date}}. Renew soon to keep your streak going!',
  receipt_template text not null default 'Hi {{name}}, we received your payment of {{amount}} at {{gym_name}}. Your {{package}} membership is active until {{expiry_date}}. Thank you!',
  updated_at timestamptz not null default now()
);

-- Migration helpers for existing deployments
alter table public.settings add column if not exists gym_code text not null default 'GYM1234';
alter table public.settings add column if not exists gym_lat double precision;
alter table public.settings add column if not exists gym_lng double precision;
alter table public.settings add column if not exists check_in_radius_meters integer not null default 100;
alter table public.settings add column if not exists require_location_for_qr boolean not null default true;
alter table public.settings add column if not exists permanent_qr_token text;
alter table public.settings alter column check_in_radius_meters set default 100;
alter table public.settings alter column require_location_for_qr set default true;
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'settings'
      and column_name = 'active_qr_token'
  ) then
    execute 'update public.settings
      set permanent_qr_token = coalesce(permanent_qr_token, active_qr_token, gen_random_uuid()::text)
      where permanent_qr_token is null';
  else
    update public.settings
    set permanent_qr_token = gen_random_uuid()::text
    where permanent_qr_token is null;
  end if;
end
$$;
alter table public.settings alter column permanent_qr_token set default gen_random_uuid()::text;
create unique index if not exists settings_permanent_qr_token_uidx
  on public.settings (permanent_qr_token);
drop function if exists public.rotate_gym_qr_token();
drop function if exists public.regenerate_gym_qr_token();
alter table public.settings drop column if exists active_qr_token;
alter table public.settings drop column if exists qr_token_expires_at;
alter table public.settings drop column if exists previous_qr_token;
alter table public.settings drop column if exists previous_qr_token_expires_at;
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
  auth_user_id uuid unique references auth.users(id) on delete cascade,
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

alter table public.members drop constraint if exists members_auth_user_id_fkey;
alter table public.members
  add constraint members_auth_user_id_fkey
  foreign key (auth_user_id) references auth.users(id) on delete cascade;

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

-- Email hashes retained only to enforce the deleted-account reuse cooldown.
create table if not exists public.deleted_customer_email_cooldowns (
  email_hash text primary key,
  deleted_at timestamptz not null default now(),
  reusable_at timestamptz not null
);

alter table public.deleted_customer_email_cooldowns enable row level security;
revoke all on public.deleted_customer_email_cooldowns from public, anon, authenticated;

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

-- 7. Customer requests for workout or diet plans
create table if not exists public.plan_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  plan_type text not null check (plan_type in ('workout', 'diet')),
  status text not null default 'pending' check (status in ('pending', 'fulfilled')),
  created_at timestamptz not null default now(),
  fulfilled_at timestamptz
);

create unique index if not exists plan_requests_one_pending_per_type_idx
  on public.plan_requests (member_id, plan_type)
  where status = 'pending';

-- 8. Daily Member Progress (exercise & meal check-offs stored online)
create table if not exists public.member_progress (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  progress_date date not null default current_date,
  completed_exercises jsonb not null default '{}'::jsonb,
  completed_meals jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (member_id, progress_date)
);

-- 9. Customer membership renewal requests
create table if not exists public.membership_renewal_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  package_id uuid references public.packages(id) on delete set null,
  package_name text not null,
  package_description text,
  package_duration_days integer not null check (package_duration_days > 0),
  amount numeric(10, 2) not null check (amount >= 0),
  status text not null default 'pending' check (status in ('pending', 'paid')),
  payment_method text check (payment_method in ('cash', 'upi')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  check (
    (status = 'pending' and payment_method is null and paid_at is null)
    or (status = 'paid' and payment_method is not null and paid_at is not null)
  )
);

alter table public.membership_renewal_requests
  add column if not exists package_description text;

create unique index if not exists membership_renewal_one_pending_per_member_idx
  on public.membership_renewal_requests (member_id)
  where status = 'pending';

create index if not exists membership_renewal_pending_created_at_idx
  on public.membership_renewal_requests (created_at desc)
  where status = 'pending';

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'membership_renewal_requests'
    )
  then
    alter publication supabase_realtime add table public.membership_renewal_requests;
  end if;
end
$$;

-- 10. Gym attendance scanner and daily check-ins
create table if not exists public.attendance_scanners (
  id boolean primary key default true check (id),
  token uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);

alter table public.attendance_scanners add column if not exists updated_at timestamptz not null default now();

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  attendance_date date not null default (timezone('Asia/Kolkata', now()))::date,
  checked_in_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  location_verified boolean not null default false,
  check_in_method text not null default 'qr' check (check_in_method in ('qr', 'manual')),
  unique (member_id, attendance_date)
);

alter table public.attendance add column if not exists location_verified boolean not null default false;
alter table public.attendance add column if not exists check_in_method text not null default 'qr'
  check (check_in_method in ('qr', 'manual'));

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.attendance'::regclass
      and contype = 'u'
      and pg_get_constraintdef(oid) = 'UNIQUE (member_id, attendance_date)'
  ) then
    alter table public.attendance
      add constraint attendance_member_date_unique unique (member_id, attendance_date);
  end if;
end
$$;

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
alter table public.plan_requests enable row level security;
alter table public.member_progress enable row level security;
alter table public.membership_renewal_requests enable row level security;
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

create or replace view public.gym_public_settings as
select
  id,
  gym_name,
  phone,
  whatsapp,
  address,
  currency_symbol,
  require_location_for_qr,
  check_in_radius_meters
from public.settings
where id = 'default';
revoke all on public.gym_public_settings from public, anon;
grant select on public.gym_public_settings to authenticated;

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

-- Plan request policies
drop policy if exists "Admin full access plan_requests" on public.plan_requests;
create policy "Admin full access plan_requests" on public.plan_requests
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Members read own plan_requests" on public.plan_requests;
create policy "Members read own plan_requests" on public.plan_requests
  for select using (
    exists (
      select 1 from public.members m
      where m.id = plan_requests.member_id and m.auth_user_id = auth.uid()
    )
  );
drop policy if exists "Members create own plan_requests" on public.plan_requests;
create policy "Members create own plan_requests" on public.plan_requests
  for insert with check (
    status = 'pending'
    and fulfilled_at is null
    and exists (
      select 1 from public.members m
      where m.id = plan_requests.member_id and m.auth_user_id = auth.uid()
    )
  );

-- Membership renewal request policies
drop policy if exists "Admin full access membership_renewal_requests" on public.membership_renewal_requests;
create policy "Admin full access membership_renewal_requests" on public.membership_renewal_requests
  for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Members read own membership_renewal_requests" on public.membership_renewal_requests;
create policy "Members read own membership_renewal_requests" on public.membership_renewal_requests
  for select using (
    exists (
      select 1 from public.members m
      where m.id = membership_renewal_requests.member_id and m.auth_user_id = auth.uid()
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

do $$
declare
  attendance_write_policy record;
begin
  for attendance_write_policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'attendance'
      and cmd in ('INSERT', 'ALL')
      and policyname <> 'Admin full access attendance'
  loop
    execute format('drop policy %I on public.attendance', attendance_write_policy.policyname);
  end loop;
end
$$;

-- =============================================================================
-- GYM CODE VERIFICATION & SELF-REGISTRATION RPCs (for Customer Sign Up)
-- =============================================================================

create or replace function public.get_gym_qr_token()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  select s.permanent_qr_token into v_token
  from public.settings s
  where s.id = 'default';

  if not found then
    raise exception 'Gym settings have not been initialized';
  end if;

  if v_token is null then
    raise exception 'The permanent gym QR token has not been initialized';
  end if;

  return v_token;
end;
$$;

revoke all on function public.get_gym_qr_token() from public, anon;
grant execute on function public.get_gym_qr_token() to authenticated;

create or replace function public.reset_permanent_qr_token()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := gen_random_uuid()::text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  update public.settings
  set permanent_qr_token = v_token,
      updated_at = now()
  where id = 'default';

  if not found then
    raise exception 'Gym settings have not been initialized';
  end if;

  return v_token;
end;
$$;

revoke all on function public.reset_permanent_qr_token() from public, anon;
grant execute on function public.reset_permanent_qr_token() to authenticated;

create or replace function public.create_attendance_scanner()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  v_token := public.get_gym_qr_token();
  return v_token::uuid;
end;
$$;

revoke all on function public.create_attendance_scanner() from public, anon;
grant execute on function public.create_attendance_scanner() to authenticated;

drop function if exists public.mark_attendance(uuid);
create or replace function public.mark_attendance(
  input_token text,
  user_lat double precision default null,
  user_lng double precision default null
)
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
  v_permanent_qr_token text;
  v_gym_lat double precision;
  v_gym_lng double precision;
  v_radius_meters integer;
  v_require_location boolean;
  v_location_verified boolean := false;
  v_haversine double precision;
  v_distance_meters double precision;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select m.id into v_member_id
  from public.members m
  where m.auth_user_id = v_user_id
  limit 1;

  if v_member_id is null then
    raise exception 'Your account is not linked to a gym membership yet. Please contact the front desk.';
  end if;

  if not exists (
    select 1
    from public.members m
    where m.id = v_member_id
      and m.expiry_date >= current_date
      and m.status = 'active'
  ) then
    if exists (select 1 from public.members m where m.id = v_member_id and m.expiry_date < current_date) then
      raise exception 'Your membership has expired. Please renew at the desk.';
    end if;
    raise exception 'Your membership is not active. Please contact the front desk.';
  end if;

  select s.permanent_qr_token, s.gym_lat, s.gym_lng,
         s.check_in_radius_meters, s.require_location_for_qr
  into v_permanent_qr_token, v_gym_lat, v_gym_lng, v_radius_meters,
       v_require_location
  from public.settings s
  where s.id = 'default';

  if v_permanent_qr_token is null or input_token is distinct from v_permanent_qr_token then
    raise exception 'Invalid gym QR code. Please scan the official QR at the gym desk.';
  end if;

  if v_require_location then
    if user_lat is null or user_lng is null
      or user_lat < -90 or user_lat > 90
      or user_lng < -180 or user_lng > 180
    then
      raise exception 'Location is required to check in. Please turn on GPS or ask the front desk to mark your attendance.';
    end if;

    if v_gym_lat is null or v_gym_lng is null
      or v_gym_lat < -90 or v_gym_lat > 90
      or v_gym_lng < -180 or v_gym_lng > 180
    then
      raise exception 'Gym location is not set yet. Please ask the gym owner to configure it in Settings.';
    end if;

    v_haversine := power(sin(radians(v_gym_lat - user_lat) / 2), 2)
      + cos(radians(user_lat)) * cos(radians(v_gym_lat))
      * power(sin(radians(v_gym_lng - user_lng) / 2), 2);
    v_distance_meters := 6371000 * 2 * asin(sqrt(least(1, greatest(0, v_haversine))));

    if v_distance_meters > coalesce(v_radius_meters, 100) then
      raise exception 'You appear to be outside the %s m gym radius. Move closer and try again, or ask the desk to mark your attendance.',
        coalesce(v_radius_meters, 100);
    end if;

    v_location_verified := true;
  end if;

  insert into public.attendance (
    member_id, attendance_date, checked_in_at, location_verified, check_in_method
  )
  values (
    v_member_id, v_attendance_date, now(), v_location_verified, 'qr'
  )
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

revoke all on function public.mark_attendance(text, double precision, double precision) from public, anon;
grant execute on function public.mark_attendance(text, double precision, double precision) to authenticated;

create or replace function public.mark_attendance_manual(input_member_id uuid)
returns table (status text, checked_in_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attendance_date date := (timezone('Asia/Kolkata', now()))::date;
  v_checked_in_at timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  if not exists (
    select 1 from public.members m
    where m.id = input_member_id
      and m.expiry_date >= current_date
      and m.status = 'active'
  ) then
    raise exception 'This member does not have an active membership.';
  end if;

  insert into public.attendance (member_id, attendance_date, checked_in_at, check_in_method)
  values (input_member_id, v_attendance_date, now(), 'manual')
  on conflict (member_id, attendance_date) do nothing
  returning attendance.checked_in_at into v_checked_in_at;

  if found then
    return query select 'marked'::text, v_checked_in_at;
    return;
  end if;

  select a.checked_in_at into v_checked_in_at
  from public.attendance a
  where a.member_id = input_member_id
    and a.attendance_date = v_attendance_date;

  return query select 'already_marked'::text, v_checked_in_at;
end;
$$;

revoke all on function public.mark_attendance_manual(uuid) from public, anon;
grant execute on function public.mark_attendance_manual(uuid) to authenticated;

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

drop function if exists public.register_customer_member(text, text, text, text);
create or replace function public.record_customer_account_deletion()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_is_customer boolean;
  v_email_hash text;
  v_deleted_at timestamptz := now();
begin
  v_is_customer :=
    (coalesce(old.raw_user_meta_data, '{}'::jsonb) ? 'gym_code')
    or exists (
      select 1 from public.members m where m.auth_user_id = old.id
    );

  if v_is_customer and nullif(trim(old.email), '') is not null then
    v_email_hash := encode(
      digest(convert_to(lower(trim(old.email)), 'UTF8'), 'sha256'),
      'hex'
    );

    insert into public.deleted_customer_email_cooldowns (email_hash, deleted_at, reusable_at)
    values (v_email_hash, v_deleted_at, v_deleted_at + interval '10 days')
    on conflict (email_hash) do update
      set deleted_at = excluded.deleted_at,
          reusable_at = excluded.reusable_at;
  end if;

  return old;
end;
$$;

drop trigger if exists record_customer_account_deletion on auth.users;
create trigger record_customer_account_deletion
  before delete on auth.users
  for each row execute function public.record_customer_account_deletion();

create or replace function public.enforce_deleted_customer_email_cooldown()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email_hash text;
  v_reusable_at timestamptz;
begin
  if nullif(trim(new.email), '') is null then
    return new;
  end if;

  v_email_hash := encode(
    digest(convert_to(lower(trim(new.email)), 'UTF8'), 'sha256'),
    'hex'
  );

  select c.reusable_at
  into v_reusable_at
  from public.deleted_customer_email_cooldowns c
  where c.email_hash = v_email_hash
    and c.reusable_at > now();

  if v_reusable_at is not null then
    raise exception
      'This email was used for a permanently deleted account. It can be reused after 10 days, from %.',
      to_char(v_reusable_at at time zone 'Asia/Kolkata', 'DD Mon YYYY HH12:MI AM');
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_deleted_customer_email_cooldown on auth.users;
create trigger enforce_deleted_customer_email_cooldown
  before insert on auth.users
  for each row execute function public.enforce_deleted_customer_email_cooldown();

create or replace function public.check_customer_email_reuse(input_email text)
returns timestamptz
language sql
stable
security definer
set search_path = public, extensions
as $$
  select c.reusable_at
  from public.deleted_customer_email_cooldowns c
  where c.email_hash = encode(
    digest(convert_to(lower(trim(input_email)), 'UTF8'), 'sha256'),
    'hex'
  )
    and c.reusable_at > now()
  limit 1;
$$;

revoke all on function public.check_customer_email_reuse(text) from public, anon, authenticated;
grant execute on function public.check_customer_email_reuse(text) to anon, authenticated;

create or replace function public.register_customer_member(
  input_code text,
  input_full_name text,
  input_phone text,
  input_email text default null,
  input_age integer default null,
  input_weight_kg numeric default null,
  input_height_cm numeric default null,
  input_gender text default null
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
    age,
    weight_kg,
    height_cm,
    gender,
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
    input_age,
    input_weight_kg,
    input_height_cm,
    input_gender,
    'Pending Assignment',
    current_date,
    current_date,
    'active',
    'Signed up via Customer App'
  )
  on conflict (auth_user_id) do nothing
  returning id into v_member_id;

  if v_member_id is null then
    select id into v_member_id
    from public.members
    where auth_user_id = v_user_id
    limit 1;
  end if;

  if v_member_id is null then
    raise exception 'Unable to create or locate your gym membership profile.';
  end if;

  return v_member_id;
end;
$$;

revoke all on function public.register_customer_member(text, text, text, text, integer, numeric, numeric, text) from public, anon;
grant execute on function public.register_customer_member(text, text, text, text, integer, numeric, numeric, text) to authenticated;

create or replace function public.request_membership_renewal(input_package_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date := (timezone('Asia/Kolkata', now()))::date;
  v_member_id uuid;
  v_member_expiry date;
  v_member_status text;
  v_member_package_id uuid;
  v_member_package_name text;
  v_membership_unassigned boolean;
  v_package_name text;
  v_package_description text;
  v_package_duration_days integer;
  v_package_price numeric(10, 2);
  v_request_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select m.id, m.expiry_date, m.status, m.package_id, m.package_name
  into v_member_id, v_member_expiry, v_member_status, v_member_package_id, v_member_package_name
  from public.members m
  where m.auth_user_id = v_user_id
  for update;

  if v_member_id is null then
    raise exception 'Your account is not linked to a gym membership yet.';
  end if;

  v_membership_unassigned :=
    v_member_package_id is null
    and lower(trim(coalesce(v_member_package_name, ''))) in ('', 'pending assignment');

  if not v_membership_unassigned
     and v_member_expiry >= v_today
     and v_member_status <> 'expired' then
    raise exception 'You can request a renewal after your membership expires.';
  end if;

  if exists (
    select 1
    from public.membership_renewal_requests r
    where r.member_id = v_member_id and r.status = 'pending'
  ) then
    raise exception 'You already have a pending membership renewal request.';
  end if;

  select p.name, p.description, p.duration_days, p.price
  into v_package_name, v_package_description, v_package_duration_days, v_package_price
  from public.packages p
  where p.id = input_package_id and p.is_active;

  if v_package_name is null then
    raise exception 'The selected package is unavailable.';
  end if;

  insert into public.membership_renewal_requests (
    member_id, package_id, package_name, package_description, package_duration_days, amount
  )
  values (
    v_member_id,
    input_package_id,
    v_package_name,
    v_package_description,
    v_package_duration_days,
    v_package_price
  )
  returning id into v_request_id;

  return v_request_id;
end;
$$;

revoke all on function public.request_membership_renewal(uuid) from public, anon;
grant execute on function public.request_membership_renewal(uuid) to authenticated;

create or replace function public.confirm_membership_renewal(
  input_request_id uuid,
  input_payment_method text
)
returns date
language plpgsql
security definer
set search_path = public
as $$
declare
  v_request public.membership_renewal_requests%rowtype;
  v_member public.members%rowtype;
  v_today date := (timezone('Asia/Kolkata', now()))::date;
  v_new_expiry date;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;
  if input_payment_method is null or input_payment_method not in ('cash', 'upi') then
    raise exception 'Payment method must be cash or UPI.';
  end if;

  select * into v_request
  from public.membership_renewal_requests r
  where r.id = input_request_id
  for update;

  if not found then
    raise exception 'Membership renewal request not found.';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'This membership renewal request has already been processed.';
  end if;

  select * into v_member
  from public.members m
  where m.id = v_request.member_id
  for update;

  if not found then
    raise exception 'Member not found.';
  end if;

  v_new_expiry := greatest(v_member.expiry_date, v_today) + v_request.package_duration_days;

  insert into public.payments (
    member_id, member_name, package_id, amount, payment_method, payment_date, notes
  )
  values (
    v_member.id,
    v_member.full_name,
    v_request.package_id,
    v_request.amount,
    input_payment_method,
    v_today,
    'Membership renewal request ' || v_request.id::text
  );

  update public.members
  set package_id = v_request.package_id,
      package_name = v_request.package_name,
      expiry_date = v_new_expiry,
      status = 'active'
  where id = v_member.id;

  update public.membership_renewal_requests
  set status = 'paid',
      payment_method = input_payment_method,
      paid_at = now()
  where id = v_request.id;

  return v_new_expiry;
end;
$$;

revoke all on function public.confirm_membership_renewal(uuid, text) from public, anon;
grant execute on function public.confirm_membership_renewal(uuid, text) to authenticated;

create or replace function public.delete_customer_account()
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

  delete from auth.users where id = v_user_id;
  if not found then
    raise exception 'Customer account not found.';
  end if;
end;
$$;

revoke all on function public.delete_customer_account() from public, anon;
grant execute on function public.delete_customer_account() to authenticated;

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
