import { NextResponse } from "next/server";
import { apiError, authApi, linkJson } from "@/lib/api";
import { getBrand } from "@/lib/brand";
import { getDomainState } from "@/lib/domains";
import { importLinkRows } from "@/lib/services/links";
import { parseLinksCsv, CSV_MAX_BYTES } from "@/lib/csv-import";
import { guardApi } from "@/lib/host-guard";

export const dynamic = "force-dynamic";

/**
 * Create up to 200 links from CSV text. Send {"csv": "url,slug\n..."} as JSON, or the CSV itself with Content-Type: text/csv.
 * The first row names the columns (url is required; slug, title, tags, expires_at, max_clicks and password are optional).
 * Every row is checked on its own and the result lists one entry per row with its line number.
 */
export async function POST(req: Request) {
  { const blocked = await guardApi(); if (blocked) return blocked; }
  const a = await authApi(req);
  if ("res" in a) return a.res;
  let text = "";
  const raw = await req.text();
  if (raw.length > CSV_MAX_BYTES * 2) return apiError(413, "That request is too large.");
  if ((req.headers.get("content-type") ?? "").includes("json")) {
    try { const j = JSON.parse(raw); text = typeof j?.csv === "string" ? j.csv : ""; } catch { return apiError(400, "The request body is not valid JSON."); }
  } else text = raw;
  if (!text.trim()) return apiError(400, 'Send {"csv": "url,slug\\n..."} or the CSV text with Content-Type: text/csv.');
  const parsed = parseLinksCsv(text);
  if (parsed.error) return apiError(422, parsed.error);
  const b = await getBrand();
  const st = await getDomainState();
  const out = await importLinkRows(a.user.id, b.host, parsed.items, parsed.lines);
  const results = out.results.map((r) => (r.ok ? { line: r.line, ok: true, data: linkJson(r.link!, st) } : { line: r.line, ok: false, fields: r.fields }));
  return NextResponse.json({ created: out.created, failed: out.failed, results }, { status: out.created ? 201 : 422 });
}
