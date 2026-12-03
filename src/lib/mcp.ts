/**
 * Model Context Protocol server logic (Streamable HTTP, JSON responses, no sessions). DB-free: the route supplies a
 * `call` function that runs an API request as the signed-in key, so every API rule (limits, pause, read-only) applies.
 * Every entry of API_ENDPOINTS becomes one tool, so a new API endpoint shows up in MCP without extra work.
 */
import { API_ENDPOINTS, type ApiEndpoint } from "./api-index.ts";

export const SUPPORTED_PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];

/** Tool name and a hint on the fields that matter. Keyed "METHOD /path". A test checks that every endpoint has a name. */
export const NAMES: Record<string, { name: string; hint?: string }> = {
  "POST /links": { name: "create_link", hint: "body: target_url (required unless a device URL is given), slug, title, password, expires_at / expires_in ('7d'), starts_at, max_clicks, enabled, tags, domain, ios_url, android_url, utm_source, utm_medium, utm_campaign." },
  "GET /links": { name: "list_links", hint: "query: q (search), status (active|scheduled|expired|disabled|broken), tag, limit (max 100), page." },
  "GET /links/{id}": { name: "get_link" },
  "PATCH /links/{id}": { name: "update_link", hint: "body: only the fields to change. null clears a date, '' removes a password, enabled:false pauses." },
  "DELETE /links/{id}": { name: "delete_link", hint: "Deletes the link and its clicks. Ask the person to confirm first." },
  "POST /links/{id}/duplicate": { name: "duplicate_link", hint: "body: slug (optional new short name)." },
  "GET /links/{id}/routes": { name: "get_link_device_routes" },
  "GET /links/{id}/qr": { name: "get_link_qr", hint: "query: format (svg|png), size." },
  "GET /links/{id}/geo": { name: "get_link_country_routes" },
  "PUT /links/{id}/geo": { name: "set_link_country_routes", hint: "body: routes: [{country:'US', url:'https://...'}]. Replaces all routes; an empty list removes them. A link cannot have both device URLs and country routes." },
  "POST /links/{id}/check": { name: "check_link_destination" },
  "POST /links/bulk": { name: "create_links_bulk", hint: "body: links: [ {target_url, slug?, title?}, ... ] up to 50." },
  "POST /links/import": { name: "import_links_csv", hint: "body: csv: \"url,slug,title\\nhttps://example.com,promo,Promo\" up to 200 rows. First row names the columns; url is required." },
  "POST /links/bulk/action": { name: "bulk_link_action", hint: "body: ids: [..] up to 200, action: enable|disable|delete." },
  "POST /links/bulk/tag": { name: "bulk_tag_links", hint: "body: action (\"add_tag\" or \"remove_tag\"), tag (one tag), ids: [..] up to 200." },
  "GET /account/plan": { name: "get_plan" },
  "GET /account/ai": { name: "get_ai_credits" },
  "GET /links/export": { name: "export_links_csv" },
  "GET /links/{id}/stats": { name: "get_link_stats", hint: "query: days (7|30|90), compare (true for the previous period)." },
  "GET /stats": { name: "get_account_stats", hint: "query: days (7|30|90), compare." },
  "GET /page": { name: "get_bio_page" },
  "PATCH /page": { name: "update_bio_page", hint: "body: display_name, bio, theme (template id), published, socials: {instagram: 'url'}, ..." },
  "GET /page/blocks": { name: "list_bio_blocks" },
  "POST /page/blocks": { name: "add_bio_block", hint: "body: type (link|header|text|contact_form|product|embed|vcard|subscribe|poll; subscribe collects emails), title, url, description, button, featured, enabled." },
  "GET /page/blocks/{id}": { name: "get_bio_block" },
  "PATCH /page/blocks/{id}": { name: "update_bio_block", hint: "body: only the fields to change." },
  "DELETE /page/blocks/{id}": { name: "delete_bio_block" },
  "POST /page/blocks/order": { name: "reorder_bio_blocks", hint: "body: ids: [block ids in the new order]." },
  "GET /page/blocks/{id}/votes": { name: "get_poll_results" },
  "GET /page/subscribers": { name: "list_subscribers", hint: "query: limit (max 100), page, format=csv for every address." },
  "DELETE /page/subscribers/{id}": { name: "delete_subscriber" },
  "GET /page/snapshots": { name: "list_page_snapshots" },
  "POST /page/snapshots": { name: "save_page_snapshot", hint: "body: label (optional)." },
  "POST /page/snapshots/{id}/restore": { name: "restore_page_snapshot", hint: "Changes the live page. Ask the person to confirm first." },
  "DELETE /page/snapshots/{id}": { name: "delete_page_snapshot" },
  "GET /page/templates": { name: "list_page_templates" },
  "POST /page/template": { name: "apply_page_template", hint: "body: id (template), starter_content (boolean)." },
  "GET /account/limits": { name: "get_account_limits" },
  "GET /account/notifications": { name: "get_notification_settings" },
  "PATCH /account/notifications": { name: "update_notification_settings", hint: "body: weekly_report, health_alerts (booleans)." },
  "GET /domains": { name: "list_domains" },
};

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { title: string; readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
  endpoint: ApiEndpoint;
}

const DESTRUCTIVE = new Set(["DELETE"]);

