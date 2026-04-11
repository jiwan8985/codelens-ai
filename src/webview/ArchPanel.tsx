import React, { useState, useEffect } from 'react';

// ── Types ──────────────────────────────────────────────────────────────────────

type AnalysisScope = 'project' | 'file';

interface StackInfo {
  databases: string[];
  httpClients: string[];
  frameworks: string[];
  externalAPIs: string[];
}

interface CostBreakdown {
  service: string;
  minUsd: number;
  maxUsd: number;
  note: string;
  icon: string;
}

interface CostEstimate {
  minUsd: number;
  maxUsd: number;
  currency: 'USD';
  provider: 'AWS';
  breakdown: CostBreakdown[];
}

type PanelState =
  | { status: 'loading' }
  | { status: 'empty';  scope: AnalysisScope; fileName?: string }
  | { status: 'error';  message: string }
  | { status: 'ready';  stackInfo: StackInfo; diagram: string; costEstimate: CostEstimate; scope: AnalysisScope; fileName?: string; provider?: string; providerLabel?: string };

// ── VSCode API ─────────────────────────────────────────────────────────────────

declare function acquireVsCodeApi(): { postMessage: (msg: unknown) => void };
const vscode = (() => {
  try { return acquireVsCodeApi(); }
  catch { return { postMessage: (_: unknown) => {} }; }
})();

// ── Scope Toggle ──────────────────────────────────────────────────────────────

const ScopeToggle: React.FC<{ scope: AnalysisScope; fileName?: string }> = ({ scope, fileName }) => {
  const switchTo = (next: AnalysisScope) => {
    vscode.postMessage({ type: 'setScope', scope: next });
  };

  return (
    <div style={tog.wrap}>
      <button
        style={{ ...tog.btn, ...(scope === 'file' ? tog.active : tog.inactive) }}
        onClick={() => switchTo('file')}
      >
        📄 파일
      </button>
      <button
        style={{ ...tog.btn, ...(scope === 'project' ? tog.active : tog.inactive) }}
        onClick={() => switchTo('project')}
      >
        📁 프로젝트
      </button>
      {scope === 'file' && fileName && (
        <span style={tog.filename} title={fileName}>{fileName}</span>
      )}
    </div>
  );
};

const tog: Record<string, React.CSSProperties> = {
  wrap: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  btn: {
    padding: '3px 10px',
    borderRadius: 6,
    border: '1px solid var(--vscode-panel-border)',
    cursor: 'pointer',
    fontSize: 11,
    fontWeight: 600,
    transition: 'background 0.15s',
  },
  active: {
    background: 'var(--vscode-button-background)',
    color: 'var(--vscode-button-foreground)',
    borderColor: 'var(--vscode-button-background)',
  },
  inactive: {
    background: 'transparent',
    color: 'var(--vscode-editor-foreground)',
    opacity: 0.65,
  },
  filename: {
    fontSize: 11,
    opacity: 0.6,
    maxWidth: 160,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    marginLeft: 4,
  },
};

// ── Badge styles ──────────────────────────────────────────────────────────────

const BADGE_STYLES: Record<keyof StackInfo, React.CSSProperties> = {
  frameworks:   { background: '#8b5cf6' },
  databases:    { background: '#3b82f6' },
  httpClients:  { background: '#10b981' },
  externalAPIs: { background: '#f59e0b' },
};

const BADGE_LABELS: Record<keyof StackInfo, string> = {
  frameworks:   'FW',
  databases:    'DB',
  httpClients:  'HTTP',
  externalAPIs: 'API',
};

// ── Cost components ───────────────────────────────────────────────────────────

const CostBadge: React.FC<{ estimate: CostEstimate }> = ({ estimate }) => {
  const { minUsd, maxUsd } = estimate;
  const label =
    minUsd === 0 && maxUsd === 0 ? '무료 티어 가능'
    : minUsd === maxUsd ? `월 $${minUsd}`
    : `월 $${minUsd}~$${maxUsd}`;
  const color = maxUsd >= 200 ? '#ef4444' : maxUsd >= 100 ? '#f59e0b' : '#10b981';
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 6,
      background: `${color}22`, border: `1px solid ${color}55`,
      borderRadius: 8, padding: '5px 12px',
      fontSize: 12, fontWeight: 700, color,
    }}>
      <span style={{ fontSize: 15 }}>💰</span>
      <span>AWS {label} / mo</span>
    </div>
  );
};

