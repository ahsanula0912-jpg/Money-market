-- Money Market — Supabase PostgreSQL Schema (Idempotent & Safe to Re-run)
-- Run this SQL in your Supabase Dashboard -> SQL Editor

-- 1. Telegram Channel / Group Join Tasks (reward in BDT)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  handle text not null default '',
  category text not null check (category in ('channel', 'group')) default 'channel',
  members text not null default '',
  url text not null,
  description text not null default '',
  reward_bdt numeric(10, 2) not null default 1.00 check (reward_bdt > 0),
  created_at timestamptz not null default now()
);

alter table public.tasks
  add column if not exists reward_bdt numeric(10, 2) not null default 1.00;

-- 2. Global Ads, Referral & Admin Settings (single row id = 1)
create table if not exists public.app_settings (
  id integer primary key default 1,
  daily_ad_limit integer not null default 20 check (daily_ad_limit > 0),
  reward_per_ad_bdt numeric(10, 2) not null default 0.20 check (reward_per_ad_bdt > 0),
  min_withdraw_bdt numeric(10, 2) not null default 200.00 check (min_withdraw_bdt > 0),
  referral_reward_bdt numeric(10, 2) not null default 3.00 check (referral_reward_bdt >= 0),
  referral_required_ads integer not null default 20 check (referral_required_ads >= 0),
  referral_required_tasks integer not null default 10 check (referral_required_tasks >= 0),
  admin_pin text not null default '2026',
  updated_at timestamptz not null default now()
);

alter table public.app_settings
  add column if not exists reward_per_ad_bdt numeric(10, 2) not null default 0.20,
  add column if not exists min_withdraw_bdt numeric(10, 2) not null default 200.00,
  add column if not exists referral_reward_bdt numeric(10, 2) not null default 3.00,
  add column if not exists referral_required_ads integer not null default 20,
  add column if not exists referral_required_tasks integer not null default 10,
  add column if not exists admin_pin text not null default '2026';

-- If migrating from an older schema that had NOT NULL legacy columns, relax them safely
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'tasks' and column_name = 'reward_points'
  ) then
    alter table public.tasks alter column reward_points drop not null;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'app_settings' and column_name = 'reward_per_ad'
  ) then
    alter table public.app_settings alter column reward_per_ad drop not null;
  end if;
end $$;

insert into public.app_settings (
  id,
  daily_ad_limit,
  reward_per_ad_bdt,
  min_withdraw_bdt,
  referral_reward_bdt,
  referral_required_ads,
  referral_required_tasks,
  admin_pin
)
values (1, 20, 0.20, 200.00, 3.00, 20, 10, '2026')
on conflict (id) do nothing;

-- 3. Users Table (balance in BDT + referral qualification progress)
create table if not exists public.users (
  id text primary key,
  telegram_id text not null unique,
  display_name text not null,
  username text not null default '',
  balance_bdt numeric(10, 2) not null default 0.00 check (balance_bdt >= 0),
  ads_watched integer not null default 0 check (ads_watched >= 0),
  tasks_completed integer not null default 0 check (tasks_completed >= 0),
  referred_by text default null,
  referral_credited boolean not null default false,
  is_banned boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.users
  add column if not exists balance_bdt numeric(10, 2) not null default 0.00,
  add column if not exists tasks_completed integer not null default 0,
  add column if not exists referred_by text default null,
  add column if not exists referral_credited boolean not null default false;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users' and column_name = 'balance_points'
  ) then
    alter table public.users alter column balance_points drop not null;
  end if;
end $$;

-- 4. Withdraw Requests Table (amount in BDT)
create table if not exists public.withdraw_requests (
  id text primary key,
  user_id text not null,
  user_name text not null,
  username text not null default '',
  method text not null check (method in ('bkash', 'nagad', 'binance')),
  account text not null,
  amount_bdt numeric(10, 2) not null check (amount_bdt > 0),
  status text not null check (status in ('প্রক্রিয়াধীন', 'সম্পন্ন', 'বাতিল')) default 'প্রক্রিয়াধীন',
  created_at timestamptz not null default now()
);

alter table public.withdraw_requests
  add column if not exists amount_bdt numeric(10, 2) not null default 0.00;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'withdraw_requests' and column_name = 'amount_points'
  ) then
    alter table public.withdraw_requests alter column amount_points drop not null;
  end if;
end $$;

-- Enable Row Level Security
alter table public.tasks enable row level security;
alter table public.app_settings enable row level security;
alter table public.users enable row level security;
alter table public.withdraw_requests enable row level security;

-- Drop existing policies first so re-running never fails
drop policy if exists "Allow read tasks" on public.tasks;
drop policy if exists "Allow write tasks" on public.tasks;
drop policy if exists "Allow read settings" on public.app_settings;
drop policy if exists "Allow write settings" on public.app_settings;
drop policy if exists "Allow read users" on public.users;
drop policy if exists "Allow write users" on public.users;
drop policy if exists "Allow read withdraw_requests" on public.withdraw_requests;
drop policy if exists "Allow write withdraw_requests" on public.withdraw_requests;

create policy "Allow read tasks" on public.tasks for select using (true);
create policy "Allow write tasks" on public.tasks for all using (true) with check (true);

create policy "Allow read settings" on public.app_settings for select using (true);
create policy "Allow write settings" on public.app_settings for all using (true) with check (true);

create policy "Allow read users" on public.users for select using (true);
create policy "Allow write users" on public.users for all using (true) with check (true);

create policy "Allow read withdraw_requests" on public.withdraw_requests for select using (true);
create policy "Allow write withdraw_requests" on public.withdraw_requests for all using (true) with check (true);
