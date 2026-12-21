import { BaseBoxShapeUtil, HTMLContainer } from 'tldraw';
import katex from 'katex';
import 'katex/dist/katex.min.css';

// The student's ink is replaced by typeset maths, so a badly drawn 2 stops
// mattering once it is on the board.
function toLatex(source) {
  let out = String(source).replace(/\*/g, ' \\cdot ');
  // lim x->a (body)  ->  \lim_{x \to a} (body)
  out = out.replace(/lim\s*([a-z])\s*->\s*(-?[\d.]+)/gi, (_m, v, a) => `\\lim_{${v} \\to ${a}}`);
  // d/dx (body)  ->  \frac{d}{dx}(body)
  out = out.replace(/d\/d([a-z])\s*/gi, (_m, v) => `\\frac{d}{d${v}} `);
  // int (body) dx  ->  \int (body)\,d x
  out = out.replace(/int\s+/gi, '\\int ');
  out = out.replace(/\sdx\b/g, '\\,dx');
  // x^23 -> x^{23}
  out = out.replace(/\^(-?\d+)/g, '^{$1}');
  return out;
}

function typeset(text) {
  if (!text) return '';
  try {
    return katex.renderToString(toLatex(text), { throwOnError: false, displayMode: false });
  } catch {
    return '';
  }
}

export const STATUS_LABEL = {
  idle: 'sin verificar',
  running: 'verificando…',
  ok: 'verificado por Lean',
  exact: 'verificado exacto',
  fail: 'no se sostiene',
  unsupported: 'fuera del alcance',
  given: 'enunciado',
  unreadable: 'no pude leer tu paso',
  discontinuo: 'no se sigue del paso anterior',
};

export class StepShapeUtil extends BaseBoxShapeUtil {
  static type = 'step';

  getDefaultProps() {
    return { w: 520, h: 128, text: '', status: 'idle', kind: '', detail: '', domain: '' };
  }

  component(shape) {
    const { text, status, kind, detail, domain, w, h } = shape.props;
    return (
      <HTMLContainer
        style={{
          width: w,
          height: h,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          padding: '14px 16px',
          background: '#fff',
          border: '1px solid #d9dee6',
          borderLeft: `6px solid ${borderFor(status)}`,
          borderRadius: 12,
          boxShadow: '0 1px 2px rgba(16,24,40,.06)',
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', color: '#6b7280' }}>
            {kind || 'paso'}
          </span>
          <span style={{ fontSize: 11, fontWeight: 600, color: colorFor(status) }}>{STATUS_LABEL[status] || status}</span>
        </div>
        <div
          style={{ fontSize: 19, lineHeight: 1.4, color: '#111827', whiteSpace: 'pre-wrap' }}
          dangerouslySetInnerHTML={{ __html: typeset(text) || String(text) }}
        />
        <div style={{ display: 'none' }}>{text}</div>
        {(detail || domain) && (
          <div style={{ fontSize: 12, color: '#4b5563', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {detail && <span>{detail}</span>}
            {domain && <span style={{ color: '#b45309' }}>{domain}</span>}
          </div>
        )}
      </HTMLContainer>
    );
  }

  indicator(shape) {
    return <rect width={shape.props.w} height={shape.props.h} rx={12} />;
  }
}

function colorFor(status) {
  switch (status) {
    case 'ok': return '#047857';
    case 'exact': return '#0369a1';
    case 'fail': return '#b91c1c';
    case 'running': return '#6d28d9';
    case 'unsupported': return '#6b7280';
    case 'given': return '#6b7280';
    case 'unreadable': return '#b45309';
    case 'discontinuo': return '#b45309';
    default: return '#6b7280';
  }
}

function borderFor(status) {
  switch (status) {
    case 'ok': return '#10b981';
    case 'exact': return '#0ea5e9';
    case 'fail': return '#ef4444';
    case 'running': return '#8b5cf6';
    case 'unsupported': return '#9ca3af';
    case 'given': return '#d1d5db';
    case 'unreadable': return '#f59e0b';
    case 'discontinuo': return '#f59e0b';
    default: return '#d1d5db';
  }
}
