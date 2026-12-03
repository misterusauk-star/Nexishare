# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Dashboard: press Ctrl+K (or Cmd+K) to jump to any page or action; the sidebar has a "Jump to" button for it.
- API and MCP: `POST /links/import` creates up to 200 links from CSV text (`import_links_csv` tool). The dashboard import page was already there.

### Changed
- Security: nodemailer upgraded to 10.6.3 (vulnerability fix).
- Interface: friendlier overview heading and a missing empty-state hint; calmer sidebar footer (plain plan link, ghost sign out) and plainer wording when AI credits run out.

### Added
- Plans: Free plus three paid plans (Plus, Pro, Business), billed monthly, every 6 months or yearly through Stripe. Each plan sets limits (including API limits), monthly AI credits and detailed analytics. Free keeps the API with strict limits and basic analytics (7 days, top links). Order of limits: account, plan, site-wide. If a paid plan ends the account returns to Free. Admin > Plans, Admin > Billing, a Stripe setup guide with separate sandbox and production keys and webhook addresses, and Plan and billing in the dashboard (choose, switch, cancel, card and invoices). `GET /account/plan`. Needs migration 023.
- AI assistant credits now reset to the plan's amount at the start of each month. Saved chats with pin, rename, delete and search. Needs migration 024.
- The agent form now sends a test message after saving and says whether the provider accepted the key.

- AI assistant: a chat page in the dashboard that uses the same tools as the API and MCP, as the signed-in user. It cannot delete. Super admins add agents (Anthropic or any OpenAI-compatible service, own key, stored encrypted) under Admin > AI assistant, set starting credits and give credits per account. Each message costs credits (refunded if the provider fails); super admins are not charged. `GET /account/ai` shows your credits. Needs migration 022.

### Fixed
- `POST /links/{id}/duplicate` now uses the `slug` you send instead of always picking a random one.
- Bio blocks accept `signup`, `email` and `newsletter` as names for the `subscribe` block, and the "block type not available" error lists the valid types.
- `POST /links/bulk/tag` also understands the old `remove` boolean when `action` is missing.
- MCP tool hints for `bulk_tag_links` (`action`: `add_tag` or `remove_tag`) and `add_bio_block` now match the real API.

### Changed
- Security: nodemailer upgraded to 10.6.3 (vulnerability fix).
- Dashboard refresh (same ledger look): the sidebar is grouped (Insights, Tools, Account) and shows your name and plan with a link to the paid plans. Overview has quick actions, change against the previous 30 days on the numbers, and meters for links used and AI credits left. Top links show their share. The Links page shows links used of your plan limit. A loading placeholder that matches the page.
- A link can no longer have device destinations and country routes together. The edit page shows only the one in use, and the create, update and `PUT /links/{id}/geo` calls reject the mix with a clear message. Links that already had both show a warning until one side is cleared.
- Links: the "Different destinations by device" fields are gone from the create form, and from the link page unless that link already uses device destinations (universal links keep them). The expired-link redirect stays as its own field. Links that already have device destinations keep working, and the API still accepts the device fields.
- Docs on phones: fixed the page growing wider than the screen (a long code sample stretched the whole layout), doubled side padding, and a header that did not fit.
- Phones and tablets: the menu drawer has a Close button, closes on a tap outside, on Escape and after choosing a page, and the page behind no longer scrolls. Docs get a scrolling section strip at the top. In the bio editor, block rows wrap so titles stay readable and every button stays tappable.
- Account > Email: entering your current email is rejected (no more pointless re-verification), and an email that already belongs to another account says to delete that account first.
- One email is one account. Signing in with Google with an email that already has an account joins that account (Google verifies the email), so Google and password share one account. Google can also be connected or disconnected from Account > Google sign-in. Disconnect needs a password set; changing the account email disconnects Google.
- The bio page editor is split into tabs (Content, Profile and look, Social icons, Saved copies) instead of one long page. The preview sits beside the editor on wide screens and is a collapsed panel at the top on phones and tablets (before, it ended up at the bottom). Templates moved into Profile and look.

