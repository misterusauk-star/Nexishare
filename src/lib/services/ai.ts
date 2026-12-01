import { exec, query, queryOne } from "../db";
import { decrypt, encrypt } from "../crypto";
import { getBrand } from "../brand";
import { getSetting, setSettings } from "../settings";
import { rateLimit } from "../ratelimit";
import { buildTools, planCall } from "../mcp.ts";
import { callApi } from "../mcp-dispatch";
import {
  ProviderFailure, allowedForAssistant, buildSystem, cleanHistory, driverFor, pickTools, providerError, runLoop,
  type AgentInput, type Provider,
} from "../ai-rules.ts";

export const NEEDS_UPDATE = "The AI assistant needs a database update. The administrator can press Run database updates in Admin > Domains.";

export interface AgentRow {
  id: number; name: string; provider: Provider; base_url: string; model: string; system_prompt: string | null;
  credits_per_message: number; max_tokens: number; enabled: number; is_default: number; created_at: Date;
}

export async function listAgents(): Promise<AgentRow[]> {
  return query<AgentRow>("SELECT id, name, provider, base_url, model, system_prompt, credits_per_message, max_tokens, enabled, is_default, created_at FROM ai_agents ORDER BY is_default DESC, id");
}

/** The agent a chat uses: the one asked for if it is on, otherwise the default, otherwise the first one that is on. */
export async function pickAgent(id?: number): Promise<AgentRow | null> {
  const rows = (await listAgents()).filter((a) => a.enabled);
  return rows.find((a) => a.id === id) ?? rows.find((a) => a.is_default) ?? rows[0] ?? null;
}

export async function saveAgent(id: number | null, input: AgentInput, apiKey: string): Promise<{ ok: true; id: number } | { ok: false; errors: Record<string, string> }> {
  if (!id && apiKey.length < 8) return { ok: false, errors: { api_key: "Paste the API key from your provider." } };
  if (apiKey.length > 500) return { ok: false, errors: { api_key: "That key is too long." } };
  if (id) {
    const cur = await queryOne<{ id: number }>("SELECT id FROM ai_agents WHERE id = ?", [id]);
    if (!cur) return { ok: false, errors: { form: "Agent not found." } };
    await exec(
      "UPDATE ai_agents SET name = ?, provider = ?, base_url = ?, model = ?, system_prompt = ?, credits_per_message = ?, max_tokens = ?, enabled = ?, api_key_enc = IF(?, ?, api_key_enc) WHERE id = ?",
      [input.name, input.provider, input.base_url, input.model, input.system_prompt || null, input.credits_per_message, input.max_tokens, input.enabled ? 1 : 0, apiKey ? 1 : 0, apiKey ? encrypt(apiKey) : "", id],
    );
    return { ok: true, id };
  }
  const first = !(await queryOne<{ id: number }>("SELECT id FROM ai_agents LIMIT 1"));
  const r = await exec(
    "INSERT INTO ai_agents (name, provider, base_url, api_key_enc, model, system_prompt, credits_per_message, max_tokens, enabled, is_default) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [input.name, input.provider, input.base_url, encrypt(apiKey), input.model, input.system_prompt || null, input.credits_per_message, input.max_tokens, input.enabled ? 1 : 0, first ? 1 : 0],
  );
  return { ok: true, id: r.insertId };
}

export async function deleteAgent(id: number): Promise<void> {
  await exec("DELETE FROM ai_agents WHERE id = ?", [id]);
  const left = await queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM ai_agents WHERE is_default = 1");
  if (!Number(left?.n)) await exec("UPDATE ai_agents SET is_default = 1 WHERE enabled = 1 ORDER BY id LIMIT 1");
}

export async function makeDefault(id: number): Promise<void> {
  await exec("UPDATE ai_agents SET is_default = IF(id = ?, 1, 0)", [id]);
}

// ---- Credits ----

export async function signupCredits(): Promise<number> {
  const n = Number(await getSetting("ai_signup_credits"));
  return Number.isInteger(n) && n > 0 ? Math.min(n, 1_000_000) : 0;
}
export async function setSignupCredits(n: number): Promise<void> { await setSettings({ ai_signup_credits: String(n) }); }

