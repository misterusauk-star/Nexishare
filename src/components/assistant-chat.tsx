"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Send, Plus, Pin, PinOff, Pencil, Trash2 } from "lucide-react";
import { clearChatsAction, deleteChatAction, pinChatAction, renameChatAction } from "@/app/actions/ai-chats";

interface Msg { role: "user" | "assistant"; content: string; actions?: { tool: string; ok: boolean }[]; error?: boolean }
export interface ChatItem { id: number; title: string; pinned: boolean }

const IDEAS = [
  "Show my five most clicked links this month",
  "Make a short link for https://example.com and call it summer",
  "Which of my links are not working?",
];

const label = (t: string) => t.replace(/_/g, " ");

export function AssistantChat({ agentId, agentName, cost, initialCredits, chats, chatId, initialMessages }: {
  agentId: number; agentName: string; cost: number; initialCredits: number | null;
  chats: ChatItem[]; chatId: number | null; initialMessages: Msg[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [msgs, setMsgs] = useState<Msg[]>(initialMessages);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [credits, setCredits] = useState<number | null>(initialCredits);
  const [find, setFind] = useState("");
  const [note, setNote] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs, busy]);

  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    return q ? chats.filter((c) => c.title.toLowerCase().includes(q)) : chats;
  }, [chats, find]);

  async function send(raw: string) {
    const message = raw.trim();
    if (!message || busy) return;
    const history = chatId ? undefined : msgs.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    setMsgs((m) => [...m, { role: "user", content: message }]);
    setText("");
    setBusy(true);
    try {
      const res = await fetch("/api/ai/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message, history, agent_id: agentId, chat_id: chatId ?? undefined }) });
      const j = (await res.json().catch(() => ({}))) as { reply?: string; error?: string; actions?: Msg["actions"]; credits?: number | null; chat_id?: number | null };
      if (!res.ok || !j.reply) {
        setMsgs((m) => [...m, { role: "assistant", content: j.error ?? "Something went wrong. Try again.", error: true }]);
        if (res.status === 402) setCredits(0);
      } else {
        setMsgs((m) => [...m, { role: "assistant", content: j.reply as string, actions: j.actions }]);
        if (j.credits !== undefined) setCredits(j.credits);
        if (!chatId && j.chat_id) router.replace(`/dashboard/assistant?chat=${j.chat_id}`); else router.refresh();
      }
    } catch {
      setMsgs((m) => [...m, { role: "assistant", content: "Could not reach the server. Check your connection and try again.", error: true }]);
    } finally { setBusy(false); }
  }

  function rename(c: ChatItem) {
    const t = window.prompt("Chat name", c.title);
    if (t === null) return;
    startTransition(async () => {
      const r = await renameChatAction(c.id, t);
      setNote(r.error ?? "");
      router.refresh();
    });
  }
  function remove(c: ChatItem) {
    if (!window.confirm(`Delete the chat "${c.title}"? This cannot be undone.`)) return;
    startTransition(async () => { await deleteChatAction(c.id); if (c.id === chatId) router.replace("/dashboard/assistant"); else router.refresh(); });
  }
  function clearAll() {
    if (!window.confirm("Delete every chat that is not pinned? This cannot be undone.")) return;
    startTransition(async () => { await clearChatsAction(); router.replace("/dashboard/assistant"); router.refresh(); });
  }

  const out = credits !== null && cost > 0 && credits < cost;
  return (
    <div className="chat-layout">
      <aside className="chat-side" aria-label="Your chats">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <Link className="btn btn-sm btn-primary" href="/dashboard/assistant"><Plus className="icon" aria-hidden="true" /> New chat</Link>
          {chats.some((c) => !c.pinned) && <button type="button" className="btn btn-sm btn-ghost" onClick={clearAll} disabled={pending}>Clear unpinned</button>}
        </div>
        {chats.length > 4 && (<><label htmlFor="chat-find" className="sr-only">Search chats</label><input id="chat-find" className="input" type="search" placeholder="Search chats" value={find} onChange={(e) => setFind(e.target.value)} /></>)}
        {note && <p className="err" role="alert">{note}</p>}
        {chats.length === 0 ? <p className="small muted">Your chats are saved here.</p> : shown.length === 0 ? <p className="small muted">No chat matches.</p> : (
          <ul className="chat-list">
            {shown.map((c) => (
              <li key={c.id} className={c.id === chatId ? "on" : undefined}>
                <Link href={`/dashboard/assistant?chat=${c.id}`} aria-current={c.id === chatId ? "page" : undefined} className="chat-title">
                  {c.pinned && <Pin className="icon" aria-label="Pinned" />}<span>{c.title}</span>
                </Link>
                <span className="chat-tools">
                  <button type="button" className="btn btn-icon btn-ghost" aria-label={c.pinned ? `Unpin ${c.title}` : `Pin ${c.title}`} title={c.pinned ? "Unpin" : "Pin"} disabled={pending} onClick={() => startTransition(async () => { await pinChatAction(c.id, !c.pinned); router.refresh(); })}>{c.pinned ? <PinOff className="icon" /> : <Pin className="icon" />}</button>
                  <button type="button" className="btn btn-icon btn-ghost" aria-label={`Rename ${c.title}`} title="Rename" disabled={pending} onClick={() => rename(c)}><Pencil className="icon" /></button>
                  <button type="button" className="btn btn-icon btn-ghost" aria-label={`Delete ${c.title}`} title="Delete" disabled={pending} onClick={() => remove(c)}><Trash2 className="icon" /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <div className="chat">
        <div className="chat-meta small muted">
          <span>{agentName}</span>
          <span>{credits === null ? "No credit limit" : <><span className="num">{credits.toLocaleString("en-US")}</span> credits{cost > 0 ? `, ${cost} per message` : ""}</>}</span>
        </div>
        <div className="chat-log" role="log" aria-live="polite" aria-label="Conversation">
          {msgs.length === 0 && (
            <div className="empty">
              <h3>Ask in plain words</h3>
              <p>The assistant can create and edit links, change your bio page and read your stats. It never deletes anything. Your chats are saved on the left.</p>
              <div className="row" style={{ flexWrap: "wrap" }}>
                {IDEAS.map((i) => <button key={i} type="button" className="btn btn-sm" onClick={() => setText(i)}>{i}</button>)}
              </div>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={i} className={`msg msg-${m.role}${m.error ? " msg-error" : ""}`}>
              <div className="msg-who small muted">{m.role === "user" ? "You" : agentName}</div>
              <div className="msg-body">{m.content}</div>
              {m.actions && m.actions.length > 0 && (
                <div className="msg-actions small muted">Used: {m.actions.map((a, k) => <span key={k} className={`badge ${a.ok ? "good" : "bad"}`}>{label(a.tool)}{a.ok ? "" : " failed"}</span>)}</div>
              )}
            </div>
          ))}
          {busy && <div className="msg msg-assistant"><div className="msg-who small muted">{agentName}</div><div className="msg-body muted">Working on it...</div></div>}
          <div ref={end} />
        </div>
        {out && <div className="notice warn">You do not have enough credits for another message. They reset at the start of next month, or you can <Link href="/dashboard/billing">change your plan</Link>.</div>}
        <form className="chat-form" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          <label htmlFor="chat-input" className="sr-only">Message</label>
          <textarea id="chat-input" className="input" rows={2} value={text} maxLength={4000} placeholder="Write a message" disabled={busy || out}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
          <button type="submit" className="btn btn-primary" disabled={busy || out || !text.trim()}><Send className="icon" aria-hidden="true" /> Send</button>
        </form>
      </div>
    </div>
  );
}
