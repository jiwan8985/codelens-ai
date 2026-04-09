import * as vscode from 'vscode';
import { resolveClient } from '../settings/configManager';
import { createClient } from '../ai/clientFactory';

// ── Types shared with ReviewPanel webview ────────────────────────────────────

export interface ReviewResult {
  bugs: string[];
  improvements: string[];
  refactored: string;
  testCases: string[];
}

// ── Singleton panel ───────────────────────────────────────────────────────────

let panel: vscode.WebviewPanel | undefined;

// ── System prompt ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `당신은 10년 경력의 시니어 개발자입니다. 아래 코드를 리뷰해주세요.
반드시 아래 JSON 형식으로만 응답하세요 (마크다운 코드 블록 없이):
{
  "bugs": ["발견된 버그 또는 잠재적 오류 (string[]"],
  "improvements": ["개선 제안 사항 (string[])"],
  "refactored": "리팩터링된 전체 코드 (string)",
  "testCases": ["테스트 케이스 코드 (string[])"]
}`;

// ── JSON extraction ───────────────────────────────────────────────────────────

function extractJson(raw: string): ReviewResult {
  // Strip markdown code fences if present
  const stripped = raw.replace(/^```(?:json)?\s*/m, '').replace(/\s*```\s*$/m, '').trim();

  try {
    const parsed = JSON.parse(stripped) as Partial<ReviewResult>;
    return {
      bugs: Array.isArray(parsed.bugs) ? parsed.bugs : [],
      improvements: Array.isArray(parsed.improvements) ? parsed.improvements : [],
      refactored: typeof parsed.refactored === 'string' ? parsed.refactored : '',
      testCases: Array.isArray(parsed.testCases) ? parsed.testCases : [],
    };
  } catch {
    // If AI didn't return valid JSON, wrap the raw text as an improvement note
    return {
      bugs: [],
      improvements: [raw],
      refactored: '',
      testCases: [],
    };
  }
}

// ── HTML template ─────────────────────────────────────────────────────────────

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 32 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

function buildReviewHtml(
  reviewJsUri: vscode.Uri,
  nonce: string,
  cspSource: string
): string {
  return /* html */ `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="
    default-src 'none';
    script-src 'nonce-${nonce}';
    style-src 'unsafe-inline';
    img-src data: ${cspSource};
  ">
  <title>CodeLens AI — Code Review</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--vscode-editor-background);
      color: var(--vscode-editor-foreground);
      font-family: var(--vscode-font-family);
    }
  </style>
</head>
<body>
  <div id="review-root"></div>
  <script nonce="${nonce}" src="${reviewJsUri}"></script>
</body>
</html>`;
}

// ── Registration ──────────────────────────────────────────────────────────────

export function registerReviewCode(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('codelensai.reviewCode', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showWarningMessage('CodeLens AI: 활성화된 편집기가 없습니다.');
        return;
      }

      // Extract selected code (or full file if no selection)
      const selection = editor.selection;
      const originalCode = selection.isEmpty
        ? editor.document.getText()
        : editor.document.getText(selection);

      if (!originalCode.trim()) {
        vscode.window.showWarningMessage('CodeLens AI: 분석할 코드가 없습니다.');
        return;
      }

      // Open / reveal the review panel
      openReviewPanel(context, output, originalCode);

      // Resolve AI client (may be mock in demo mode)
      const { provider, apiKey } = await resolveClient(context);
      const client = createClient(provider, apiKey);
      const isMock = !apiKey;

      output.appendLine(`[reviewCode] provider=${provider} mock=${isMock}`);

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `CodeLens AI: 코드 리뷰 중 (${isMock ? '데모' : provider})…`,
          cancellable: false,
        },
        async () => {
          try {
            const userPrompt =
              `언어: ${editor.document.languageId}\n\n코드:\n\`\`\`\n${originalCode}\n\`\`\``;

            const raw = await client.completeWithSystem(SYSTEM_PROMPT, userPrompt);
            const review = extractJson(raw);

            output.appendLine(`[reviewCode] bugs=${review.bugs.length} improvements=${review.improvements.length}`);

            panel?.webview.postMessage({ type: 'update', originalCode, review });
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            output.appendLine(`[reviewCode] error: ${message}`);
            panel?.webview.postMessage({ type: 'error', message });
          }
        }
      );
    })
  );
}

// ── Panel management ──────────────────────────────────────────────────────────

function openReviewPanel(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel,
  originalCode: string
): void {
  if (panel) {
    panel.reveal(vscode.ViewColumn.Two);
    panel.webview.postMessage({ type: 'loading', originalCode });
    return;
  }

  panel = vscode.window.createWebviewPanel(
    'codelensaiReview',
    'CodeLens AI — Review',
    vscode.ViewColumn.Two,
    {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist')],
      retainContextWhenHidden: true,
    }
  );

  const nonce = getNonce();
  const reviewJsUri = panel.webview.asWebviewUri(
    vscode.Uri.joinPath(context.extensionUri, 'dist', 'reviewPanel.js')
  );

  panel.webview.html = buildReviewHtml(reviewJsUri, nonce, panel.webview.cspSource);

  // Handle copy-to-clipboard requests from webview
  panel.webview.onDidReceiveMessage(
    async (msg: { type: string; text?: string }) => {
      if (msg.type === 'ready') {
        panel?.webview.postMessage({ type: 'loading', originalCode });
      }
      if (msg.type === 'copyToClipboard' && msg.text) {
        await vscode.env.clipboard.writeText(msg.text);
        vscode.window.showInformationMessage('클립보드에 복사되었습니다.');
      }
    },
    undefined,
    context.subscriptions
  );

  panel.onDidDispose(() => {
    panel = undefined;
    output.appendLine('[reviewCode] panel closed');
  }, null, context.subscriptions);
}
