import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getBrand } from "@/lib/brand";
import { getDomainState } from "@/lib/domains";
import { flag } from "@/lib/settings";
import { SiteShell } from "@/components/site-shell";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLd, breadcrumbLd, faqLd } from "@/components/json-ld";
import { CopyButton } from "@/components/client";
import { FEATURES, featureBySlug } from "@/lib/site-features.ts";
import { buildTools } from "@/lib/mcp.ts";
import { pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const f = featureBySlug((await params).slug);
  if (!f) return { title: "Not found", robots: { index: false } };
  return pageMeta({ title: f.title, description: f.description, path: `/features/${f.slug}`, type: "article" });
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default async function FeaturePage({ params }: Props) {
  const f = featureBySlug((await params).slug);
  if (!f) notFound();
  const b = await getBrand();
  const open = await flag("registration_enabled", true);
  const path = `/features/${f.slug}`;
  const more = FEATURES.filter((x) => x.slug !== f.slug && x.group === f.group);
  const isAi = f.slug === "ai-apps";
  const endpoint = isAi ? (await getDomainState()).mcpEndpoint : "";
  const tools = isAi ? buildTools() : [];
  const toc = isAi ? ["Your address", "How to connect", "What it can do", "Safety and control", ...(f.sections.length ? [] : [])] : f.sections.map((s) => s.h);
  return (
    <SiteShell>
      <JsonLd data={[
        breadcrumbLd(b.appUrl, [{ name: "Home", path: "" }, { name: "Features", path: "/features" }, { name: f.name, path }]),
        faqLd(f.faq),
        { "@context": "https://schema.org", "@type": "Article", headline: f.title, description: f.description, dateModified: f.updated, datePublished: f.updated, mainEntityOfPage: `${b.appUrl}${path}`, author: { "@type": "Organization", name: b.name }, publisher: { "@type": "Organization", name: b.name } },
      ]} />
      <article className="seo prose">
        <Breadcrumbs trail={[{ name: "Home", href: "/" }, { name: "Features", href: "/features" }, { name: f.name }]} />
        <h1>{f.title}</h1>
        <p className="answer">{f.answer}</p>
        <p className="row">
          {f.start && <Link className="btn btn-primary" href={open || f.start.href.startsWith("/dashboard") ? f.start.href : "/login"}>{f.start.label}</Link>}
          <Link className="btn" href="/features">All features</Link>
        </p>
        <nav className="toc" aria-label="On this page"><ul>{toc.map((h) => <li key={h}><a href={`#${slugify(h)}`}>{h}</a></li>)}<li><a href="#faq">Questions</a></li></ul></nav>

        {isAi ? (
          <>
            <section id="your-address">
              <h2>Your address</h2>
              <p>Paste exactly this into the AI app{endpoint.endsWith("/mcp") ? "" : ". Nothing needs to be added after it"}:</p>
              <div className="codebox">
                <pre className="code">{endpoint}</pre>
                <CopyButton value={endpoint} label="Copy" className="btn btn-sm btn-ghost copy-code" />
              </div>
            </section>
            <section id="how-to-connect">
              <h2>How to connect</h2>
              <ol>
                <li>In Claude, ChatGPT, Cursor or another MCP app, add a custom connector or remote MCP server and paste the address above.</li>
                <li>The app opens a sign-in page on {new URL(b.appUrl).host}. Sign in, tick <em>Read-only</em> if you want it to look but not change anything, and press <em>Allow access</em>.</li>
                <li>Ask in plain words: “make a short link for this page called spring-menu”, “how many clicks did my links get this week?”, “add a poll to my bio page”.</li>
                <li>To stop it, open <Link href="/dashboard/account#ai-apps">Account, Connected AI apps</Link> and press <em>Disconnect</em>. It stops at once, and you can connect again later.</li>
              </ol>
              <p>An app that cannot sign in can send one of your <Link href="/dashboard/api">API keys</Link> as <code>Authorization: Bearer ob_...</code> to the same address.</p>
            </section>
            <section id="what-it-can-do">
              <h2>What it can do</h2>
              <p>Every feature of the API is a tool, so an AI app can do everything the API can, with the same limits and permissions. {tools.length} tools today, and new API features appear here automatically:</p>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Tool</th><th>What it does</th></tr></thead>
                  <tbody>{tools.map((t) => <tr key={t.name}><td><code>{t.name}</code></td><td>{t.endpoint.summary}</td></tr>)}</tbody>
                </table>
              </div>
            </section>
            <section id="safety-and-control">
              <h2>Safety and control</h2>
              <ul>
                <li>The app never sees your password. Sign-in uses OAuth 2.1 with PKCE, and the consent page is on {new URL(b.appUrl).host} only.</li>
                <li>The access token works like an API key. Your limits, the administrator’s pause, read-only mode and blocks all apply.</li>
                <li>Every connected app is listed in Account with when it connected and when it was last used. Disconnect revokes it immediately.</li>
                <li>Connecting the same app again replaces its old token.</li>
              </ul>
              <p>Technical details for developers are in the <Link href="/docs#mcp">API reference</Link>.</p>
            </section>
          </>
        ) : (
          f.sections.map((s) => (
            <section key={s.h} id={slugify(s.h)}>
              <h2>{s.h}</h2>
              {s.p.map((p) => <p key={p}>{p}</p>)}
              {s.list && <ul>{s.list.map((li) => <li key={li}>{li}</li>)}</ul>}
            </section>
          ))
        )}

        <section id="faq">
          <h2>Questions</h2>
          {f.faq.map((x) => <details key={x.q} className="faq"><summary>{x.q}</summary><p>{x.a}</p></details>)}
        </section>
        {more.length > 0 && (
          <section>
            <h2>Related</h2>
            <ul className="feature-list">{more.map((x) => <li key={x.slug}><Link href={`/features/${x.slug}`}><strong>{x.name}</strong></Link><span>{x.summary}</span></li>)}</ul>
          </section>
        )}
      </article>
    </SiteShell>
  );
}
