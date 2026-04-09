import { AIClient } from './aiClient';

interface GeminiResponse {
  candidates?: Array<{
    content: { parts: Array<{ text: string }> };
  }>;
  error?: { message: string; code: number };
}

export class GeminiAdapter implements AIClient {
  private readonly model = 'gemini-2.0-flash';

  constructor(private readonly apiKey: string) {}

  async complete(prompt: string): Promise<string> {
    return this.completeWithSystem('', prompt);
  }

  async completeWithSystem(systemPrompt: string, userPrompt: string): Promise<string> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;

    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { maxOutputTokens: 4096 },
    };
    if (systemPrompt) {
      body['systemInstruction'] = { parts: [{ text: systemPrompt }] };
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await response.json() as GeminiResponse;

    if (!response.ok) {
      throw new Error(`Gemini API ${response.status}: ${data.error?.message ?? response.statusText}`);
    }

    return data.candidates?.[0]?.content.parts[0]?.text ?? '';
  }
}
