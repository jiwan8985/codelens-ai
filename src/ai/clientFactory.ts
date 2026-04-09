import { AIClient, ApiProvider } from './aiClient';
import { ClaudeAdapter } from './claudeAdapter';
import { GeminiAdapter } from './geminiAdapter';
import { OpenAIAdapter } from './openaiAdapter';
import { MockAdapter } from './mockAdapter';

/**
 * Create an AI client for the given provider and key.
 * Returns a MockAdapter when apiKey is empty (demo / no-key mode).
 */
export function createClient(provider: ApiProvider, apiKey: string): AIClient {
  if (!apiKey) {
    return new MockAdapter();
  }

  switch (provider) {
    case 'claude':
      return new ClaudeAdapter(apiKey);
    case 'gemini':
      return new GeminiAdapter(apiKey);
    case 'openai':
      return new OpenAIAdapter(apiKey);
  }
}