const CostTable: React.FC<{ estimate: CostEstimate }> = ({ estimate }) => {
  const billable = estimate.breakdown.filter(b => b.maxUsd > 0);
  if (billable.length === 0) return null;
  return (
    <div style={ct.wrap}>
      <div style={ct.head}>
        <span>서비스</span><span style={{ textAlign: 'right' }}>월 예상 (USD)</span>
      </div>
      {billable.map(b => (
        <div key={b.service} style={ct.row}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>{b.icon}</span>
            <span>
              <span style={{ fontWeight: 600 }}>{b.service}</span>
              <span style={{ opacity: 0.5, fontSize: 11, marginLeft: 6 }}>{b.note}</span>
            </span>
          </span>
          <span style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
            ${b.minUsd}~${b.maxUsd}
          </span>
        </div>
      ))}
      <div style={ct.total}>
        <span>합계</span>
        <span style={{ fontWeight: 700 }}>${estimate.minUsd}~${estimate.maxUsd}</span>
      </div>
    </div>
  );
};

const ct: Record<string, React.CSSProperties> = {
  wrap: { marginTop: 16, border: '1px solid var(--vscode-panel-border)', borderRadius: 8, overflow: 'hidden', fontSize: 12 },
  head: { display: 'flex', justifyContent: 'space-between', padding: '6px 12px', background: 'var(--vscode-editor-lineHighlightBackground)', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7 },
  row:  { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 12px', borderTop: '1px solid var(--vscode-panel-border)' },
  total:{ display: 'flex', justifyContent: 'space-between', padding: '7px 12px', borderTop: '1px solid var(--vscode-panel-border)', background: 'var(--vscode-editor-lineHighlightBackground)', fontWeight: 700, fontSize: 13 },
};

// ── Architecture Diagram (pure React, no mermaid) ─────────────────────────────

const CATEGORY_CONFIG: Array<{ key: keyof StackInfo; label: string; color: string; shape: string }> = [
  { key: 'frameworks',   label: 'Framework',  color: '#8b5cf6', shape: 'rect' },
  { key: 'databases',    label: 'Database',   color: '#3b82f6', shape: 'cylinder' },
  { key: 'httpClients',  label: 'HTTP Client', color: '#10b981', shape: 'rect' },
  { key: 'externalAPIs', label: 'External API', color: '#f59e0b', shape: 'diamond' },
];

const ArchDiagram: React.FC<{ stackInfo: StackInfo }> = ({ stackInfo }) => {
  const cols = CATEGORY_CONFIG.filter(c => stackInfo[c.key].length > 0);
  if (cols.length === 0) return null;

  // Layout constants
  const PAD = 16;
  const APP_W = 120; const APP_H = 36;
  const NODE_W = 110; const NODE_H = 28;
  const COL_GAP = 24;
  const ROW_GAP = 10;
  const HEADER_H = 22;

  // Calculate column widths and positions
  const colData = cols.map(c => ({
    ...c,
    items: stackInfo[c.key],
  }));

  const totalColW = cols.length * NODE_W + (cols.length - 1) * COL_GAP;
  const svgW = Math.max(totalColW + PAD * 2, APP_W + PAD * 2);
  const appX = svgW / 2 - APP_W / 2;
  const appY = PAD;

  // Find tallest column
  const maxItems = Math.max(...colData.map(c => c.items.length));
  const colsY = appY + APP_H + 40; // below the app node
  const svgH = colsY + HEADER_H + maxItems * (NODE_H + ROW_GAP) + ROW_GAP + PAD;

  // Column x positions (centered under app)
  const colsStartX = (svgW - totalColW) / 2;
  const colPositions = colData.map((_, i) => colsStartX + i * (NODE_W + COL_GAP));

  const appCenterX = appX + APP_W / 2;
  const appBottomY = appY + APP_H;

  return (
    <svg
      width="100%"
      viewBox={`0 0 ${svgW} ${svgH}`}
      style={{ display: 'block', overflow: 'visible' }}
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
          <path d="M0,0 L0,6 L8,3 z" fill="#6b7280" />
        </marker>
      </defs>

      {/* App node */}
      <rect
        x={appX} y={appY} width={APP_W} height={APP_H} rx={6}
        fill="var(--vscode-button-background)" stroke="var(--vscode-button-background)" strokeWidth={1.5}
      />
      <text
        x={appX + APP_W / 2} y={appY + APP_H / 2 + 5}
        textAnchor="middle" fontSize={12} fontWeight="700"
        fill="var(--vscode-button-foreground)"
      >
        Application
      </text>

      {/* Lines from App to each column header */}
      {colPositions.map((colX, ci) => {
        const colCenterX = colX + NODE_W / 2;
        return (
          <line
            key={`line-${ci}`}
            x1={appCenterX} y1={appBottomY}
            x2={colCenterX} y2={colsY}
            stroke="#6b7280" strokeWidth={1.5}
            markerEnd="url(#arrow)"
          />
        );
      })}

      {/* Columns */}
      {colData.map((col, ci) => {
        const colX = colPositions[ci];
        const colCenterX = colX + NODE_W / 2;
        return (
          <g key={col.key}>
            {/* Category header */}
            <rect
              x={colX} y={colsY} width={NODE_W} height={HEADER_H} rx={4}
              fill={col.color} opacity={0.9}
            />
            <text
              x={colCenterX} y={colsY + HEADER_H / 2 + 5}
              textAnchor="middle" fontSize={10} fontWeight="700" fill="#fff"
            >
              {col.label}
            </text>

            {/* Item nodes */}
            {col.items.map((item, ri) => {
              const ny = colsY + HEADER_H + ROW_GAP + ri * (NODE_H + ROW_GAP);
              return (
                <g key={item}>
                  <rect
                    x={colX} y={ny} width={NODE_W} height={NODE_H} rx={4}
                    fill={`${col.color}22`} stroke={col.color} strokeWidth={1}
                  />
                  <text
                    x={colCenterX} y={ny + NODE_H / 2 + 5}
                    textAnchor="middle" fontSize={11} fontWeight="500"
                    fill="var(--vscode-editor-foreground)"
                  >
                    {item.length > 13 ? item.slice(0, 12) + '…' : item}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
};

// ── Main Component ────────────────────────────────────────────────────────────

const ArchPanel: React.FC = () => {
  const [state, setState] = useState<PanelState>({ status: 'loading' });

  useEffect(() => {
    vscode.postMessage({ type: 'ready' });
    const handler = (event: MessageEvent) => {
      const msg = event.data as { type: string; [key: string]: unknown };
      switch (msg.type) {
        case 'loading':
          setState({ status: 'loading' });
          break;
        case 'empty':
          setState({
            status: 'empty',
            scope: (msg.scope as AnalysisScope) ?? 'project',
            fileName: msg.fileName as string | undefined,
          });
          break;
        case 'error':
          setState({ status: 'error', message: String(msg.message ?? '알 수 없는 오류') });
          break;
        case 'update':
          setState({
            status: 'ready',
            stackInfo: msg.stackInfo as StackInfo,
            diagram: String(msg.diagram),
            costEstimate: msg.costEstimate as CostEstimate,
            scope: (msg.scope as AnalysisScope) ?? 'project',
            fileName: msg.fileName as string | undefined,
            provider: msg.provider as string | undefined,
            providerLabel: msg.providerLabel as string | undefined,
          });
          break;
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  // ── Render states ────────────────────────────────────────────────────────────

  if (state.status === 'loading') {
    return (
      <div style={s.container}>
        <div style={s.center}>
          <div style={s.spinner} />
          <p style={s.dim}>분석 중...</p>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div style={s.container}>
        <div style={s.center}>
          <p style={{ fontSize: 28 }}>⚠️</p>
          <p style={{ fontWeight: 600, color: '#ef4444', margin: '8px 0 4px' }}>분석 실패</p>
          <p style={{ ...s.dim, fontSize: 12 }}>{state.message}</p>
        </div>
      </div>
    );
  }

  if (state.status === 'empty') {
    const hint = state.scope === 'file'
      ? `${state.fileName ?? '현재 파일'}에서 감지된 외부 라이브러리가 없습니다.`
      : 'package.json / requirements.txt 또는 소스 파일(.ts/.js/.py)이 필요합니다.';
    return (
      <div style={s.container}>
        <div style={s.headerRow}>
          <h2 style={s.title}>Architecture</h2>
          <ScopeToggle scope={state.scope} fileName={state.fileName} />
        </div>
        <div style={s.center}>
          <p style={{ fontSize: 28 }}>📂</p>
          <p style={{ fontWeight: 600, margin: '8px 0 4px' }}>감지된 스택 없음</p>
          <p style={{ ...s.dim, fontSize: 12 }}>{hint}</p>
        </div>
      </div>
    );
  }

  // ready
  const { stackInfo, costEstimate, scope, fileName, providerLabel } = state;
  const categories: (keyof StackInfo)[] = ['frameworks', 'databases', 'httpClients', 'externalAPIs'];

  return (
    <div style={s.container}>
      {/* Header */}
      <div style={s.headerRow}>
        <h2 style={s.title}>Architecture</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <ScopeToggle scope={scope} fileName={fileName} />
          {providerLabel && (
            <span style={{
              fontSize: 11, padding: '3px 8px', borderRadius: 6,
              background: 'var(--vscode-badge-background)',
              color: 'var(--vscode-badge-foreground)',
              opacity: 0.8,
            }}>
              ⚡ {providerLabel}
            </span>
          )}
          <CostBadge estimate={costEstimate} />
          <button
            onClick={() => vscode.postMessage({ type: 'refresh' })}
            title="재분석"
            style={{
              background: 'transparent', border: '1px solid var(--vscode-panel-border)',
              borderRadius: 6, padding: '3px 8px', cursor: 'pointer',
              color: 'var(--vscode-editor-foreground)', fontSize: 13, lineHeight: 1,
            }}
          >
            🔄
          </button>
        </div>
      </div>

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

      {/* Architecture diagram */}
      <div style={s.diagramWrapper}>
        <ArchDiagram stackInfo={stackInfo} />
      </div>

      {/* Cost table */}
      <CostTable estimate={costEstimate} />
    </div>
  );
};

// ── Styles ────────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  container: { padding: 16, fontFamily: 'var(--vscode-font-family)', color: 'var(--vscode-editor-foreground)', minHeight: '100vh', boxSizing: 'border-box' },
  headerRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--vscode-panel-border)', flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 15, fontWeight: 700, margin: 0 },
  badgeRow: { display: 'flex', flexWrap: 'wrap' as const, gap: 6, marginBottom: 16 },
  badge: { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 12, fontSize: 11, fontWeight: 600, color: '#fff' },
  badgeLabel: { opacity: 0.75, fontSize: 9, textTransform: 'uppercase' as const, letterSpacing: '0.05em' },
  diagramWrapper: { background: 'var(--vscode-editor-background)', border: '1px solid var(--vscode-panel-border)', borderRadius: 8, padding: 16, overflowX: 'auto' },
  center: { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingTop: 80, textAlign: 'center' },
  spinner: { width: 28, height: 28, border: '3px solid rgba(255,255,255,0.2)', borderTopColor: 'var(--vscode-editor-foreground)', borderRadius: '50%', animation: 'spin 0.8s linear infinite', marginBottom: 12 },
  dim: { opacity: 0.6, margin: 0 },
};

if (typeof document !== 'undefined') {
  const style = document.createElement('style');
  style.textContent = `@keyframes spin { to { transform: rotate(360deg); } }`;
  document.head.appendChild(style);
}

export default ArchPanel;