async function logCredit(userId: number, delta: number, reason: string, agentId: number | null): Promise<number> {
  const b = await queryOne<{ c: number | null }>("SELECT ai_credits AS c FROM users WHERE id = ?", [userId]);
  const balance = Number(b?.c ?? 0);
  await exec("INSERT INTO ai_credit_log (user_id, delta, balance, reason, agent_id) VALUES (?, ?, ?, ?, ?)", [userId, delta, balance, reason.slice(0, 160), agentId]);
  return balance;
}

/** The balance of an account. An account that never had credits gets the starting credits once, on first use. */
export async function creditsOf(userId: number): Promise<number> {
  const r = await queryOne<{ c: number | null }>("SELECT ai_credits AS c FROM users WHERE id = ?", [userId]);
  if (r && r.c !== null && r.c !== undefined) return Number(r.c);
  const start = await signupCredits();
  const up = await exec("UPDATE users SET ai_credits = ? WHERE id = ? AND ai_credits IS NULL", [start, userId]);
  if (up.affectedRows && start > 0) await logCredit(userId, start, "Starting credits", null);
  const again = await queryOne<{ c: number | null }>("SELECT ai_credits AS c FROM users WHERE id = ?", [userId]);
  return Number(again?.c ?? 0);
}

/** An administrator adds or removes credits. The balance never goes below zero. */
export async function adjustCredits(userId: number, delta: number, reason: string): Promise<{ ok: true; balance: number } | { ok: false; error: string }> {
  await creditsOf(userId);
  const up = await exec("UPDATE users SET ai_credits = ai_credits + ? WHERE id = ? AND ai_credits + ? >= 0", [delta, userId, delta]);
  if (!up.affectedRows) return { ok: false, error: "The balance cannot go below zero." };
  return { ok: true, balance: await logCredit(userId, delta, reason, null) };
}

async function spend(userId: number, cost: number, agentId: number): Promise<boolean> {
  if (cost <= 0) return true;
  const up = await exec("UPDATE users SET ai_credits = ai_credits - ? WHERE id = ? AND ai_credits >= ?", [cost, userId, cost]);
  if (!up.affectedRows) return false;
  await logCredit(userId, -cost, "AI message", agentId);
  return true;
}

async function refund(userId: number, cost: number, agentId: number): Promise<void> {
  if (cost <= 0) return;
  await exec("UPDATE users SET ai_credits = ai_credits + ? WHERE id = ?", [cost, userId]);
  await logCredit(userId, cost, "Refund: the AI provider failed", agentId);
}

export interface CreditLogRow { id: number; delta: number; balance: number; reason: string; created_at: Date }
export async function recentCredits(userId: number, limit = 10): Promise<CreditLogRow[]> {
  return query<CreditLogRow>("SELECT id, delta, balance, reason, created_at FROM ai_credit_log WHERE user_id = ? ORDER BY id DESC LIMIT ?", [userId, limit]);
}
export async function recentCreditsAll(limit = 30): Promise<(CreditLogRow & { email: string; username: string | null })[]> {
  return query("SELECT l.id, l.delta, l.balance, l.reason, l.created_at, u.email, u.username FROM ai_credit_log l JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT ?", [limit]);
}
export async function findAccount(who: string): Promise<{ id: number; email: string; username: string | null } | null> {
  const w = who.trim().toLowerCase();
  if (!w) return null;
  return queryOne("SELECT id, email, username FROM users WHERE email = ? OR username = ? LIMIT 1", [w, w]);
}

// ---- Chat ----

export type ChatResult =
  | { ok: true; reply: string; actions: { tool: string; ok: boolean }[]; credits: number | null; agent: string }
  | { ok: false; status: number; error: string };

async function sendJson(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 45_000);
  try {
    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: ctl.signal, redirect: "error" });
    if (!res.ok) throw new ProviderFailure(providerError(res.status));
    return await res.json();
  } catch (e) {
    if (e instanceof ProviderFailure) throw e;
    throw new ProviderFailure("The AI provider could not be reached. Try again in a minute.");
  } finally { clearTimeout(timer); }
}

