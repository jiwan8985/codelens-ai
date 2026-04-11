import * as vscode from 'vscode';

// 모든 파일에 CodeLens 제공 — 언어 서버가 심볼을 지원하면 자동으로 버튼 표시
// (언어 서버 없는 파일은 심볼 없음 → 버튼 없음으로 자연스럽게 처리)
const ALL_FILES_SELECTOR: vscode.DocumentSelector = { scheme: 'file' };

// ── CodeLens Provider ─────────────────────────────────────────────────────────

export class AIReviewCodeLensProvider implements vscode.CodeLensProvider {
  private readonly _onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this._onDidChangeCodeLenses.event;

  refresh(): void {
    this._onDidChangeCodeLenses.fire();
  }

  async provideCodeLenses(document: vscode.TextDocument): Promise<vscode.CodeLens[]> {
    const config = vscode.workspace.getConfiguration('codelensai');
    if (!config.get<boolean>('enableCodeLens', true)) return [];

    try {
      // VSCode의 언어 서버에서 심볼 목록 가져오기
      const symbols = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>(
        'vscode.executeDocumentSymbolProvider',
        document.uri
      );
      if (!symbols || symbols.length === 0) return [];

      const codeLenses: vscode.CodeLens[] = [];
      collectSymbols(symbols, codeLenses, document);
      return codeLenses;
    } catch {
      return [];
    }
  }
}

// ── Symbol traversal ──────────────────────────────────────────────────────────

const REVIEWABLE_KINDS = new Set([
  vscode.SymbolKind.Function,
  vscode.SymbolKind.Method,
  vscode.SymbolKind.Class,
  vscode.SymbolKind.Constructor,
]);

function collectSymbols(
  symbols: vscode.DocumentSymbol[],
  out: vscode.CodeLens[],
  document: vscode.TextDocument
): void {
  for (const sym of symbols) {
    if (REVIEWABLE_KINDS.has(sym.kind)) {
      // 선택 범위: 선언부 포함 전체 블록
      const range = sym.range;

      out.push(new vscode.CodeLens(new vscode.Range(range.start, range.start), {
        title: '$(eye) AI Review',
        tooltip: `CodeLens AI: "${sym.name}" 코드 리뷰`,
        command: 'codelensai.reviewRange',
        arguments: [document.uri, range],
      }));

      // 함수가 충분히 길면 "빠른 수정" 버튼도 추가
      if (range.end.line - range.start.line > 5) {
        out.push(new vscode.CodeLens(new vscode.Range(range.start, range.start), {
          title: '$(wand) AI Fix',
          tooltip: `CodeLens AI: "${sym.name}" 리팩터링 제안`,
          command: 'codelensai.fixRange',
          arguments: [document.uri, range],
        }));
      }
    }

    // 중첩 심볼 재귀 탐색 (클래스 안의 메서드 등)
    if (sym.children?.length) {
      collectSymbols(sym.children, out, document);
    }
  }
}

// ── Registration ──────────────────────────────────────────────────────────────

export function registerCodeLens(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel
): void {
  const provider = new AIReviewCodeLensProvider();

  // 모든 파일에 CodeLens 제공자 등록 (언어 무관)
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider(ALL_FILES_SELECTOR, provider)
  );

  // codelensai.reviewRange: 특정 범위 코드 리뷰
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'codelensai.reviewRange',
      async (uri: vscode.Uri, range: vscode.Range) => {
        const editor = await vscode.window.showTextDocument(uri, { preserveFocus: false });
        editor.selection = new vscode.Selection(range.start, range.end);
        editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
        await vscode.commands.executeCommand('codelensai.reviewCode');
        output.appendLine(`[CodeLens] reviewRange: ${uri.fsPath}:${range.start.line + 1}`);
      }
    )
  );

  // codelensai.fixRange: 특정 범위 리팩터링 (현재는 리뷰와 동일하게 동작, 추후 분리)
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'codelensai.fixRange',
      async (uri: vscode.Uri, range: vscode.Range) => {
        const editor = await vscode.window.showTextDocument(uri, { preserveFocus: false });
        editor.selection = new vscode.Selection(range.start, range.end);
        editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
        await vscode.commands.executeCommand('codelensai.reviewCode');
        output.appendLine(`[CodeLens] fixRange: ${uri.fsPath}:${range.start.line + 1}`);
      }
    )
  );

  output.appendLine('[CodeLens] Provider registered for all file types');
}
