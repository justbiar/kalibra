import "server-only";
import { HttpError } from "./chain";

/**
 * One place for chat-model providers. The site assistant only needs "messages in, JSON text out",
 * so adding another provider means adding one entry here.
 */
export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type ChatProvider = { id: string; model: string; configured: () => boolean; json: (messages: ChatMessage[]) => Promise<string> };

type OpenAiCompatible = { id: string; model: string; url: string; keyEnv: string; extra: Record<string, unknown>; headers?: Record<string, string> };

/** Both DeepSeek and OpenRouter speak the OpenAI Chat Completions format. */
function openAiCompatible(cfg: OpenAiCompatible): ChatProvider {
  return {
    id: cfg.id,
    model: cfg.model,
    configured: () => Boolean(process.env[cfg.keyEnv]),
    async json(messages) {
      const key = process.env[cfg.keyEnv]!;
      if (cfg.id === "deepseek" && key.startsWith("sk-or-")) {
        throw new HttpError(503, "DEEPSEEK_API_KEY holds an OpenRouter key. Store it as OPENROUTER_API_KEY instead.");
      }
      // JSON mode can return blank content; DeepSeek's docs advise retrying.
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await fetch(cfg.url, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}`, ...cfg.headers },
          body: JSON.stringify({ model: cfg.model, messages, response_format: { type: "json_object" }, max_tokens: 16000, ...cfg.extra }),
        });
        if (res.status === 401 || res.status === 403) throw new HttpError(503, `The ${cfg.id} API key was rejected (${res.status}). Check the ${cfg.keyEnv} secret.`);
        if (res.status === 402) throw new HttpError(503, `The ${cfg.id} account has no credit left.`);
        if (res.status === 429) throw new HttpError(429, "The assistant is busy right now. Try again in a minute.");
        if (!res.ok) throw new HttpError(502, `Assistant API error (${cfg.id} ${res.status})`);
        const data = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
        const choice = data.choices?.[0];
        if (choice?.finish_reason === "length") throw new HttpError(502, "The assistant's answer was too long. Ask for fewer tasks.");
        const content = choice?.message?.content?.trim();
        if (content) return content;
      }
      throw new HttpError(502, "The assistant returned an empty answer. Send your message again.");
    },
  };
}

/** DeepSeek's own API. https://api-docs.deepseek.com */
const deepseek = openAiCompatible({
  id: "deepseek",
  model: "deepseek-flash",
  url: "https://api.deepseek.com/chat/completions",
  keyEnv: "DEEPSEEK_API_KEY",
  extra: { reasoning_effort: "low" },
});

/** The same DeepSeek Flash model through OpenRouter. https://openrouter.ai/docs */
const openrouter = openAiCompatible({
  id: "openrouter",
  model: "deepseek/deepseek-v4.1-flash",
  url: "https://openrouter.ai/api/v1/chat/completions",
  keyEnv: "OPENROUTER_API_KEY",
  extra: { reasoning: { effort: "low" } },
  headers: { "X-Title": "Kalibra" },
});

/** First configured provider wins: DeepSeek direct, then OpenRouter. */
const providers = [deepseek, openrouter];
export const assistantProvider: ChatProvider = {
  get id() {
    return (providers.find((p) => p.configured()) ?? deepseek).id;
  },
  get model() {
    return (providers.find((p) => p.configured()) ?? deepseek).model;
  },
  configured: () => providers.some((p) => p.configured()),
  json: (messages) => (providers.find((p) => p.configured()) ?? deepseek).json(messages),
};
