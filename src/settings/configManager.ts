import * as vscode from 'vscode';
import { ApiProvider } from '../ai/aiClient';

const SECRET_KEY_PREFIX = 'codelensai.apiKey';

export function getApiProvider(): ApiProvider {
  const config = vscode.workspace.getConfiguration('codelensai');
  return config.get<ApiProvider>('apiProvider', 'gemini');
}

export async function getApiKey(
  secrets: vscode.SecretStorage,
  provider: ApiProvider
): Promise<string | undefined> {
  return secrets.get(`${SECRET_KEY_PREFIX}.${provider}`);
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

/**
 * Resolve a provider + key pair, falling back to demo mode (empty key → MockAdapter)
 * when no key is configured. Shows a notification with a "설정 열기" action button.
 *
 * Never returns undefined — always returns a usable { provider, apiKey } object.
 * An empty apiKey means the factory will create a MockAdapter.
 */
export async function resolveClient(
  context: vscode.ExtensionContext
): Promise<{ provider: ApiProvider; apiKey: string }> {
  const provider = getApiProvider();
  const apiKey = await getApiKey(context.secrets, provider);

  if (!apiKey) {
    // Show notification; user can open settings but analysis still runs in demo mode
    const providerLabel = { claude: 'Claude', gemini: 'Gemini', openai: 'OpenAI' }[provider];
    const action = await vscode.window.showWarningMessage(
      `CodeLens AI: ${providerLabel} API 키가 없습니다. 데모 모드로 실행합니다.`,
      '설정 열기',
      '계속'
    );

    if (action === '설정 열기') {
      // Open the extension settings and let the user set a key; then return demo mode
      // for this run — they can re-run after saving the key
      await vscode.commands.executeCommand('workbench.action.openSettings', '@ext:undefined_publisher.codelens-ai');
    }

    // Empty key → clientFactory picks MockAdapter
    return { provider, apiKey: '' };
  }

  return { provider, apiKey };
}
