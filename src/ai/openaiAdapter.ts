import { AIClient } from './aiClient';

interface OpenAIResponse {
  choices?: Array<{ message: { content: string } }>;
  error?: { message: string };
}

export class OpenAIAdapter implements AIClient {
  private readonly model = 'gpt-4o-mini';

  constructor(private readonly apiKey: string) {}

  async complete(prompt: string): Promise<string> {
    return this.completeWithSystem('', prompt);
  }

  async completeWithSystem(systemPrompt: string, userPrompt: string): Promise<string> {
    const messages: Array<{ role: string; content: string }> = [];
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push({ role: 'user', content: userPrompt });

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: this.model, messages }),
    });

    const data = await response.json() as OpenAIResponse;

    if (!response.ok) {
      throw new Error(`OpenAI API ${response.status}: ${data.error?.message ?? response.statusText}`);
    }

    return data.choices?.[0]?.message.content ?? '';
  }
}
