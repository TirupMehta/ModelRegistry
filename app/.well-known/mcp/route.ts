import { buildMcpDiscovery, discoveryHeaders } from "@/lib/agent-discovery"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * MCP discovery document. Clients that probe /.well-known/mcp (or the
 * /.well-known/mcp.json rewrite of it) find the endpoint, the public /mcp
 * address, and the tool list without out-of-band configuration. The
 * canonical registration targets are /api/mcp and its /mcp rewrite.
 */
export async function GET() {
  return Response.json(buildMcpDiscovery(), { headers: discoveryHeaders })
}
