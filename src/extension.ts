import * as vscode from 'vscode';
import { registerReviewCode } from './commands/reviewCode';
import { registerGeneratePR } from './commands/generatePR';
import { registerShowArchitecture } from './commands/showArchitecture';
import { registerCodeLens } from './commands/codeLens';
import { setApiKey, getApiProvider, PROVIDER_LABELS } from './settings/configManager';

export function activate(context: vscode.ExtensionContext): void {
  const outputChannel = vscode.window.createOutputChannel('CodeLens AI');
  context.subscriptions.push(outputChannel);

  outputChannel.appendLine('CodeLens AI activated');
  outputChannel.show(true);

  // 핵심 커맨드 등록
  registerReviewCode(context, outputChannel);
  registerGeneratePR(context, outputChannel);
  registerShowArchitecture(context, outputChannel);

  // 인라인 CodeLens 버튼 (함수/클래스 위 AI Review / AI Fix)
  registerCodeLens(context, outputChannel);

  // API 키를 SecretStorage에 안전하게 저장하는 커맨드
  context.subscriptions.push(
    vscode.commands.registerCommand('codelensai.setApiKey', async () => {
      const provider = getApiProvider();
      const providerLabel = PROVIDER_LABELS[provider] ?? provider;

      const key = await vscode.window.showInputBox({
        title: `CodeLens AI — ${providerLabel} API 키 설정`,
        prompt: `${providerLabel} API 키를 입력하세요 (SecretStorage에 암호화 저장됩니다)`,
        password: true,
        placeHolder: provider === 'claude' ? 'sk-ant-...' : provider === 'gemini' ? 'AIza...' : provider === 'grok' ? 'xai-...' : provider === 'groq' ? 'gsk_...' : provider === 'perplexity' ? 'pplx-...' : 'sk-...',
        ignoreFocusOut: true,
      });

      if (key) {
        await setApiKey(context.secrets, provider, key);
        vscode.window.showInformationMessage(
          `CodeLens AI: ${providerLabel} API 키가 저장되었습니다. ✓`
        );
        outputChannel.appendLine(`[setApiKey] ${providerLabel} API key stored`);
      }
    })
  );
}

export function deactivate(): void {
  // cleanup handled via context.subscriptions
}
