-- Customer-acquisition engine. Run after 012.
--
--   line_contacts   people who chat with the JDSOLAR LINE Official Account. The AI answers them and,
--                   once they agree, turns the chat into a marketplace lead (market_leads.source = 'line').
--   seo_articles    guides the AI writes from the catalog facts and publishes under /guides, one
--                   search-intent per article (price, payback, subsidy steps ... per province).
--
-- Like 003/011/012 the app uses the service role. RLS: admin read only; published articles are
-- read through the server, so nothing here is open to the anon key.

alter table public.market_leads drop constraint if exists market_leads_source_check;
alter table public.market_leads
  add constraint market_leads_source_check check (source in ('subsidy', 'storefront', 'admin', 'line'));

create table if not exists public.line_contacts (
  line_user_id text primary key,
  display_name text,
  following boolean not null default true,
  messages jsonb not null default '[]',             -- last ~20 turns: [{ role, content, at }]
  collected jsonb not null default '{}',            -- what the person told us: name, phone, province, sizeKw, bill
  consent_at timestamptz,                           -- agreed to pass their contact to up to 3 verified installers
  lead_id uuid references public.market_leads (id) on delete set null,
  turns integer not null default 0,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create index if not exists line_contacts_last_idx on public.line_contacts (last_at desc);

create table if not exists public.seo_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  locale text not null default 'th' check (locale in ('th', 'en')),
  topic text not null,                              -- key of the topic template, e.g. price, payback
  province text,                                    -- Thai province name, null = nationwide
  title text not null,
  description text not null,
  body jsonb not null,                              -- [{ h2, paragraphs[] }] rendered by the page, no HTML
  faq jsonb not null default '[]',                  -- [{ q, a }] also emitted as FAQPage JSON-LD
  status text not null default 'draft' check (status in ('draft', 'published', 'rejected')),
  check_note text,                                  -- why the fact check held it as a draft
  model text,
  views integer not null default 0,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists seo_articles_status_idx on public.seo_articles (status, published_at desc);
create index if not exists seo_articles_province_idx on public.seo_articles (province) where status = 'published';
create unique index if not exists seo_articles_topic_once on public.seo_articles (topic, coalesce(province, ''), locale);

alter table public.line_contacts enable row level security;
alter table public.seo_articles enable row level security;
drop policy if exists "line_contacts_admin" on public.line_contacts;
create policy "line_contacts_admin" on public.line_contacts for select using (public.is_admin());
drop policy if exists "seo_articles_admin" on public.seo_articles;
create policy "seo_articles_admin" on public.seo_articles for select using (public.is_admin());
