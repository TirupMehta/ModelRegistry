import { buildMcpServerCards, discoveryHeaders } from "@/lib/agent-discovery"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Server-card list: one public card for the hosted MCP server. */
export async function GET() {
  return Response.json(buildMcpServerCards(), { headers: discoveryHeaders })
}
