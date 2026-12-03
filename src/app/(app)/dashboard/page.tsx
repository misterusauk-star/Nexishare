import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { getPreviousTotals, getStats } from "@/lib/analytics";
import { percentChange } from "@/lib/change";
import { limitsFor } from "@/lib/user-limits";
import { planOf } from "@/lib/services/plans";
import { creditsOf } from "@/lib/services/ai";
import { getBrand, shortUrl } from "@/lib/brand";
import { bioUrl, getDomainState } from "@/lib/domains";
import { TimeSeries, StatRow } from "@/components/charts";
import { CopyButton } from "@/components/client";
import { Check, Circle, Link2, FileText, Sparkles } from "lucide-react";

export const metadata = { title: "Overview" };

export default async function Overview() {
  const user = await requireUser();
  const b = await getBrand();
  const st = await getDomainState();
  const [clicks, views, prevClicks, prevViews, lim, plan] = await Promise.all([
    getStats({ userId: user.id, kind: "clicks", days: 30 }),
    getStats({ userId: user.id, kind: "views", days: 30 }),
    getPreviousTotals({ userId: user.id, kind: "clicks", days: 30 }).catch(() => null),
    getPreviousTotals({ userId: user.id, kind: "views", days: 30 }).catch(() => null),
    limitsFor(user.id).catch(() => null),
    planOf(user.id).catch(() => null),
  ]);
  // The monthly AI credits are read last: the first read of a new month also resets the balance.
  const credits = plan && !plan.admin ? await creditsOf(user.id).catch(() => null) : null;
  const counts = await queryOne<{ links: number; blocks: number }>(
    "SELECT (SELECT COUNT(*) FROM links WHERE user_id = ?) AS links, (SELECT COUNT(*) FROM blocks b JOIN pages p ON p.id = b.page_id WHERE p.user_id = ?) AS blocks",
    [user.id, user.id],
  );
  const top = await query<{ id: number; slug: string; title: string | null; n: number }>(
    `SELECT l.id, l.slug, l.title, COUNT(c.id) AS n FROM links l JOIN clicks c ON c.entity_type = 'link' AND c.entity_id = l.id AND c.created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)
      WHERE l.user_id = ? GROUP BY l.id, l.slug, l.title ORDER BY n DESC LIMIT 5`,
    [user.id],
  );
  // Counts for the "Needs attention" panel. Each is optional: a missing column (database update
  // not run yet) just hides that row instead of breaking the page.
  const count = async (where: string) =>
    queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM links WHERE user_id = ? AND ${where}`, [user.id]).then((r) => Number(r?.n ?? 0)).catch(() => 0);
  const [expiring, nearLimit, review, broken] = await Promise.all([
    count("expires_at IS NOT NULL AND expires_at > UTC_TIMESTAMP() AND expires_at <= DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY)"),
    count("max_clicks IS NOT NULL AND click_count < max_clicks AND click_count >= max_clicks * 0.8"),
    count("review_status = 'pending'"),
    count("health_status = 'broken' AND enabled = 1"),
  ]);
  const attention = [
    { n: expiring, text: "expire within 7 days", href: "/dashboard/links?status=expiring" },
    { n: nearLimit, text: "near their click limit", href: "/dashboard/links?status=limit_near" },
    { n: review, text: "held for review", href: "/dashboard/links?status=review" },
    { n: broken, text: "point to a page that is not working", href: "/dashboard/links?status=broken" },
  ].filter((x) => x.n > 0);
  const page = user.username ? bioUrl(st, user.username) : null;
  const steps = [
    { done: !!user.username, text: "Claim your bio page name", cta: "Create page", href: "/dashboard/page" },
    { done: Number(counts?.blocks) > 0, text: "Add a link, button or text to your page", cta: "Add content", href: "/dashboard/page" },
    { done: Number(counts?.links) > 0, text: "Shorten your first URL", cta: "Create a link", href: "/dashboard/links" },
    { done: clicks.total + views.total > 0, text: "Share it and get your first visit", cta: "See the QR code", href: "/dashboard/qr" },
  ];
  const delta = (now: number, before: { total: number } | null, what: string) => {
    const c = before ? percentChange(now, before.total) : null;
    if (c === null) return {};
    return { note: `${c > 0 ? "+" : ""}${c}% vs the 30 days before${what}`, trend: (c > 0 ? "up" : c < 0 ? "down" : "flat") as "up" | "down" | "flat" };
  };
  const linkCount = Number(counts?.links ?? 0);
  const usage = [
    ...(lim ? [{ label: "Short links", used: linkCount, of: lim.values.max_links }] : []),
    ...(credits !== null && plan ? [{ label: "AI credits this month", used: Math.max(0, plan.plan.ai_credits - credits), of: Math.max(plan.plan.ai_credits, 1), left: credits }] : []),
  ];
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{user.username ? `Hi, ${user.username}` : "Overview"}</h1>
          <p>Here is how the last 30 days went{plan ? `, on the ${plan.plan.name} plan` : ""}.</p>
        </div>
        {user.username && page ? (
          <div className="row">
            <span className="slug">{b.bioHost}<b>/</b>{user.username}</span>
            <CopyButton value={page} label="Copy page address" />
            <a className="btn" href={page} target="_blank" rel="noopener">View page</a>
          </div>
        ) : (
          <Link className="btn" href="/dashboard/page">Create bio page</Link>
        )}
      </div>

      <div className="quick" role="group" aria-label="Quick actions">
        <Link className="btn btn-primary" href="/dashboard/links"><Link2 className="icon" aria-hidden="true" /> New short link</Link>
        <Link className="btn" href="/dashboard/page"><FileText className="icon" aria-hidden="true" /> Edit bio page</Link>
        <Link className="btn" href="/dashboard/assistant"><Sparkles className="icon" aria-hidden="true" /> Ask the assistant</Link>
      </div>

      {steps.some((x) => !x.done) && (
        <section className="panel" style={{ marginBottom: 32 }} aria-labelledby="start">
          <h2 id="start" style={{ fontSize: 16 }}>Getting started <span className="muted small">{steps.filter((x) => x.done).length} of {steps.length} done</span></h2>
          <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={steps.filter((x) => x.done).length} aria-label="Getting started progress"><i style={{ width: `${(steps.filter((x) => x.done).length / steps.length) * 100}%` }} /></div>
          <ul className="attention">
            {steps.map((x) => (
              <li key={x.text} className={x.done ? "done" : ""}>
                <span>{x.done ? <Check className="icon" aria-label="Done" /> : <Circle className="icon" aria-label="Not done yet" />} {x.text}</span>
                {!x.done && <Link href={x.href} className="small">{x.cta}</Link>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <StatRow items={[
        { label: "Link clicks", value: clicks.total, ...delta(clicks.total, prevClicks, "") },
        { label: "Unique visitors", value: clicks.unique, ...delta(clicks.unique, prevClicks ? { total: prevClicks.unique } : null, "") },
        { label: "Page views", value: views.total, ...delta(views.total, prevViews, "") },
        { label: "Short links", value: linkCount },
      ]} />

      {usage.length > 0 && (
        <section className="usage" aria-label="Your plan usage">
          {usage.map((u) => {
            const pct = Math.min(100, Math.round((u.used / Math.max(1, u.of)) * 100));
            return (
              <div key={u.label}>
                <div className="usage-t"><span>{u.label}</span><span className="num small muted">{"left" in u ? `${(u.left as number).toLocaleString("en-US")} left` : `${u.used.toLocaleString("en-US")} of ${u.of.toLocaleString("en-US")}`}</span></div>
                <div className={`meter ${pct >= 100 ? "full" : pct >= 80 ? "warn" : ""}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={u.label}><i style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
          {plan && !plan.admin && plan.plan.is_free && <Link className="small" href="/dashboard/billing">Need more? See paid plans</Link>}
        </section>
      )}

      {attention.length > 0 && (
        <section className="panel" style={{ marginBottom: 32 }} aria-labelledby="attn">
          <h2 id="attn" style={{ fontSize: 16 }}>Needs attention</h2>
          <ul className="attention">
            {attention.map((x) => (
              <li key={x.href}><span><strong className="num">{x.n.toLocaleString("en-US")}</strong> {x.n === 1 ? "link" : "links"} {x.text}</span><Link href={x.href} className="small">Show</Link></li>
            ))}
          </ul>
        </section>
      )}

      <div className="section-title"><h2>Clicks per day</h2></div>
      <TimeSeries series={clicks.series} label="Clicks per day over the last 30 days" />

      <div className="section-title" style={{ marginTop: 40 }}><h2>Top short links</h2><Link href="/dashboard/links" className="small">All links</Link></div>
      {top.length === 0 ? (
        <p className="muted">No clicks on short links yet.</p>
      ) : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Link</th><th>Share of top clicks</th><th className="r">Clicks</th></tr></thead>
            <tbody>
              {top.map((t) => (
                <tr key={t.id}>
                  <td><Link href={`/dashboard/links/${t.id}`} className="title">{t.title || t.slug}</Link> <span className="muted mono small">/{t.slug}</span></td>
                  <td style={{ width: "34%" }}><div className="meter" aria-hidden="true"><i style={{ width: `${Math.round((Number(t.n) / Math.max(1, Number(top[0].n))) * 100)}%` }} /></div></td>
                  <td className="r num">{Number(t.n).toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
