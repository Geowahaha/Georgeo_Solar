-- JDSOLAR AI staff: the automation layer that runs the marketplace day to day.
-- Run after 004. Everything here is written by the server (service role); RLS only lets admins read.

-- What each AI staff member did (audit trail shown in /dashboard/staff).
create table if not exists public.staff_runs (
  id uuid primary key default gen_random_uuid(),
  staff text not null,                    -- concierge | leads | verify | guard | finance | manager
  job text not null,                      -- e.g. score_lead, follow_up, review_application
  subject_type text,                      -- lead | installer | offer | comment | review | none
  subject_id uuid,
  status text not null default 'ok' check (status in ('ok', 'skipped', 'error')),
  mode text not null default 'rules' check (mode in ('ai', 'rules')),
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists staff_runs_created_idx on public.staff_runs (created_at desc);
create index if not exists staff_runs_staff_idx on public.staff_runs (staff, created_at desc);

-- Things the AI staff hand to a human: approvals and decisions only the owner should make.
create table if not exists public.staff_tasks (
  id uuid primary key default gen_random_uuid(),
  staff text not null,
  kind text not null,                     -- approve_installer | confirm_payment | review_flag | call_lead | no_coverage ...
  subject_type text,
  subject_id uuid,
  title text not null,
  body text,
  payload jsonb not null default '{}'::jsonb,
  priority integer not null default 2 check (priority between 1 and 3),   -- 1 = urgent
  status text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  dedupe_key text unique,                 -- one open task per subject + kind
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null
);
create index if not exists staff_tasks_open_idx on public.staff_tasks (status, priority, created_at desc);

-- Messages the staff send: to an installer (partner portal), a customer (their job page) or the admin.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('installer', 'customer', 'admin')),
  installer_id uuid references public.installers (id) on delete cascade,
  lead_id uuid references public.market_leads (id) on delete cascade,
  staff text not null,
  kind text not null,
  title text not null,
  body text not null,
  link text,
  email_status text not null default 'none' check (email_status in ('none', 'sent', 'failed')),
  dedupe_key text unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_installer_idx on public.notifications (installer_id, created_at desc);
create index if not exists notifications_lead_idx on public.notifications (lead_id, created_at desc);

-- Website chats with the AI concierge (so the owner can see what customers ask).
create table if not exists public.concierge_chats (
  id uuid primary key default gen_random_uuid(),
  session_id text not null unique,
  locale text not null default 'th',
  messages jsonb not null default '[]'::jsonb,
  turns integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists concierge_chats_updated_idx on public.concierge_chats (updated_at desc);

-- On/off switch and autonomy level per staff member.
create table if not exists public.staff_settings (
  staff text primary key,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Lead qualification written by the lead staff.
alter table public.market_leads add column if not exists ai_grade text check (ai_grade in ('hot', 'warm', 'cold'));
alter table public.market_leads add column if not exists ai_score integer;
alter table public.market_leads add column if not exists ai_summary text;
alter table public.market_leads add column if not exists ai_next_step text;
alter table public.market_leads add column if not exists ai_scored_at timestamptz;
alter table public.market_leads add column if not exists last_followup_at timestamptz;

-- Follow-up and collection bookkeeping per offer.
alter table public.lead_offers add column if not exists nudged_at timestamptz;
alter table public.lead_offers add column if not exists reminder_count integer not null default 0;
alter table public.lead_offers add column if not exists last_reminder_at timestamptz;

-- When the offer last moved to a new stage. (updated_at also changes on reminders, so it cannot
-- tell us how long an installer has been silent.)
alter table public.lead_offers add column if not exists status_changed_at timestamptz;
update public.lead_offers set status_changed_at = coalesce(accepted_at, offered_at) where status_changed_at is null;
alter table public.lead_offers alter column status_changed_at set default now();

create or replace function public.touch_offer_status()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    new.status_changed_at = now();
  end if;
  return new;
end;
$$;
drop trigger if exists lead_offers_status_changed on public.lead_offers;
create trigger lead_offers_status_changed
before update on public.lead_offers
for each row execute function public.touch_offer_status();

-- Verification pre-check written by the verification staff (a recommendation; a human approves).
alter table public.installers add column if not exists ai_review jsonb;
alter table public.installers add column if not exists ai_reviewed_at timestamptz;

-- Moderation verdicts.
alter table public.job_comments add column if not exists ai_flag text;
alter table public.installer_reviews add column if not exists ai_flag text;

alter table public.staff_runs enable row level security;
alter table public.staff_tasks enable row level security;
alter table public.notifications enable row level security;
alter table public.concierge_chats enable row level security;
alter table public.staff_settings enable row level security;

drop policy if exists "staff_runs_admin" on public.staff_runs;
create policy "staff_runs_admin" on public.staff_runs for select using (public.is_admin());
drop policy if exists "staff_tasks_admin" on public.staff_tasks;
create policy "staff_tasks_admin" on public.staff_tasks for select using (public.is_admin());
drop policy if exists "notifications_admin" on public.notifications;
create policy "notifications_admin" on public.notifications for select using (public.is_admin());
drop policy if exists "concierge_chats_admin" on public.concierge_chats;
create policy "concierge_chats_admin" on public.concierge_chats for select using (public.is_admin());
drop policy if exists "staff_settings_admin" on public.staff_settings;
create policy "staff_settings_admin" on public.staff_settings for select using (public.is_admin());
