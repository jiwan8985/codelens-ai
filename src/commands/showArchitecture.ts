import * as vscode from 'vscode';
import { detectStack } from '../analyzer/stackDetector';
import { generateMermaidDiagram } from '../analyzer/dependencyMapper';

// Singleton panel — only one architecture view at a time
let panel: vscode.WebviewPanel | undefined;

// ── Nonce ────────────────────────────────────────────────────────────────────

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 32 }, () =>
    chars.charAt(Math.floor(Math.random() * chars.length))
  ).join('');
}

// ── HTML template ────────────────────────────────────────────────────────────

function buildHtml(
  webviewJsUri: vscode.Uri,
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
    script-src 'nonce-${nonce}' https://cdn.jsdelivr.net;
    style-src 'unsafe-inline' https://cdn.jsdelivr.net;
    font-src https://cdn.jsdelivr.net data:;
    img-src data: blob: ${cspSource};
  ">
  <title>CodeLens AI — Architecture</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--vscode-editor-background);
      color: var(--vscode-editor-foreground);
      font-family: var(--vscode-font-family);
    }
    /* Make Mermaid SVG fill the container width */
    #root svg { max-width: 100%; height: auto; }
  </style>
</head>
<body>
  <div id="root"></div>
  <!-- Mermaid CDN -->
  <script nonce="${nonce}" src="https://cdn.jsdelivr.net/npm/mermaid@10.6.1/dist/mermaid.min.js"></script>
  <script nonce="${nonce}">
    mermaid.initialize({
      startOnLoad: false,
      theme: document.body.classList.contains('vscode-light') ? 'default' : 'dark',
      securityLevel: 'loose',
    });
  </script>
  <!-- React webview bundle -->
  <script nonce="${nonce}" src="${webviewJsUri}"></script>
</body>
</html>`;
}

// ── Analysis pipeline ────────────────────────────────────────────────────────

async function runAnalysis(
  workspaceRoot: string,
  output: vscode.OutputChannel
): Promise<void> {
  if (!panel) return;

  panel.webview.postMessage({ type: 'loading' });
  output.appendLine(`[Architecture] 스캔 시작: ${workspaceRoot}`);

  try {
    const stackInfo = await detectStack(workspaceRoot);
    const total =
      stackInfo.databases.length +
      stackInfo.httpClients.length +
      stackInfo.frameworks.length +
      stackInfo.externalAPIs.length;

    if (total === 0) {
      panel.webview.postMessage({ type: 'empty' });
      output.appendLine('[Architecture] 감지된 스택 없음');
      return;
    }

    const diagram = generateMermaidDiagram(stackInfo);
    panel.webview.postMessage({ type: 'update', stackInfo, diagram });

    output.appendLine(
      `[Architecture] 감지 완료 — ` +
      `frameworks: [${stackInfo.frameworks.join(', ')}] ` +
      `db: [${stackInfo.databases.join(', ')}] ` +
      `http: [${stackInfo.httpClients.join(', ')}] ` +
      `api: [${stackInfo.externalAPIs.join(', ')}]`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    output.appendLine(`[Architecture] 오류: ${message}`);
    if (panel) {
      panel.webview.postMessage({ type: 'error', message });
    }
  }
}

// ── Panel management ─────────────────────────────────────────────────────────

function getWorkspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function openPanel(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel
): void {
  if (panel) {
    panel.reveal(vscode.ViewColumn.Two);
    return;
  }

  panel = vscode.window.createWebviewPanel(
    'codelensaiArchitecture',
    'CodeLens AI — Architecture',
    vscode.ViewColumn.Two,
    {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist')],
      retainContextWhenHidden: true,
    }
  );

  const nonce = getNonce();
  const webviewJsUri = panel.webview.asWebviewUri(
    vscode.Uri.joinPath(context.extensionUri, 'dist', 'webview.js')
  );

  panel.webview.html = buildHtml(webviewJsUri, nonce, panel.webview.cspSource);

  // Webview signals it is mounted and ready to receive data
  panel.webview.onDidReceiveMessage(
    (msg: { type: string }) => {
      if (msg.type === 'ready') {
        const root = getWorkspaceRoot();
        if (root) {
          runAnalysis(root, output);
        } else {
          panel?.webview.postMessage({ type: 'empty' });
        }
      }
    },
    undefined,
    context.subscriptions
  );

  panel.onDidDispose(() => {
    panel = undefined;
  }, null, context.subscriptions);
}

// ── Registration ─────────────────────────────────────────────────────────────

export function registerShowArchitecture(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel
): void {
  // Manual command: palette / context menu
  context.subscriptions.push(
    vscode.commands.registerCommand('codelensai.showArchitecture', () => {
      openPanel(context, output);
    })
  );

  // Auto-refresh when a source file is saved
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(doc => {
      if (!panel) return;
      if (!/\.[jt]sx?$|\.py$/.test(doc.fileName)) return;
      const root = getWorkspaceRoot();
      if (root) runAnalysis(root, output);
    })
  );

  // Auto-open when a workspace is available on activation
  const root = getWorkspaceRoot();
  if (root) {
    openPanel(context, output);
  }
}
