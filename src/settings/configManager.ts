import * as vscode from 'vscode';
import { ApiProvider } from '../ai/aiClient';
import { isLocalProvider } from '../ai/clientFactory';

const SECRET_KEY_PREFIX = 'codelensai.apiKey';

export function getApiProvider(): ApiProvider {
  const config = vscode.workspace.getConfiguration('codelensai');
  return config.get<ApiProvider>('apiProvider', 'gemini');
}

export async function getApiKey(
  secrets: vscode.SecretStorage,
  provider: ApiProvider
): Promise<string | undefined> {
  // 1. SecretStorage 우선 (보안)
  const secret = await secrets.get(`${SECRET_KEY_PREFIX}.${provider}`);
  if (secret) return secret;

  // 2. 설정 UI fallback (사용자가 직접 입력한 경우)
  const config = vscode.workspace.getConfiguration('codelensai');
  const fromSettings = config.get<string>('apiKey', '');
  return fromSettings || undefined;
}

export async function setApiKey(
  secrets: vscode.SecretStorage,
  provider: ApiProvider,
  apiKey: string
): Promise<void> {
  await secrets.store(`${SECRET_KEY_PREFIX}.${provider}`, apiKey);
}

export async function deleteApiKey(
  secrets: vscode.SecretStorage,
  provider: ApiProvider
): Promise<void> {
  await secrets.delete(`${SECRET_KEY_PREFIX}.${provider}`);
}

export const PROVIDER_LABELS: Record<string, string> = {
  claude:     'Anthropic Claude',
  gemini:     'Google Gemini',
  openai:     'OpenAI',
  grok:       'xAI Grok',
  mistral:    'Mistral AI',
  groq:       'Groq',
  together:   'Together AI',
  perplexity: 'Perplexity AI',
  cohere:     'Cohere',
  deepseek:   'DeepSeek',
  qwen:       'Alibaba Qwen',
  zhipu:      'Zhipu ChatGLM',
  moonshot:   'Moonshot (Kimi)',
  yi:         '01.AI Yi',
  ollama:     'Ollama (로컬)',
  lmstudio:   'LM Studio (로컬)',
};

const PROVIDER_KEY_PLACEHOLDER: Record<string, string> = {
  claude:     'sk-ant-...',
  openai:     'sk-...',
  gemini:     'AIza...',
  grok:       'xai-...',
  mistral:    'sk-...',
  groq:       'gsk_...',
  together:   'sk-...',
  perplexity: 'pplx-...',
  cohere:     'sk-...',
  deepseek:   'sk-...',
  qwen:       'sk-...',
  zhipu:      'sk-...',
  moonshot:   'sk-...',
  yi:         'sk-...',
};

/**
 * Resolve a provider + key pair, falling back to demo mode when no key is set.
 * Shows an inline input box so the user can set the key without leaving the editor.
 */
export async function resolveClient(
  context: vscode.ExtensionContext
): Promise<{ provider: ApiProvider; apiKey: string }> {
  const provider = getApiProvider();
  const apiKey = await getApiKey(context.secrets, provider);

  // Local providers (Ollama, LM Studio) never need a key
  if (!apiKey && isLocalProvider(provider)) {
    return { provider, apiKey: '' };
  }

  if (!apiKey) {
    const providerLabel = PROVIDER_LABELS[provider] ?? provider;
    const action = await vscode.window.showWarningMessage(
      `CodeLens AI: ${providerLabel} API 키가 없습니다. 데모 모드로 실행합니다.`,
      'API 키 설정',
      '계속 (데모)'
    );

    if (action === 'API 키 설정') {
      const entered = await vscode.window.showInputBox({
        title: `CodeLens AI — ${providerLabel} API 키 설정`,
        prompt: `${providerLabel} API 키를 입력하세요 (SecretStorage에 안전하게 저장됩니다)`,
        password: true,
        placeHolder: PROVIDER_KEY_PLACEHOLDER[provider] ?? 'sk-...',
        ignoreFocusOut: true,
      });
      if (entered) {
        await setApiKey(context.secrets, provider, entered);
        vscode.window.showInformationMessage(`CodeLens AI: ${providerLabel} API 키가 저장되었습니다.`);
        return { provider, apiKey: entered };
      }
    }

    return { provider, apiKey: '' };
  }

  return { provider, apiKey };
}
