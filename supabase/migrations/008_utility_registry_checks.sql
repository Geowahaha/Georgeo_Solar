-- JDSOLAR: PEA / MEA registration checks against the utilities' own public lists. Run after 007.
--
-- Official lists of registered installers (โซลาร์ภาคประชาชน):
--   PEA  https://peoplesolar.pea.co.th/vendors   registration number shown as P00001
--   MEA  https://peoplesolar.mea.or.th/vendor    registration number shown as 00001
-- Both list the company's legal name and 13-digit juristic number next to the registration number.
-- Neither site offers an interface for other systems (MEA's robots.txt disallows automated
-- queries, PEA sits behind bot protection), so a person looks the installer up on the official
-- page and records what the page shows. Every check is kept here as evidence.

alter table public.installers add column if not exists pea_verified_at timestamptz;
alter table public.installers add column if not exists mea_verified_at timestamptz;

-- Badges given before this migration came from one shared flag.
update public.installers set pea_verified_at = utility_verified_at
  where utility_verified_at is not null and pea_verified_at is null and coalesce(pea_vendor_code, '') <> '';
update public.installers set mea_verified_at = utility_verified_at
  where utility_verified_at is not null and mea_verified_at is null and coalesce(mea_vendor_code, '') <> '';

create table if not exists public.utility_checks (
  id uuid primary key default gen_random_uuid(),
  installer_id uuid not null references public.installers(id) on delete cascade,
  utility text not null check (utility in ('PEA', 'MEA')),
  result text not null check (result in ('listed', 'not_listed')),
  registration_no text,          -- as shown on the official list, normalised (P00001 / 00001)
  official_name text,            -- legal name as shown on the official list
  tax_id_matched boolean not null default false,
  searched_by text,              -- what was typed into the official search (tax ID)
  note text,
  checked_by uuid,
  checked_at timestamptz not null default now(),
  constraint utility_checks_listed_is_complete check (
    result = 'not_listed' or (registration_no is not null and official_name is not null and tax_id_matched)
  )
);
create index if not exists utility_checks_installer_idx on public.utility_checks (installer_id, checked_at desc);

alter table public.utility_checks enable row level security;
drop policy if exists utility_checks_admin_select on public.utility_checks;
create policy utility_checks_admin_select on public.utility_checks for select using (public.is_admin());
