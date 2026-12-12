import { buildAgentCard, discoveryHeaders } from "@/lib/agent-discovery"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * A2A agent card (protocol 0.3): one document naming the site, its docs,
 * its MCP interfaces, and its agent skill, for clients that discover
 * agents before they connect to anything.
 */
export async function GET() {
  return Response.json(buildAgentCard(), { headers: discoveryHeaders })
}
