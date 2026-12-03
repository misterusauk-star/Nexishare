/**
 * CSV import for short links. Pure and DB-free: turns CSV text into link inputs that createLink() accepts.
 * The first row must be a header. Column names are forgiving ("url", "destination" and "target_url" all work).
 */
export const CSV_MAX_ROWS = 200;
export const CSV_MAX_BYTES = 200_000;

const ALIASES: Record<string, string> = {
  target_url: "target_url", url: "target_url", destination: "target_url", link: "target_url", long_url: "target_url",
  slug: "slug", short: "slug", short_name: "slug", name: "slug", alias: "slug",
  title: "title", label: "title",
  tags: "tags", tag: "tags",
  starts_at: "starts_at", starts: "starts_at",
  expires_at: "expires_at", expires: "expires_at", expiry: "expires_at",
  max_clicks: "max_clicks", click_limit: "max_clicks", limit: "max_clicks",
  password: "password",
};

/** Splits CSV text into rows of cells. Handles quotes, escaped quotes, commas and line breaks inside quotes. */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

export interface CsvParsed { items: Record<string, string>[]; lines: number[]; error?: string }

export function parseLinksCsv(text: string): CsvParsed {
  if (text.length > CSV_MAX_BYTES) return { items: [], lines: [], error: "That file is too large. Split it into smaller files." };
  const rows = splitCsv(text);
  if (rows.length === 0) return { items: [], lines: [], error: "The file is empty." };
  const head = rows[0].map((h) => ALIASES[h.trim().toLowerCase().replace(/[\s-]+/g, "_")] ?? "");
  if (!head.includes("target_url")) return { items: [], lines: [], error: 'The first row must name the columns, and one of them must be "url" (the destination).' };
  const body = rows.slice(1);
  if (body.length === 0) return { items: [], lines: [], error: "There are no links under the header row." };
  if (body.length > CSV_MAX_ROWS) return { items: [], lines: [], error: `Import up to ${CSV_MAX_ROWS} links at a time. This file has ${body.length}.` };
  const items: Record<string, string>[] = [];
  const lines: number[] = [];
  body.forEach((r, i) => {
    const o: Record<string, string> = {};
    head.forEach((k, j) => { if (k && (r[j] ?? "").trim() !== "" && !(k in o)) o[k] = r[j].trim(); });
    items.push(o);
    lines.push(i + 2);
  });
  return { items, lines };
}
