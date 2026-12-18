import { useEffect, useRef, useState } from 'react';

// Estilos y piezas chicas que comparten las pantallas de la agenda.
export const FUENTE = 'Poppins, system-ui, sans-serif';
const base = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, height: 32, padding: '0 12px', borderRadius: 8, fontSize: 13, whiteSpace: 'nowrap', cursor: 'pointer', fontFamily: 'inherit' };
export const btn = { ...base, border: '1px solid #D5E0EC', background: '#fff', color: 'var(--ink)', fontWeight: 500 };
export const btnPri = { ...base, border: 'none', background: 'var(--ink)', color: '#fff', fontWeight: 600 };
export const btnWa = { ...base, border: '1px solid #9FD3B6', background: '#F1FAF4', color: '#17663F', fontWeight: 500 };
export const btnRojo = { ...base, border: '1px solid #E5B5B0', background: '#fff', color: '#A01C1C', fontWeight: 500 };
export const ico = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, padding: 0, flexShrink: 0, border: 'none', borderRadius: 7, background: 'transparent', color: '#46596F', cursor: 'pointer' };
export const campo = { width: '100%', height: 34, padding: '0 10px', border: '1px solid #B9C7D8', borderRadius: 8, background: '#fff', fontSize: 13, color: 'var(--ink)', boxSizing: 'border-box', fontFamily: 'inherit' };
export const rotulo = { display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 };
export const chip = on => ({ minHeight: 28, padding: '0 10px', border: '1px solid ' + (on ? 'var(--ink)' : '#D5E0EC'), borderRadius: 14, background: on ? 'var(--ink)' : '#fff', color: on ? '#fff' : 'var(--ink)', fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' });

export function Ventana({ titulo, sub, onCerrar, children, ancho = 500, cabecera }) {
  useEffect(() => {
    const k = e => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onCerrar]);
  return (
    <div onMouseDown={e => e.target === e.currentTarget && onCerrar()}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(11,31,59,.5)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '48px 16px', overflowY: 'auto' }}>
      <div role="dialog" aria-modal="true" aria-label={titulo} style={{ width: '100%', maxWidth: ancho, background: '#fff', borderRadius: 14, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 10px 6px 16px' }}>
          {cabecera}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{titulo}</h2>
            {sub && <div style={{ color: '#46596F', fontSize: 12.5 }}>{sub}</div>}
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" data-t="Cerrar" style={ico}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Leyenda que aparece al pasar sobre cualquier elemento con data-t.
// data-b="1" la pone debajo (para no tapar la alerta del paciente).
export function Leyendas({ children, style }) {
  const raiz = useRef(null);
  const [tip, setTip] = useState(null);
  useEffect(() => {
    const el = raiz.current;
    const ver = e => {
      const q = e.target.closest?.('[data-t]');
      const txt = q?.getAttribute('data-t');
      if (!txt) return setTip(null);
      const b = q.getBoundingClientRect(), m = txt.length * 3.4 + 12;
      const abajo = b.top < 34 || !!q.getAttribute('data-b');
      setTip({ txt, abajo, x: Math.round(Math.max(m, Math.min(window.innerWidth - m, b.left + b.width / 2))), y: Math.round(abajo ? b.bottom + 6 : b.top - 6) });
    };
    const no = () => setTip(null);
    el.addEventListener('mouseover', ver);
    el.addEventListener('focusin', ver);
    ['mouseleave', 'focusout', 'click'].forEach(x => el.addEventListener(x, no));
    window.addEventListener('scroll', no, true);
    return () => {
      el.removeEventListener('mouseover', ver);
      el.removeEventListener('focusin', ver);
      ['mouseleave', 'focusout', 'click'].forEach(x => el.removeEventListener(x, no));
      window.removeEventListener('scroll', no, true);
    };
  }, []);
  return (
    <div ref={raiz} style={style}>
      {children}
      {tip && <div role="tooltip" style={{ position: 'fixed', zIndex: 3000, left: tip.x, top: tip.y, transform: `translate(-50%, ${tip.abajo ? '0' : '-100%'})`, pointerEvents: 'none', whiteSpace: 'nowrap', padding: '4px 8px', borderRadius: 6, background: 'var(--ink)', color: '#fff', fontSize: 11.5, lineHeight: '16px', fontWeight: 500 }}>{tip.txt}</div>}
    </div>
  );
}
