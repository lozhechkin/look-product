export interface ModelInvocationRequest {
  tier: 'tier1' | 'tier2' | 'tier3';
  model: string;
  systemPrompt: string;
  userText: string;
  imageBase64Jpeg?: string;
  maxOutputTokens?: number;
}

export interface ModelInvocationResult {
  provider: string;
  model: string;
  text: string;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  latencyMs: number;
}

export interface ModelProvider {
  readonly name: string;
  invoke(req: ModelInvocationRequest): Promise<ModelInvocationResult>;
}
