"use server";

import { revalidatePath } from "next/cache";
import { audit, requireAdmin } from "@/lib/auth";
import { parseAgentInput, parseCreditChange } from "@/lib/ai-rules.ts";
import { adjustCredits, deleteAgent, testAgent, findAccount, makeDefault, NEEDS_UPDATE, saveAgent } from "@/lib/services/ai";
import type { FormState } from "@/components/client";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const raw = (fd: FormData) => Object.fromEntries(fd.entries());

/** Add an agent (id 0) or change one. An empty key box keeps the saved key. */
export async function saveAgentAction(id: number, _: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const p = parseAgentInput(raw(fd));
  if (!p.ok) return { errors: p.errors };
  let savedId = 0;
  try {
    const r = await saveAgent(id || null, p.value, s(fd, "api_key"));
    if (!r.ok) return { errors: r.errors };
    savedId = r.id;
    await audit(me.id, id ? "ai.agent.update" : "ai.agent.create", String(r.id), { name: p.value.name, provider: p.value.provider, model: p.value.model });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return { errors: { form: /doesn't exist|Unknown column|ER_NO_SUCH_TABLE|ER_BAD_FIELD/i.test(msg) ? NEEDS_UPDATE : "Could not save the agent. Try again." } };
  }
  revalidatePath("/admin/ai");
  // Always finish with a clear answer: saved, and whether the provider accepted the key.
  const t = await testAgent(savedId).catch(() => ({ ok: false as const, error: "The test could not run." }));
  const what = id ? "Agent saved." : "Agent added.";
  return t.ok
    ? { ok: true, message: `${what} Test message to ${p.value.model} worked. The assistant is ready.` }
    : { ok: true, warn: true, message: `${what} But the test message failed: ${t.error}` };
}

export async function deleteAgentAction(id: number): Promise<void> {
  const me = await requireAdmin();
  await deleteAgent(id);
  await audit(me.id, "ai.agent.delete", String(id));
  revalidatePath("/admin/ai");
}

export async function makeDefaultAgentAction(id: number): Promise<void> {
  const me = await requireAdmin();
  await makeDefault(id);
  await audit(me.id, "ai.agent.default", String(id));
  revalidatePath("/admin/ai");
}

/** Give or take credits from one account, found by email or username. */
export async function grantCreditsAction(_: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const c = parseCreditChange(s(fd, "amount"));
  if (!c.ok) return { errors: { amount: c.error } };
  try {
    const u = await findAccount(s(fd, "who"));
    if (!u) return { errors: { who: "No account has that email or username." } };
    const r = await adjustCredits(u.id, c.value, s(fd, "reason") || (c.value > 0 ? "Added by an administrator" : "Removed by an administrator"));
    if (!r.ok) return { errors: { amount: r.error } };
    await audit(me.id, "ai.credits", String(u.id), { delta: c.value, balance: r.balance });
    revalidatePath("/admin/ai");
    return { ok: true, message: `${u.email} now has ${r.balance.toLocaleString("en-US")} credits.` };
  } catch { return { errors: { form: NEEDS_UPDATE } }; }
}
