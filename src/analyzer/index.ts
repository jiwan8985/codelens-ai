// Analyzer module — static analysis helpers for CodeLens AI
// TODO: implement AST-based code analysis using vscode.languages APIs

export interface AnalysisResult {
  language: string;
  symbols: string[];
  dependencies: string[];
}

export async function analyzeDocument(
  document: import('vscode').TextDocument
): Promise<AnalysisResult> {
  // Stub: returns basic metadata
  return {
    language: document.languageId,
    symbols: [],
    dependencies: [],
  };
}
