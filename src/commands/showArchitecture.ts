import * as path from 'path';
import * as vscode from 'vscode';
import { detectStack, detectStackForFile } from '../analyzer/stackDetector';
import { generateMermaidDiagram } from '../analyzer/dependencyMapper';
import { estimateCost } from '../analyzer/costEstimator';
import { getApiProvider, PROVIDER_LABELS } from '../settings/configManager';

export type AnalysisScope = 'project' | 'file';

// ── Module-level state ────────────────────────────────────────────────────────

let panel: vscode.WebviewPanel | undefined;
let currentScope: AnalysisScope = 'project';
let currentFilePath: string | undefined;
let debounceTimer: ReturnType<typeof setTimeout> | undefined;

// ── Helpers ───────────────────────────────────────────────────────────────────

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 32 }, () =>
    chars.charAt(Math.floor(Math.random() * chars.length))
  ).join('');
}

function getWorkspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

// 저장 시 재분석을 트리거할 소스 파일 확장자
function isSourceFile(fileName: string): boolean {
  return /\.[jt]sx?$|\.py$|\.go$|\.rs$|\.rb$|\.php$|\.cs$|\.dart$|\.ex$|\.exs$|\.kt$|\.java$|\.swift$|\.scala$|\.vue$|\.svelte$|\.sh$|\.bash$|\.zsh$|\.fish$|\.bat$|\.cmd$|\.ps1$|\.psm1$/.test(fileName);
}

// 매니페스트·인프라 파일 변경 시에도 재분석
function isManifestFile(fileName: string): boolean {
  const base = path.basename(fileName);
  // 이름 정확 일치
  if (/^(?:Gemfile|Makefile|makefile|GNUmakefile|Dockerfile|Containerfile|Jenkinsfile|pyproject\.toml|go\.mod|Cargo\.toml|pubspec\.yaml|mix\.exs|pom\.xml|package\.json|composer\.json|\.gitlab-ci\.yml|\.travis\.yml)$/.test(base))
    return true;
  // 확장자 패턴
  if (/(?:requirements.*\.txt|\.csproj|\.tf|\.tfvars|build\.gradle(\.kts)?)$/.test(base))
    return true;
  // GitHub Actions / CircleCI / Azure Pipelines YAML
  if (/\.ya?ml$/.test(base)) {
    const normalized = fileName.replace(/\\/g, '/');
    return /\/(\.github\/workflows|\.circleci|k8s|kubernetes|manifests|manifest|deploy|infra|helm)\//.test(normalized)
      || /azure-pipelines/.test(base);
  }
  return false;
}

/** 짧은 딜레이로 재분석을 debounce — 빠른 저장 연타 시 중복 스캔 방지 */
function scheduleAnalysis(output: vscode.OutputChannel): void {
  const delay = vscode.workspace.getConfiguration('codelensai').get<number>('refreshDelay', 800);
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => runAnalysis(output), delay);
}

// ── HTML template ─────────────────────────────────────────────────────────────

function buildHtml(webviewJsUri: vscode.Uri, nonce: string, cspSource: string): string {
  return /* html */ `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="
    default-src 'none';
    script-src 'nonce-${nonce}' 'unsafe-eval' ${cspSource};
    style-src 'unsafe-inline' ${cspSource};
    font-src ${cspSource} data:;
    img-src data: blob: ${cspSource};
    worker-src blob:;
  ">
  <title>CodeLens AI — Architecture</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--vscode-editor-background);
      color: var(--vscode-editor-foreground);
      font-family: var(--vscode-font-family);
    }
    #root svg { max-width: 100%; min-height: 80px; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${webviewJsUri}"></script>
</body>
</html>`;
}

// ── Analysis pipeline ─────────────────────────────────────────────────────────

