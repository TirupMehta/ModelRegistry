import type { ModelCore } from "@/lib/model-list"

/**
 * Quickstart snippets shown on a model page.
 *
 * Every identifier that a reader could paste is either copied from the
 * provider's own documentation (data/api-ids.ts) or visibly a placeholder.
 * A registry slug is never presented as a provider model id: the two differ
 * often enough (gpt-live-1-2 vs gpt-live-1.2) that a silent guess breaks the
 * first request.
 */

export type SnippetTab = "curl" | "python" | "local"

export interface ModelSnippet {
  id: SnippetTab
  label: string
  code: string
  /** True only when the snippet runs as shown against verified inputs. */
  verified: boolean
  /** Shown under the code when the snippet is a template. */
  note?: string
}

const PLACEHOLDER = "<provider-model-id>"
const PROMPT = "Explain quantum error correction in two sentences."

/** Models whose provider API takes a chat or text-generation request. */
function isChatModel(model: ModelCore): boolean {
  if (model.pricingUnit) return false
  if (model.category === "audio" || model.category === "image" || model.category === "video") return false
  return model.categoryLabel !== "Decision Model"
}

function docsHint(model: ModelCore): string {
  return model.links.apiDocs ?? model.links.announcement ?? "the provider documentation linked on this page"
}

function pythonSnippet(model: ModelCore, apiId: string | null, verifiedIds: string[]): ModelSnippet {
  const id = apiId ?? PLACEHOLDER
  const hasVerifiedId = Boolean(apiId && verifiedIds.includes(apiId))

  if (model.openWeights) {
    const weightsUrl = model.links.weights
    const repo = weightsUrl?.match(/^https:\/\/huggingface\.co\/([^/\s]+\/[^/\s]+)\/?$/)?.[1] ?? null
    if (!repo) {
      return {
        id: "python",
        label: "Python",
        verified: false,
        note: "Template - replace <weights-repo> with the repository from the model's WEIGHTS link before running.",
        code: `# ${model.name}: no exact Hugging Face repository is on file for this record.
from huggingface_hub import snapshot_download

snapshot_download(repo_id="<weights-repo>")`,
      }
    }
    return {
      id: "python",
      label: "Python",
      verified: true,
      note: "Downloads the verified weights repository. Check its model card for the loading class and hardware requirements.",
      code: `# ${model.name}: verified weights repository
from huggingface_hub import snapshot_download

snapshot_download(repo_id="${repo}")`,
    }
  }

  if (!isChatModel(model)) {
    return {
      id: "python",
      label: "API note",
      verified: hasVerifiedId,
      note: hasVerifiedId
        ? `This ${model.categoryLabel} model has its own request shape; follow the provider's API guide.`
        : "Template - confirm the exact model id and request shape in the provider's API guide before calling it.",
      code: `# ${model.name} uses the ${model.companyId} ${model.categoryLabel} API, not text chat.
# Guide: ${docsHint(model)}
# Model id: ${hasVerifiedId ? apiId : `${id} (confirm in the provider docs)`}`,
    }
  }

  if (model.companyId === "anthropic") {
    return {
      id: "python",
      label: "Python",
      verified: hasVerifiedId,
      ...(hasVerifiedId ? {} : { note: `Template - replace ${PLACEHOLDER} with the exact model string from ${docsHint(model)}.` }),
      code: `import anthropic

client = anthropic.Anthropic()
message = client.messages.create(
    model="${id}",
    max_tokens=256,
    messages=[{"role": "user", "content": "${PROMPT}"}],
)
print(message.content[0].text)`,
    }
  }

  if (model.companyId === "google") {
    return {
      id: "python",
      label: "Python",
      verified: hasVerifiedId,
      ...(hasVerifiedId ? {} : { note: `Template - replace ${PLACEHOLDER} with the exact model string from ${docsHint(model)}.` }),
      code: `from google import genai

client = genai.Client()
response = client.models.generate_content(
    model="${id}",
    contents="${PROMPT}",
)
print(response.text)`,
    }
  }

  if (model.companyId === "openai") {
    return {
      id: "python",
      label: "Python",
      verified: hasVerifiedId,
      ...(hasVerifiedId ? {} : { note: `Template - replace ${PLACEHOLDER} with the exact model string from ${docsHint(model)}.` }),
      code: `from openai import OpenAI

client = OpenAI()
response = client.responses.create(
    model="${id}",
    input="${PROMPT}",
)
print(response.output_text)`,
    }
  }

  // Other laboratories mostly expose OpenAI-compatible endpoints, but the base
  // URL is provider-specific. Keep it a visible placeholder rather than guessing.
  return {
    id: "python",
    label: "Python",
    verified: false,
    note: `Template - set <provider-base-url> and ${hasVerifiedId ? "confirm" : "replace <provider-model-id>"} using ${docsHint(model)} before running.`,
    code: `from openai import OpenAI

client = OpenAI(base_url="<provider-base-url>", api_key="...")
response = client.chat.completions.create(
    model="${id}",
    messages=[{"role": "user", "content": "${PROMPT}"}],
)
print(response.choices[0].message.content)`,
  }
}

function localSnippet(model: ModelCore): ModelSnippet {
  if (!model.openWeights) {
    return {
      id: "local",
      label: "Registry CLI",
      verified: true,
      code: `curl -s https://modelregistry.tirup.in/api/cli?model=${model.id}`,
    }
  }
  const weightsUrl = model.links.weights
  const repo = weightsUrl?.match(/^https:\/\/huggingface\.co\/([^/\s]+\/[^/\s]+)\/?$/)?.[1] ?? null
  if (!repo) {
    return {
      id: "local",
      label: "vLLM / Ollama",
      verified: false,
      note: "Template - no exact weights repository is on file for this record; check the WEIGHTS link before serving.",
      code: `# Template - replace <weights-repo> with the verified repository for ${model.id}
vllm serve <weights-repo> --tensor-parallel-size 4`,
    }
  }
  return {
    id: "local",
    label: "vLLM / Ollama",
    verified: false,
    note: "Template - check the model card for supported serving frameworks, flags and hardware before running.",
    code: `# Template - verify flags for ${model.name} against its model card
vllm serve ${repo} --tensor-parallel-size 4`,
  }
}

export function buildModelSnippets(model: ModelCore, verifiedApiIds: readonly string[]): ModelSnippet[] {
  const uniqueIds = [...new Set(verifiedApiIds)]
  // One provider id per model in the registry today; if that changes, the
  // first verified string is the default and the rest are listed in API IDs.
  const apiId = uniqueIds[0] ?? null
  return [
    {
      id: "curl",
      label: "cURL",
      verified: true,
      code: `curl -s https://modelregistry.tirup.in/api/cli?model=${model.id}`,
    },
    pythonSnippet(model, apiId, uniqueIds),
    localSnippet(model),
  ]
}
