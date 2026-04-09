import * as vscode from 'vscode';
import { registerReviewCode } from './commands/reviewCode';
import { registerGeneratePR } from './commands/generatePR';
import { registerShowArchitecture } from './commands/showArchitecture';

export function activate(context: vscode.ExtensionContext): void {
  const outputChannel = vscode.window.createOutputChannel('CodeLens AI');
  context.subscriptions.push(outputChannel);

  outputChannel.appendLine('CodeLens AI activated');
  outputChannel.show(true);

  registerReviewCode(context, outputChannel);
  registerGeneratePR(context, outputChannel);
  registerShowArchitecture(context, outputChannel);
}

export function deactivate(): void {
  // cleanup handled via context.subscriptions
}
