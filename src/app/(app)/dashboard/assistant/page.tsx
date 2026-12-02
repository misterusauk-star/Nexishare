import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { AssistantChat } from "@/components/assistant-chat";
import { assistantState, recentCredits, type CreditLogRow } from "@/lib/services/ai";
import { getChat, listChats } from "@/lib/services/ai-chats";

export const metadata = { title: "Assistant" };
export const dynamic = "force-dynamic";

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ chat?: string }> }) {
  const user = await requireUser();
  const st = await assistantState(user);
  const admin = user.role === "super_admin";
  const sp = await searchParams;
  const wanted = Number(sp.chat);
  const chats = st.ready ? await listChats(user.id).catch(() => []) : [];
  const saved = st.ready && Number.isInteger(wanted) && wanted > 0 ? await getChat(user.id, wanted).catch(() => null) : null;
  const log: CreditLogRow[] = !admin && st.ready ? await recentCredits(user.id, 8).catch(() => []) : [];
  return (
    <>
      <div className="page-head"><div><h1>Assistant</h1><p>Tell it what you want done with your links and bio page.</p></div></div>
      {st.needsUpdate ? (
        <div className="notice warn">The assistant needs a database update. {admin ? <>Press Run database updates in <Link href="/admin/domains">Admin &gt; Domains</Link>.</> : "Ask the administrator to run it."}</div>
      ) : !st.agent ? (
        <div className="empty"><h3>The assistant is not set up yet</h3><p>{admin ? <>Add an agent with your provider key in <Link href="/admin/ai">Admin &gt; AI assistant</Link>.</> : "The administrator has not turned it on yet."}</p></div>
      ) : (
        <>
          <AssistantChat key={saved?.chat.id ?? "new"} agentId={st.agent.id} agentName={st.agent.name} cost={admin ? 0 : st.agent.cost} initialCredits={st.credits}
            chats={chats.map((c) => ({ id: c.id, title: c.title, pinned: c.pinned }))} chatId={saved?.chat.id ?? null}
            initialMessages={(saved?.messages ?? []).map((m) => ({ role: m.role, content: m.content, actions: m.actions }))} />
          {log.length > 0 && (
            <section style={{ marginTop: 48 }}>
              <div className="section-title"><h2>Your credits</h2></div>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead><tr><th>When (UTC)</th><th>Change</th><th>Balance</th><th>Why</th></tr></thead>
                  <tbody>
                    {log.map((l) => (
                      <tr key={l.id}><td>{new Date(l.created_at).toISOString().slice(0, 16).replace("T", " ")}</td><td className="num">{l.delta > 0 ? `+${l.delta}` : l.delta}</td><td className="num">{l.balance}</td><td>{l.reason}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
