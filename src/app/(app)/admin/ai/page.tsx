import { PROVIDERS, PROVIDER_LABELS, DEFAULT_BASE } from "@/lib/ai-rules.ts";
import { ActionForm, ActionButton, ConfirmButton, Field } from "@/components/client";
import { listAgents, recentCreditsAll, signupCredits, type AgentRow } from "@/lib/services/ai";
import { deleteAgentAction, grantCreditsAction, makeDefaultAgentAction, saveAgentAction, saveSignupCreditsAction } from "@/app/actions/ai-admin";

export const metadata = { title: "AI assistant" };
export const dynamic = "force-dynamic";

function AgentForm({ a }: { a?: AgentRow }) {
  return (
    <ActionForm action={saveAgentAction.bind(null, a?.id ?? 0)} submit={a ? "Save agent" : "Add agent"} pendingLabel="Saving..." resetOnSuccess={!a}>
      <Field label="Name" name="name" defaultValue={a?.name} maxLength={80} required placeholder="Support helper" />
      <div className="field">
        <label htmlFor={`f-provider-${a?.id ?? 0}`}>Provider</label>
        <select id={`f-provider-${a?.id ?? 0}`} name="provider" className="input" defaultValue={a?.provider ?? "anthropic"}>
          {PROVIDERS.map((p) => <option key={p} value={p}>{PROVIDER_LABELS[p]}</option>)}
        </select>
      </div>
      <Field label="Model" name="model" defaultValue={a?.model} required placeholder="claude-sonnet-5-5" hint="Exactly as the provider writes it." />
      <Field label="API key" name="api_key" type="password" autoComplete="off" required={!a} hint={a ? "Leave empty to keep the saved key. Keys are stored encrypted and never shown again." : "From your provider. Stored encrypted and never shown again."} />
      <Field label="Address (optional)" name="base_url" type="url" defaultValue={a?.base_url} placeholder={DEFAULT_BASE.openai} hint={`Only change this for an OpenAI-compatible service. Defaults: ${DEFAULT_BASE.anthropic} or ${DEFAULT_BASE.openai}.`} />
      <Field label="Extra instructions" name="system_prompt" textarea rows={3} defaultValue={a?.system_prompt ?? ""} maxLength={4000} hint="Added after the built-in rules. For example the tone, or what the assistant should not do." />
      <div className="grid2">
        <Field label="Credits per message" name="credits_per_message" type="number" min={0} max={1000} inputMode="numeric" defaultValue={a?.credits_per_message ?? 1} hint="0 makes this agent free." />
        <Field label="Longest answer (tokens)" name="max_tokens" type="number" min={64} max={8192} inputMode="numeric" defaultValue={a?.max_tokens ?? 1024} />
      </div>
      <label className="check"><input type="checkbox" name="enabled" defaultChecked={a ? !!a.enabled : true} /> Agent is on</label>
    </ActionForm>
  );
}

export default async function AiAdmin() {
  let agents: AgentRow[] = [];
  let log: Awaited<ReturnType<typeof recentCreditsAll>> = [];
  let start = 0;
  let needsUpdate = false;
  try { [agents, log, start] = await Promise.all([listAgents(), recentCreditsAll(30), signupCredits()]); } catch { needsUpdate = true; }
  return (
    <>
      <div className="page-head"><div><h1>AI assistant</h1><p>Add your own agent with your own provider key. Accounts use it by credits that you give. Super admins are not charged.</p></div></div>
      {needsUpdate && <div className="notice warn">The assistant needs a database update (migration 022). Press Run database updates in Admin &gt; Domains, then come back.</div>}
      <div className="cols" style={{ alignItems: "start" }}>
        <div className="stack">
          <section className="panel">
            <h2 className="section-title">Agents</h2>
            {agents.length === 0 ? (
              <div className="empty"><h3>No agent yet</h3><p>Add one below. Until then the Assistant page tells people it is not set up.</p></div>
            ) : (
              <div className="stack">
                {agents.map((a) => (
                  <details key={a.id} className="utm" open={agents.length === 1}>
                    <summary className="small link-like">
                      {a.name} <span className="muted mono">{a.model}</span>{" "}
                      {a.is_default ? <span className="badge good">Default</span> : null} {a.enabled ? null : <span className="badge warn">Off</span>}
                    </summary>
                    <p className="small muted">{PROVIDER_LABELS[a.provider]}. {a.credits_per_message} credit{a.credits_per_message === 1 ? "" : "s"} per message.</p>
                    <AgentForm a={a} />
                    <div className="row" style={{ marginTop: 12 }}>
                      {!a.is_default && a.enabled ? <ActionButton action={makeDefaultAgentAction.bind(null, a.id)} label={`Make ${a.name} the default`}>Make default</ActionButton> : null}
                      <ConfirmButton action={deleteAgentAction.bind(null, a.id)} label={`Delete ${a.name}`} confirm={`Delete the agent ${a.name}? Its saved key is removed.`}>Delete</ConfirmButton>
                    </div>
                  </details>
                ))}
              </div>
            )}
          </section>
          <section className="panel">
            <h2 className="section-title">Add an agent</h2>
            <AgentForm />
          </section>
        </div>
        <div className="stack">
          <section className="panel">
            <h2 className="section-title">Starting credits</h2>
            <p className="small muted">Every account gets this many credits the first time it opens the Assistant. Accounts that already have a balance keep it.</p>
            <ActionForm action={saveSignupCreditsAction} submit="Save" pendingLabel="Saving...">
              <Field label="Credits for new accounts" name="credits" type="number" min={0} max={1000000} inputMode="numeric" defaultValue={start} />
            </ActionForm>
          </section>
          <section className="panel">
            <h2 className="section-title">Give credits</h2>
            <p className="small muted">Find the account by email or username. Use a negative number to take credits away.</p>
            <ActionForm action={grantCreditsAction} submit="Update credits" pendingLabel="Saving..." resetOnSuccess>
              <Field label="Email or username" name="who" required autoComplete="off" />
              <Field label="Credits" name="amount" inputMode="numeric" required placeholder="50" />
              <Field label="Note (optional)" name="reason" maxLength={160} placeholder="Free trial" />
            </ActionForm>
          </section>
          <section className="panel">
            <h2 className="section-title">Recent credit changes</h2>
            {log.length === 0 ? <p className="small muted">Nothing yet.</p> : (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr><th>Account</th><th>Change</th><th>Balance</th><th>Why</th></tr></thead>
                  <tbody>
                    {log.map((l) => (
                      <tr key={l.id}>
                        <td className="dest" title={l.email}>{l.username ?? l.email}</td>
                        <td className="num">{l.delta > 0 ? `+${l.delta}` : l.delta}</td>
                        <td className="num">{l.balance}</td>
                        <td>{l.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
