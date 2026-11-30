import { exec, query, queryOne } from "../db";
import { randomToken, sha256 } from "../crypto";
import { isClientId, newClientId, pkceMatches, redirectAllowed } from "../oauth-rules.ts";

export interface OAuthClient { client_id: string; name: string; redirect_uris: string[] }

export async function createClient(name: string, redirectUris: string[]): Promise<string> {
  const id = newClientId();
  await exec("INSERT INTO oauth_clients (client_id, name, redirect_uris) VALUES (?, ?, ?)", [id, name, JSON.stringify(redirectUris)]);
  return id;
}

export async function getClient(id: string): Promise<OAuthClient | null> {
  if (!isClientId(id)) return null;
  const r = await queryOne<{ client_id: string; name: string; redirect_uris: string }>("SELECT client_id, name, redirect_uris FROM oauth_clients WHERE client_id = ?", [id]);
  if (!r) return null;
  try { return { client_id: r.client_id, name: r.name, redirect_uris: JSON.parse(r.redirect_uris) as string[] }; } catch { return null; }
}

/** One-time code, valid for 5 minutes. Only its hash is stored. */
export async function createCode(c: { clientId: string; userId: number; redirectUri: string; challenge: string; readOnly: boolean }): Promise<string> {
  const code = randomToken(32);
  await exec("DELETE FROM oauth_codes WHERE expires_at < UTC_TIMESTAMP()");
  await exec(
    "INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, read_only, expires_at) VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 5 MINUTE))",
    [sha256(code), c.clientId, c.userId, c.redirectUri, c.challenge, c.readOnly ? 1 : 0],
  );
  return code;
}

export type Exchange = { ok: true; accessToken: string } | { ok: false; error: "invalid_grant" | "invalid_client" };

/**
 * Trades a code for an access token. The token is an API key (named for the app, linked to it), so revoking it, the
 * pause switch, per-account blocks, read-only and the request limits all work exactly as for any other key.
 * Connecting the same app again replaces its previous key.
 */
export async function exchangeCode(p: { code: string; clientId: string; redirectUri: string; verifier: string }): Promise<Exchange> {
  const row = await queryOne<{ user_id: number; client_id: string; redirect_uri: string; code_challenge: string; read_only: number }>(
    "SELECT user_id, client_id, redirect_uri, code_challenge, read_only FROM oauth_codes WHERE code_hash = ? AND expires_at > UTC_TIMESTAMP()",
    [sha256(p.code)],
  );
  if (!row) return { ok: false, error: "invalid_grant" };
  // One use only: whoever deletes the row first wins, a replay finds nothing.
  const del = await exec("DELETE FROM oauth_codes WHERE code_hash = ?", [sha256(p.code)]);
  if (del.affectedRows !== 1) return { ok: false, error: "invalid_grant" };
  if (row.client_id !== p.clientId) return { ok: false, error: "invalid_client" };
  if (row.redirect_uri !== p.redirectUri || !pkceMatches(p.verifier, row.code_challenge)) return { ok: false, error: "invalid_grant" };
  const client = await getClient(row.client_id);
  if (!client) return { ok: false, error: "invalid_client" };
  const secret = `ob_${randomToken(24)}`;
  await exec("UPDATE api_keys SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND client_id = ? AND revoked_at IS NULL", [row.user_id, row.client_id]);
  await exec(
    "INSERT INTO api_keys (user_id, name, prefix, key_hash, read_only, client_id) VALUES (?, ?, ?, ?, ?, ?)",
    [row.user_id, `AI app: ${client.name}`.slice(0, 80), secret.slice(0, 10), sha256(secret), row.read_only ? 1 : 0, row.client_id],
  );
  return { ok: true, accessToken: secret };
}

export { redirectAllowed };

export interface ConnectedApp { id: number; name: string; read_only: number; created_at: Date; last_used_at: Date | null }

/** The AI apps an account has connected (active keys that came through OAuth). Empty before migration 021. */
export async function connectedApps(userId: number): Promise<ConnectedApp[]> {
  try {
    return await query<ConnectedApp>(
      `SELECT k.id, COALESCE(c.name, 'AI app') AS name, k.read_only, k.created_at, k.last_used_at
         FROM api_keys k LEFT JOIN oauth_clients c ON c.client_id = k.client_id
        WHERE k.user_id = ? AND k.client_id IS NOT NULL AND k.revoked_at IS NULL ORDER BY k.id DESC`,
      [userId],
    );
  } catch {
    return [];
  }
}
