import * as vscode from 'vscode';
import simpleGit from 'simple-git';
import { resolveClient } from '../settings/configManager';
import { createClient } from '../ai/clientFactory';

// ── System prompt ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `당신은 숙련된 개발자입니다. 아래 git diff를 분석해서 PR body를 작성해주세요.

반드시 아래 형식으로 작성하세요 (한국어와 영어 모두):

## 변경 요약 / Summary
(변경 내용 간략 설명)

## 변경 이유 / Motivation
(변경이 필요했던 이유)

## 영향 범위 / Impact
(영향받는 파일/모듈/기능)

## 테스트 방법 / Testing
(검증 방법, 테스트 명령어 포함)`;

// ── Helpers ───────────────────────────────────────────────────────────────────

function getWorkspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

async function getGitDiff(workspaceRoot: string): Promise<{ diff: string; files: string[] }> {
  const git = simpleGit(workspaceRoot);

  const isRepo = await git.checkIsRepo().catch(() => false);
  if (!isRepo) {
    throw new Error('현재 폴더가 git 저장소가 아닙니다.');
  }

  type FileSummary = Array<{ file: string }>;
  let diff = '';
  let files: string[] = [];

  // 1. 현재 변경사항 전체 (staged + unstaged vs HEAD)
  try {
    diff = await git.diff(['HEAD']);
    const summary = await git.diffSummary(['HEAD']).catch(() => ({ files: [] as FileSummary }));
    files = summary.files.map(f => f.file);
  } catch { /* no commits yet */ }

  // 2. staged 변경사항만
  if (!diff.trim()) {
    diff = await git.diff(['--cached']);
    const summary = await git.diffSummary(['--cached']).catch(() => ({ files: [] as FileSummary }));
    files = summary.files.map(f => f.file);
  }

  // 3. 마지막 커밋 내용 (HEAD~1 → HEAD)
  if (!diff.trim()) {
    try {
      diff = await git.diff(['HEAD~1', 'HEAD']);
      const summary = await git.diffSummary(['HEAD~1', 'HEAD']);
      files = summary.files.map(f => f.file);
    } catch { /* only one commit */ }
  }

  // 4. unstaged 변경사항만 (git diff without args)
  if (!diff.trim()) {
    diff = await git.diff([]);
    const summary = await git.diffSummary([]).catch(() => ({ files: [] as FileSummary }));
    files = summary.files.map(f => f.file);
  }

  return { diff, files };
}

/** Trim diff to avoid hitting token limits (keep first 8 000 chars). */
function truncateDiff(diff: string, maxChars = 8000): string {
  if (diff.length <= maxChars) return diff;
  return diff.slice(0, maxChars) + '\n\n... (diff truncated for length)';
}

// ── Registration ──────────────────────────────────────────────────────────────

export function registerGeneratePR(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('codelensai.generatePR', async () => {
      const workspaceRoot = getWorkspaceRoot();
      if (!workspaceRoot) {
        vscode.window.showWarningMessage('CodeLens AI: 워크스페이스를 열어주세요.');
        return;
      }

      // Resolve AI client
      const { provider, apiKey } = await resolveClient(context);
      const client = createClient(provider, apiKey);
      const isMock = !apiKey;

      output.appendLine(`[generatePR] provider=${provider} mock=${isMock}`);

      let prBody = '';

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `CodeLens AI: PR 작성 중 (${isMock ? '데모' : provider})…`,
          cancellable: false,
        },
        async () => {
          try {
            // 1. Get git diff
            const { diff, files } = await getGitDiff(workspaceRoot);

            if (!diff.trim()) {
              vscode.window.showWarningMessage(
                'CodeLens AI: 변경된 내용이 없습니다. 커밋하거나 스테이징 후 다시 시도하세요.'
              );
              return;
            }

            output.appendLine(`[generatePR] changed files: ${files.join(', ')}`);

            const userPrompt =
              `변경된 파일 목록:\n${files.map(f => `- ${f}`).join('\n')}\n\ngit diff:\n\`\`\`diff\n${truncateDiff(diff)}\n\`\`\``;

            // 2. Call AI
            prBody = await client.completeWithSystem(SYSTEM_PROMPT, userPrompt);
            output.appendLine('[generatePR] PR body generated');
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            output.appendLine(`[generatePR] error: ${message}`);
            vscode.window.showErrorMessage(`CodeLens AI: ${message}`);
          }
        }
      );

      if (!prBody) return;

      // 3. Show QuickPick preview
      await showPrPreview(prBody, output);
    })
  );
}

// ── QuickPick preview ─────────────────────────────────────────────────────────

async function showPrPreview(prBody: string, output: vscode.OutputChannel): Promise<void> {
  // Build section items from headings
  const sectionItems = prBody
    .split('\n')
    .filter(line => line.startsWith('## '))
    .map(line => ({
      label: `  ${line.replace('## ', '')}`,
      kind: vscode.QuickPickItemKind.Default,
    }));

  const picker = vscode.window.createQuickPick();
  picker.title = 'CodeLens AI — PR Body 미리보기';
  picker.placeholder = prBody.slice(0, 120).replace(/\n/g, ' ') + '…';
  picker.items = [
    { label: '$(clippy) 클립보드에 복사', description: 'PR body 전체를 복사합니다' },
    { label: '$(go-to-file) 편집기에서 열기', description: '새 탭에서 마크다운으로 열기' },
    { label: '', kind: vscode.QuickPickItemKind.Separator },
    ...sectionItems,
  ];
  picker.ignoreFocusOut = true;
  picker.show();

  await new Promise<void>(resolve => {
    picker.onDidAccept(async () => {
      const selected = picker.selectedItems[0];
      if (!selected) { picker.dispose(); resolve(); return; }

      if (selected.label.includes('클립보드에 복사')) {
        await vscode.env.clipboard.writeText(prBody);
        vscode.window.showInformationMessage('CodeLens AI: PR body가 클립보드에 복사되었습니다.');
        output.appendLine('[generatePR] copied to clipboard');

      } else if (selected.label.includes('편집기에서 열기')) {
        const doc = await vscode.workspace.openTextDocument({
          content: prBody,
          language: 'markdown',
        });
        await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: true });
      }

      picker.dispose();
      resolve();
    });

    picker.onDidHide(() => { picker.dispose(); resolve(); });
  });
}
