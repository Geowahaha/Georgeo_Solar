# Georgeo_Solar — deployment (Vercel + Supabase)

## 1. Supabase

1. Create a project at [https://supabase.com](https://supabase.com).
2. In **SQL Editor**, run the full script: `supabase/migrations/001_initial_schema.sql`.
3. In **Storage**, confirm buckets exist: `bills`, `roofs`, `projects` (the migration inserts them).
4. In **Authentication → URL configuration**, add:
   - **Site URL**: your Vercel production URL (e.g. `https://your-app.vercel.app`).
   - **Redirect URLs**: `https://your-app.vercel.app/auth/callback`, `http://localhost:3000/auth/callback`.
5. Copy **Project URL**, **anon key**, and **service role key** from **Project Settings → API**.

### First admin user

After you sign up once (any method), promote your profile in SQL:

```sql
update public.profiles
set role = 'admin'
where id = 'YOUR_AUTH_USER_UUID';
```

Find `YOUR_AUTH_USER_UUID` in **Authentication → Users**.

## 2. Vercel

1. Push the `georgeo-solar` folder to GitHub/GitLab/Bitbucket.
2. Import the repo in [Vercel](https://vercel.com) as a Next.js project (root = `georgeo-solar` if the repo contains only this app).
3. Set environment variables (Production + Preview):

| Name | Notes |
|------|--------|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role (server-only; never expose to client) |
| `NEXT_PUBLIC_SITE_URL` | `https://your-app.vercel.app` |
| `N8N_WEBHOOK_URL` | Optional; POST JSON on new lead |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Optional; map picker + dashboard map |
| `GOOGLE_SOLAR_API_KEY` | Optional secret; enables Google Solar API roof detection (area, roof planes, facing, tilt) in the quote form. Without it the form uses PVGIS sunlight + the roof outline the customer draws. |
| `NEXT_PUBLIC_SATELLITE_TILE_URL` | Optional; satellite tile URL template (defaults to Esri World Imagery). Use a keyed provider for heavy commercial traffic. |

4. Deploy. Update Supabase **Site URL** and **Redirect URLs** to match the production domain.

## 3. n8n automation

When `N8N_WEBHOOK_URL` is set, new leads trigger a `POST` with JSON:

`event`, `leadId`, `contactEmail`, `fullName`, `phone`, `temperature`, `score`, `createdAt`.

## 4. Project images on `/projects` (simple feed)

**Recommended:** set public env vars in Vercel (no Facebook token):

- `NEXT_PUBLIC_PROJECT_GALLERY_JSON` — JSON array: `[{"src":"https://.../photo.jpg","title":"Project 5"}]`
- or `NEXT_PUBLIC_PROJECT_IMAGE_URLS` — comma-separated `https://...` URLs

Optional: Facebook Graph API (`FACEBOOK_PAGE_ACCESS_TOKEN`, etc.) is only needed if you use the legacy Facebook album integration in code.

## 5. Local development

```bash
cd georgeo-solar
cp .env.example .env.local
# fill in Supabase keys
npm install
npm run dev
```

Open `http://localhost:3000`.
See `/.env.example` for Facebook variables used by `/projects`.

## Subsidy quote builder (`/subsidy`)

1. Run `supabase/migrations/002_subsidy_quotes.sql` in the Supabase SQL editor. It creates `subsidy_quotes`, `subsidy_quote_files` and the private `subsidy-docs` bucket.
2. Edit prices, products, vendor codes and LINE ID in `src/lib/subsidy/catalog.ts`. All prices include 7% VAT. The server recomputes every quote from this file.
3. Admins see saved quotes at `/dashboard/subsidy`. Customers get a printable quote at `/subsidy/quote/<id>` right after submitting.

## Cloudflare Workers (OpenNext)

The app runs on Cloudflare Workers through `@opennextjs/cloudflare`. Config: `wrangler.jsonc` (worker name `georgeo-solar`, R2 cache bucket `georgeo-solar-opennext-cache`) and `open-next.config.ts`.

**Option A: Workers Builds (auto-deploy from GitHub, recommended)**
1. Cloudflare dashboard → Workers & Pages → Create → Import a repository → `Georgeo_Solar`.
2. Build command: `npx opennextjs-cloudflare build`. Deploy command: `npx opennextjs-cloudflare deploy`.
3. Under build variables add every `NEXT_PUBLIC_*` value from `.env.example` (they are baked in at build time).
4. Under the Worker's Settings → Variables and Secrets add `SUPABASE_SERVICE_ROLE_KEY` (as a secret), plus any optional server vars (`N8N_WEBHOOK_URL`, `FACEBOOK_PAGE_ACCESS_TOKEN`).
5. In Supabase Auth → URL configuration, add the `*.workers.dev` (or custom) domain as a redirect URL and set `NEXT_PUBLIC_SITE_URL` to it.

**Option B: from a terminal**
```bash
npx wrangler login            # or set CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npm run deploy                # needs NEXT_PUBLIC_* in .env or the shell
```

`npm run build` builds the OpenNext Worker automatically inside Cloudflare Workers Builds (`WORKERS_CI=1`), so preview builds that use the default `npm run build` + `npx wrangler preview` also work. Set the preview commands (Settings, Builds, Previews tab) to exactly that pair: `npx opennextjs-cloudflare upload` fails on preview branches with "The name in your wrangler.jsonc file must match the name of your Worker". `npm run preview` runs the production Worker locally (open it at `http://localhost:8787`; server actions reject `127.0.0.1` because of the origin check).

## Installer marketplace (migrations 003 + 004)

The marketplace needs Supabase (auth for installers and admins, database, storage). Without the
Supabase variables the pages show "opening soon" and quotes keep using the R2 fallback.

1. Run `supabase/migrations/003_marketplace.sql` then `004_marketplace_geo.sql` in the Supabase SQL editor
   (after 001 and 002). They create `installers`, `installer_documents`, `installer_photos`, `market_leads`,
   `lead_offers`, `installer_reviews`, `job_comments`, the private `installer-docs` bucket and the public
   `installer-public` bucket.
2. Make sure `NEXT_PUBLIC_SITE_URL` is the live URL: review links and sign-in links use it.
3. Business rules in `src/lib/marketplace/config.ts` (`MARKET`): lead fee by size, success commission %,
   installers per job, offer expiry, credit limit, PromptPay ID. The numbers there are placeholders.
4. Flow:
   - Installer signs in → `/partner/join` → admin checks documents at `/dashboard/installers` and verifies →
     storefront goes live at `/installers/<slug>`.
   - A customer who gets a quote at `/subsidy` is posted automatically: the job appears on the public job market
     `/market` (first-name initials, province, spec, price only) and the nearest verified installers are invited.
   - Verified installers take a job from an invitation, the job board `/partner/jobs` or the public post. Taking it
     books the lead fee, reveals the contact and unlocks the printable job sheet.
   - The customer opens their job post from the quote page, answers questions and picks an installer.
   - Marking the job won/installed books the success commission and creates the one-time review link.
   - Fees and commissions are collected at `/dashboard/marketplace` (installer reports a transfer, admin marks paid).
5. Matching: an installer covers a job when they serve its province or the job is inside their service radius
   (distance from the shop pin, or the province centre when there is no pin). Nearest first, rating breaks ties.

## AI staff (migrations 005 to 008)

Seven staff members run the marketplace: concierge chat, lead desk, installer verification,
moderation, collections, a daily brief and a prospecting scout. Control center: `/dashboard/staff` (admin only).

1. Run `supabase/migrations/005_ai_staff.sql` after 003 and 004, then `006_prospects.sql`.
2. Worker secrets and variables (Cloudflare dashboard, Settings, Variables and Secrets):

| Name | Needed | What it does |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | optional | Switches the staff from rule-based mode to Claude (`claude-opus-5-5`; override with `STAFF_MODEL`). Without it every job still runs on rules and the chat answers from a small FAQ. |
| `OPENAI_API_KEY` | optional | Alternative to `ANTHROPIC_API_KEY`: the staff then runs on OpenAI (`gpt-6.3-astra`; override with `STAFF_OPENAI_MODEL`) through the Responses API, including the scout's web search. Requests are sent with `store: false`. If both keys are set Claude is used, unless `STAFF_AI_PROVIDER=openai`. |
| `CRON_SECRET` | for the schedule | 16+ random characters. The cron trigger in `wrangler.jsonc` (every 30 minutes) calls `POST /api/staff/cron` with it. Without it, shifts run only from "run now" in the control center. |
| `STAFF_READ_DOCUMENTS=1` | optional | Lets the verification staff read uploaded company certificates and engineer licences. Off by default because it sends those documents to the AI provider. ID cards are never sent. |
| `RESEND_API_KEY`, `STAFF_EMAIL_FROM` | optional | E-mail copies of installer notifications through Resend. Without them notifications appear in the partner portal only. |

What the staff may do on their own: score and route leads, notify installers and customers,
remind about overdue fees, hide comments that break the rules, write the brief.
What always waits for a person in the inbox: approving or rejecting an installer, confirming a
transfer, anything about a review (reviews are flagged, never hidden automatically).

Customer names, phone numbers and addresses are not sent to the AI provider. The model sees
province, system size, package price, roof details and the customer's free-text message.

### Prospecting scout (migrations 006 and 009)

Run `supabase/migrations/009_scout_quality.sql` before deploying this version (it adds
`prospects.segment / posted_on / est_kw / evidence` and `subsidy_quotes.ref`).

The scout searches the public web with the provider's hosted web search (AI mode only; it needs
`ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, and web search is billed per search on top of tokens). Every 6 hours
(`SCOUT_EVERY_HOURS`) it runs one "play" in one province, up to 10 searches and at most 6 finds, rotating
through 8 plays and `SCOUT_PROVINCES` (comma-separated Thai province names; defaults to 11 large markets).
Six plays look for businesses with a daytime load and their own roof (factories and warehouses, cold
storage and food processing, hotels and apartments, private schools and hospitals, large retail, and
businesses in the news for expanding or cutting power costs); one looks for fresh public posts from
people asking for an installer; one looks for installers to recruit.

Quality gates are enforced in code (`toRow` in `src/lib/staff/jobs/scout.ts`), not left to the model:
fit score under 60 is dropped; a consumer post must carry a date and be at most 45 days old; a news
trigger at most 150 days old; a business or installer must have a published office phone, company e-mail
or website; an organisation already in the queue (same website) is not added again. Each kept find stores
the evidence quoted from the page, the page date and, for businesses, an estimated system size. The run
log says how many finds were dropped and why.

Finds wait at `/dashboard/staff/prospects`. Nothing is contacted automatically: the admin opens the
source page, copies the drafted invitation if useful, and marks the item contacted or skipped.

### Province pages and lead source (inbound)

`/solar` and `/solar/<province>` (77 provinces, Thai and English, in `sitemap.xml`) are search landing
pages built from the price catalog: prices, subsidy, PEA or MEA, steps and FAQ with structured data.
Their button opens `/subsidy?ref=prov-<slug>`; the quote stores that `ref` and `/dashboard/subsidy`
shows it, so each lead's source is known. Any link can carry its own `?ref=` (letters, digits, `-`, `_`).

Privacy (PDPA): for an individual's post only the link and the topic are stored, never a name,
phone number or e-mail (enforced in code and by a table constraint). For businesses only contact
details the business publishes are kept, and mobile numbers and personal mailboxes
(gmail, hotmail ...) are dropped in code. Check each site's terms before posting an invitation there.

The Worker entry is `worker-entry.mjs` (wraps `.open-next/worker.js` and adds the cron handler).

### Business inquiries (migration 010)

Run `supabase/migrations/010_business_inquiries.sql` before deploying this version.

`/business` (Thai and English) is the entry for factories, hotels, schools and shops: company, contact,
phone, province, type of site, monthly bill and optional roof area. The server stores the request in
`business_inquiries`, works out a rough system size from the bill (assumptions in `BUSINESS_ESTIMATE`,
`src/lib/marketplace/business.ts`; triage only) and opens a task in the AI staff inbox. Admins work the
list at `/dashboard/business` (status and an internal note). The scout's drafted invitation for business
prospects now links to `/business?ref=scout`. Requests are not auto-posted to `/market`: an admin calls first.

### Trust badges, lead quality and public signals (migration 007)

Run `supabase/migrations/007_trust_badges_and_radar.sql` after 006.

- **Two badges.** "Verified by JDSOLAR" shows when an installer's status is `verified`. "Registered with PEA / MEA" shows only after a registry check (below). Installers that passed nothing get no badge.
- **Lead quality.** Each job on `/market` and `/partner/jobs` shows the grade and score the leads staff gave it, with filters for grade, size and province and a quality sort.
- **Publishing the scout's finds.** On `/dashboard/staff/prospects` an admin presses "เผยแพร่ขึ้นเว็บ". Consumer posts and businesses appear under the "signals" tab on `/market`; only verified installers and admins get the source link and the drafted invitation. Installer listings appear on `/installers` as unverified, with no badge and no summary, and an invitation to apply. Nothing is public until an admin publishes it.

### PEA / MEA registry check (migration 008)

Run `supabase/migrations/008_utility_registry_checks.sql` after 007.

The utilities publish their lists of registered installers, with legal name and 13-digit juristic number next to each registration number:

- PEA: `https://peoplesolar.pea.co.th/vendors?q=<tax id | P00393 | name>`
- MEA: `https://peoplesolar.mea.or.th/vendor?q=<tax id | 00665 | name>`

Neither offers an interface for other systems. MEA's `robots.txt` allows only the bare `/vendor` page and disallows queries; PEA's site answers non-browser requests with a bot-protection page. So the platform does not fetch these pages. Instead:

1. On `/dashboard/installers/[id]` the admin opens the official list, already searched by the installer's juristic number.
2. The admin copies the registration number and legal name the page shows and ticks that the juristic number matches. "Listed" is refused without all three, and the table refuses it too.
3. The badge then shows the number from the official page (not the one the installer typed). Every check, passed or not, stays in `utility_checks` with who and when.
4. The badge comes off when the installer changes the number, tax ID or legal name, or when an admin records "not on the list".
5. After 90 days (`UTILITY_RECHECK_DAYS`) the verification staff opens a re-check task. It also opens one for any number nobody has checked. It never confirms anything itself.
6. The storefront shows the number, the last-checked date and a link so a customer can repeat the lookup on the utility's site.

For fully automatic checks, ask PEA and MEA for a data feed or written permission; the code that would consume it belongs in `src/lib/marketplace/utility.ts`.
