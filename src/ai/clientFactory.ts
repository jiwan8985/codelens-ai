import * as vscode from 'vscode';
import { AIClient, ApiProvider } from './aiClient';
import { ClaudeAdapter } from './claudeAdapter';
import { GeminiAdapter } from './geminiAdapter';
import { OpenAIAdapter } from './openaiAdapter';
import { OpenAICompatibleAdapter } from './openaiCompatibleAdapter';
import { MockAdapter } from './mockAdapter';

interface ProviderConfig {
  baseUrl: string;
  defaultModel: string;
  local?: boolean; // true → no API key required
}

const PROVIDER_CONFIG: Partial<Record<ApiProvider, ProviderConfig>> = {
  // Western commercial
  grok:        { baseUrl: 'https://api.x.ai/v1',                                        defaultModel: 'grok-beta' },
  mistral:     { baseUrl: 'https://api.mistral.ai/v1',                                  defaultModel: 'mistral-small-latest' },
  groq:        { baseUrl: 'https://api.groq.com/openai/v1',                             defaultModel: 'llama-3.3-70b-versatile' },
  together:    { baseUrl: 'https://api.together.xyz/v1',                                defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  perplexity:  { baseUrl: 'https://api.perplexity.ai',                                  defaultModel: 'llama-3.1-sonar-small-128k-online' },
  cohere:      { baseUrl: 'https://api.cohere.com/compatibility/v1',                    defaultModel: 'command-r-plus' },
  // Chinese AI
  deepseek:    { baseUrl: 'https://api.deepseek.com/v1',                                defaultModel: 'deepseek-chat' },
  qwen:        { baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',     defaultModel: 'qwen-max' },
  zhipu:       { baseUrl: 'https://open.bigmodel.cn/api/paas/v4',                       defaultModel: 'glm-4-flash' },
  moonshot:    { baseUrl: 'https://api.moonshot.cn/v1',                                 defaultModel: 'moonshot-v1-8k' },
  yi:          { baseUrl: 'https://api.01.ai/v1',                                       defaultModel: 'yi-lightning' },
  // Local
  ollama:      { baseUrl: 'http://localhost:11434/v1',                                  defaultModel: 'llama3.2', local: true },
  lmstudio:    { baseUrl: 'http://localhost:1234/v1',                                   defaultModel: 'local-model', local: true },
};

/** Returns true for providers that run locally and need no API key. */
export function isLocalProvider(provider: ApiProvider): boolean {
  return PROVIDER_CONFIG[provider]?.local === true;
}

/**
 * Resolve the base URL for a provider.
 * Ollama and LM Studio allow overriding the host via settings.
 */
function resolveBaseUrl(provider: ApiProvider): string {
  const config = vscode.workspace.getConfiguration('codelensai');
  if (provider === 'ollama') {
    const host = config.get<string>('ollamaHost', 'http://localhost:11434');
    return `${host.replace(/\/$/, '')}/v1`;
  }
  if (provider === 'lmstudio') {
    const host = config.get<string>('lmstudioHost', 'http://localhost:1234');
    return `${host.replace(/\/$/, '')}/v1`;
  }
  return PROVIDER_CONFIG[provider]?.baseUrl ?? '';
}

/** Resolve the model for a provider (respects user overrides for local providers). */
function resolveModel(provider: ApiProvider): string {
  const config = vscode.workspace.getConfiguration('codelensai');
  if (provider === 'ollama') {
    return config.get<string>('ollamaModel', 'llama3.2');
  }
  if (provider === 'lmstudio') {
    return config.get<string>('lmstudioModel', 'local-model');
  }
  return PROVIDER_CONFIG[provider]?.defaultModel ?? '';
}

/**
 * Create an AI client for the given provider and key.
 * Local providers (Ollama, LM Studio) work without an API key.
 * All other providers fall back to MockAdapter when apiKey is empty.
 */
export function createClient(provider: ApiProvider, apiKey: string): AIClient {
  // Native adapters
  switch (provider) {
    case 'claude': return apiKey ? new ClaudeAdapter(apiKey) : new MockAdapter();
    case 'gemini': return apiKey ? new GeminiAdapter(apiKey) : new MockAdapter();
    case 'openai': return apiKey ? new OpenAIAdapter(apiKey) : new MockAdapter();
  }

  // OpenAI-compatible adapters
  const providerCfg = PROVIDER_CONFIG[provider];
  if (providerCfg) {
    // Local providers work without a key; remote ones need a key
    if (!apiKey && !providerCfg.local) {
      return new MockAdapter();
    }
    return new OpenAICompatibleAdapter(
      resolveBaseUrl(provider),
      resolveModel(provider),
      apiKey,
    );
  }

  return new MockAdapter();
}
