import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { currentUser } from "@/lib/auth";
import { canCreateKey } from "@/lib/api-access.ts";
import { getBrand } from "@/lib/brand";
import { ensureInstalled } from "@/lib/install";
import { isChallenge, redirectAllowed, withParams } from "@/lib/oauth-rules.ts";
import { apiOverride, apiPolicy } from "@/lib/services/api-policy";
import { getClient } from "@/lib/services/oauth";
import { approveOAuthAction, denyOAuthAction } from "@/app/actions/oauth";

export const metadata = { title: "Connect an AI app", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = Record<string, string | undefined>;

export default async function Authorize({ searchParams }: { searchParams: Promise<SP> }) {
  await ensureInstalled();
  const sp = await searchParams;
  const b = await getBrand();
  const client = sp.client_id ? await getClient(sp.client_id) : null;
  // A bad client or redirect address never redirects anywhere: the person only sees this message.
  if (!client || !sp.redirect_uri || !redirectAllowed(client.redirect_uris, sp.redirect_uri)) {
    return (
      <AuthShell title="This link cannot be used">
        <div className="notice bad" role="alert">The app that sent you here is not registered correctly. Go back to the app and start the connection again.</div>
      </AuthShell>
    );
  }
  if (sp.response_type !== "code" || sp.code_challenge_method !== "S256" || !isChallenge(sp.code_challenge)) {
    redirect(withParams(sp.redirect_uri, { error: "invalid_request", error_description: "Use response_type=code with PKCE S256.", state: sp.state }));
  }
  const user = await currentUser();
  if (!user) {
    const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]);
    redirect(`/login?next=${encodeURIComponent(`/oauth/authorize?${qs.toString()}`)}`);
  }
  const verdict = canCreateKey(user.role, await apiOverride(user.id), (await apiPolicy()).mode);
  const hidden = { client_id: client.client_id, redirect_uri: sp.redirect_uri, state: sp.state ?? "", code_challenge: sp.code_challenge };
  return (
    <AuthShell title={`Connect ${client.name}`} sub={`${client.name} wants to use your ${b.name} account (${user.email}).`}>
      <div className="stack">
        <p className="small">It will be able to do what an API key can do: create and change your short links, read your click stats, and edit your bio page. It never sees your password.</p>
        {!verdict.ok ? (
          <div className="notice warn" role="alert">{verdict.message}</div>
        ) : (
          <form action={approveOAuthAction} className="stack">
            {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <label className="check"><input type="checkbox" name="read_only" /> <span>Read-only: it can look at things but not change or delete them</span></label>
            <div className="row">
              <button className="btn btn-primary">Allow access</button>
              <button className="btn" formAction={denyOAuthAction}>Cancel</button>
            </div>
          </form>
        )}
        <p className="small muted">You can disconnect {client.name} at any time under Account, Connected AI apps. Disconnecting stops it at once.</p>
      </div>
    </AuthShell>
  );
}
