import test from "node:test";
import assert from "node:assert/strict";
import { API_ENDPOINTS } from "../src/lib/api-index.ts";
import { NAMES, buildTools, handleRpc, planCall, toToolResult, type RpcContext } from "../src/lib/mcp.ts";
import { pkceMatches, validRedirectUri, redirectAllowed, parseRegistration, withParams, isChallenge } from "../src/lib/oauth-rules.ts";
import { createHash } from "node:crypto";

const tools = buildTools();
const calls: unknown[] = [];
const ctx: RpcContext = {
  tools, serverName: "x", serverVersion: "1", instructions: "i",
  call: async (p) => { calls.push(p); return { status: 200, contentType: "application/json", text: '{"data":[]}' }; },
};

test("every API endpoint is a tool with a readable name, and names are unique", () => {
  assert.equal(tools.length, API_ENDPOINTS.length);
  assert.equal(new Set(tools.map((t) => t.name)).size, tools.length);
  for (const t of tools) assert.match(t.name, /^[a-z][a-z0-9_]*$/, t.name);
  for (const e of API_ENDPOINTS) assert.ok(NAMES[`${e.method} ${e.path}`], `no tool name written for ${e.method} ${e.path}`);
});

test("tool arguments become the API request", () => {
  const upd = tools.find((t) => t.name === "update_link")!;
  const p = planCall(upd, { id: 12, body: { enabled: false } });
  assert.ok(p.ok && p.plan.path === "/links/12" && p.plan.method === "PATCH");
  assert.ok(!planCall(upd, { id: "12; DROP" }).ok);
  assert.ok(!planCall(upd, { id: -1 }).ok);
  const list = tools.find((t) => t.name === "list_links")!;
  const l = planCall(list, { query: { q: "a b", limit: 5, skip: { x: 1 } } });
  assert.ok(l.ok && l.plan.query === "q=a+b&limit=5" && l.plan.body === undefined);
  assert.ok(!planCall(tools.find((t) => t.name === "create_link")!, { body: [1] }).ok);
});

test("JSON-RPC: initialize, list, call, errors, notifications", async () => {
  const init = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }, ctx);
  assert.equal((init!.result as { protocolVersion: string }).protocolVersion, "2025-03-26");
  const old = await handleRpc({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999" } }, ctx);
  assert.equal((old!.result as { protocolVersion: string }).protocolVersion, "2025-06-18");
  const list = await handleRpc({ jsonrpc: "2.0", id: 3, method: "tools/list" }, ctx);
  assert.equal((list!.result as { tools: unknown[] }).tools.length, tools.length);
  const call = await handleRpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "get_link", arguments: { id: 3 } } }, ctx);
  assert.equal((call!.result as { isError: boolean }).isError, false);
  assert.equal((calls.at(-1) as { path: string }).path, "/links/3");
  assert.equal((await handleRpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "nope" } }, ctx))!.error!.code, -32602);
  assert.equal((await handleRpc({ jsonrpc: "2.0", id: 6, method: "zzz" }, ctx))!.error!.code, -32601);
  assert.equal(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, ctx), null);
  assert.equal((await handleRpc({ id: 7, method: "ping" } as never, ctx))!.error!.code, -32600);
});

test("API failures come back as tool errors, images as image content", () => {
  assert.equal(toToolResult({ status: 422, contentType: "application/json", text: '{"error":{}}' }).isError, true);
  assert.equal((toToolResult({ status: 200, contentType: "image/png", base64: "AAA" }).content[0] as { type: string }).type, "image");
  assert.match((toToolResult({ status: 204, contentType: "", text: "" }).content[0] as { text: string }).text, /"ok":true/);
});

test("PKCE needs S256 and a long verifier", () => {
  const v = "a".repeat(50);
  const c = createHash("sha256").update(v).digest("base64url");
  assert.ok(pkceMatches(v, c));
  assert.ok(!pkceMatches(v, c.replace(/.$/, "A")));
  assert.ok(!pkceMatches("short", c));
  assert.ok(isChallenge(c));
  assert.ok(!isChallenge("plain"));
});

test("redirect URIs: https, loopback http and app schemes only", () => {
  for (const ok of ["https://claude.ai/api/mcp/auth_callback", "http://localhost:8080/cb", "http://127.0.0.1/cb", "cursor://anysphere.cursor/oauth"]) assert.ok(validRedirectUri(ok), ok);
  for (const bad of ["http://evil.com/cb", "javascript:alert(1)", "https://a.com/cb#x", "https://u:p@a.com/cb", "data:text/html,x", "/relative", "file:///etc/passwd"]) assert.ok(!validRedirectUri(bad), bad);
  assert.ok(redirectAllowed(["https://a.com/cb"], "https://a.com/cb"));
  assert.ok(!redirectAllowed(["https://a.com/cb"], "https://a.com/cb2"));
  assert.ok(redirectAllowed(["http://localhost:3000/cb"], "http://localhost:9999/cb"));
  assert.ok(!redirectAllowed(["http://localhost:3000/cb"], "http://localhost:9999/other"));
});

