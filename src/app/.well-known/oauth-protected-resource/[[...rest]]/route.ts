import { getBrand } from "@/lib/brand";
import { getDomainState } from "@/lib/domains";
import { guardRequest } from "@/lib/host-guard";
import { json, preflight } from "@/lib/mcp-http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** RFC 9728: tells an AI app where this MCP server is and which authorization server to use. */
export async function GET(req: Request) {
  const blocked = await guardRequest(req);
  if (blocked) return blocked;
  const [st, b] = [await getDomainState(), await getBrand()];
  return json({ resource: `${st.mcpUrl}/mcp`, resource_name: `${b.name} MCP`, authorization_servers: [st.mcpUrl], bearer_methods_supported: ["header"] });
}
