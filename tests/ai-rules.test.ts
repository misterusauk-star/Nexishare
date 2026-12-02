import test from "node:test";
import assert from "node:assert/strict";
import { anthropicDriver, buildSystem, cleanHistory, openaiDriver, parseAgentInput, parseCreditChange, runLoop, type LoopDeps } from "../src/lib/ai-rules.ts";

test("agent form: defaults, https only", () => {
  const ok = parseAgentInput({ name: "Helper", provider: "anthropic", model: "claude-sonnet-5-5" });
  assert.ok(ok.ok && ok.value.base_url === "https://api.anthropic.com" && ok.value.credits_per_message === 1);
  const bad = parseAgentInput({ name: "H", provider: "x", model: "a", base_url: "http://x.com" });
  assert.ok(!bad.ok && bad.errors.name && bad.errors.provider && bad.errors.model);
  const http = parseAgentInput({ name: "Helper", provider: "openai", model: "gpt-x", base_url: "http://example.com/v1" });
  assert.ok(!http.ok && http.errors.base_url);
  const trail = parseAgentInput({ name: "Helper", provider: "openai", model: "gpt-x", base_url: "https://example.com/v1/" });
  assert.ok(trail.ok && trail.value.base_url === "https://example.com/v1");
});

test("credit changes", () => {
  assert.deepEqual(parseCreditChange(" 50 "), { ok: true, value: 50 });
  assert.deepEqual(parseCreditChange("-10"), { ok: true, value: -10 });
  assert.equal(parseCreditChange("0").ok, false);
  assert.equal(parseCreditChange("1.5").ok, false);
  assert.equal(parseCreditChange("99999999").ok, false);
});

test("history is cleaned and alternates", () => {
  const r = cleanHistory([{ role: "assistant", content: "hi" }, { role: "user", content: "a" }, { role: "user", content: "b" }, { role: "assistant", content: "c" }, { role: "system", content: "x" }], "next");
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual(r.turns.map((t) => t.role), ["user", "assistant", "user"]);
  assert.equal(cleanHistory([], "  ").ok, false);
  assert.equal(cleanHistory([], "x".repeat(5000)).ok, false);
});

test("system prompt keeps the base rules", () => {
  assert.match(buildSystem("Be brief.", "OpenBio", "2026-11-30"), /confirm[\s\S]*Be brief\./);
});

function deps(driver: LoopDeps["driver"], replies: unknown[]): LoopDeps & { sent: unknown[]; ran: string[] } {
  const sent: unknown[] = []; const ran: string[] = [];
  return {
    driver, sent, ran,
    cfg: { base_url: "https://x.test", api_key: "k", model: "m", system: "s", max_tokens: 100 },
    tools: [{ name: "list_links", description: "d", inputSchema: { type: "object" } }],
    send: async (_u, _h, body) => { sent.push(JSON.parse(JSON.stringify(body))); return replies.shift(); },
    runTool: async (n) => { ran.push(n); return { text: "[]", isError: false }; },
  };
}

test("anthropic loop: tool call then answer", async () => {
  const d = deps(anthropicDriver, [
    { content: [{ type: "text", text: "Looking" }, { type: "tool_use", id: "t1", name: "list_links", input: {} }] },
    { content: [{ type: "text", text: "You have none." }] },
  ]);
  const r = await runLoop([{ role: "user", content: "my links?" }], d);
  assert.equal(r.reply, "You have none.");
  assert.deepEqual(r.actions, [{ tool: "list_links", ok: true }]);
  const second = d.sent[1] as { messages: { role: string; content: unknown }[] };
  assert.equal(second.messages.at(-1)?.role, "user");
  assert.match(JSON.stringify(second.messages.at(-1)), /tool_result/);
});

test("openai loop: tool call then answer, unknown tool is refused", async () => {
  const d = deps(openaiDriver, [
    { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "list_links", arguments: "{}" } }, { id: "c2", type: "function", function: { name: "rm_rf", arguments: "{}" } }] } }] },
    { choices: [{ message: { role: "assistant", content: "Done." } }] },
  ]);
  const r = await runLoop([{ role: "user", content: "x" }], d);
  assert.equal(r.reply, "Done.");
  assert.deepEqual(d.ran, ["list_links"]);
  const second = d.sent[1] as { messages: { role: string }[] };
  assert.equal(second.messages.filter((m) => m.role === "tool").length, 2);
});

test("loop stops after the round limit", async () => {
  const call = { content: [{ type: "tool_use", id: "t", name: "list_links", input: {} }] };
  const d = deps(anthropicDriver, Array.from({ length: 20 }, () => call));
  const r = await runLoop([{ role: "user", content: "x" }], d);
  assert.match(r.reply, /too many steps/);
  assert.equal(d.sent.length, 7);
});

import { allowedForAssistant } from "../src/lib/ai-rules.ts";
test("the assistant cannot delete", () => {
  assert.equal(allowedForAssistant("DELETE", "/links/{id}", undefined), false);
  assert.equal(allowedForAssistant("POST", "/links/bulk/action", { action: "delete", ids: [1] }), false);
  assert.equal(allowedForAssistant("POST", "/links/bulk/action", { action: "disable", ids: [1] }), true);
  assert.equal(allowedForAssistant("GET", "/links", undefined), true);
});

import { chatTitle, parseChatTitle } from "../src/lib/ai-rules.ts";
test("chat titles", () => {
  assert.equal(chatTitle("  make   a short\nlink  "), "make a short link");
  assert.equal(chatTitle(""), "New chat");
  assert.ok(chatTitle("x".repeat(200)).length <= 60);
  assert.deepEqual(parseChatTitle("  My  chat "), { ok: true, title: "My chat" });
  assert.equal(parseChatTitle("   ").ok, false);
  assert.equal(parseChatTitle("x".repeat(81)).ok, false);
});
