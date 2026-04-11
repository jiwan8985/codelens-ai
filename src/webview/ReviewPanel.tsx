import React, { useEffect, useState } from 'react';

// ── Shared types ──────────────────────────────────────────────────────────────

interface ReviewResult {
  bugs: string[];
  improvements: string[];
  refactored: string;
  testCases: string[];
}

type PanelState =
  | { status: 'idle' }
  | { status: 'loading'; originalCode: string }
  | { status: 'ready'; originalCode: string; review: ReviewResult }
  | { status: 'error'; message: string };

// ── VSCode API ────────────────────────────────────────────────────────────────

declare function acquireVsCodeApi(): { postMessage: (msg: unknown) => void };
const vscode = (() => {
  try { return acquireVsCodeApi(); }
  catch { return { postMessage: (_: unknown) => {} }; }
})();

function copyToClipboard(text: string) {
  vscode.postMessage({ type: 'copyToClipboard', text });
}

// ── Sub-components ────────────────────────────────────────────────────────────

const Card: React.FC<{
  text: string;
  icon: string;
  bg: string;
  border: string;
}> = ({ text, icon, bg, border }) => (
  <div style={{
    display: 'flex', gap: 10, alignItems: 'flex-start',
    background: bg, border: `1px solid ${border}`,
    borderRadius: 6, padding: '8px 12px', marginBottom: 6,
    fontSize: 13, lineHeight: 1.5,
  }}>
    <span style={{ flexShrink: 0, marginTop: 1 }}>{icon}</span>
    <span>{text}</span>
  </div>
);

const SectionTitle: React.FC<{ title: string; count?: number }> = ({ title, count }) => (
  <h3 style={{
    fontSize: 12, fontWeight: 700, textTransform: 'uppercase',
    letterSpacing: '0.07em', opacity: 0.65, margin: '20px 0 8px',
  }}>
    {title}{count !== undefined && <span style={{ marginLeft: 6, opacity: 0.7 }}>({count})</span>}
  </h3>
);

const CodeBlock: React.FC<{ code: string; showCopy?: boolean }> = ({ code, showCopy }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    copyToClipboard(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div style={{ position: 'relative', marginBottom: 8 }}>
      <pre style={{
        background: 'var(--vscode-textCodeBlock-background, #1e1e1e)',
        border: '1px solid var(--vscode-panel-border)',
        borderRadius: 6, padding: '10px 12px',
        fontSize: 12, lineHeight: 1.6,
        overflowX: 'auto', whiteSpace: 'pre',
        margin: 0,
      }}>
        <code>{code}</code>
      </pre>
      {showCopy && (
        <button
          onClick={handleCopy}
          style={{
            position: 'absolute', top: 6, right: 8,
            background: copied ? '#10b981' : 'var(--vscode-button-background)',
            color: 'var(--vscode-button-foreground)',
            border: 'none', borderRadius: 4,
            padding: '2px 8px', fontSize: 11, cursor: 'pointer',
            transition: 'background 0.2s',
          }}
        >
          {copied ? '✓ 복사됨' : '복사'}
        </button>
      )}
    </div>
  );
};

const DiffView: React.FC<{ original: string; refactored: string }> = ({ original, refactored }) => {
  const [applied, setApplied] = useState(false);

  const handleApply = () => {
    vscode.postMessage({ type: 'applyFix', code: refactored });
    setApplied(true);
    setTimeout(() => setApplied(false), 2000);
  };

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 4 }}>
        <div>
          <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4, fontWeight: 600 }}>BEFORE</div>
          <pre style={{
            background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
            borderRadius: 6, padding: '10px 12px', fontSize: 12, lineHeight: 1.6,
            overflowX: 'auto', whiteSpace: 'pre', margin: 0, maxHeight: 320, overflowY: 'auto',
          }}>
            <code>{original}</code>
          </pre>
        </div>
        <div>
          <div style={{ fontSize: 11, opacity: 0.6, marginBottom: 4, fontWeight: 600, color: '#10b981' }}>AFTER</div>
          <pre style={{
            background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)',
            borderRadius: 6, padding: '10px 12px', fontSize: 12, lineHeight: 1.6,
            overflowX: 'auto', whiteSpace: 'pre', margin: 0, maxHeight: 320, overflowY: 'auto',
          }}>
            <code>{refactored}</code>
          </pre>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button
          onClick={handleApply}
          style={{
            background: applied ? '#10b981' : 'var(--vscode-button-background)',
            color: 'var(--vscode-button-foreground)',
            border: 'none', borderRadius: 6,
            padding: '5px 14px', fontSize: 12, fontWeight: 600,
            cursor: 'pointer', transition: 'background 0.2s',
          }}
        >
          {applied ? '✓ 적용됨' : '📝 에디터에 적용'}
        </button>
        <button
          onClick={() => copyToClipboard(refactored)}
          style={{
            background: 'transparent',
            color: 'var(--vscode-editor-foreground)',
            border: '1px solid var(--vscode-panel-border)',
            borderRadius: 6, padding: '5px 14px', fontSize: 12,
            cursor: 'pointer', opacity: 0.7,
          }}
        >
          복사
        </button>
      </div>
    </div>
  );
};

// ── Main component ────────────────────────────────────────────────────────────

