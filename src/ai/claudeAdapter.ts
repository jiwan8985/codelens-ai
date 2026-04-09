import { AIClient } from './aiClient';

interface ClaudeResponse {
  content: Array<{ text: string }>;
  error?: { message: string };
}

export class ClaudeAdapter implements AIClient {
  private readonly model = 'claude-3-5-sonnet-20241022';

  constructor(private readonly apiKey: string) {}

  async complete(prompt: string): Promise<string> {
    return this.completeWithSystem('', prompt);
  }

  async completeWithSystem(systemPrompt: string, userPrompt: string): Promise<string> {
    const body: Record<string, unknown> = {
      model: this.model,
      max_tokens: 4096,
      messages: [{ role: 'user', content: userPrompt }],
    };
    if (systemPrompt) {
      body['system'] = systemPrompt;
    }

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await response.json() as ClaudeResponse;

    if (!response.ok) {
      throw new Error(`Claude API ${response.status}: ${data.error?.message ?? response.statusText}`);
    }

    return data.content[0]?.text ?? '';
  }
}
