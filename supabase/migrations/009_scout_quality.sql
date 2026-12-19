-- JDSOLAR scout quality: evidence, freshness and segment for every find. Run after 008.
-- The scout now works from focused "plays" (mostly businesses with a public contact channel) and the
-- server drops stale, weak or uncontactable finds before they reach the admin queue.
alter table public.prospects add column if not exists segment text;      -- which play found it (factory, hospitality, ...)
alter table public.prospects add column if not exists posted_on date;    -- date of the post or news item, when the page shows one
alter table public.prospects add column if not exists est_kw integer;    -- rough system size a business could host
alter table public.prospects add column if not exists evidence text;     -- what on the page supports the lead
create index if not exists prospects_segment_idx on public.prospects (segment, found_at desc);

-- Which channel a quote came from (?ref= on the quote page: a province landing page, the scout's invitation ...).
alter table public.subsidy_quotes add column if not exists ref text;
