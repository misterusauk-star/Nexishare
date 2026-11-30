/** Pure OAuth 2.1 helpers for the MCP connection: PKCE, redirect URI rules, client registration checks. */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 32 hex characters, which is what the CHAR(32) column holds. */
export const newClientId = () => randomBytes(16).toString("hex");
/** Accepts the current format and shorter ids from the first release (22 URL-safe characters). */
export const isClientId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{16,32}$/.test(v);

/** S256 only: base64url(sha256(verifier)) must equal the challenge sent at authorize time. */
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const isChallenge = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);

/**
 * A redirect URI an AI app may register: https anywhere, or http only for localhost / 127.0.0.1 / [::1],
 * or a custom app scheme (like cursor:// or vscode://). No fragments, no credentials, no javascript: or data: URLs.
 */
export function validRedirectUri(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 500) return false;
  let u: URL;
  try { u = new URL(v); } catch { return false; }
  if (u.hash || u.username || u.password) return false;
  const p = u.protocol;
  if (p === "https:") return true;
  if (p === "http:") return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (["javascript:", "data:", "file:", "blob:", "vbscript:", "ftp:", "ws:", "wss:"].includes(p)) return false;
  return /^[a-z][a-z0-9+.-]*:$/.test(p);
}

/** Exact match against what the client registered (loopback ports may differ, as RFC 8252 allows). */
export function redirectAllowed(registered: string[], uri: string): boolean {
  if (registered.includes(uri)) return true;
  try {
    const u = new URL(uri);
    if (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) {
      return registered.some((r) => {
        try { const x = new URL(r); return x.protocol === "http:" && x.hostname === u.hostname && x.pathname === u.pathname && x.search === u.search; } catch { return false; }
      });
    }
  } catch { /* fall through */ }
  return false;
}

export interface Registration { name: string; redirectUris: string[] }

/** Dynamic client registration body (RFC 7591), reduced to what we use. */
export function parseRegistration(body: unknown): { ok: true; value: Registration } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "invalid_client_metadata" };
  const b = body as Record<string, unknown>;
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris : [];
  if (!uris.length || uris.length > 10 || !uris.every(validRedirectUri)) return { ok: false, error: "invalid_redirect_uri" };
  const name = typeof b.client_name === "string" ? b.client_name.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 120) : "";
  return { ok: true, value: { name: name || "AI app", redirectUris: uris as string[] } };
}

/** Appends OAuth response parameters to a redirect URI. */
export function withParams(uri: string, params: Record<string, string | undefined>): string {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, v);
  return u.toString();
}
