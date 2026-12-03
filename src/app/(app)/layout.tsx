import "../editor.css";
import Link from "next/link";
import { ensureInstalled } from "@/lib/install";
import { requireUser } from "@/lib/auth";
import { getBrand } from "@/lib/brand";
import { bioUrl, getDomainState } from "@/lib/domains";
import { getT } from "@/lib/i18n";
import { NavLinks, type NavItem } from "@/components/nav";
import { NavClose, NavScrim, NavToggle, ThemeToggle } from "@/components/client";
import { CommandPalette } from "@/components/command-palette";
import { HelpLink } from "@/components/help-link";
import { logoutAction } from "@/app/actions/auth";
import { phase2Enabled } from "@/lib/features";
import { planOf } from "@/lib/services/plans";
import { verificationRequired } from "@/lib/services/users";
import { emailAvailable } from "@/lib/email/mailer";
import { ResendButton } from "@/app/(auth)/verify/resend";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await ensureInstalled();
  const user = await requireUser();
  const [b, t, st] = [await getBrand(), await getT(), await getDomainState()];
  const p2 = phase2Enabled();
  const groups: { label?: string; items: NavItem[] }[] = [
    { items: [
      { href: "/dashboard", label: t("nav.overview"), icon: "overview", exact: true },
      { href: "/dashboard/links", label: t("nav.links"), icon: "links" },
      { href: "/dashboard/universal", label: "Universal links", icon: "universal" },
      { href: "/dashboard/page", label: t("nav.page"), icon: "page" },
      { href: "/dashboard/qr", label: t("nav.qr"), icon: "qr" },
    ] },
    { label: "Insights", items: [
      { href: "/dashboard/analytics", label: t("nav.analytics"), icon: "analytics" },
      ...(p2 ? [{ href: "/dashboard/goals", label: "Goals", icon: "goals" as const }, { href: "/dashboard/subscribers", label: "Subscribers", icon: "subscribers" as const }, { href: "/dashboard/contacts", label: "Messages", icon: "contacts" as const }] : []),
    ] },
    { label: "Tools", items: [
      { href: "/dashboard/assistant", label: "Assistant", icon: "assistant" },
      ...(p2 ? [{ href: "/dashboard/teams", label: "Teams", icon: "teams" as const }] : []),
      { href: "/dashboard/api", label: t("nav.api"), icon: "api" },
      { href: "/docs", label: t("nav.docs"), icon: "docs" },
    ] },
    { label: "Account", items: [
      { href: "/dashboard/billing", label: "Plan and billing", icon: "billing" },
      { href: "/dashboard/account", label: t("nav.settings"), icon: "settings" },
    ] },
  ];
  const palette = [
    ...groups.flatMap((g) => g.items.map((i) => ({ href: i.href, label: i.label, hint: g.label }))),
    { href: "/dashboard/links/import", label: "Import links from CSV", hint: "Action" },
    { href: "/dashboard/qr", label: "Make a QR code", hint: "Action" },
  ];
  const plan = await planOf(user.id).catch(() => null);
  const shown = user.username || user.email;
  const gated = (await verificationRequired()) && !user.email_verified_at && (await emailAvailable("verification"));
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside className="side" id="side">
        <div className="side-head">
          <Link href="/dashboard" className="brand">{b.logoUrl ? <img src={b.logoUrl} alt={b.name} /> : b.name}</Link>
          <NavClose />
        </div>
        <div style={{ margin: "12px 0 8px" }}><CommandPalette items={palette} /></div>
        <nav className="nav" aria-label="Main">
          {groups.map((g) => (
            <div key={g.label ?? "main"} className="nav-group">
              {g.label && <div className="group">{g.label}</div>}
              <NavLinks items={g.items} />
            </div>
          ))}
          {user.role === "super_admin" && (
            <>
              <div className="group">Administration</div>
              <NavLinks items={[{ href: "/admin", label: t("nav.admin"), icon: "admin" }]} />
            </>
          )}
        </nav>
        <div className="side-foot stack-sm">
          <Link href="/dashboard/account" className="who" aria-label="Your account settings">
            <span className="who-av" aria-hidden="true">{shown.slice(0, 1).toUpperCase()}</span>
            <span className="who-t"><b>{shown}</b><small>{user.role === "super_admin" ? "Super admin" : plan ? `${plan.plan.name} plan` : "Account"}</small></span>
          </Link>
          {plan && !plan.admin && plan.plan.is_free && <Link href="/dashboard/billing" className="small">Compare paid plans</Link>}
          <div className="row" style={{ justifyContent: "space-between" }}>
            {user.username ? <a href={bioUrl(st, user.username)} className="small mono" target="_blank" rel="noopener">/{user.username}</a> : <Link href="/dashboard/page" className="small">Create bio page</Link>}
            <ThemeToggle />
          </div>
          <HelpLink className="btn btn-sm btn-ghost" />
          <form action={logoutAction}><button className="btn btn-sm btn-ghost" style={{ width: "100%" }}>{t("nav.signout")}</button></form>
        </div>
      </aside>
      <NavScrim />
      <div className="shell-col">
        <div className="topbar"><NavToggle /><span className="brand" style={{ padding: 0 }}>{b.name}</span><span style={{ marginLeft: "auto" }}><HelpLink className="btn btn-ghost btn-sm" /></span></div>
        <main id="main" className="main">
          {gated ? (
            <div className="empty">
              <h3>Confirm your email to continue</h3>
              <p>We sent a link to {user.email}. Open it and you can start building. Nothing is lost while you wait.</p>
              <ResendButton />
            </div>
          ) : children}
        </main>
        <footer className="app-foot">
          <span>{b.footerText || b.name}</span>
          <nav aria-label="Footer">
            <Link href="/docs">API docs</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/report">Report abuse</Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}