test("client registration and redirect building", () => {
  assert.ok(parseRegistration({ client_name: "Claude", redirect_uris: ["https://claude.ai/cb"] }).ok);
  assert.ok(!parseRegistration({ redirect_uris: [] }).ok);
  assert.ok(!parseRegistration({ redirect_uris: ["http://evil.com"] }).ok);
  const r = parseRegistration({ client_name: "<b>x</b>\n", redirect_uris: ["https://a.com/cb"] });
  assert.ok(r.ok && !/[<>\n]/.test(r.value.name));
  assert.equal(withParams("https://a.com/cb?x=1", { code: "c", state: "s", none: undefined }), "https://a.com/cb?x=1&code=c&state=s");
});

import fs from "node:fs";
import path from "node:path";
import { routeFileFor } from "../src/lib/api-index.ts";
import { decideHost, classifyPath } from "../src/lib/host-policy.ts";

test("every endpoint can be dispatched in-process (loader exists for its route file)", () => {
  const src = fs.readFileSync(path.join(import.meta.dirname, "..", "src", "lib", "mcp-dispatch.ts"), "utf8");
  for (const e of API_ENDPOINTS) assert.ok(src.includes(`"${routeFileFor(e.path)}":`), `no loader for ${e.path}`);
});

test("host rules for the MCP server and OAuth endpoints", () => {
  const base = { defaultHost: "link.example.com", activeHosts: ["link.example.com"], appHost: "example.com" };
  assert.equal(classifyPath("/mcp"), "mcp");
  assert.equal(classifyPath("/oauth/token"), "mcp");
  assert.equal(classifyPath("/oauth/register"), "mcp");
  assert.equal(classifyPath("/oauth/authorize"), "page");
  // No MCP domain yet: the main domain serves it, nobody else.
  assert.deepEqual(decideHost({ ...base, host: "example.com", pathname: "/mcp" }), { kind: "allow" });
  assert.deepEqual(decideHost({ ...base, host: "link.example.com", pathname: "/mcp" }), { kind: "notfound" });
  // With an MCP domain: only it serves /mcp and the token endpoints; sign-in and consent stay on the main domain.
  const withMcp = { ...base, mcpHosts: ["mcp.example.com"] };
  assert.deepEqual(decideHost({ ...withMcp, host: "mcp.example.com", pathname: "/mcp" }), { kind: "allow" });
  assert.deepEqual(decideHost({ ...withMcp, host: "mcp.example.com", pathname: "/oauth/token" }), { kind: "allow" });
  assert.deepEqual(decideHost({ ...withMcp, host: "example.com", pathname: "/mcp" }), { kind: "notfound" });
  assert.deepEqual(decideHost({ ...withMcp, host: "mcp.example.com", pathname: "/.well-known/oauth-authorization-server" }), { kind: "allow" });
  assert.deepEqual(decideHost({ ...withMcp, host: "mcp.example.com", pathname: "/oauth/authorize" }), { kind: "redirect", host: "example.com" });
  assert.deepEqual(decideHost({ ...withMcp, host: "mcp.example.com", pathname: "/api/v1/links" }), { kind: "notfound" });
  assert.deepEqual(decideHost({ ...withMcp, host: "mcp.example.com", pathname: "/somebio" }), { kind: "notfound" });
  assert.deepEqual(decideHost({ ...withMcp, host: "example.com", pathname: "/oauth/authorize" }), { kind: "allow" });
});

test("the bare MCP address in a browser goes to the guide on the main domain", () => {
  const c = { defaultHost: "link.example.com", activeHosts: ["link.example.com"], appHost: "example.com", mcpHosts: ["mcp.example.com"] };
  assert.deepEqual(decideHost({ ...c, host: "mcp.example.com", pathname: "/" }), { kind: "redirect", host: "example.com", path: "/features/ai-apps" });
  assert.deepEqual(decideHost({ ...c, host: "mcp.example.com", pathname: "/login" }), { kind: "redirect", host: "example.com" });
});

import { FEATURES, featureBySlug } from "../src/lib/site-features.ts";
import { marketingPaths } from "../src/lib/seo-pages.ts";
import { isReservedRoute } from "../src/lib/slug-rules.ts";

test("feature pages: unique slugs, complete content, in the sitemap list, and the route names are reserved", () => {
  assert.equal(new Set(FEATURES.map((f) => f.slug)).size, FEATURES.length);
  for (const f of FEATURES) {
    assert.ok(f.name && f.summary && f.answer && f.faq.length, f.slug);
    assert.ok(f.slug === "ai-apps" || f.sections.length > 0, `${f.slug} has no content`);
    assert.ok(f.description.length <= 200, `${f.slug} description too long`);
    assert.ok(marketingPaths().some((p) => p.path === `/features/${f.slug}`), f.slug);
  }
  assert.ok(featureBySlug("ai-apps"));
  for (const seg of ["features", "mcp", "oauth"]) assert.ok(isReservedRoute(seg), seg);
});

import { newClientId, isClientId } from "../src/lib/oauth-rules.ts";
test("client ids fit the CHAR(32) column and pass the lookup check", () => {
  for (let i = 0; i < 20; i++) { const id = newClientId(); assert.equal(id.length, 32); assert.ok(isClientId(id)); }
  assert.ok(isClientId("AbCdEfGhIjKlMnOpQrStUv")); // 22 characters from the first release
  assert.ok(!isClientId("short") && !isClientId("x".repeat(33)) && !isClientId("a b"));
});