### Added
- Features pages: `/features` lists everything the site does in four groups, with a page per feature (short links, link in bio, QR codes, analytics, country routing, broken link alerts, weekly report, signups and polls, REST API, accounts and admin controls) and a full guide for AI apps (MCP) at `/features/ai-apps`. They are linked from the home page, the header and footer, the sitemap and llms.txt.
- The MCP address is now just the bare domain (for example `https://mcp.example.com`) once an MCP domain is active, otherwise `APP_URL/mcp`. A JSON POST to the bare domain is served as MCP, and opening the bare domain in a browser goes to the guide.
- MCP server for AI apps (Claude, ChatGPT, Cursor and others) at `/mcp`, or at its own domain such as `mcp.example.com` (new domain purpose "MCP server" in Admin > Domains). Every API endpoint is a tool, so everything the API can do works from an AI app with the same limits and permissions. Sign in is OAuth 2.1 with PKCE and dynamic client registration; the access token is an API key. Account > Connected AI apps lists each connected app with a Disconnect button that works at once, and the API keys page shows the address to copy. Migration 021 adds the OAuth tables, `api_keys.client_id` and the `mcp` domain purpose.
- API access control for the super admin. Admin > Security > API access: choose who can create keys (everyone, selected accounts only, nobody) and pause every key at any time. Admin > Users > Manage account: allow or block API for one account (blocked keys stop working at once). Paused or blocked requests answer 403 with `error.code` `api_paused` or `api_blocked`; the API page tells the person why. Super admins are never affected. Migration 020 adds `users.api_access`; the site-wide pause and creation modes work before it is run.
- Admin > Users: bulk actions on ticked accounts (suspend, reinstate, sign out everywhere, mark verified; your own account and other super admins are skipped for suspend), and in Manage account an overview (links, active API keys, signed-in sessions) with Revoke all API keys. No migration.
- Admin > Users: Suspend account with a reason that the person sees when they try to sign in, a private admin note per account, and Download CSV of all accounts. Migration 019 adds `users.suspend_reason` and `users.admin_note`; everything else keeps working before it is run.
- Admin > Users: a Manage account panel per person (set a password, email a reset link or get one to pass on, change email, mark verified or resend the confirmation, sign out everywhere), Create an account, and filters (active, suspended, not verified, super admins, Google, never signed in). Changing a password or email signs the person out everywhere; every action is in the audit log. Admin-only, so no API endpoint. No migration.
- Site themes for the super admin (Admin > Settings > Branding): Ledger (default), Ocean, Sand and Graphite. A theme sets the colours, corner radius and heading font of the whole site in light and dark; an accent colour set by hand still wins, and the heading font can be forced. Bio pages keep their own themes. It is an admin setting, so it has no API endpoint. No migration.
- Limits for the new features, set by the administrator site-wide (Admin > Security) or per account (Admin > Users): country routes per link (10), links with country routes (20) and manual destination checks per hour (20). `GET /account/limits` shows your limits and usage; the API keys page lists them too. Migration 018 adds the per-account columns.
- Country routes can be set when a link is created (a field in the create form and `geo_routes` in `POST /links`).
- Country routes: send visitors from a country to their own page (link page, `GET/PUT /links/{id}/geo`). The country comes from a CDN header or, on servers without a CDN, from an ipinfo.io token saved in Admin > Security (stored encrypted; `GEOIP_TOKEN` also works).
- Destination health: links are checked daily, two failures in a row mark a link as not working and email the owner once. Badge in the Links list, filter, Overview "Needs attention", `POST /links/{id}/check`, `health` in the link object.
- Weekly email report every Monday (opt-in) and broken-link alerts, in Account and `GET/PATCH /account/notifications`.
- Migration 017 adds `link_geo_routes` and health and report columns.
- API: `GET /api/v1` returns a map of every endpoint (method, path, summary), no key needed. A test keeps this list, the route files and the docs in step.
- API docs: an "All endpoints" table at the top and a "How it works" section with the shared rules (format, sign-in, lists, times, changes, mistakes). The API keys page has a "Try your key" snippet and shortcuts to the docs.
- Email signup block with a Subscribers page (list, delete, CSV export) and `GET /page/subscribers`, `DELETE /page/subscribers/{id}`.
- Poll block: one vote per visitor, results shown after voting, `GET /page/blocks/{id}/votes`.
- Saved copies of the bio page: save, restore (blocks that still exist keep their click counts) and delete, in the editor and through `/page/snapshots`.
- Migration 016 adds `bio_subscribers`, `poll_votes` and `page_snapshots` (run Admin > Domains > Run database updates).
- Bio pages have a Share button (the phone's share sheet, or copies the address).
- Analytics: top links and buttons, and the busiest hour (UTC). In the API: `top`, `hours_utc`, `busiest_hour_utc` on `GET /stats`.
- Add or remove a tag on all selected links at once (Links table, and `POST /links/bulk/tag`).

### Fixed
- The new Text block no longer shares a style name with the bio line under the name.

### Changed
- Security: nodemailer upgraded to 10.6.3 (vulnerability fix).
- Everywhere that mentions domains (home FAQ, link in bio FAQ, docs, API reference, llms.txt, link form) now says plainly: custom domains are not supported, use the domains we provide.

### Added
- Bio page blocks API: `GET/POST /page/blocks`, `GET/PATCH/DELETE /page/blocks/{id}`, `POST /page/blocks/order`.
- New "Text" block (a short note with an optional heading) and a "Highlight this link" option: highlighted links are larger and carry a star.
- Analytics tiles show the change against the previous period (for example "12% more than the previous 30 days"), and the Links table shows when each link was last clicked.

### Changed
- Security: nodemailer upgraded to 10.6.3 (vulnerability fix).
- Docs rewritten for clarity: sections grouped in the side list and ordered from first steps to details, new Quickstart, link object reference, status code table and a Recipes section with copy-and-run examples (weekend sale, app link, first-100 coupon, tidy expiring links, QR for print, bio page setup, weekly numbers). More examples for tags, filters, templates and the bio page. Every code example has a Copy button.
- Analytics: Clicks/Page views and the time range are segmented controls, hovering (or tabbing to) a day on the chart shows its numbers, a line gives the best day and the daily average, and every breakdown shows each row's share in percent.
- Bio page editor shows a preview of the public page in a phone frame (saved state, updates on every save; stays beside the editor on wide screens).
- A Help button on every dashboard and admin page opens the docs at the section for that page.
- Dashboard and admin now end with a footer (footer text, API docs, Terms, Privacy, Report abuse) that stays at the bottom of the screen; the empty space under the content is gone.
- Dashboard friendliness: the links list turns into cards on phones, Overview has a "Getting started" checklist with a progress bar (claim page, add content, first link, first visit), and pressing / on the Links page jumps to search.
- UI polish (no behaviour change): loading skeleton and a friendly error panel inside the app layout (sidebar stays), busy spinner on form buttons, form results scroll into view, copy button in the links list confirms with a check mark, bulk bar sticks to the top and can be cleared, the empty state offers Clear filters.

### Added
- API: `last_click_at` on links (list and get), `previous` and `change_percent` on stats (compare with the period before), and a `stale` status filter (no click in 30 days) in the API and the Links page.
- SEO: 27 landing pages `/link-in-bio/<who>` plus a hub `/link-in-bio`, two free browser tools (`/tools/qr-code-generator`, `/tools/utm-builder`) and three guides (`/learn`), each with its own title, description, canonical address, breadcrumbs, FAQ and structured data. Home page has structured data (Organization, WebSite, SoftwareApplication, FAQ), a template list, tool links and a FAQ. Bio pages carry ProfilePage data with the person's social profiles. The sitemap, IndexNow and llms.txt list all of these from one place. `link-in-bio`, `tools` and `learn` are reserved names. See docs/SEO.md for the keyword map and the steps outside the code.
- 27 one-click bio page templates for different niches (creator, musician, podcast, photographer, fitness, chef, developer, designer, gamer, business, real estate, wellness, beauty, boutique, traveller, teacher, author, cause, wedding, cafe, startup, finance, athlete, pets, clinic, motorsport, comedy). "Use this look" changes only the style; "Look + starter links" also adds example links switched off. Some use soft gradients. API: `GET /page/templates`, `POST /page/template`, template ids work as `theme`.
- Platform icons: 60 brand logos. Social icons are now their own list of 31 platforms plus email and website, shown as round icon buttons (API: `socials` on `PATCH /page`). Link blocks to a known platform get its logo on the button automatically (`icon` in `GET /page`). No migration needed.
- Link tags (up to 5 per link) in the dashboard, shown as chips that filter the list, and in the API (`tags`, `GET /links?tag=`). New status filters in the dashboard and API: scheduled, expiring within 7 days, click limit, near limit, universal, held for review. Overview has a "Needs attention" panel for links that expire soon, near their click limit or wait for review. Migration 015.
- Read-only API keys (can only GET), `GET /links/{id}/qr` (SVG or PNG, colours, size, logo, scan tracking) and `GET /links/export` (all links as CSV with device URLs, schedule, limits and click totals). Migration 014.
- Usage limits with low defaults (20 API requests per minute per key, 1,000 per day per account, 100 links, 3 keys), editable by a super admin for everyone (Admin > Security) or per account (Admin > Users). API 429 responses name the limit. The API keys page shows your limits. Migration 013.
- Sign-up limited to allowed email domains (Gmail and Outlook by default, super admin adds more) for email and Google sign-up, and when changing email.
- Cloudflare Turnstile on sign-in, sign-up and password reset, set up in Admin > Security (secret stored encrypted).
- Brute-force protection: only failed sign-ins count (5 per email, 20 per connection per 15 minutes, 100 per day); a locked account refuses even the right password.
- Probe filter: SQL injection, script and path-traversal payloads in a URL get a 400. A new test fails when text that is not reviewed is placed inside a SQL string. Page numbers in lists are clamped.
- Duplicate a link (dashboard button and `POST /links/{id}/duplicate`), bulk enable/disable/delete in the API (`POST /links/bulk/action`), and a "Where each device goes" panel on the link page with `GET /links/{id}/routes`.
- IndexNow for the main and bio domains: publishing or editing a bio page notifies Bing, Yandex, Seznam and Naver at once (once per page per 10 minutes). Key file at `/<key>.txt`. New Admin > Search page with the sitemap addresses, key files, a "Submit all pages" button and an on/off switch.
- robots.txt names the major search engines, social preview bots and AI assistants with explicit Allow groups (same disallow list for everyone).
- Sitemap: `lastmod` on the site pages (deploy time) and on bio pages (newest block), up to 40,000 bio pages. `llms.txt` describes the current API features.
- Universal links: one short link with only device URLs and no destination of its own. Visitors on a device with a URL go there; other devices see a chooser page. New dashboard page "Universal links", API (`target_url` is optional when a device URL is given, `universal` in responses), docs section. Migration 012.
- Click limit per link (`max_clicks`): after that many visits the link behaves as expired and can redirect to `expired_url`. Counted atomically, so the last click is never shared. Dashboard field on new and existing links, API field, `click_count` in responses, docs section. Migration 011.
- Scheduling: `starts_in` / `expires_in` (30m, 12h, 7d, 2w) in the API, explicit defaults (no start = live now, no expiry = never), start/expiry order checked on update too, and a `status` field on every link in API responses. New docs sections "Scheduling" and "Device destinations" with examples.
- Device destinations now cover Windows, macOS and Linux as well as iPhone/iPad and Android (`windows_url`, `mac_url`, `linux_url`). Migration 010.
- Smart destinations per link: iPhone/iPad and Android visitors can go to their own URL (for example an app store page), and an expired link can redirect to a fallback URL instead of the expired notice. Dashboard: "Different destinations" on new and existing links. API: `ios_url`, `android_url`, `expired_url`. Migration 009.
- API: `POST /api/v1/links/bulk` creates up to 50 links per request with a result per item.
- Admin > Domains opens with a table "What each address does right now" (main, default, bio pages, API) that shows whether the bio and API domains are active or still waiting for Check & activate. Saving a domain before the database updates are applied now shows a clear message instead of an error page.
- `llms.txt` on every domain (a plain-text map for language models: product and docs on the main domain, public pages on the bio domain). `robots.txt` is now per domain: link and API domains disallow everything, the bio domain allows bio pages only. `sitemap.xml` lists site pages on the main domain and bio pages on the bio host, with change frequency and priority.
- Bio domain: a domain type "Bio pages only" (for example bio.example.com). Bio pages, their redirects and vCards are served only there, short links only on link domains. Bio page URLs (dashboard, admin, QR, vCard, sitemap, canonical tags) follow it. Migration 008.
- Campaign tags (UTM): a collapsible section on the new-link form and `utm_*` fields in the API are added to the destination URL.
- Admin > Domains lists short name ideas (go, to, s, u, bio, me, qr, hi) for link domains.
- Links can live on any active site domain. Dashboard: a Domain dropdown on new and existing links, with the default domain preselected. API: `domain_id` / `domain` on create and update, `GET /api/v1/domains`, and `domain` / `domain_id` in every link response. A link answers only on its own domain; bio pages stay on the default domain. Migration 007.
- Abuse limits: 500 links per account per day (50 unverified), 5 new API keys per hour, wrong-key throttle per IP, email confirmation required for keys when verification is on.

- Admin > Domains shows how many links sit on each domain. Deleting a domain moves its links back to following the default. The links table shows each link's full address.

### Fixed (links in the app)
- "View page", the header page link and the bio/link/report links in Admin now open the public address on the right domain (the default domain, or the link's own domain) instead of a relative path on the main domain, which returned 404.

### Changed (accounts)
- Registration asks only for email and password. The bio page is created later from Dashboard > Bio page, where the person picks a name. Google sign-up works the same way. `users.username` may be empty.
- API keys page shows the API domain (for example api.example.com) as the request address.

### Fixed
- Creating a link failed with "The page could not be loaded": the INSERT listed 20 columns but only 19 values (added with the Windows/Mac/Linux destinations). Fixed, and a test now checks every INSERT for matching column and value counts.
- Bio addresses shown in the dashboard (overview, Bio page, QR codes), on bio pages, on the sign-up and install screens and on the password screen of a link now use the bio domain, or the link's own domain, instead of the default domain.
- Choosing "Bio pages only" silently turned into a link domain when migration 008 was not applied (the database stored an empty type). The Domains page now has a permanent Database panel that lists waiting updates with a Run database updates button, saving a type the database does not know is refused with a clear message, and migration 008 repairs rows saved empty.
- Sign-in links (verify, reset, dashboard e-mail buttons) and the Google OAuth redirect now always use the main domain, so making a link domain the default no longer breaks Google sign-in. Sitemap, robots and metadata base follow the main domain, and each host lists its own sitemap.
- API: `starts_at` and `expires_at` are now truly optional on create (missing, `null` or empty all mean no date), matching the docs.

### Docs
- `/docs` now has a field table (required vs optional), more curl examples and samples in JavaScript, Python, PHP, Go and Ruby.

### Changed
- Security: nodemailer upgraded to 10.6.3 (vulnerability fix).
- UI polish (presentation only, no behaviour change): one consistent look for collapsible sections, clearer focus and disabled fields, readable inline code and a calmer side navigation in the docs (tappable section chips on phones), cleaner stat dividers on small screens, a marked empty state, a short open animation for dialogs, and a print stylesheet.
- **Breaking:** user-owned custom domains are gone. Domains are now managed by the Super Admin in Admin > Domains. Run `npm run migrate`: migration 004 is additive and copies old user domains in as *pending* admin domains, 005 drops the old `domains` table. Remove `APP_SERVER_IP` and `APP_CNAME_TARGET` from your environment if you set them.
- Links and bio pages are served only on the default domain. Every other host returns 404 for them. App pages (home, login, dashboard, admin) run on the main domain (`APP_URL` host); other domains redirect them there. The REST API (`/api/v1`) is accepted only on an API domain once one is active. Unknown hosts return 404.
- Every public URL is built from the current default domain at render time. Nothing about a domain is stored on links or pages.
- `X-Forwarded-Host` and `X-Forwarded-Proto` are trusted only when `TRUST_PROXY=true`.
- Slugs and usernames: lowercase ASCII, 3 to 32 characters. Existing names are not changed, but renames and new names follow the new rules.

### Added
- Domain purpose: a link domain and an API domain (for example `link.` and `api.` subdomains). Migration 006.
- Names that match our own subdomains (`link`, `api`, ...) are reserved automatically.
- Admin > Domains: add, edit, disable, delete, Check & activate (HTTPS check of `/api/health`, exact failure reason, explicit override), change default with confirmation and audit entry. The `APP_URL` host is seeded as the default.
- `GET /api/health`.
- Reserved route and static names, editable reserved, brand and sensitive-word lists, look-alike detection, review queue (Admin > Names and safety).
- Destination safety: raw IPs, private ranges, credentials, shortener chaining and self-loops rejected; optional Google Safe Browsing; six-hourly re-check.
- Public report page and `POST /api/report`, one-click admin actions, warning page for reported or disabled links, rate limits on name creation.
- Performance: short-TTL cache for slug lookups, batched asynchronous click logging flushed on shutdown, new indexes, lazy-loaded mail library.

### Removed
- User domain UI, API routes, DNS and TXT verification.

## [1.0.0] - 2026-11-14

First release.

### Added
- Web installer at `/install` that checks the database, runs migrations, creates the Super Admin and locks itself
- Accounts: register, login, logout, password reset, optional email verification, optional Google sign-in
- Link-in-bio pages with themes, social icons, unlimited links and drag-and-drop ordering
- URL shortener with custom slugs, expiry, start dates, password protection and enable/disable
- QR codes in PNG and SVG with colour and logo options
- Analytics: clicks, uniques, country, device, browser, referrer, UTM campaigns, hashed IPs, bot filtering
- REST API with keys, rate limits and docs at `/docs`
- Admin panel: dashboard, users, moderation with bulk actions, blocklist, reports, settings, audit log
- Email: SMTP per mailbox type, database queue with retry, daily limits, logs, test button
- White-label branding from environment and admin settings
- Phase 2 (switchable with `FEATURE_PHASE2`): custom domains, vCard, contact form blocks, product and service blocks, embeds, scheduled links, link groups, team workspaces, CSV import and export, conversion goals
- English and Spanish translations
