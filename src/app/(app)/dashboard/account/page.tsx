import { requireUser } from "@/lib/auth";
import { ActionForm, ConfirmButton, Field } from "@/components/client";
import { LANGUAGES } from "@/lib/i18n";
import { getPrefs } from "@/lib/services/linkops";
import { queryOne } from "@/lib/db";
import { connectedApps } from "@/lib/services/oauth";
import { getSetting } from "@/lib/settings";
import { saveEmailPrefsAction, sendSampleReportAction, changeEmailAction, changePasswordAction, deleteAccountAction, saveLanguageAction, disconnectGoogleAction, disconnectAiAppAction } from "@/app/actions/app";

export const metadata = { title: "Account" };

const GOOGLE_NOTES: Record<string, [string, string]> = {
  linked: ["good", "Google is connected. You can now sign in with Google or with your password."],
  mismatch: ["bad", "That Google account uses a different email. Pick the Google account with the same email as this account."],
  taken: ["bad", "That Google account is already connected to another account."],
  google: ["bad", "Google did not complete. Try again."],
};

export default async function Account({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const googleOn = Boolean(await getSetting("google_client_id"));
  const g = await queryOne<{ google_id: string | null; password_hash: string | null }>("SELECT google_id, password_hash FROM users WHERE id = ?", [user.id]);
  const note = sp.google ? GOOGLE_NOTES[sp.google] : undefined;
  const apps = await connectedApps(user.id);
  const when = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "Never");
  const prefs = await getPrefs(user.id).catch(() => ({ weekly_report: false, health_alerts: true }));
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Account</h1>
          <p>Signed in as <strong>{user.username ?? user.email}</strong>.</p>
        </div>
      </div>
      <div style={{ maxWidth: 520, display: "grid", gap: 40 }}>
        <section>
          <h2 className="section-title">Email</h2>
          <ActionForm action={changeEmailAction} submit="Update email" pendingLabel="Saving...">
            <Field label="Email address" name="email" type="email" defaultValue={user.email} autoComplete="email" required />
            <Field label="Current password" name="password" type="password" autoComplete="current-password" required />
          </ActionForm>
        </section>
        <section id="ai-apps">
          <h2 className="section-title">Connected AI apps</h2>
          <p className="small muted">AI apps you allowed to use your account through MCP. Disconnect one and it stops working at once. You can connect it again later.</p>
          {apps.length === 0 ? (
            <div className="empty"><h3>No AI apps connected</h3><p>Add the MCP address from the API keys page to an AI app to connect it.</p></div>
          ) : (
            <table className="table">
              <thead><tr><th>App</th><th>Connected</th><th>Last used</th><th /></tr></thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id}>
                    <td>{a.name}{a.read_only ? <> <span className="badge">Read-only</span></> : null}</td>
                    <td className="small muted">{when(a.created_at)}</td>
                    <td className="small muted">{when(a.last_used_at)}</td>
                    <td style={{ textAlign: "right" }}>
                      <ConfirmButton action={disconnectAiAppAction.bind(null, a.id)} label="Disconnect" confirm={`Disconnect ${a.name}? It stops working immediately.`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {googleOn && (
          <section>
            <h2 className="section-title">Google sign-in</h2>
            {note && <div className={`notice ${note[0]}`} role="status">{note[1]}</div>}
            <p className="small muted">One email is one account. Connect Google to sign in with either Google or your password. Google must use <strong>{user.email}</strong>.</p>
            {g?.google_id ? (
              <ActionForm action={disconnectGoogleAction} submit="Disconnect Google" submitClass="btn" pendingLabel="Saving...">
                <p className="small"><span className="badge good">Connected</span></p>
              </ActionForm>
            ) : (
              <p><a className="btn" href="/api/auth/google?link=1">Connect Google</a></p>
            )}
          </section>
        )}
        <section>
          <h2 className="section-title">Emails from us</h2>
          <ActionForm action={saveEmailPrefsAction} submit="Save" pendingLabel="Saving...">
            <label className="check"><input type="checkbox" name="weekly_report" defaultChecked={prefs.weekly_report} /> Send me a weekly report every Monday: clicks, top links and what changed</label>
            <label className="check"><input type="checkbox" name="health_alerts" defaultChecked={prefs.health_alerts} /> Tell me when a link points to a page that stopped working</label>
          </ActionForm>
          <ActionForm action={sendSampleReportAction} submit="Email me this week's report now" submitClass="btn btn-sm" pendingLabel="Sending..."><p className="small muted">The sample covers the last 7 days.</p></ActionForm>
        </section>
        <section>
          <h2 className="section-title">Password</h2>
          <ActionForm action={changePasswordAction} submit="Change password" pendingLabel="Saving..." resetOnSuccess>
            <Field label="Current password" name="current" type="password" autoComplete="current-password" required />
            <Field label="New password" name="password" type="password" autoComplete="new-password" hint="10+ characters with a letter and a number." required />
          </ActionForm>
        </section>
        <section>
          <h2 className="section-title">Language</h2>
          <ActionForm action={saveLanguageAction} submit="Save language">
            <div className="field">
              <label htmlFor="f-language">Interface language</label>
              <select id="f-language" name="language" className="input" defaultValue={user.language}>
                {Object.entries(LANGUAGES).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </select>
            </div>
          </ActionForm>
        </section>
        <section>
          <h2 className="section-title">Delete account</h2>
          <p className="small muted">This removes your bio page, short links, QR codes and analytics for good. Short links will stop redirecting.</p>
          <ActionForm action={deleteAccountAction} submit="Delete my account" pendingLabel="Deleting..." submitClass="btn btn-danger">
            <Field label={`Type "${user.username ?? user.email}" to confirm`} name="confirm" autoComplete="off" required />
            <Field label="Password" name="password" type="password" autoComplete="current-password" required />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
