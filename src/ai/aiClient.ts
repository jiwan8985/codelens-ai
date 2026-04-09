export interface AIClient {
  /** Single-turn completion with no system prompt. */
  complete(prompt: string): Promise<string>;
  /** Single-turn completion with a separate system prompt. */
  completeWithSystem(systemPrompt: string, userPrompt: string): Promise<string>;
}

export type ApiProvider = 'claude' | 'gemini' | 'openai';
