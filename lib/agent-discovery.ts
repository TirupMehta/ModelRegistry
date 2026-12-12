import { createHash } from "node:crypto"
import { SITE_URL } from "@/lib/site"
import { TOOL_LIST } from "@/lib/mcp"
import { QUERY_MODELREGISTRY_SKILL_MD } from "@/lib/skills"

/**
 * Agent discovery documents, built from the same constants as the live
 * surfaces so they cannot drift:
 * - /.well-known/mcp (+ /.well-known/mcp.json rewrite) - MCP discovery
 * - /.well-known/mcp/server-card.json - single MCP server card
 * - /.well-known/mcp/server-cards.json - server-card list
 * - /.well-known/agent-card.json - A2A agent card
 *
 * The shapes follow the Mintlify discovery conventions agents probe for:
 * `url`, `transport: "http"` and a `servers[]` list on the discovery
 * document, and a server card whose tools carry full input schemas so a
 * client can pre-populate tool metadata without an initialize call.
 */

export const MCP_PUBLIC_URL = `${SITE_URL}/mcp`
export const MCP_ENDPOINT_URL = `${SITE_URL}/api/mcp`

const MCP_DESCRIPTION =
  "Open, source-linked registry of frontier AI model specifications: context windows, parameters, pricing, modalities, license, release dates, and lab-reported benchmarks with per-field source citations."

export function skillDigest(): string {
  return "sha256:" + createHash("sha256").update(QUERY_MODELREGISTRY_SKILL_MD, "utf8").digest("hex")
}

export function buildMcpDiscovery() {
  return {
    name: "modelregistry",
    title: "ModelRegistry",
    version: "1.0.0",
    transport: "http",
    transportType: "streamable-http",
    url: MCP_PUBLIC_URL,
    servers: [
      {
        name: "public",
        url: MCP_PUBLIC_URL,
        transport: "http",
        authentication: "none",
      },
    ],
    icons: [
      { src: `${SITE_URL}/logo-blocks-512.png`, mimeType: "image/png", sizes: ["512x512"] },
      { src: `${SITE_URL}/logo-blocks.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
    ],
    description: MCP_DESCRIPTION,
    endpoint: MCP_ENDPOINT_URL,
    protocolVersions: ["2025-06-18", "2025-03-26", "2024-11-05"],
    capabilities: ["tools", "resources", "prompts"],
    authentication: "none",
    tools: TOOL_LIST.map((tool) => tool.name),
    resources: [
      "modelregistry://home",
      "modelregistry://docs",
      "modelregistry://about",
      "modelregistry://methodology",
      "modelregistry://open-source",
      "modelregistry://cli",
      "modelregistry://contact",
      "modelregistry://privacy",
      "modelregistry://terms",
      "modelregistry://llms.txt",
      "modelregistry://page/{+path}",
    ],
    prompts: ["registry_overview", "research_model", "compare_models", "incremental_sync"],
    documentation: `${SITE_URL}/docs#mcp`,
    openapi: `${SITE_URL}/openapi.json`,
    llms: `${SITE_URL}/llms.txt`,
    skill: `${SITE_URL}/skill.md`,
  }
}

export function buildMcpServerCard() {
  return {
    name: "modelregistry",
    version: "1.0.0",
    url: MCP_PUBLIC_URL,
    endpoint: MCP_ENDPOINT_URL,
    transport: "http",
    description: MCP_DESCRIPTION,
    capabilities: {
      tools: true,
      resources: true,
      prompts: true,
    },
    authentication: "none",
    documentation: `${SITE_URL}/docs#mcp`,
    openapi: `${SITE_URL}/openapi.json`,
    llms: `${SITE_URL}/llms.txt`,
    tools: TOOL_LIST.map((tool) => ({
      name: tool.name,
      title: tool.name.replace(/_/g, " "),
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    })),
  }
}

export function buildMcpServerCards() {
  return { servers: [buildMcpServerCard()] }
}

export function buildAgentCard() {
  return {
    protocolVersion: "0.3",
    name: "ModelRegistry",
    description:
      "Open, source-linked registry of frontier AI model specifications. Query labs, flagships, prices, context windows, licenses and lab-reported benchmarks through a free REST API, an MCP server, a CLI, and Markdown views. No account or API key.",
    url: SITE_URL,
    preferredTransport: "HTTP+JSON",
    supportedInterfaces: [
      { url: MCP_ENDPOINT_URL, protocolBinding: "HTTP+JSON" },
      { url: MCP_PUBLIC_URL, protocolBinding: "HTTP+JSON" },
    ],
    provider: {
      url: SITE_URL,
      organization: "ModelRegistry",
    },
    documentationUrl: `${SITE_URL}/docs`,
    capabilities: {
      streaming: false,
      pushNotifications: false,
    },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    skills: [
      {
        id: "query-modelregistry",
        name: "query-modelregistry",
        description:
          "Use when you need source-linked facts about public frontier AI models: compare context windows, prices, modalities, or licenses; find a lab's flagship or newest checkpoint; fetch a model by id; diff the changelog; poll for updates. Free, unauthenticated, read-only.",
        tags: ["ai-models", "registry", "rest-api", "mcp"],
        url: `${SITE_URL}/skills/query-modelregistry/SKILL.md`,
        digest: skillDigest(),
      },
    ],
  }
}

export const discoveryHeaders = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
  "Access-Control-Allow-Origin": "*",
} as const
