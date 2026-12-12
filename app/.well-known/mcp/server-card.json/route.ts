import { buildMcpServerCard, discoveryHeaders } from "@/lib/agent-discovery"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Single MCP server card: tool metadata without an initialize call. */
export async function GET() {
  return Response.json(buildMcpServerCard(), { headers: discoveryHeaders })
}
