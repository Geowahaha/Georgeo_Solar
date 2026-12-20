-- 014: free launch growth tools.
-- Installers can invite other installers: who referred whom (the referrer's storefront slug).
alter table public.installers add column if not exists referred_by text;
create index if not exists installers_referred_by_idx on public.installers (referred_by) where referred_by is not null;
