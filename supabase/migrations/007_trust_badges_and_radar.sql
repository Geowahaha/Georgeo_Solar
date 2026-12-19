-- JDSOLAR trust layer and public radar. Run after 006.
--
-- 1. Two separate badges for installers:
--      verified by JDSOLAR      = installers.status = 'verified' (documents checked by an admin)
--      registered with PEA/MEA  = the vendor code the installer typed was checked by an admin against
--                                 the utility's own list (utility_verified_at is set)
--    A code that was only typed in earns no badge.
-- 2. Admins can publish what the scout found: 'published' prospects appear on the site
--    (demand signals on /market, unverified business listings on /installers).

alter table public.installers add column if not exists utility_verified_at timestamptz;
alter table public.installers add column if not exists utility_verified_by uuid references auth.users (id) on delete set null;
alter table public.installers add column if not exists utility_note text;

alter table public.prospects add column if not exists published_at timestamptz;
alter table public.prospects drop constraint if exists prospects_status_check;
alter table public.prospects
  add constraint prospects_status_check check (status in ('new', 'published', 'contacted', 'dismissed'));
create index if not exists prospects_published_idx on public.prospects (kind, published_at desc) where status = 'published';