async function runAnalysis(output: vscode.OutputChannel): Promise<void> {
  if (!panel) return;

  panel.webview.postMessage({ type: 'loading' });

  try {
    let stackInfo;

    if (currentScope === 'file') {
      if (!currentFilePath) {
        panel.webview.postMessage({ type: 'empty' });
        return;
      }
      output.appendLine(`[Architecture] 파일 스캔: ${currentFilePath}`);
      stackInfo = await detectStackForFile(currentFilePath);
    } else {
      const root = getWorkspaceRoot();
      if (!root) {
        panel.webview.postMessage({ type: 'empty' });
        return;
      }
      output.appendLine(`[Architecture] 프로젝트 스캔: ${root}`);
      stackInfo = await detectStack(root);
    }

    const total =
      stackInfo.databases.length +
      stackInfo.httpClients.length +
      stackInfo.frameworks.length +
      stackInfo.externalAPIs.length;

    if (total === 0) {
      panel.webview.postMessage({
        type: 'empty',
        scope: currentScope,
        fileName: currentFilePath ? path.basename(currentFilePath) : undefined,
      });
      output.appendLine('[Architecture] 감지된 스택 없음');
      return;
    }

    const diagram = generateMermaidDiagram(stackInfo);
    const costEstimate = estimateCost(stackInfo);

    const provider = getApiProvider();
    panel.webview.postMessage({
      type: 'update',
      stackInfo,
      diagram,
      costEstimate,
      scope: currentScope,
      fileName: currentFilePath ? path.basename(currentFilePath) : undefined,
      provider,
      providerLabel: PROVIDER_LABELS[provider] ?? provider,
    });

    output.appendLine(
      `[Architecture][${currentScope}] fw:[${stackInfo.frameworks}] ` +
      `db:[${stackInfo.databases}] http:[${stackInfo.httpClients}] api:[${stackInfo.externalAPIs}]`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    output.appendLine(`[Architecture] 오류: ${message}`);
    panel?.webview.postMessage({ type: 'error', message });
  }
}

// ── Panel management ──────────────────────────────────────────────────────────

function openPanel(context: vscode.ExtensionContext, output: vscode.OutputChannel): boolean {
  if (panel) {
    panel.reveal(vscode.ViewColumn.Two);
    return false; // existing panel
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

  panel.webview.onDidReceiveMessage(
    async (msg: { type: string; scope?: AnalysisScope }) => {
      if (msg.type === 'ready') {
        await runAnalysis(output);
      }
      if (msg.type === 'refresh') {
        await runAnalysis(output);
      }
      if (msg.type === 'setScope' && msg.scope) {
        currentScope = msg.scope;
        // 파일 스코프로 전환 시 현재 에디터 파일을 기준으로 사용
        if (currentScope === 'file') {
          const activeFile = vscode.window.activeTextEditor?.document.fileName;
          currentFilePath = activeFile && isSourceFile(activeFile) ? activeFile : undefined;
        }
        await runAnalysis(output);
      }
    },
    undefined,
    context.subscriptions
  );

  panel.onDidDispose(() => { panel = undefined; }, null, context.subscriptions);
  return true; // new panel
}

// ── Registration ──────────────────────────────────────────────────────────────

export function registerShowArchitecture(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel
): void {
  // 커맨드: 수동 실행 (팔레트 / 우클릭)
  context.subscriptions.push(
    vscode.commands.registerCommand('codelensai.showArchitecture', () => {
      // 파일 스코프 상태라면 현재 활성 파일로 업데이트
      if (currentScope === 'file') {
        const activeFile = vscode.window.activeTextEditor?.document.fileName;
        currentFilePath = activeFile && isSourceFile(activeFile) ? activeFile : undefined;
      }
      const isNew = openPanel(context, output);
      // 패널이 이미 존재했으면 재분석 실행 (새 패널은 ready 이벤트로 자동 분석)
      if (!isNew) {
        scheduleAnalysis(output);
      }
    })
  );

  // 소스 파일 또는 매니페스트 파일 저장 시 자동 갱신 (debounce 적용)
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(doc => {
      if (!panel) return;
      if (!isSourceFile(doc.fileName) && !isManifestFile(doc.fileName)) return;

      if (currentScope === 'file' && isSourceFile(doc.fileName)) {
        currentFilePath = doc.fileName;
      }
      scheduleAnalysis(output);
    })
  );

  // 활성 에디터 변경 시 — 파일 스코프일 때만 자동 전환 (debounce 적용)
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (!panel) return;
      if (currentScope !== 'file') return;
      if (!editor || !isSourceFile(editor.document.fileName)) return;

      currentFilePath = editor.document.fileName;
      scheduleAnalysis(output);
    })
  );

  // 설정에 따라 활성화 시 자동 열기
  const autoShow = vscode.workspace.getConfiguration('codelensai').get<boolean>('autoShowArchitecture', true);
  if (autoShow && getWorkspaceRoot()) {
    openPanel(context, output);
  }
}
