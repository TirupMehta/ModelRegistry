import { QUERY_MODELREGISTRY_SKILL_MD } from "@/lib/skills"

/**
 * Root skill file: /skill.md (and /docs/skill.md via rewrite). This is the
 * address agents probe by appending /skill.md to the documentation site
 * URL. It serves the same single-source skill text as
 * /skills/query-modelregistry/SKILL.md, so the root file, the skill
 * artifact, and the discovery digest cannot drift apart.
 */
export async function GET() {
  return new Response(QUERY_MODELREGISTRY_SKILL_MD, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "Access-Control-Allow-Origin": "*",
    },
  })
}

export async function HEAD() {
  return new Response(null, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "Access-Control-Allow-Origin": "*",
    },
  })
}
