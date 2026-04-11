import { AIClient } from './aiClient';

interface ChatResponse {
  choices?: Array<{ message: { content: string } }>;
  error?: { message: string };
}

/**
 * Generic adapter for any OpenAI-compatible API
 * (Groq, DeepSeek, Grok, Mistral, Together, Perplexity, Cohere,
 *  Qwen, Zhipu, Moonshot, Yi, Ollama, LM Studio, …)
 */
export class OpenAICompatibleAdapter implements AIClient {
  constructor(
    private readonly baseUrl: string,
    private readonly model: string,
    private readonly apiKey: string,
  ) {}

  async complete(prompt: string): Promise<string> {
    return this.completeWithSystem('', prompt);
  }

  async completeWithSystem(systemPrompt: string, userPrompt: string): Promise<string> {
    const messages: Array<{ role: string; content: string }> = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push({ role: 'user', content: userPrompt });

    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: this.model, messages }),
    });

    const data = await response.json() as ChatResponse;

    if (!response.ok) {
      throw new Error(`${this.baseUrl} ${response.status}: ${data.error?.message ?? response.statusText}`);
    }

    return data.choices?.[0]?.message.content ?? '';
  }
}
