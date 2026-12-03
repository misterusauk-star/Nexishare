import { z } from "zod";
import crypto from "node:crypto";
import { exec, query, queryOne } from "../db";
import { hashPassword } from "../auth";
import { fieldErrors } from "../validation";
import { assessDestination } from "./safety";
import { validateNewSlug, slugInUse, slugRateOk, SLUG_RATE_MESSAGE } from "../slug-service";
import { invalidateSlug } from "../slug-cache";
import { fromHeaders } from "../request";
import { getBrand } from "../brand";
import { getDomainState } from "../domains";
import { applyUtm } from "../url-check";
import { rateLimit } from "../ratelimit";
import { resolveSchedule } from "../duration";
import { clicksExhausted, MAX_CLICK_LIMIT } from "../click-limit";
import { firstDeviceUrl } from "../smart-link";
import { countLinks, limitsFor } from "../user-limits";
import { storeGeoRoutes, validateGeoRoutes } from "./linkops";
import { DEVICE_GEO_CONFLICT, GEO_DEVICE_CONFLICT } from "../geo-routes.ts";
import { addTag, cleanTagFilter, parseTags, removeTag, tagsFromColumn, tagsToColumn } from "../tags";

export type Result<T> = { ok: true; data: T } | { ok: false; errors: Record<string, string> };

export interface LinkRow {
  id: number;
  user_id: number;
  team_id: number | null;
  group_id: number | null;
  slug: string;
  title: string | null;
  target_url: string;
  password_hash: string | null;
  domain_id?: number | null;
  ios_url?: string | null;
  android_url?: string | null;
  expired_url?: string | null;
  windows_url?: string | null;
  mac_url?: string | null;
  linux_url?: string | null;
  max_clicks?: number | null;
  click_count?: number;
  universal?: number;
  tags?: string | null;
  has_geo?: number;
  health_status?: "ok" | "broken" | null;
  health_code?: number | null;
  health_checked_at?: Date | null;
  expires_at: Date | null;
  starts_at: Date | null;
  enabled: number;
  moderated: number;
  review_status?: "none" | "pending" | "approved" | "rejected";
  review_reason?: string | null;
  safety_status?: "ok" | "flagged";
  created_at: Date;
}

// Truly optional: key may be missing, null or "" (all mean "no date").
const optionalDate = z
  .string()
  .nullish()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "Enter a valid date." });
      return z.NEVER;
    }
    return d;
  });

export const linkInput = z.object({
  target_url: z.string().trim().min(1, "Enter the destination URL."),
  slug: z.string().trim().optional().transform((s) => (s ? s : undefined)),
  title: z.string().trim().max(160).optional().transform((s) => s || null),
  password: z.string().max(100).optional().transform((s) => s || undefined),
  expires_at: optionalDate,
  starts_at: optionalDate,
  // Relative scheduling: starts_in counts from now, expires_in from the start (or now). Examples: 30m, 12h, 7d, 2w.
  starts_in: z.string().trim().max(20).nullish(),
  expires_in: z.string().trim().max(20).nullish(),
  // Optional click limit: the link behaves as expired after this many visits. Missing or null = unlimited.
  max_clicks: z.coerce.number("Enter a whole number of 1 or more.").int("Enter a whole number of 1 or more.").min(1, "Enter a whole number of 1 or more.").max(MAX_CLICK_LIMIT, "That number is too large.").nullish(),
  // Up to 5 short labels to group links: "sale, summer-2026" or ["sale", "summer-2026"].
  tags: z.union([z.string().max(200), z.array(z.string().max(40)).max(10)]).nullish(),
  enabled: z.boolean().optional(),
  group_id: z.coerce.number().int().positive().nullish(),
  team_id: z.coerce.number().int().positive().nullish(),
  // Where the short link lives: an active site domain by id or by host name. Missing or null = follow the default domain.
  domain_id: z.coerce.number().int().positive().nullish(),
  domain: z.string().trim().toLowerCase().max(190).nullish(),
  // Campaign tags, added to the destination URL as utm_* parameters.
  // Optional extra destinations: platform-specific URLs and a fallback shown after the link expires.
  ios_url: z.string().trim().max(2048).nullish(),
  android_url: z.string().trim().max(2048).nullish(),
  expired_url: z.string().trim().max(2048).nullish(),
  windows_url: z.string().trim().max(2048).nullish(),
  mac_url: z.string().trim().max(2048).nullish(),
  linux_url: z.string().trim().max(2048).nullish(),
  utm_source: z.string().trim().max(100).nullish(),
  utm_medium: z.string().trim().max(100).nullish(),
  utm_campaign: z.string().trim().max(100).nullish(),
  utm_term: z.string().trim().max(100).nullish(),
  utm_content: z.string().trim().max(100).nullish(),
});
export type LinkInput = z.infer<typeof linkInput>;

