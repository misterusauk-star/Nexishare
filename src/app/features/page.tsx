import Link from "next/link";
import { getBrand } from "@/lib/brand";
import { flag } from "@/lib/settings";
import { SiteShell } from "@/components/site-shell";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { JsonLd, breadcrumbLd } from "@/components/json-ld";
import { FEATURES, FEATURE_GROUPS } from "@/lib/site-features.ts";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata() {
  const b = await getBrand();
  return pageMeta({
    title: `${b.name} features: links, bio pages, analytics, API and AI apps`,
    description: `Everything ${b.name} does: short links with rules, link in bio pages, QR codes, analytics, country routing, broken link alerts, an API and AI app connections.`,
    path: "/features",
  });
}

export default async function Features() {
  const b = await getBrand();
  const open = await flag("registration_enabled", true);
  return (
    <SiteShell wide>
      <JsonLd data={[
        breadcrumbLd(b.appUrl, [{ name: "Home", path: "" }, { name: "Features", path: "/features" }]),
        { "@context": "https://schema.org", "@type": "ItemList", name: `${b.name} features`, itemListElement: FEATURES.map((f, i) => ({ "@type": "ListItem", position: i + 1, name: f.name, url: `${b.appUrl}/features/${f.slug}` })) },
      ]} />
      <article className="seo">
        <Breadcrumbs trail={[{ name: "Home", href: "/" }, { name: "Features" }]} />
        <h1>Everything {b.name} does</h1>
        <p className="lead">Short links, a link in bio page, QR codes and analytics in one place, with an API and a connection for AI apps. It runs on this server and the visitor data stays here.</p>
        <p className="row">
          {open ? <Link className="btn btn-primary" href="/register">Create an account</Link> : <Link className="btn btn-primary" href="/login">Sign in</Link>}
          <Link className="btn" href="/features/ai-apps">Connect an AI app</Link>
        </p>
        {FEATURE_GROUPS.map((g) => (
          <section key={g} aria-labelledby={`g-${g.replace(/\W+/g, "-")}`}>
            <h2 id={`g-${g.replace(/\W+/g, "-")}`}>{g}</h2>
            <ul className="feature-list">
              {FEATURES.filter((f) => f.group === g).map((f) => (
                <li key={f.slug}>
                  <Link href={`/features/${f.slug}`}><strong>{f.name}</strong></Link>
                  <span>{f.summary}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </article>
    </SiteShell>
  );
}
