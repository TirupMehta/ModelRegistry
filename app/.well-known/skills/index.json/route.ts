import { discoveryHeaders } from "@/lib/agent-discovery"

/**
 * Legacy skills index (/.well-known/skills/index.json). The recommended
 * discovery document is /.well-known/agent-skills/index.json with digests;
 * this shape lists the same single skill for clients on the older format.
 */
export const dynamic = "force-static"

export async function GET() {
  return Response.json(
    {
      skills: [
        {
          name: "query-modelregistry",
          description:
            "Use when you need source-linked facts about public frontier AI models: compare context windows, prices, modalities, or licenses; find a lab's flagship or newest checkpoint; fetch a model by id; diff the changelog; poll for updates. Free, unauthenticated, read-only.",
          files: ["SKILL.md"],
        },
      ],
    },
    { headers: discoveryHeaders }
  )
}