export const slugTaken = slugInUse;

/** Turns domain_id / domain from a request into a domain id (null = default). Only active site domains qualify. */
async function resolveDomain(v: { domain_id?: number | null; domain?: string | null }): Promise<{ ok: true; id: number | null } | { ok: false; error: string }> {
  const st = await getDomainState();
  if (v.domain) {
    const h = v.domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    const d = st.linkDomains.find((x) => x.host.toLowerCase() === h);
    return d ? { ok: true, id: d.id } : { ok: false, error: "That domain is not available for links. See GET /domains." };
  }
  if (v.domain_id) {
    const d = st.linkDomains.find((x) => x.id === v.domain_id);
    return d ? { ok: true, id: d.id } : { ok: false, error: "That domain is not available for links. See GET /domains." };
  }
  return { ok: true, id: null };
}

/** True when any device destination (iOS, Android, Windows, Mac, Linux) is set. */
function deviceUrlsOf(u: Record<string, unknown>): boolean {
  return !!(u.ios_url || u.android_url || u.windows_url || u.mac_url || u.linux_url);
}

const EXTRA_URLS = ["ios_url", "android_url", "windows_url", "mac_url", "linux_url", "expired_url"] as const;

/** Checks the optional extra destinations with the same rules as the main one. Empty means "none". */
async function checkExtras(v: Partial<Record<(typeof EXTRA_URLS)[number], string | null | undefined>>, ownHost: string): Promise<{ ok: true; urls: Record<string, string | null> } | { ok: false; errors: Record<string, string> }> {
  const urls: Record<string, string | null> = {};
  for (const k of EXTRA_URLS) {
    const raw = v[k];
    if (raw === undefined) continue;
    if (!raw) { urls[k] = null; continue; }
    const r = await assessDestination(raw, ownHost);
    if (!r.ok) return { ok: false, errors: { [k]: r.error } };
    urls[k] = r.url;
  }
  return { ok: true, urls };
}

/** Links one account may create per day (any route: dashboard, API, import). Unverified accounts get a smaller cap. */
const DAILY_LINKS = 500;
const DAILY_LINKS_UNVERIFIED = 50;

function randomSlug(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const b = crypto.randomBytes(6);
  return Array.from(b, (x) => alphabet[x % alphabet.length]).join("");
}

async function requestIp(): Promise<string> {
  try {
    const { headers } = await import("next/headers");
    return fromHeaders(await headers()).ip;
  } catch {
    return "0.0.0.0"; // outside a request (scripts, tests)
  }
}
const isAdminUser = async (id: number) => (await queryOne<{ role: string }>("SELECT role FROM users WHERE id = ?", [id]))?.role === "super_admin";

// On create the destination may be left out when at least one device URL is given (a "universal" link).
const createInput = linkInput.extend({ target_url: z.string().trim().optional() });

