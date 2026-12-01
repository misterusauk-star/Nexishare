/** Feature pages (/features and /features/<slug>). One list feeds the pages, the home page, the sitemap and llms.txt. DB-free. */
export interface FeatureSection { h: string; p: string[]; list?: string[] }
export interface Feature {
  slug: string;
  name: string;
  /** One line for lists. */
  summary: string;
  title: string;
  description: string;
  /** Direct answer shown first. */
  answer: string;
  group: "Links and pages" | "Know your audience" | "Build on it" | "Run the site";
  sections: FeatureSection[];
  faq: { q: string; a: string }[];
  updated: string;
  /** Where to start in the app, shown as a button. */
  start?: { label: string; href: string };
}

export const FEATURE_GROUPS: Feature["group"][] = ["Links and pages", "Know your audience", "Build on it", "Run the site"];

export const FEATURES: Feature[] = [
  {
    slug: "short-links", name: "Short links", group: "Links and pages",
    summary: "Your own short name, expiry, password, click limit, tags and bulk tools.",
    title: "Short links with expiry, passwords and click limits",
    description: "Make short links with a name you choose, set when they start and stop, protect them with a password, cap the clicks and manage hundreds at once.",
    answer: "Every link gets a short address you choose, and you decide when it works, who can open it and how many times.",
    updated: "2026-11-29", start: { label: "Open your links", href: "/dashboard/links" },
    sections: [
      { h: "Names and destinations", p: ["Pick your own short name (3 to 32 letters, numbers, hyphens and underscores) or let the site make one. Short links and bio addresses share one namespace, so a name is never used twice. Names that look like phishing or that are reserved are refused with one plain message."], list: ["Put a link on any of the domains this site offers.", "Add campaign tags (utm_source, utm_medium, utm_campaign, utm_term, utm_content) and they are added to the destination for you.", "Duplicate a link with a new short name in one click."] },
      { h: "Rules you can set", p: ["Each link can follow its own rules, and you can switch it off without deleting it."], list: ["Start and expiry: a date, or relative (starts in 1 day, expires in 7 days). After expiry visitors can be sent to a page you choose.", "Password protection, removable at any time.", "Click limit: after N visits the link counts as expired.", "Universal links: no destination of their own, only device URLs; other devices see a chooser page.", "Pause or resume without losing the stats."] },
      { h: "Organise and clean up", p: ["Search, filter by status or tag, and change many links at once."], list: ["Tags on each link, up to 5, with filters.", "Bulk create up to 50 links; bulk enable, disable or delete up to 200; bulk add or remove a tag on up to 200.", "Export all links as CSV."] },
    ],
    faq: [
      { q: "Can I change where a short link points later?", a: "Yes. Change the destination any time. The short address and its stats stay the same." },
      { q: "What happens when a link expires?", a: "Visitors see an expired notice, or go to the page you set for that link. The link and its stats are kept." },
      { q: "Can I use my own domain?", a: "No. Custom domains are not supported. You use the domains provided here and can place each link on any of them." },
    ],
  },
  {
    slug: "link-in-bio", name: "Link in bio page", group: "Links and pages",
    summary: "One page for everything you share: links, text, polls, signups, 27 templates.",
    title: "Link in bio page builder with 27 templates",
    description: "Build one page for all your links with blocks, social icons, themes and 27 templates, then publish it at your own address.",
    answer: "A link in bio page puts every link you share behind one address, with a look you pick in one click.",
    updated: "2026-11-29", start: { label: "Build your page", href: "/dashboard/page" },
    sections: [
      { h: "Blocks", p: ["Build the page from blocks and drag them into order."], list: ["Link, header and text blocks.", "Featured links that show larger with a star.", "Email signup and poll blocks (see Audience tools).", "Product, contact form, embed and vCard blocks when the administrator enables them.", "Schedule a block to appear or disappear on a date."] },
      { h: "Look", p: ["Start from one of 27 templates made for creators, musicians, cafes, coaches, shops and more. One click applies colours, shape, style and font; you can still change anything."], list: ["Links to Instagram, YouTube, Spotify, WhatsApp and about 40 more platforms show their own logo.", "Round social icon buttons under your links.", "A live preview next to the editor, with tabs for content, look and settings.", "A Share button for your page address."] },
      { h: "Safe to experiment", p: ["Save a copy of the whole page at any moment and restore it later. The newest 10 copies are kept, click counts stay, and a restore never breaks a block that is valid today."] },
    ],
    faq: [
      { q: "How many templates are there?", a: "27, each with starter links you can switch on. Applying one never deletes your blocks." },
      { q: "Can I unpublish my page?", a: "Yes. A switch in the editor makes the page private again at once." },
    ],
  },
  {
    slug: "qr-codes", name: "QR codes", group: "Links and pages",
    summary: "PNG or SVG for any link or page, plus a free generator that runs in your browser.",
    title: "QR codes for links and bio pages",
    description: "Download a QR code as PNG or SVG for any short link or bio page, or use the free generator that runs in your browser.",
    answer: "Every link and bio page can be printed as a QR code, and the code keeps working when you change the destination.",
    updated: "2026-11-29", start: { label: "Make a QR code", href: "/dashboard/qr" },
    sections: [
      { h: "What you get", p: ["QR codes point at your short link, not at the final page, so a printed code never goes stale."], list: ["PNG for screens and SVG for print.", "Available from the dashboard and from the API (GET /links/{id}/qr).", "A free QR generator and UTM builder in your browser, no account needed."] },
    ],
    faq: [{ q: "Can I change a printed QR code's destination?", a: "Yes, as long as it points at a short link. Edit the link's destination and the same printed code goes to the new page." }],
  },
  {
    slug: "analytics", name: "Analytics", group: "Know your audience",
    summary: "Clicks, unique visitors, country, device, browser, referrer, busiest hour, period comparison.",
    title: "Link analytics that respect visitors",
    description: "See clicks, unique visitors, countries, devices, browsers, referrers, top links and the busiest hour, without storing visitor IP addresses.",
    answer: "You see what people open and where they come from, and visitors are counted without being traced.",
    updated: "2026-11-29", start: { label: "Open analytics", href: "/dashboard/analytics" },
    sections: [
      { h: "What is counted", p: ["Every link, bio page and block has its own numbers."], list: ["Clicks and unique visitors over 7, 30 or 90 days, with a comparison to the period before.", "Country, device, browser and referrer breakdowns.", "Top links and the busiest hour of the day.", "The time of the last click on each link."] },
      { h: "Privacy", p: ["Visitor IP addresses are hashed with a daily salt and never stored, so a visitor can be counted once a day but not followed over time."] },
      { h: "Same numbers by API", p: ["GET /stats and GET /links/{id}/stats return the same data as JSON."] },
    ],
    faq: [{ q: "Do you store IP addresses?", a: "No. A hash that changes every day is kept so unique visitors can be counted, and the address itself is never stored." }],
  },
  {
    slug: "country-routing", name: "Country routing", group: "Links and pages",
    summary: "Send visitors from different countries to different pages.",
    title: "Country routing for short links",
    description: "Send visitors from different countries to different destinations with one short link, with a fallback for everyone else.",
    answer: "One short link can go to a different page depending on the visitor's country.",
    updated: "2026-11-29", start: { label: "Open your links", href: "/dashboard/links" },
    sections: [
      { h: "How it works", p: ["Add country routes to a link, for example US to your US shop and DE to your German page. Everyone else goes to the normal destination. A link uses either country routes or device destinations, never both."], list: ["Add routes when you create a link or later on the link's page.", "Limits apply per account (countries per link, links with routes); the numbers are on your API page and in GET /account/limits.", "Available in the API: GET and PUT /links/{id}/geo."] },
      { h: "Country detection", p: ["The country comes from the network's header when there is one, otherwise from a lookup the administrator configures. If it cannot be told, the visitor gets the normal destination."] },
    ],
    faq: [{ q: "What if the country is unknown?", a: "The visitor goes to the link's normal destination, so nobody sees an error." }],
  },
  {
    slug: "link-health", name: "Broken link alerts", group: "Know your audience",
    summary: "Destinations are checked daily; you get one email when one breaks.",
    title: "Broken link checks and alerts",
    description: "Every active link is checked about once a day. When a destination stops working you get one email, and you can check any link on demand.",
    answer: "You hear about a broken destination before your audience does.",
    updated: "2026-11-29", start: { label: "See your links", href: "/dashboard/links" },
    sections: [
      { h: "How it works", p: ["A destination that answers with 404, 410 or a server error, or no longer exists, is marked broken after two failed checks in a row, and the owner gets one email. Sites that only refuse automated visits count as working. Private and internal addresses are never visited."], list: ["Filter your links by status broken.", "Check one link right now from its page or with POST /links/{id}/check (20 per hour by default).", "Changing the destination resets the record.", "Alerts are on by default and can be turned off in Account."] },
    ],
    faq: [{ q: "Will I get an email every day?", a: "No. You get one email when a link becomes broken, not a reminder every day." }],
  },
  {
    slug: "weekly-report", name: "Weekly report", group: "Know your audience",
    summary: "A Monday email with clicks, top links, busiest hour and new signups.",
    title: "Weekly performance email",
    description: "A summary every Monday: clicks and visitors against the week before, top links, busiest hour, new signups and links that stopped working.",
    answer: "A short email every Monday tells you how last week went, and a quiet week sends nothing.",
    updated: "2026-11-29", start: { label: "Turn it on", href: "/dashboard/account" },
    sections: [{ h: "What is in it", p: ["Clicks and unique visitors against the week before, bio page views, your three most clicked links, the busiest hour, new email signups and links that stopped working."], list: ["Off until you turn it on in Account.", "A button sends you this week's report right now so you can see it first.", "Switch it on or off by API: PATCH /account/notifications."] }],
    faq: [{ q: "What time does it arrive?", a: "On Monday (UTC). A week with no activity sends nothing." }],
  },
  {
    slug: "audience-tools", name: "Signups and polls", group: "Know your audience",
    summary: "Collect emails and votes right on your bio page.",
    title: "Email signups and polls on your bio page",
    description: "Add an email signup block or a poll to your bio page, see the results, and download every address as CSV.",
    answer: "Your bio page can collect email addresses and votes, and you keep the data.",
    updated: "2026-11-29", start: { label: "Open your page", href: "/dashboard/page" },
    sections: [
      { h: "Email signup block", p: ["Visitors leave an address on your page. See them under Subscribers, remove any, or export all as CSV."] },
      { h: "Poll block", p: ["Ask a question with options. One vote per visitor, results shown as counts and percentages (GET /page/blocks/{id}/votes)."] },
      { h: "Same data by API", p: ["GET /page/subscribers returns JSON or CSV. DELETE /page/subscribers/{id} removes one address."] },
    ],
    faq: [{ q: "Who can see the addresses?", a: "Only you. They are listed in your dashboard and your API, nowhere else." }],
  },
  {
    slug: "api", name: "REST API", group: "Build on it",
    summary: "Every feature by API: keys, read-only keys, limits, one map of all endpoints.",
    title: "REST API for links, stats and bio pages",
    description: "A JSON API for links, stats, bio pages, blocks, signups and account settings, with read-only keys, clear limits and one list of every endpoint.",
    answer: "Anything you can do in the dashboard you can do from your own code with an API key.",
    updated: "2026-11-29", start: { label: "Create an API key", href: "/dashboard/api" },
    sections: [
      { h: "What it covers", p: ["Links, bulk tools, stats, QR codes, CSV export, the bio page and its blocks, signups, polls, saved copies, templates, domains, limits and notification settings."], list: ["Keys start with ob_ and are shown once; only a hash is stored.", "Read-only keys can only use GET.", "GET /api/v1 lists every endpoint, with no key needed.", "Examples in JavaScript, Python, PHP, Go and Ruby with Copy buttons in the docs."] },
      { h: "Fair limits", p: ["Limits are visible on your API page and at GET /account/limits: requests per minute and per day, links, active keys, country routes and checks. The administrator can raise them for everyone or for one account, and can pause the API or block one account at any time."] },
    ],
    faq: [{ q: "Where is the reference?", a: "On the API reference page, with every endpoint, field and error." }],
  },
  {
    slug: "ai-apps", name: "AI apps (MCP)", group: "Build on it",
    summary: "Connect Claude, ChatGPT, Cursor and more. Ask in plain words; disconnect any time.",
    title: "Connect AI apps with MCP",
    description: "Use Claude, ChatGPT, Cursor and other MCP apps to create links, read stats and edit your bio page in plain words. Sign in with OAuth and disconnect any time.",
    answer: "Add one address to an AI app, sign in, and it can manage your links, stats and bio page for you.",
    updated: "2026-11-29", start: { label: "Connected AI apps", href: "/dashboard/account#ai-apps" },
    sections: [],
    faq: [
      { q: "Is it safe to connect an AI app?", a: "The app never sees your password. It gets a token that works like an API key: it follows your limits, can be read-only, and stops the moment you press Disconnect." },
      { q: "Can it delete my links?", a: "Only if you did not choose Read-only. The tools tell the app to ask you before deleting or restoring anything." },
      { q: "Which apps work?", a: "Any app that supports remote MCP servers over HTTP, including Claude, ChatGPT and Cursor. Apps that cannot sign in can use an API key as a Bearer token." },
    ],
  },
  {
    slug: "assistant", name: "AI assistant", group: "Build on it",
    summary: "Chat inside your dashboard. It creates links and edits your bio page. Used by credits.",
    title: "AI assistant in your dashboard",
    description: "Ask in plain words and the assistant creates short links, edits your bio page and reads your stats. The site owner adds the AI agent and gives credits.",
    answer: "Open Assistant in the dashboard, write what you want done, and it does it with the same tools as the API. Each message uses credits.",
    updated: "2026-12-01", start: { label: "Open the assistant", href: "/dashboard/assistant" },
    sections: [
      { h: "What it does", p: ["Write a request such as \"make a short link for my shop and call it summer\" or \"which links are not working?\". The assistant looks things up and makes the change for you, using the same tools as the API, with your permissions."], list: ["Create and edit links, tags and country routes.", "Change your bio page and its blocks.", "Read your stats and broken-link report.", "It never deletes. Deleting stays a button in the dashboard."] },
      { h: "Credits", p: ["Each message uses credits. The number is set by the site owner for each agent, and your balance is on the Assistant page. A message that fails because of the AI provider is refunded."] },
    ],
    faq: [
      { q: "What does it cost?", a: "Each message uses the number of credits the site owner set for the agent. If the AI provider fails, the credits come back." },
      { q: "Can it delete my links?", a: "No. It tells you to delete in the dashboard, so text it reads can never talk it into deleting." },
      { q: "Whose AI is it?", a: "The site owner adds an agent with their own provider key (Anthropic or an OpenAI-compatible service). Your chats are not saved after you leave the page." },
    ],
  },
  {
    slug: "accounts-and-admin", name: "Accounts and admin controls", group: "Run the site",
    summary: "One account per email, sign in with Google or a password, themes, limits, user tools.",
    title: "Accounts, sign-in and admin controls",
    description: "One account per email with Google or password sign-in, site themes, per-account limits, API access control and user management tools for the administrator.",
    answer: "People sign in with a password or Google on one account per email, and the administrator has the tools to run the site safely.",
    updated: "2026-11-29", start: { label: "Open your account", href: "/dashboard/account" },
    sections: [
      { h: "For everyone", p: ["One email is one account, whether you sign in with a password or Google. Connect or disconnect Google in Account. Changing your email asks for your password and disconnects Google. See every AI app you connected and disconnect it at any time."] },
      { h: "For the administrator", p: ["Everything lives under Admin."], list: ["Site themes: Ledger, Ocean, Sand and Graphite, in light and dark.", "Usage limits for the whole site and per account.", "API access: choose who can create keys, pause every key, or block one account.", "Users: set a password, send or copy a reset link, change an email, verify, sign out everywhere, suspend with a reason, add a private note, act on many accounts at once, create accounts, filter and download CSV.", "Domains (links, bio pages, API and MCP), blocklists, abuse reports, an audit log, a bot check and email policy."] },
    ],
    faq: [{ q: "Can two accounts share an email?", a: "No. One email is one account. To use an email that already has an account, sign in to that account or delete it first." }],
  },
];

export const featureBySlug = (slug: string) => FEATURES.find((f) => f.slug === slug);