/** One chat turn for a signed-in user. Credits are taken first and given back when the provider fails. */
export async function chat(user: { id: number; role: "super_admin" | "user" }, input: { agentId?: number; history: unknown; message: unknown }, origin: string): Promise<ChatResult> {
  const turns = cleanHistory(input.history, input.message);
  if (!turns.ok) return { ok: false, status: 422, error: turns.error };
  let agent: AgentRow | null;
  try { agent = await pickAgent(input.agentId); } catch { return { ok: false, status: 503, error: NEEDS_UPDATE }; }
  if (!agent) return { ok: false, status: 503, error: "The assistant is not set up yet. An administrator needs to add an agent." };
  if (!(await rateLimit(`ai:${user.id}`, 20, 60))) return { ok: false, status: 429, error: "Slow down a little. Try again in a minute." };
  const free = user.role === "super_admin";
  const cost = free ? 0 : agent.credits_per_message;
  if (!free) {
    await creditsOf(user.id);
    if (!(await spend(user.id, cost, agent.id))) return { ok: false, status: 402, error: "You have no credits left. Ask the administrator for more." };
  }
  const key = await queryOne<{ k: string }>("SELECT api_key_enc AS k FROM ai_agents WHERE id = ?", [agent.id]);
  let apiKey = "";
  try { apiKey = decrypt(key?.k ?? ""); } catch { apiKey = ""; }
  if (!apiKey) { await refund(user.id, cost, agent.id); return { ok: false, status: 503, error: "The saved key for this agent cannot be read. The administrator needs to enter it again." }; }
  // The assistant never deletes: text it reads (link titles, messages) could try to talk it into that. Deleting stays a button for the person.
  const all = buildTools().filter((t) => t.endpoint.method !== "DELETE");
  const byName = new Map(all.map((t) => [t.name, t]));
  const brand = await getBrand();
  try {
    const out = await runLoop(turns.turns, {
      driver: driverFor(agent.provider),
      cfg: { base_url: agent.base_url, api_key: apiKey, model: agent.model, max_tokens: agent.max_tokens, system: buildSystem(agent.system_prompt ?? "", brand.name, new Date().toISOString().slice(0, 10)) },
      tools: pickTools(all),
      send: sendJson,
      runTool: async (name, args) => {
        const tool = byName.get(name);
        const plan = tool ? planCall(tool, args) : null;
        if (!plan || !plan.ok) return { text: plan && !plan.ok ? plan.message : "Unknown tool.", isError: true };
        if (tool && !allowedForAssistant(tool.endpoint.method, tool.endpoint.path, plan.plan.body)) return { text: "The assistant cannot delete. Tell the person to delete it themselves in the dashboard.", isError: true };
        try {
          const r = await callApi(plan.plan, { userId: user.id }, new Headers(), origin);
          return { text: r.base64 ? "[an image was created and is not shown here]" : (r.text || JSON.stringify({ status: r.status })), isError: r.status >= 400 };
        } catch { return { text: "The request could not be completed.", isError: true }; }
      },
    });
    return { ok: true, reply: out.reply, actions: out.actions, credits: free ? null : await creditsOf(user.id), agent: agent.name };
  } catch (e) {
    await refund(user.id, cost, agent.id);
    return { ok: false, status: 502, error: e instanceof ProviderFailure ? e.message : "The assistant could not answer. Try again." };
  }
}

/** For the dashboard: is the assistant ready, and how many credits does this account have. */
export async function assistantState(user: { id: number; role: "super_admin" | "user" }): Promise<{ ready: boolean; needsUpdate: boolean; agent: { id: number; name: string; cost: number } | null; credits: number | null }> {
  try {
    const a = await pickAgent();
    const credits = user.role === "super_admin" ? null : await creditsOf(user.id);
    return { ready: !!a, needsUpdate: false, agent: a ? { id: a.id, name: a.name, cost: a.credits_per_message } : null, credits };
  } catch { return { ready: false, needsUpdate: true, agent: null, credits: null }; }
}