export async function createLink(userId: number, ownHost: string, raw: unknown): Promise<Result<LinkRow>> {
  const p = createInput.safeParse(raw);
  if (!p.success) return { ok: false, errors: fieldErrors(p.error) };
  const v = p.data;
  // Total links per account: low by default, raised by an administrator globally or per user. Super admins are not limited.
  const cap = await limitsFor(userId);
  if (!cap.unlimited) {
    const max = cap.values.max_links;
    if ((await countLinks(userId)) >= max) {
      return { ok: false, errors: { form: `You have reached your limit of ${max.toLocaleString("en-US")} links. Delete links you no longer use, or ask the administrator to raise it.` } };
    }
  }
  const verified = await queryOne<{ ok: number }>("SELECT (email_verified_at IS NOT NULL) AS ok FROM users WHERE id = ?", [userId]);
  if (!(await rateLimit(`link:day:${userId}`, verified?.ok ? DAILY_LINKS : DAILY_LINKS_UNVERIFIED, 86400))) {
    return { ok: false, errors: { form: "Daily limit for new links reached. Try again tomorrow." } };
  }
  const dom = await resolveDomain(v);
  if (!dom.ok) return { ok: false, errors: { domain_id: dom.error } };
  const extras = await checkExtras(v, ownHost);
  if (!extras.ok) return { ok: false, errors: extras.errors };
  // Country routes are checked before anything is created, so a bad route does not leave a half-made link behind.
  const wantsGeo = raw && typeof raw === "object" && "geo_routes" in raw && !(Array.isArray((raw as { geo_routes: unknown }).geo_routes) && (raw as { geo_routes: unknown[] }).geo_routes.length === 0) && (raw as { geo_routes: unknown }).geo_routes !== "";
  let geoClean: { country: string; url: string }[] = [];
  if (wantsGeo) {
    try {
      const g = await validateGeoRoutes(userId, ownHost, (raw as { geo_routes: unknown }).geo_routes);
      if (!g.ok) return { ok: false, errors: { geo_routes: g.errors.routes } };
      geoClean = g.data;
    } catch { return { ok: false, errors: { geo_routes: "Country routes need a database update. The administrator can press Run database updates in Admin > Domains." } }; }
  }
  if (geoClean.length && deviceUrlsOf(extras.urls)) return { ok: false, errors: { geo_routes: GEO_DEVICE_CONFLICT } };
  // Universal link: no destination of its own, only device URLs. The first device URL is stored as the base destination.
  const deviceUrl = firstDeviceUrl(extras.urls as never);
  const universal = !v.target_url && !!deviceUrl;
  if (!v.target_url && !deviceUrl) return { ok: false, errors: { target_url: "Enter the destination URL, or at least one device URL." } };
  const u = universal ? ({ ok: true, url: deviceUrl as string } as const) : await assessDestination(applyUtm(v.target_url as string, v), ownHost);
  if (!u.ok) return { ok: false, errors: { target_url: u.error } };
  const appName = (await getBrand()).name;
  let slug = v.slug;
  let review: string | null = null;
  if (slug) {
    // Only chosen names count against the rate limit; random ones cannot be used to squat a look-alike.
    if (!(await slugRateOk(userId, await requestIp()))) return { ok: false, errors: { slug: SLUG_RATE_MESSAGE } };
    const s = await validateNewSlug(slug, { appName });
    if (!s.ok) return { ok: false, errors: { slug: s.error } };
    slug = s.slug; review = s.review;
  } else {
    for (let i = 0; i < 8 && !slug; i++) {
      const c = randomSlug();
      const s = await validateNewSlug(c, { appName });
      if (s.ok && !s.review) slug = s.slug;
    }
    if (!slug) return { ok: false, errors: { slug: "Could not generate a free short name. Try again." } };
  }
  const sched = resolveSchedule(v);
  if (!sched.ok) return { ok: false, errors: { [sched.field]: sched.error } };
  const tg = parseTags(v.tags);
  if (!tg.ok) return { ok: false, errors: { tags: tg.error } };
  const pw = v.password ? await hashPassword(v.password) : null;
  // Suspicious names wait in the admin review queue and stay inactive until approved. Admins skip the queue.
  const queued = review !== null && !(await isAdminUser(userId));
  const res = await exec(
    "INSERT INTO links (user_id, team_id, group_id, domain_id, slug, title, target_url, ios_url, android_url, windows_url, mac_url, linux_url, expired_url, max_clicks, universal, password_hash, expires_at, starts_at, enabled, review_status, review_reason, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())",
    [userId, v.team_id ?? null, v.group_id ?? null, dom.id, slug, v.title, u.url, extras.urls.ios_url ?? null, extras.urls.android_url ?? null, extras.urls.windows_url ?? null, extras.urls.mac_url ?? null, extras.urls.linux_url ?? null, extras.urls.expired_url ?? null, v.max_clicks ?? null, universal ? 1 : 0, pw, sched.expires_at, sched.starts_at, v.enabled === false ? 0 : 1, queued ? "pending" : "none", queued ? review : null],
  );
  if (tg.tags.length) {
    try {
      await exec("UPDATE links SET tags = ? WHERE id = ?", [tagsToColumn(tg.tags), res.insertId]);
    } catch {
      await exec("DELETE FROM links WHERE id = ?", [res.insertId]); // no half-created link
      return { ok: false, errors: { tags: "Tags need a database update. The administrator can press Run database updates in Admin > Domains." } };
    }
  }
  invalidateSlug(slug);
  if (geoClean.length) await storeGeoRoutes(res.insertId, geoClean).catch(() => undefined);
  const row = await queryOne<LinkRow>("SELECT * FROM links WHERE id = ?", [res.insertId]);
  return { ok: true, data: row! };
}

