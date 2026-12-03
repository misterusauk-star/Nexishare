import { routeFileFor } from "@/lib/api-index";
import { grantInternal } from "@/lib/internal-grant.ts";
import type { ApiCallPlan, ApiResult } from "@/lib/mcp.ts";

/**
 * Runs an API request inside this process, as the caller's own key. The API route handlers do all the checking
 * (domain rules, key, limits, pause, read-only), so MCP can never do more than the REST API. A test checks that
 * every endpoint in API_ENDPOINTS has a loader here.
 */
type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
export const ROUTE_LOADERS: Record<string, () => Promise<Record<string, unknown>>> = {
  "account/plan/route.ts": () => import("@/app/api/v1/account/plan/route"),
  "account/ai/route.ts": () => import("@/app/api/v1/account/ai/route"),
  "account/limits/route.ts": () => import("@/app/api/v1/account/limits/route"),
  "account/notifications/route.ts": () => import("@/app/api/v1/account/notifications/route"),
  "domains/route.ts": () => import("@/app/api/v1/domains/route"),
  "links/[id]/check/route.ts": () => import("@/app/api/v1/links/[id]/check/route"),
  "links/[id]/duplicate/route.ts": () => import("@/app/api/v1/links/[id]/duplicate/route"),
  "links/[id]/geo/route.ts": () => import("@/app/api/v1/links/[id]/geo/route"),
  "links/[id]/qr/route.ts": () => import("@/app/api/v1/links/[id]/qr/route"),
  "links/[id]/route.ts": () => import("@/app/api/v1/links/[id]/route"),
  "links/[id]/routes/route.ts": () => import("@/app/api/v1/links/[id]/routes/route"),
  "links/[id]/stats/route.ts": () => import("@/app/api/v1/links/[id]/stats/route"),
  "links/bulk/action/route.ts": () => import("@/app/api/v1/links/bulk/action/route"),
  "links/bulk/route.ts": () => import("@/app/api/v1/links/bulk/route"),
  "links/import/route.ts": () => import("@/app/api/v1/links/import/route"),
  "links/bulk/tag/route.ts": () => import("@/app/api/v1/links/bulk/tag/route"),
  "links/export/route.ts": () => import("@/app/api/v1/links/export/route"),
  "links/route.ts": () => import("@/app/api/v1/links/route"),
  "page/blocks/[id]/route.ts": () => import("@/app/api/v1/page/blocks/[id]/route"),
  "page/blocks/[id]/votes/route.ts": () => import("@/app/api/v1/page/blocks/[id]/votes/route"),
  "page/blocks/order/route.ts": () => import("@/app/api/v1/page/blocks/order/route"),
  "page/blocks/route.ts": () => import("@/app/api/v1/page/blocks/route"),
  "page/route.ts": () => import("@/app/api/v1/page/route"),
  "page/snapshots/[id]/restore/route.ts": () => import("@/app/api/v1/page/snapshots/[id]/restore/route"),
  "page/snapshots/[id]/route.ts": () => import("@/app/api/v1/page/snapshots/[id]/route"),
  "page/snapshots/route.ts": () => import("@/app/api/v1/page/snapshots/route"),
  "page/subscribers/[id]/route.ts": () => import("@/app/api/v1/page/subscribers/[id]/route"),
  "page/subscribers/route.ts": () => import("@/app/api/v1/page/subscribers/route"),
  "page/template/route.ts": () => import("@/app/api/v1/page/template/route"),
  "page/templates/route.ts": () => import("@/app/api/v1/page/templates/route"),
  "stats/route.ts": () => import("@/app/api/v1/stats/route"),
};

export async function callApi(plan: ApiCallPlan, authorization: string | { userId: number }, headers: Headers, origin: string): Promise<ApiResult> {
  const file = routeFileFor(plan.path.replace(/\/\d+(?=\/|$)/g, "/{id}"));
  const load = ROUTE_LOADERS[file];
  if (!load) return { status: 404, contentType: "application/json", text: JSON.stringify({ error: { message: "Unknown endpoint." } }) };
  const mod = await load();
  const handler = mod[plan.method] as Handler | undefined;
  if (!handler) return { status: 405, contentType: "application/json", text: JSON.stringify({ error: { message: "Method not allowed." } }) };
  const h = new Headers(headers);
  if (typeof authorization === "string") h.set("authorization", authorization); else h.delete("authorization");
  h.delete("content-length");
  let body: string | undefined;
  if (plan.body !== undefined) { body = JSON.stringify(plan.body); h.set("content-type", "application/json"); }
  const url = `${origin}/api/v1${plan.path}${plan.query ? `?${plan.query}` : ""}`;
  const id = /\/(\d+)(?=\/|$)/.exec(plan.path)?.[1];
  const params: Record<string, string> = id ? { id } : {};
  const req = new Request(url, { method: plan.method, headers: h, body });
  if (typeof authorization !== "string") grantInternal(req, authorization.userId);
  const res = await handler(req, { params: Promise.resolve(params) });
  const contentType = res.headers.get("content-type") ?? "";
  if (/^image\/(png|jpeg|gif|webp)/.test(contentType)) {
    return { status: res.status, contentType: contentType.split(";")[0], base64: Buffer.from(await res.arrayBuffer()).toString("base64") };
  }
  return { status: res.status, contentType, text: await res.text() };
}
