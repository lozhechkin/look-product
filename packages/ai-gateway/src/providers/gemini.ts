import type { ModelInvocationRequest, ModelInvocationResult, ModelProvider } from './interface.js';

export interface GeminiProviderConfig {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Provider-isolated Google Gemini generateContent REST adapter (text + vision, strict JSON mode).
 * Uses x-goog-api-key header (never query params) so keys cannot leak into URL logs.
 */
export class GeminiModelProvider implements ModelProvider {
  readonly name = 'gemini';
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly cfg: GeminiProviderConfig) {
    this.baseUrl = (cfg.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
    this.fetchImpl = cfg.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  }

  async invoke(req: ModelInvocationRequest): Promise<ModelInvocationResult> {
    const start = Date.now();
    const parts: Array<Record<string, unknown>> = [{ text: req.userText }];
    if (req.imageBase64Jpeg) {
      parts.push({
        inlineData: {
          mimeType: 'image/jpeg',
          data: req.imageBase64Jpeg,
        },
      });
    }

    const apiKey = this.cfg.apiKey.trim();
    const url = `${this.baseUrl}/models/${encodeURIComponent(req.model)}:generateContent`;
    const fetchFn = this.fetchImpl;
    const res = await fetchFn(url, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: req.systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts,
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          maxOutputTokens: req.maxOutputTokens ?? 900,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const snippet = errText
        .replace(/AIza[A-Za-z0-9_-]+/g, '[REDACTED]')
        .replace(/\s+/g, ' ')
        .slice(0, 300);
      console.error('GEMINI_HTTP_ERROR', res.status, req.model, snippet);
      throw new Error(`Gemini API HTTP ${res.status} (${req.model}): ${snippet}`);
    }

    const body = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        cachedContentTokenCount?: number;
        candidatesTokenCount?: number;
      };
    };

    const text =
      body.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() || '{}';

    return {
      provider: this.name,
      model: req.model,
      text,
      promptTokens: body.usageMetadata?.promptTokenCount ?? 0,
      cachedTokens: body.usageMetadata?.cachedContentTokenCount ?? 0,
      completionTokens: body.usageMetadata?.candidatesTokenCount ?? 0,
      latencyMs: Date.now() - start,
    };
  }
}
