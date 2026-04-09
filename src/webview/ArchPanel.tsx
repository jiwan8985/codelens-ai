import React, { useEffect, useRef, useState } from 'react';

// ── Types shared with extension host ────────────────────────────────────────

interface StackInfo {
  databases: string[];
  httpClients: string[];
  frameworks: string[];
  externalAPIs: string[];
}

type PanelState =
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'error'; message: string }
  | { status: 'ready'; stackInfo: StackInfo; diagram: string };

// ── VSCode Webview API ───────────────────────────────────────────────────────

declare function acquireVsCodeApi(): { postMessage: (msg: unknown) => void };

const vscode = (() => {
  try {
    return acquireVsCodeApi();
  } catch {
    return { postMessage: (_msg: unknown) => {} };
  }
})();

// ── Badge colour per category ────────────────────────────────────────────────

const BADGE_STYLES: Record<keyof StackInfo, React.CSSProperties> = {
  frameworks: { background: '#8b5cf6' },
  databases:  { background: '#3b82f6' },
  httpClients:{ background: '#10b981' },
  externalAPIs:{ background: '#f59e0b' },
};

const BADGE_LABELS: Record<keyof StackInfo, string> = {
  frameworks:   'Framework',
  databases:    'DB',
  httpClients:  'HTTP',
  externalAPIs: 'API',
};

// ── Component ────────────────────────────────────────────────────────────────

const ArchPanel: React.FC = () => {
  const [state, setState] = useState<PanelState>({ status: 'loading' });
  const diagramRef = useRef<HTMLDivElement>(null);
  const renderIdRef = useRef(0);

  // Signal readiness and listen for messages from the extension host
  useEffect(() => {
    vscode.postMessage({ type: 'ready' });

    const handler = (event: MessageEvent) => {
      const msg = event.data as { type: string; [key: string]: unknown };
      switch (msg.type) {
        case 'loading':
          setState({ status: 'loading' });
          break;
        case 'empty':
          setState({ status: 'empty' });
          break;
        case 'error':
          setState({ status: 'error', message: String(msg.message ?? '알 수 없는 오류') });
          break;
        case 'update':
          setState({
            status: 'ready',
            stackInfo: msg.stackInfo as StackInfo,
            diagram: String(msg.diagram),
          });
          break;
      }
    };

    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  // Render Mermaid diagram whenever the diagram string changes
  useEffect(() => {
    if (state.status !== 'ready' || !diagramRef.current) return;

    const mermaid = (window as any).mermaid as
      | { render: (id: string, text: string) => Promise<{ svg: string }> }
      | undefined;

    if (!mermaid) return;

    const id = `arch-diagram-${++renderIdRef.current}`;
    mermaid
      .render(id, state.diagram)
      .then(({ svg }) => {
        if (diagramRef.current) {
          diagramRef.current.innerHTML = svg;
        }
      })
      .catch((err: Error) => {
        if (diagramRef.current) {
          diagramRef.current.innerHTML =
            `<p style="color:#ef4444;font-size:12px">다이어그램 렌더링 실패: ${err.message}</p>`;
        }
      });
  }, [state]);

  // ── Render states ──────────────────────────────────────────────────────────

  if (state.status === 'loading') {
    return (
      <div style={s.container}>
        <div style={s.center}>
          <div style={s.spinner} />
          <p style={s.dimText}>아키텍처 분석 중...</p>
        </div>
      </div>
    );
  }

  if (state.status === 'empty') {
    return (
      <div style={s.container}>
        <div style={s.center}>
          <p style={{ fontSize: 28, margin: '0 0 8px' }}>📂</p>
          <p style={{ margin: '0 0 6px', fontWeight: 600 }}>분석할 파일이 없습니다</p>
          <p style={{ ...s.dimText, fontSize: 12 }}>
            package.json, requirements.txt 또는<br />소스 파일(.ts/.js/.py)이 필요합니다.
          </p>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div style={s.container}>
        <div style={s.center}>
          <p style={{ fontSize: 28, margin: '0 0 8px' }}>⚠️</p>
          <p style={{ margin: '0 0 6px', fontWeight: 600, color: '#ef4444' }}>분석 실패</p>
          <p style={{ ...s.dimText, fontSize: 12 }}>{state.message}</p>
        </div>
      </div>
    );
  }

  // status === 'ready'
  const { stackInfo } = state;
  const categories: (keyof StackInfo)[] = ['frameworks', 'databases', 'httpClients', 'externalAPIs'];

  return (
    <div style={s.container}>
      <h2 style={s.title}>Architecture</h2>

      {/* Stack badges */}
      <div style={s.badgeRow}>
        {categories.map(cat =>
          stackInfo[cat].map((name: string) => (
            <span key={`${cat}-${name}`} style={{ ...s.badge, ...BADGE_STYLES[cat] }}>
              <span style={s.badgeLabel}>{BADGE_LABELS[cat]}</span>
              {name}
            </span>
          ))
        )}
      </div>

      {/* Mermaid diagram */}
      <div style={s.diagramWrapper}>
        <div ref={diagramRef} style={s.diagram} />
      </div>
    </div>
  );
};

// ── Styles ───────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  container: {
    padding: '16px',
    fontFamily: 'var(--vscode-font-family)',
    color: 'var(--vscode-editor-foreground)',
    minHeight: '100vh',
    boxSizing: 'border-box',
  },
  center: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: '80px',
    textAlign: 'center',
  },
  spinner: {
    width: 28,
    height: 28,
    border: '3px solid rgba(255,255,255,0.2)',
    borderTopColor: 'var(--vscode-editor-foreground)',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
    marginBottom: 12,
  },
  dimText: {
    opacity: 0.6,
    margin: 0,
  },
  title: {
    fontSize: 15,
    fontWeight: 600,
    margin: '0 0 12px',
    paddingBottom: 8,
    borderBottom: '1px solid var(--vscode-panel-border)',
  },
  badgeRow: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: 6,
    marginBottom: 20,
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    padding: '3px 10px',
    borderRadius: 12,
    fontSize: 11,
    fontWeight: 600,
    color: '#fff',
  },
  badgeLabel: {
    opacity: 0.75,
    fontSize: 9,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.05em',
  },
  diagramWrapper: {
    background: 'var(--vscode-editor-background)',
    border: '1px solid var(--vscode-panel-border)',
    borderRadius: 8,
    padding: 16,
    overflowX: 'auto',
  },
  diagram: {
    minHeight: 60,
  },
};

// Inject keyframe animation for the spinner
if (typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = `@keyframes spin { to { transform: rotate(360deg); } }`;
  document.head.appendChild(style);
}

export default ArchPanel;