export async function updateLink(userId: number, id: number, ownHost: string, raw: unknown, isAdmin = false): Promise<Result<LinkRow>> {
  const cur = await getLinkForUser(userId, id, isAdmin);
  if (!cur) return { ok: false, errors: { form: "Link not found." } };
  const p = linkInput.partial().safeParse(raw);
  if (!p.success) return { ok: false, errors: fieldErrors(p.error) };
  const v = p.data;
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (v.target_url !== undefined) {
    const u = await assessDestination(applyUtm(v.target_url, v), ownHost);
    if (!u.ok) return { ok: false, errors: { target_url: u.error } };
    sets.push("target_url = ?"); vals.push(u.url); sets.push("checked_at = UTC_TIMESTAMP()");
    if (cur.universal) sets.push("universal = 0"); // a destination was given: it is a normal link with device overrides now
  }
  if (v.slug !== undefined) {
    const wanted = String(v.slug).normalize("NFKC").trim().toLowerCase();
    if (wanted !== cur.slug) {
      if (!(await slugRateOk(userId, await requestIp()))) return { ok: false, errors: { slug: SLUG_RATE_MESSAGE } };
      const s = await validateNewSlug(wanted, { appName: (await getBrand()).name, exceptLinkId: id });
      if (!s.ok) return { ok: false, errors: { slug: s.error } };
      sets.push("slug = ?"); vals.push(s.slug);
      if (s.review && !isAdmin) { sets.push("review_status = 'pending'", "review_reason = ?"); vals.push(s.review); }
    }
  }
  if (raw && typeof raw === "object" && EXTRA_URLS.some((k) => k in raw)) {
    const extras = await checkExtras(Object.fromEntries(EXTRA_URLS.filter((k) => k in (raw as object)).map((k) => [k, v[k] ?? ""])), ownHost);
    if (!extras.ok) return { ok: false, errors: extras.errors };
    for (const [k, val] of Object.entries(extras.urls)) { sets.push(`${k} = ?`); vals.push(val); }
    const mergedAll = { ios_url: cur.ios_url, android_url: cur.android_url, windows_url: cur.windows_url, mac_url: cur.mac_url, linux_url: cur.linux_url, ...extras.urls };
    if (deviceUrlsOf(mergedAll) && cur.has_geo) return { ok: false, errors: { ios_url: DEVICE_GEO_CONFLICT } };
    if (cur.universal && !v.target_url) {
      // A universal link keeps at least one device URL; its base destination follows the first one.
      const merged = { ios_url: cur.ios_url, android_url: cur.android_url, windows_url: cur.windows_url, mac_url: cur.mac_url, linux_url: cur.linux_url, ...extras.urls };
      const first = firstDeviceUrl(merged as never);
      if (!first) return { ok: false, errors: { ios_url: "A universal link needs at least one device URL." } };
      sets.push("target_url = ?"); vals.push(first);
    }
  }
  if (v.title !== undefined) { sets.push("title = ?"); vals.push(v.title); }
  if (raw && typeof raw === "object" && "password" in raw) {
    const pw = (raw as { password?: string }).password;
    if (pw === "") { sets.push("password_hash = NULL"); }
    else if (pw) { sets.push("password_hash = ?"); vals.push(await hashPassword(pw)); }
  }
  const has = (k: string) => !!raw && typeof raw === "object" && k in raw;
  const touchStart = has("starts_at") || has("starts_in");
  const touchExpiry = has("expires_at") || has("expires_in");
  if (touchStart || touchExpiry) {
    // Keep the side that was not mentioned; a null/empty value clears it (no start = live now, no expiry = never expires).
    const sched = resolveSchedule({
      starts_at: touchStart ? v.starts_at ?? null : cur.starts_at ? new Date(cur.starts_at) : null,
      expires_at: touchExpiry ? v.expires_at ?? null : cur.expires_at ? new Date(cur.expires_at) : null,
      starts_in: touchStart ? v.starts_in : null,
      expires_in: touchExpiry ? v.expires_in : null,
    });
    if (!sched.ok) return { ok: false, errors: { [sched.field]: sched.error } };
    if (touchStart) { sets.push("starts_at = ?"); vals.push(sched.starts_at); }
    if (touchExpiry) { sets.push("expires_at = ?"); vals.push(sched.expires_at); }
  }
  if (raw && typeof raw === "object" && "max_clicks" in raw) { sets.push("max_clicks = ?"); vals.push(v.max_clicks ?? null); }
  if (raw && typeof raw === "object" && "tags" in raw && "tags" in cur) { // "tags" in cur: the column exists (migration 015)
    const tg = parseTags(v.tags);
    if (!tg.ok) return { ok: false, errors: { tags: tg.error } };
    sets.push("tags = ?"); vals.push(tagsToColumn(tg.tags));
  }
  if (v.enabled !== undefined) { sets.push("enabled = ?"); vals.push(v.enabled ? 1 : 0); }
  if (raw && typeof raw === "object" && ("domain_id" in raw || "domain" in raw)) {
    const dom = await resolveDomain(v);
    if (!dom.ok) return { ok: false, errors: { domain_id: dom.error } };
    sets.push("domain_id = ?"); vals.push(dom.id);
  }
  if (raw && typeof raw === "object" && "group_id" in raw) { sets.push("group_id = ?"); vals.push(v.group_id ?? null); }
  if (sets.length) await exec(`UPDATE links SET ${sets.join(", ")} WHERE id = ?`, [...vals, id]);
  // A new destination starts with a clean health record (the columns exist from migration 017).
  if (sets.some((x) => x.startsWith("target_url"))) await exec("UPDATE links SET health_status = NULL, health_code = NULL, health_fails = 0, health_checked_at = NULL WHERE id = ?", [id]).catch(() => undefined);
  invalidateSlug(cur.slug, v.slug);
  return { ok: true, data: (await queryOne<LinkRow>("SELECT * FROM links WHERE id = ?", [id]))! };
}

