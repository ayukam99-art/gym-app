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
  active_qr_token text,
  qr_token_expires_at timestamptz,
  previous_qr_token text,
  previous_qr_token_expires_at timestamptz,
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
alter table public.settings add column if not exists active_qr_token text;
alter table public.settings add column if not exists qr_token_expires_at timestamptz;
alter table public.settings add column if not exists previous_qr_token text;
alter table public.settings add column if not exists previous_qr_token_expires_at timestamptz;
alter table public.settings alter column check_in_radius_meters set default 100;
alter table public.settings alter column require_location_for_qr set default true;
update public.settings
set permanent_qr_token = coalesce(permanent_qr_token, active_qr_token, gen_random_uuid()::text)
where permanent_qr_token is null;
alter table public.settings alter column permanent_qr_token set default gen_random_uuid()::text;
create unique index if not exists settings_permanent_qr_token_uidx
  on public.settings (permanent_qr_token);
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
  where s.id = 'default'
  for update;

  if not found then
    raise exception 'Gym settings have not been initialized';
  end if;

  if v_token is null then
    v_token := gen_random_uuid()::text;
  end if;

  update public.settings s
  set permanent_qr_token = v_token,
      active_qr_token = v_token,
      qr_token_expires_at = null,
      previous_qr_token = null,
      previous_qr_token_expires_at = null,
      updated_at = case
        when s.permanent_qr_token is distinct from v_token
          or s.active_qr_token is distinct from v_token
          or s.qr_token_expires_at is not null
          or s.previous_qr_token is not null
        then now()
        else s.updated_at
      end
  where s.id = 'default';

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
      active_qr_token = v_token,
      qr_token_expires_at = null,
      previous_qr_token = null,
      previous_qr_token_expires_at = null,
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

create or replace function public.regenerate_gym_qr_token()
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  return public.reset_permanent_qr_token();
end;
$$;

revoke all on function public.regenerate_gym_qr_token() from public, anon;
grant execute on function public.regenerate_gym_qr_token() to authenticated;

create or replace function public.rotate_gym_qr_token()
returns table (active_qr_token text, qr_token_expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  v_token := public.get_gym_qr_token();
  return query select v_token, null::timestamptz;
end;
$$;

revoke all on function public.rotate_gym_qr_token() from public, anon;
grant execute on function public.rotate_gym_qr_token() to authenticated;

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
  v_active_qr_token text;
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
  into v_active_qr_token, v_gym_lat, v_gym_lng, v_radius_meters,
       v_require_location
  from public.settings s
  where s.id = 'default';

  if v_active_qr_token is null or input_token is distinct from v_active_qr_token then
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

update public.settings
set qr_token_expires_at = null,
    previous_qr_token = null,
    previous_qr_token_expires_at = null
where id = 'default';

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