const ReviewPanel: React.FC = () => {
  const [state, setState] = useState<PanelState>({ status: 'idle' });

  useEffect(() => {
    vscode.postMessage({ type: 'ready' });

    const handler = (event: MessageEvent) => {
      const msg = event.data as { type: string; [k: string]: unknown };
      switch (msg.type) {
        case 'idle':
          setState({ status: 'idle' });
          break;
        case 'loading':
          setState({ status: 'loading', originalCode: String(msg.originalCode ?? '') });
          break;
        case 'update':
          setState({
            status: 'ready',
            originalCode: String(msg.originalCode ?? ''),
            review: msg.review as ReviewResult,
          });
          break;
        case 'error':
          setState({ status: 'error', message: String(msg.message ?? '알 수 없는 오류') });
          break;
      }
    };

    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  // ── Idle ──────────────────────────────────────────────────────────────────

  if (state.status === 'idle') {
    return (
      <div style={s.container}>
        <div style={s.center}>
          <p style={{ fontSize: 28, marginBottom: 8 }}>🔍</p>
          <p style={{ fontWeight: 600 }}>코드를 선택하고 리뷰를 실행하세요</p>
          <p style={{ ...s.dim, fontSize: 12, marginTop: 6 }}>
            에디터에서 코드 블록을 선택 후<br/>우클릭 → CodeLens AI: Review Code
          </p>
        </div>
      </div>
    );
  }

  // ── Loading ───────────────────────────────────────────────────────────────

  if (state.status === 'loading') {
    return (
      <div style={s.container}>
        <div style={s.center}>
          <div style={s.spinner} />
          <p style={{ ...s.dim, marginTop: 12 }}>AI가 코드를 분석 중입니다…</p>
        </div>
      </div>
    );
  }

  // ── Error ─────────────────────────────────────────────────────────────────

  if (state.status === 'error') {
    return (
      <div style={s.container}>
        <div style={s.center}>
          <p style={{ fontSize: 28, marginBottom: 8 }}>⚠️</p>
          <p style={{ color: '#ef4444', fontWeight: 600 }}>리뷰 실패</p>
          <p style={{ ...s.dim, fontSize: 12, marginTop: 6 }}>{state.message}</p>
        </div>
      </div>
    );
  }

  // ── Ready ─────────────────────────────────────────────────────────────────

  const { originalCode, review } = state;
  const total = review.bugs.length + review.improvements.length;

  return (
    <div style={s.container}>
      {/* Header */}
      <div style={s.header}>
        <h2 style={s.title}>Code Review</h2>
        {total > 0 && (
          <div style={{ display: 'flex', gap: 6 }}>
            {review.bugs.length > 0 && (
              <span style={{ ...s.badge, background: '#ef4444' }}>
                {review.bugs.length}개 버그
              </span>
            )}
            {review.improvements.length > 0 && (
              <span style={{ ...s.badge, background: '#f59e0b' }}>
                {review.improvements.length}개 개선점
              </span>
            )}
          </div>
        )}
      </div>

      {/* Bugs */}
      {review.bugs.length > 0 && (
        <>
          <SectionTitle title="버그 / 잠재적 오류" count={review.bugs.length} />
          {review.bugs.map((bug, i) => (
            <Card key={i} text={bug} icon="🐛" bg="rgba(239,68,68,0.08)" border="rgba(239,68,68,0.25)" />
          ))}
        </>
      )}

      {/* Improvements */}
      {review.improvements.length > 0 && (
        <>
          <SectionTitle title="개선 제안" count={review.improvements.length} />
          {review.improvements.map((imp, i) => (
            <Card key={i} text={imp} icon="💡" bg="rgba(245,158,11,0.08)" border="rgba(245,158,11,0.25)" />
          ))}
        </>
      )}

      {/* Diff */}
      {review.refactored && (
        <>
          <SectionTitle title="리팩터링 제안" />
          <DiffView original={originalCode} refactored={review.refactored} />
        </>
      )}

      {/* Test cases */}
      {review.testCases.length > 0 && (
        <>
          <SectionTitle title="테스트 케이스" count={review.testCases.length} />
          {review.testCases.map((tc, i) => (
            <CodeBlock key={i} code={tc} showCopy />
          ))}
        </>
      )}
    </div>
  );
};

// ── Styles ────────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  container: {
    padding: '16px',
    fontFamily: 'var(--vscode-font-family)',
    color: 'var(--vscode-editor-foreground)',
    minHeight: '100vh',
    boxSizing: 'border-box',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottom: '1px solid var(--vscode-panel-border)',
    paddingBottom: 10,
    marginBottom: 4,
  },
  title: {
    fontSize: 15, fontWeight: 700, margin: 0,
  },
  badge: {
    padding: '2px 8px', borderRadius: 12,
    fontSize: 11, fontWeight: 700, color: '#fff',
  },
  center: {
    display: 'flex', flexDirection: 'column',
    alignItems: 'center', justifyContent: 'center',
    paddingTop: 80, textAlign: 'center',
  },
  dim: { opacity: 0.6, margin: 0 },
  spinner: {
    width: 28, height: 28,
    border: '3px solid rgba(255,255,255,0.15)',
    borderTopColor: 'var(--vscode-editor-foreground)',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
};

if (typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = `@keyframes spin { to { transform: rotate(360deg); } }`;
  document.head.appendChild(style);
}

export default ReviewPanel;
