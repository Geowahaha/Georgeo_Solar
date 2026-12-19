-- Self-collecting marketplace: prepaid installer wallet + automatic charges. Run after 011.
--
--   wallet_topups    an installer's transfer slip. Verified automatically by a slip-check API
--                    (EasySlip) when configured, otherwise queued for an admin. trans_ref is unique,
--                    so one slip can never be credited twice.
--   wallet_entries   the ledger. Balance = sum(amount_thb). Credits are positive (top-ups, refunds),
--                   debits negative (lead fees, commissions, filing fees, Pro plan).
--   wallet_charge()  atomic debit: locks the installer row, checks the balance, writes the entry.
--                    One debit per (kind, ref_id), so a retried request cannot charge twice.
--   wallet_credit_topup() marks a top-up verified and credits it, once.
--
-- installer_quotes.lead_offer_id links a quote to a marketplace lead, so when the customer accepts
-- the quote the deal value is known and the commission is taken without the installer reporting it.
-- Like 003/011, the app talks to these through the service role. RLS: admin read only.

create table if not exists public.wallet_topups (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers (id) on delete cascade,
  amount_thb numeric(12, 2) not null check (amount_thb > 0 and amount_thb <= 1000000),
  slip_path text,                                   -- installer-docs bucket
  trans_ref text unique,                            -- bank transaction reference read from the slip QR
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  verified_by text check (verified_by in ('auto', 'admin')),
  check_result jsonb,                               -- what the slip check returned (no sender account numbers)
  reason text,                                      -- why auto-check did not pass / why rejected
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null
);
create index if not exists wallet_topups_status_idx on public.wallet_topups (status, created_at desc);
create index if not exists wallet_topups_installer_idx on public.wallet_topups (installer_id, created_at desc);

create table if not exists public.wallet_entries (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers (id) on delete cascade,
  kind text not null check (kind in ('topup', 'lead_fee', 'commission', 'filing_fee', 'subscription', 'refund', 'adjust')),
  amount_thb numeric(12, 2) not null check (amount_thb <> 0),
  ref_id uuid,                                      -- lead_offers.id / permit_orders.id / wallet_topups.id
  note text,
  created_at timestamptz not null default now()
);
create index if not exists wallet_entries_installer_idx on public.wallet_entries (installer_id, created_at desc);
-- One debit per thing charged (a refund is its own kind, so it can follow a charge).
create unique index if not exists wallet_entries_once on public.wallet_entries (kind, ref_id) where ref_id is not null;

alter table public.installer_quotes
  add column if not exists lead_offer_id uuid references public.lead_offers (id) on delete set null;
create index if not exists installer_quotes_offer_idx on public.installer_quotes (lead_offer_id) where lead_offer_id is not null;

alter table public.lead_offers add column if not exists rerouted_at timestamptz;

create or replace function public.wallet_balance(p_installer uuid)
returns numeric language sql stable as $$
  select coalesce(sum(amount_thb), 0) from public.wallet_entries where installer_id = p_installer;
$$;

-- Debit p_amount if the balance covers it. Returns true when charged (or already charged for this ref).
create or replace function public.wallet_charge(
  p_installer uuid, p_kind text, p_amount numeric, p_ref uuid, p_note text default null
) returns boolean language plpgsql as $$
declare bal numeric;
begin
  if p_amount is null or p_amount <= 0 then return true; end if;
  perform 1 from public.installers where id = p_installer for update;   -- serialise this installer's wallet
  if p_ref is not null and exists (
    select 1 from public.wallet_entries where kind = p_kind and ref_id = p_ref
  ) then return true; end if;
  select coalesce(sum(amount_thb), 0) into bal from public.wallet_entries where installer_id = p_installer;
  if bal < p_amount then return false; end if;
  insert into public.wallet_entries (installer_id, kind, amount_thb, ref_id, note)
  values (p_installer, p_kind, -p_amount, p_ref, p_note);
  return true;
end $$;

-- Verify a pending top-up and credit it, once. Returns false if it was not pending.
create or replace function public.wallet_credit_topup(
  p_topup uuid, p_by text, p_admin uuid default null, p_result jsonb default null
) returns boolean language plpgsql as $$
declare t public.wallet_topups;
begin
  update public.wallet_topups
     set status = 'verified', verified_by = p_by, decided_at = now(), decided_by = p_admin,
         check_result = coalesce(p_result, check_result), reason = null
   where id = p_topup and status = 'pending'
  returning * into t;
  if not found then return false; end if;
  insert into public.wallet_entries (installer_id, kind, amount_thb, ref_id, note)
  values (t.installer_id, 'topup', t.amount_thb, t.id, coalesce(t.trans_ref, 'manual'));
  return true;
end $$;

revoke execute on function public.wallet_balance(uuid) from public, anon, authenticated;
revoke execute on function public.wallet_charge(uuid, text, numeric, uuid, text) from public, anon, authenticated;
revoke execute on function public.wallet_credit_topup(uuid, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.wallet_balance(uuid) to service_role;
grant execute on function public.wallet_charge(uuid, text, numeric, uuid, text) to service_role;
grant execute on function public.wallet_credit_topup(uuid, text, uuid, jsonb) to service_role;

alter table public.wallet_topups enable row level security;
alter table public.wallet_entries enable row level security;
drop policy if exists "wallet_topups_admin" on public.wallet_topups;
create policy "wallet_topups_admin" on public.wallet_topups for select using (public.is_admin());
drop policy if exists "wallet_entries_admin" on public.wallet_entries;
create policy "wallet_entries_admin" on public.wallet_entries for select using (public.is_admin());