export function buildTools(endpoints: ApiEndpoint[] = API_ENDPOINTS): McpTool[] {
  return endpoints.map((e) => {
    const meta = NAMES[`${e.method} ${e.path}`];
    const name = meta?.name ?? `${e.method.toLowerCase()}_${e.path.replace(/\{id\}/g, "id").replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "")}`;
    const props: Record<string, unknown> = {};
    const required: string[] = [];
    if (e.path.includes("{id}")) {
      props.id = { type: "integer", description: "The numeric id from the list or get tool." };
      required.push("id");
    }
    if (e.method === "GET" || e.method === "DELETE") {
      props.query = { type: "object", description: "Optional URL query parameters, such as limit, page, q.", additionalProperties: true };
    }
    if (e.method === "POST" || e.method === "PUT" || e.method === "PATCH") {
      props.body = { type: "object", description: "The JSON body.", additionalProperties: true };
    }
    return {
      name,
      description: `${e.summary}.${meta?.hint ? ` ${meta.hint}` : ""} (API: ${e.method} /api/v1${e.path}, reference: /docs#${e.doc})`,
      inputSchema: { type: "object", properties: props, required, additionalProperties: false },
      annotations: { title: e.summary, readOnlyHint: e.method === "GET", destructiveHint: DESTRUCTIVE.has(e.method), idempotentHint: e.method !== "POST", openWorldHint: false },
      endpoint: e,
    };
  });
}

export interface ApiCallPlan { method: string; path: string; query: string; body?: unknown }

/** Turns tool arguments into the API request they stand for. */
export function planCall(tool: McpTool, args: unknown): { ok: true; plan: ApiCallPlan } | { ok: false; message: string } {
  const a = args && typeof args === "object" && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
  let path = tool.endpoint.path;
  if (path.includes("{id}")) {
    const id = Number(a.id);
    if (!Number.isInteger(id) || id <= 0) return { ok: false, message: "id must be a positive whole number." };
    path = path.replace("{id}", String(id));
  }
  const qs = new URLSearchParams();
  const q = a.query;
  if (q && typeof q === "object" && !Array.isArray(q)) {
    for (const [k, v] of Object.entries(q as Record<string, unknown>)) {
      if (v === null || v === undefined || typeof v === "object") continue;
      qs.set(k, String(v));
    }
  }
  const hasBody = ["POST", "PUT", "PATCH"].includes(tool.endpoint.method);
  const body = a.body;
  if (hasBody && body !== undefined && (typeof body !== "object" || body === null || Array.isArray(body))) return { ok: false, message: "body must be a JSON object." };
  return { ok: true, plan: { method: tool.endpoint.method, path, query: qs.toString(), body: hasBody ? (body ?? {}) : undefined } };
}

export interface ApiResult { status: number; contentType: string; text?: string; base64?: string }

export interface RpcContext {
  tools: McpTool[];
  call: (plan: ApiCallPlan) => Promise<ApiResult>;
  serverName: string;
  serverVersion: string;
  instructions: string;
}

type Id = string | number | null;
export interface RpcRequest { jsonrpc?: string; id?: Id; method?: string; params?: Record<string, unknown> }
export type RpcResponse = { jsonrpc: "2.0"; id: Id; result?: unknown; error?: { code: number; message: string; data?: unknown } };

const ok = (id: Id, result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });
const err = (id: Id, code: number, message: string): RpcResponse => ({ jsonrpc: "2.0", id, error: { code, message } });

/** Formats an API answer for the model: JSON as text, images as image content, everything else as text. */
export function toToolResult(r: ApiResult) {
  const isError = r.status >= 400;
  if (r.base64) return { content: [{ type: "image", data: r.base64, mimeType: r.contentType }], isError };
  let text = r.text ?? "";
  if (r.status === 204 || !text) text = JSON.stringify({ ok: !isError, status: r.status });
  return { content: [{ type: "text", text: text.length > 200_000 ? `${text.slice(0, 200_000)}\n[cut: answer was longer than 200,000 characters. Use limit and page.]` : text }], isError };
}

/** Handles one JSON-RPC message. Returns null for notifications (nothing to send back). */
export async function handleRpc(msg: RpcRequest, ctx: RpcContext): Promise<RpcResponse | null> {
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return isNotification ? null : err(id, -32600, "Invalid request.");
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return ok(id, {
        protocolVersion: SUPPORTED_PROTOCOLS.includes(asked) ? asked : SUPPORTED_PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: ctx.serverName, version: ctx.serverVersion },
        instructions: ctx.instructions,
      });
    }
    case "ping": return ok(id, {});
    case "tools/list":
      return ok(id, { tools: ctx.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const tool = ctx.tools.find((t) => t.name === name);
      if (!tool) return err(id, -32602, `Unknown tool: ${name.slice(0, 80)}`);
      const plan = planCall(tool, msg.params?.arguments);
      if (!plan.ok) return ok(id, { content: [{ type: "text", text: plan.message }], isError: true });
      try {
        return ok(id, toToolResult(await ctx.call(plan.plan)));
      } catch {
        return ok(id, { content: [{ type: "text", text: "The request could not be completed. Try again." }], isError: true });
      }
    }
    case "resources/list": return ok(id, { resources: [] });
    case "prompts/list": return ok(id, { prompts: [] });
    default:
      return isNotification ? null : err(id, -32601, "Method not found.");
  }
}
