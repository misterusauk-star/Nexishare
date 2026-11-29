"use server";

import { redirect } from "next/navigation";
import { audit, requireUser } from "@/lib/auth";
import { canCreateKey } from "@/lib/api-access.ts";
import { isChallenge, redirectAllowed, withParams } from "@/lib/oauth-rules.ts";
import { apiOverride, apiPolicy } from "@/lib/services/api-policy";
import { createCode, getClient } from "@/lib/services/oauth";
import { rateLimit } from "@/lib/ratelimit";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "");

/** Everything is checked again here: the hidden fields come from the browser and are not trusted. */
async function checked(fd: FormData) {
  const client = await getClient(s(fd, "client_id"));
  const redirectUri = s(fd, "redirect_uri");
  if (!client || !redirectAllowed(client.redirect_uris, redirectUri)) redirect("/oauth/authorize?error=invalid_request");
  return { client, redirectUri, state: s(fd, "state") || undefined };
}

export async function approveOAuthAction(fd: FormData): Promise<void> {
  const u = await requireUser();
  const { client, redirectUri, state } = await checked(fd);
  const challenge = s(fd, "code_challenge");
  if (!isChallenge(challenge)) redirect(withParams(redirectUri, { error: "invalid_request", error_description: "PKCE S256 is required.", state }));
  const verdict = canCreateKey(u.role, await apiOverride(u.id), (await apiPolicy()).mode);
  if (!verdict.ok) redirect(withParams(redirectUri, { error: "access_denied", error_description: verdict.message, state }));
  if (!(await rateLimit(`oauth:approve:${u.id}`, 20, 3600))) redirect(withParams(redirectUri, { error: "temporarily_unavailable", state }));
  const readOnly = fd.get("read_only") === "on";
  const code = await createCode({ clientId: client.client_id, userId: u.id, redirectUri, challenge, readOnly });
  await audit(u.id, "mcp.connect", client.name, { readOnly });
  redirect(withParams(redirectUri, { code, state }));
}

export async function denyOAuthAction(fd: FormData): Promise<void> {
  await requireUser();
  const { redirectUri, state } = await checked(fd);
  redirect(withParams(redirectUri, { error: "access_denied", state }));
}
