import { exec, query, queryOne } from "../db";
import { MAX_CHATS, MAX_CHAT_MESSAGES, MAX_HISTORY, chatTitle, type ChatTurn } from "../ai-rules.ts";

export interface ChatRow { id: number; title: string; pinned: boolean; updated_at: Date }
export interface StoredMessage { id: number; role: "user" | "assistant"; content: string; actions: { tool: string; ok: boolean }[] }

export async function listChats(userId: number): Promise<ChatRow[]> {
  const rows = await query<{ id: number; title: string; pinned: number; updated_at: Date }>(
    "SELECT id, title, pinned, updated_at FROM ai_chats WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC, id DESC LIMIT 100", [userId]);
  return rows.map((r) => ({ id: Number(r.id), title: r.title, pinned: !!r.pinned, updated_at: r.updated_at }));
}

export async function getChat(userId: number, id: number): Promise<{ chat: ChatRow; messages: StoredMessage[] } | null> {
  const c = await queryOne<{ id: number; title: string; pinned: number; updated_at: Date }>("SELECT id, title, pinned, updated_at FROM ai_chats WHERE id = ? AND user_id = ?", [id, userId]);
  if (!c) return null;
  const rows = await query<{ id: number; role: string; content: string; actions: string | null }>(
    "SELECT id, role, content, actions FROM ai_chat_messages WHERE chat_id = ? ORDER BY id DESC LIMIT 200", [id]);
  const messages = rows.reverse().map((m) => {
    let actions: StoredMessage["actions"] = [];
    try { const a = m.actions ? JSON.parse(m.actions) : []; if (Array.isArray(a)) actions = a.filter((x) => x && typeof x.tool === "string").map((x) => ({ tool: String(x.tool), ok: !!x.ok })); } catch { /* none */ }
    return { id: Number(m.id), role: (m.role === "assistant" ? "assistant" : "user") as "user" | "assistant", content: m.content, actions };
  });
  return { chat: { id: Number(c.id), title: c.title, pinned: !!c.pinned, updated_at: c.updated_at }, messages };
}

/** The last turns of a chat, for the model. */
export const turnsOf = (messages: StoredMessage[]): ChatTurn[] => messages.slice(-MAX_HISTORY).map((m) => ({ role: m.role, content: m.content }));

/** Saves one exchange. A new chat is made when chatId is null; old unpinned chats beyond the limit are removed. */
export async function saveExchange(userId: number, chatId: number | null, user: string, assistant: string, actions: { tool: string; ok: boolean }[]): Promise<number | null> {
  let id = chatId;
  if (id === null) {
    const r = await exec("INSERT INTO ai_chats (user_id, title) VALUES (?, ?)", [userId, chatTitle(user)]);
    id = Number(r.insertId);
    await exec("DELETE FROM ai_chat_messages WHERE chat_id IN (SELECT id FROM (SELECT id FROM ai_chats WHERE user_id = ? AND pinned = 0 ORDER BY updated_at DESC, id DESC LIMIT 18446744073709551615 OFFSET ?) old)", [userId, MAX_CHATS]);
    await exec("DELETE FROM ai_chats WHERE id IN (SELECT id FROM (SELECT id FROM ai_chats WHERE user_id = ? AND pinned = 0 ORDER BY updated_at DESC, id DESC LIMIT 18446744073709551615 OFFSET ?) old)", [userId, MAX_CHATS]);
  }
  await exec("INSERT INTO ai_chat_messages (chat_id, role, content, actions) VALUES (?, 'user', ?, NULL), (?, 'assistant', ?, ?)", [id, user, id, assistant, actions.length ? JSON.stringify(actions) : null]);
  await exec("UPDATE ai_chats SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [id]);
  // Keep one chat from growing forever: drop the oldest messages beyond the limit.
  await exec("DELETE FROM ai_chat_messages WHERE chat_id = ? AND id NOT IN (SELECT id FROM (SELECT id FROM ai_chat_messages WHERE chat_id = ? ORDER BY id DESC LIMIT ?) keep)", [id, id, MAX_CHAT_MESSAGES]);
  return id;
}

export async function setPinned(userId: number, id: number, pinned: boolean): Promise<void> {
  await exec("UPDATE ai_chats SET pinned = ? WHERE id = ? AND user_id = ?", [pinned ? 1 : 0, id, userId]);
}
export async function renameChat(userId: number, id: number, title: string): Promise<void> {
  await exec("UPDATE ai_chats SET title = ? WHERE id = ? AND user_id = ?", [title, id, userId]);
}
export async function deleteChat(userId: number, id: number): Promise<void> {
  await exec("DELETE FROM ai_chat_messages WHERE chat_id IN (SELECT id FROM (SELECT id FROM ai_chats WHERE id = ? AND user_id = ?) own)", [id, userId]);
  await exec("DELETE FROM ai_chats WHERE id = ? AND user_id = ?", [id, userId]);
}
/** Deletes every chat that is not pinned. */
export async function deleteUnpinned(userId: number): Promise<void> {
  await exec("DELETE FROM ai_chat_messages WHERE chat_id IN (SELECT id FROM (SELECT id FROM ai_chats WHERE user_id = ? AND pinned = 0) own)", [userId]);
  await exec("DELETE FROM ai_chats WHERE user_id = ? AND pinned = 0", [userId]);
}
