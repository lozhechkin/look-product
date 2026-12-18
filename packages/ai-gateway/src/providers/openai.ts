import type { ModelInvocationRequest, ModelInvocationResult, ModelProvider } from './interface.js';

export interface OpenAIProviderConfig {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Provider-isolated OpenAI Chat Completions adapter (text + vision, strict JSON mode).
 * Keeps zero vendor lock-in inside packages/ai-gateway.
 */
export class OpenAIModelProvider implements ModelProvider {
  readonly name = 'openai';
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly cfg: OpenAIProviderConfig) {
    this.baseUrl = (cfg.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '');
    this.fetchImpl = cfg.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  async invoke(req: ModelInvocationRequest): Promise<ModelInvocationResult> {
    const start = Date.now();
    const userContent: Array<Record<string, unknown>> = [{ type: 'text', text: req.userText }];
    if (req.imageBase64Jpeg) {
      userContent.push({
        type: 'image_url',
        image_url: {
          url: `data:image/jpeg;base64,${req.imageBase64Jpeg}`,
          detail: req.tier === 'tier1' ? 'low' : 'high',
        },
      });
    }

    const apiKey = this.cfg.apiKey.trim();
    const fetchFn = this.fetchImpl;
    const res = await fetchFn(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: req.model,
        response_format: { type: 'json_object' },
        max_tokens: req.maxOutputTokens ?? 900,
        messages: [
          { role: 'system', content: req.systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const snippet = errText.replace(/\s+/g, ' ').slice(0, 300);
      console.error('OPENAI_HTTP_ERROR', res.status, req.model, snippet);
      throw new Error(`OpenAI API HTTP ${res.status} (${req.model}): ${snippet}`);
    }

    const body = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number };
      };
    };

    const text = body.choices?.[0]?.message?.content ?? '{}';
    return {
      provider: this.name,
      model: req.model,
      text,
      promptTokens: body.usage?.prompt_tokens ?? 0,
      cachedTokens: body.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      completionTokens: body.usage?.completion_tokens ?? 0,
      latencyMs: Date.now() - start,
    };
  }
}