/** Owner, a team member (Phase 2), or an admin may access a link. */
export async function getLinkForUser(userId: number, id: number, isAdmin = false): Promise<LinkRow | null> {
  const l = await queryOne<LinkRow>("SELECT * FROM links WHERE id = ?", [id]);
  if (!l) return null;
  if (isAdmin || l.user_id === userId) return l;
  if (l.team_id) {
    try {
      const m = await queryOne("SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ? AND role <> 'viewer'", [l.team_id, userId]);
      if (m) return l;
    } catch {
      /* Phase 2 tables absent */
    }
  }
  return null;
}

export async function deleteLink(userId: number, id: number, isAdmin = false): Promise<boolean> {
  const l = await getLinkForUser(userId, id, isAdmin);
  if (!l) return false;
  await exec("DELETE FROM links WHERE id = ?", [id]);
  invalidateSlug(l.slug);
  await exec("DELETE FROM clicks WHERE entity_type = 'link' AND entity_id = ?", [id]);
  return true;
}

export interface ListOpts { userId: number; q?: string; status?: string; tag?: string; limit?: number; offset?: number; teamIds?: number[] }

export async function listLinks(o: ListOpts): Promise<{ rows: LinkRow[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];
  const owners = ["user_id = ?"];
  params.push(o.userId);
  if (o.teamIds?.length) { owners.push(`team_id IN (${o.teamIds.map(() => "?").join(",")})`); params.push(...o.teamIds); }
  where.push(`(${owners.join(" OR ")})`);
  if (o.q) { where.push("(slug LIKE ? OR title LIKE ? OR target_url LIKE ?)"); const like = `%${o.q.replace(/[%_]/g, "")}%`; params.push(like, like, like); }
  if (o.status === "active") where.push("enabled = 1 AND moderated = 0 AND (expires_at IS NULL OR expires_at > UTC_TIMESTAMP())");
  if (o.status === "disabled") where.push("(enabled = 0 OR moderated = 1)");
  if (o.status === "expired") where.push("expires_at IS NOT NULL AND expires_at <= UTC_TIMESTAMP()");
  if (o.status === "protected") where.push("password_hash IS NOT NULL");
  if (o.status === "scheduled") where.push("starts_at IS NOT NULL AND starts_at > UTC_TIMESTAMP()");
  if (o.status === "expiring") where.push("expires_at IS NOT NULL AND expires_at > UTC_TIMESTAMP() AND expires_at <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY)");
  if (o.status === "limited") where.push("max_clicks IS NOT NULL");
  if (o.status === "limit_near") where.push("max_clicks IS NOT NULL AND click_count < max_clicks AND click_count >= max_clicks * 0.8");
  if (o.status === "universal") where.push("universal = 1");
  if (o.status === "broken") where.push("health_status = 'broken' AND enabled = 1");
  if (o.status === "review") where.push("review_status = 'pending'");
  // stale: older than a week and not clicked once in the last 30 days (candidates to clean up)
  if (o.status === "stale") where.push("created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY) AND NOT EXISTS (SELECT 1 FROM clicks c WHERE c.entity_type = 'link' AND c.entity_id = links.id AND c.created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY))");
  const tag = cleanTagFilter(o.tag);
  if (tag) { where.push("FIND_IN_SET(?, tags) > 0"); params.push(tag); }
  const w = where.join(" AND ");
  const total = Number((await queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM links WHERE ${w}`, params))?.n ?? 0);
  const limit = Math.max(1, Math.min(100, o.limit ?? 25));
  const offset = Math.max(0, o.offset ?? 0);
  const rows = await query<LinkRow>(`SELECT * FROM links WHERE ${w} ORDER BY id DESC LIMIT ${limit | 0} OFFSET ${offset | 0}`, params);
  return { rows, total };
}

export type LinkState = "active" | "disabled" | "expired" | "scheduled" | "moderated" | "review";
export function linkState(l: Pick<LinkRow, "enabled" | "moderated" | "expires_at" | "starts_at"> & Partial<Pick<LinkRow, "max_clicks" | "click_count">> & { review_status?: string }): LinkState {
  if (l.moderated || l.review_status === "rejected") return "moderated";
  if (l.review_status === "pending") return "review";
  if (!l.enabled) return "disabled";
  const now = Date.now();
  if (l.expires_at && new Date(l.expires_at).getTime() <= now) return "expired";
  if (clicksExhausted(l.max_clicks, l.click_count)) return "expired";
  if (l.starts_at && new Date(l.starts_at).getTime() > now) return "scheduled";
  return "active";
}

/**
 * Counts one visit against the link's limit. Atomic, so two visitors cannot both take the last click.
 * Only call it for links that have a limit. Returns false when the limit is already used up.
 */
export async function takeClick(id: number): Promise<boolean> {
  const r = await exec("UPDATE links SET click_count = click_count + 1 WHERE id = ? AND max_clicks IS NOT NULL AND click_count < max_clicks", [id]);
  return r.affectedRows > 0;
}

/** A copy of a link with a new random short name. The password is not copied (only its hash is stored); everything else is. */
export async function duplicateLink(userId: number, id: number, ownHost: string, isAdmin = false, slug?: string | null): Promise<Result<LinkRow>> {
  const l = await getLinkForUser(userId, id, isAdmin);
  if (!l) return { ok: false, errors: { form: "Link not found." } };
  const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
  return createLink(userId, ownHost, {
    target_url: l.universal ? undefined : l.target_url,
    slug: slug || undefined,
    title: l.title ? `${l.title} (copy)`.slice(0, 160) : null,
    domain_id: l.domain_id ?? null,
    ios_url: l.ios_url ?? null, android_url: l.android_url ?? null, windows_url: l.windows_url ?? null,
    mac_url: l.mac_url ?? null, linux_url: l.linux_url ?? null, expired_url: l.expired_url ?? null,
    max_clicks: l.max_clicks ?? null,
    tags: l.tags ?? null,
    starts_at: iso(l.starts_at), expires_at: iso(l.expires_at),
    enabled: !!l.enabled,
    group_id: l.group_id ?? null, team_id: l.team_id ?? null,
  });
}

export type BulkOp = "enable" | "disable" | "delete";
export type BulkTagOp = "add_tag" | "remove_tag";
export const BULK_MAX = 200;

/** Enable, disable or delete many links at once. One result per id, so a link that is not yours never blocks the rest. */
/** Adds or removes one tag on up to BULK_MAX of your links. A link that is not yours, or already has 5 tags, reports ok: false. */
export async function bulkTagLinks(userId: number, ownHost: string, op: BulkTagOp, tagInput: unknown, ids: number[]): Promise<Result<{ id: number; ok: boolean }[]>> {
  const t = parseTags(tagInput);
  if (!t.ok) return { ok: false, errors: { tag: t.error } };
  if (t.tags.length !== 1) return { ok: false, errors: { tag: "Send exactly one tag." } };
  const tag = t.tags[0];
  const out: { id: number; ok: boolean }[] = [];
  for (const id of ids.slice(0, BULK_MAX)) {
    if (!Number.isInteger(id) || id <= 0) { out.push({ id, ok: false }); continue; }
    const row = await queryOne<{ tags?: string | null }>("SELECT * FROM links WHERE id = ? AND user_id = ?", [id, userId]);
    if (!row) { out.push({ id, ok: false }); continue; }
    const cur = tagsFromColumn(row.tags);
    let next = cur;
    if (op === "add_tag") { const a = addTag(cur, tag); if (!a.ok) { out.push({ id, ok: false }); continue; } next = a.tags; }
    else next = removeTag(cur, tag);
    if (next.join(",") === cur.join(",")) { out.push({ id, ok: true }); continue; }
    out.push({ id, ok: (await updateLink(userId, id, ownHost, { tags: next }, false)).ok });
  }
  return { ok: true, data: out };
}

export async function bulkLinkAction(userId: number, ownHost: string, op: BulkOp, ids: number[], isAdmin = false): Promise<{ id: number; ok: boolean }[]> {
  const out: { id: number; ok: boolean }[] = [];
  for (const id of ids.slice(0, BULK_MAX)) {
    if (!Number.isInteger(id) || id <= 0) { out.push({ id, ok: false }); continue; }
    if (op === "delete") out.push({ id, ok: await deleteLink(userId, id, isAdmin) });
    else out.push({ id, ok: (await updateLink(userId, id, ownHost, { enabled: op === "enable" }, isAdmin)).ok });
  }
  return out;
}

/** Creates links from parsed CSV rows. A bad row does not stop the others; each result carries its CSV line number. */
export async function importLinkRows(userId: number, ownHost: string, items: Record<string, string>[], lines: number[]): Promise<{ created: number; failed: number; results: { line: number; ok: boolean; link?: LinkRow; fields?: Record<string, string> }[] }> {
  const results: { line: number; ok: boolean; link?: LinkRow; fields?: Record<string, string> }[] = [];
  let created = 0;
  for (let i = 0; i < items.length; i++) {
    const r = await createLink(userId, ownHost, items[i]);
    if (r.ok) { created++; results.push({ line: lines[i], ok: true, link: r.data }); }
    else results.push({ line: lines[i], ok: false, fields: r.errors });
  }
  return { created, failed: items.length - created, results };
}
