// ════════════════════════════════════════════════════════════════════════
// TabEstetica.js — Módulo estético, fase 1: depilación láser.
//
// Ficha estética → alertas → consentimiento → plan → sesiones con parámetros.
// Usa solo las tablas est_* (migración estetica_fase1). No toca cosmetología,
// caja ni agenda, salvo marcar la cita de hoy como atendida al guardar una
// sesión, igual que las demás atenciones.
//
// VERSIÓN DE PRUEBA: el texto del consentimiento y la clasificación de alertas
// son provisionales, pendientes de aprobación de dirección médica.
// ════════════════════════════════════════════════════════════════════════
import { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { Icon } from './v2/Icon';

const B = {
  navy: '#0B1F3B', blue: '#1E7CB5', teal: '#4B647A', gray: '#7C8DA1',
  grayLt: '#FAFCFE', grayMd: '#E6EDF6', white: '#FFFFFF',
  green: '#1A7A4A', red: '#B02020', orange: '#C25A00', gold: '#C9A86A',
};
const FUENTE = "'Poppins', system-ui, sans-serif";
const hoy = () => new Date().toISOString().split('T')[0];
const fmtDate = d => d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('es-EC', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const sumarDias = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().split('T')[0]; };
const money = n => (n === null || n === undefined || n === '') ? '—' : '$' + Number(n).toFixed(2);

const VERSION_CONSENT = 'borrador-0.1';
const TEXTO_CONSENT = `BORRADOR — PENDIENTE DE REVISIÓN MÉDICA Y LEGAL

CONSENTIMIENTO INFORMADO PARA DEPILACIÓN LÁSER

1. Autorizo al Instituto Metabólico Corporal y a su personal capacitado a realizarme depilación láser en las zonas indicadas en este documento.

2. Se me explicó que el láser actúa sobre el vello en fase de crecimiento, por lo que se necesitan varias sesiones espaciadas. El número de sesiones y el resultado varían en cada persona según el tipo de piel y de vello, y factores hormonales o hereditarios. No se me ha garantizado un resultado específico.

3. Se me explicó que pueden presentarse enrojecimiento pasajero y, con menor frecuencia, cambios de pigmentación de la piel, irritación o quemaduras.

4. Informé de forma completa y veraz mis antecedentes de salud, medicamentos, embarazo o lactancia y exposición reciente al sol. Me comprometo a avisar antes de cada sesión cualquier cambio.

5. Me comprometo a seguir las indicaciones: acudir con la zona rasurada y sin irritación; no usar cera ni pinzas durante el tratamiento; evitar el sol antes y después de cada sesión y usar protector solar; evitar fuentes de calor y productos irritantes después de la sesión.

6. Pude hacer preguntas y fueron respondidas. Sé que puedo retirar este consentimiento en cualquier momento.`;

const ANTECEDENTES = [['epilepsia', 'Epilepsia'], ['hirsutismo', 'Hirsutismo'], ['hipertricosis', 'Hipertricosis'], ['ovario_poliquistico', 'Ovario poliquístico'], ['hormonales', 'Problemas hormonales'], ['dermatitis', 'Dermatitis'], ['vitiligo', 'Vitíligo'], ['lupus', 'Lupus'], ['cancer', 'Cáncer'], ['diabetes', 'Diabetes'], ['artritis', 'Artritis']];
const MEDICAMENTOS = [['anticonceptivos', 'Anticonceptivos'], ['corticoides', 'Corticoides'], ['ibuprofeno', 'Ibuprofeno'], ['isotretinoina', 'Isotretinoína'], ['anticoagulantes', 'Anticoagulantes'], ['antihistaminicos', 'Antihistamínicos'], ['tetraciclinas', 'Tetraciclinas'], ['vitaminas', 'Vitaminas']];
const HABITOS = [['sol_reciente', 'Sol intenso o bronceado en los últimos 10 días'], ['resequedad', 'Piel reseca'], ['tatuajes', 'Tiene tatuajes'], ['fuma', 'Fuma regularmente'], ['alcohol', 'Consume alcohol regularmente'], ['rellenos', 'Bótox, ácido hialurónico o rellenos'], ['peeling_reciente', 'Peeling en los últimos 15 días'], ['productos_piel', 'Usa productos para el cuidado de la piel']];

// Clasificación PROVISIONAL de alertas. La define dirección médica.
const REGLAS = [
  { g: 'raiz', k: 'embarazo', nivel: 'roja', tipo: 'Embarazo', nota: 'Requiere aprobación médica antes de cualquier sesión.' },
  { g: 'medicamentos', k: 'isotretinoina', nivel: 'roja', tipo: 'Isotretinoína', nota: 'Requiere aprobación médica antes de cualquier sesión.' },
  { g: 'habitos', k: 'tatuajes', nivel: 'amarilla', tipo: 'Tatuaje', nota: 'No disparar el láser sobre el tatuaje.' },
  { g: 'medicamentos', k: 'tetraciclinas', nivel: 'amarilla', tipo: 'Tetraciclinas', nota: 'Medicamento fotosensibilizante.' },
  { g: 'medicamentos', k: 'anticoagulantes', nivel: 'amarilla', tipo: 'Anticoagulantes', nota: 'Actuar con precaución.' },
  { g: 'antecedentes', k: 'vitiligo', nivel: 'amarilla', tipo: 'Vitíligo', nota: 'Actuar con precaución.' },
  { g: 'antecedentes', k: 'lupus', nivel: 'amarilla', tipo: 'Lupus', nota: 'Actuar con precaución.' },
  { g: 'antecedentes', k: 'epilepsia', nivel: 'amarilla', tipo: 'Epilepsia', nota: 'Actuar con precaución.' },
  { g: 'antecedentes', k: 'ovario_poliquistico', nivel: 'informativa', tipo: 'Ovario poliquístico', nota: 'Puede necesitar más sesiones.' },
  { g: 'antecedentes', k: 'hormonales', nivel: 'informativa', tipo: 'Problemas hormonales', nota: 'Puede necesitar más sesiones.' },
  { g: 'habitos', k: 'resequedad', nivel: 'informativa', tipo: 'Piel reseca', nota: 'Recomendar hidratación.' },
];

// Si "malo" es true, responder Sí detiene la sesión; si es false, la detiene responder No.
const CHEQUEO = [
  { k: 'sol', q: '¿Sol o bronceado en los últimos 10 días?', malo: true },
  { k: 'medicamentos', q: '¿Medicamentos nuevos desde la última visita?', malo: true },
  { k: 'embarazo', q: '¿Embarazo o posibilidad de embarazo?', malo: true },
  { k: 'peeling', q: '¿Peeling en los últimos 15 días?', malo: true },
  { k: 'cera', q: '¿Cera o pinzas en las últimas 3 semanas?', malo: true },
  { k: 'rasurada', q: '¿Zona rasurada y sin irritación?', malo: false },
];

const NIVEL = {
  roja: { bg: '#FDECEC', bd: '#E3A3A3', fg: '#7A1616', chip: '#A31F1F', label: 'ROJA' },
  amarilla: { bg: '#FFF4DE', bd: '#E5C27A', fg: '#6B4200', chip: '#8A5A00', label: 'PRECAUCIÓN' },
  informativa: { bg: '#EAF3FA', bd: '#B9D5E8', fg: '#0F4C75', chip: '#17679A', label: 'AVISO' },
};

const card = { background: B.white, border: `1px solid ${B.grayMd}`, borderRadius: 14, padding: 18, boxShadow: 'var(--sh-1)' };
const input = { width: '100%', minHeight: 40, border: `1px solid #C3CCD6`, borderRadius: 8, padding: '0 10px', fontFamily: FUENTE, fontSize: 13.5, boxSizing: 'border-box', background: B.white, color: B.navy };
const lbl = { fontSize: 11.5, color: B.teal, display: 'block', marginBottom: 4 };
const h3 = { margin: 0, fontSize: 15, fontWeight: 600, color: B.navy };
const btn = (tipo = 'pri') => ({
  minHeight: 40, padding: '0 16px', display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 10, fontWeight: 600, fontSize: 13.5, cursor: 'pointer', fontFamily: FUENTE,
  ...(tipo === 'pri' ? { background: '#17679A', color: B.white, border: 'none' }
    : tipo === 'oro' ? { background: B.gold, color: B.navy, border: 'none' }
    : { background: B.white, color: '#17679A', border: '1.5px solid #17679A' }),
});

function Modal({ titulo, onCerrar, children, ancho = 720 }) {
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(11,31,59,.55)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 16, overflowY: 'auto' }}>
      <div style={{ background: B.white, borderRadius: 16, width: '100%', maxWidth: ancho, margin: '24px 0', fontFamily: FUENTE, color: B.navy }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: `1px solid ${B.grayMd}` }}>
          <h3 style={{ ...h3, fontSize: 16 }}>{titulo}</h3>
          <button onClick={onCerrar} aria-label="Cerrar" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 8 }}><Icon name="x" size={18} color={B.teal} /></button>
        </div>
        <div style={{ padding: 20 }}>{children}</div>
      </div>
    </div>
  );
}

function Casillas({ opciones, valor, onChange }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 6 }}>
      {opciones.map(([k, t]) => (
        <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, minHeight: 32, cursor: 'pointer' }}>
          <input type="checkbox" checked={!!valor[k]} onChange={e => onChange({ ...valor, [k]: e.target.checked })} style={{ width: 17, height: 17 }} /> {t}
        </label>
      ))}
    </div>
  );
}

// Firma con el dedo o el mouse.
function Firma({ onChange }) {
  const ref = useRef(null);
  const dib = useRef(false);
  const pos = e => { const r = ref.current.getBoundingClientRect(); return [(e.clientX - r.left) * (ref.current.width / r.width), (e.clientY - r.top) * (ref.current.height / r.height)]; };
  const ini = e => { e.preventDefault(); dib.current = true; const c = ref.current.getContext('2d'); const [x, y] = pos(e); c.beginPath(); c.moveTo(x, y); };
  const mov = e => { if (!dib.current) return; e.preventDefault(); const c = ref.current.getContext('2d'); c.lineWidth = 2.2; c.lineCap = 'round'; c.strokeStyle = B.navy; const [x, y] = pos(e); c.lineTo(x, y); c.stroke(); };
  const fin = () => { if (!dib.current) return; dib.current = false; onChange(ref.current.toDataURL('image/png')); };
  const limpiar = () => { const c = ref.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); onChange(''); };
  return (
    <div>
      <canvas ref={ref} width={600} height={170} onPointerDown={ini} onPointerMove={mov} onPointerUp={fin} onPointerLeave={fin}
        style={{ width: '100%', height: 170, border: `1.5px dashed ${B.gray}`, borderRadius: 10, touchAction: 'none', background: B.grayLt, display: 'block' }} />
      <button type="button" onClick={limpiar} style={{ ...btn('sec'), minHeight: 32, marginTop: 6, fontSize: 12 }}>Borrar firma</button>
    </div>
  );
}

export default function TabEstetica({ paciente, usuario }) {
  const rol = usuario?.rol;
  const esAdmin = rol === 'admin';
  const clinico = ['admin', 'medico', 'cosmetologa'].includes(rol);
  const puedeSesion = ['admin', 'cosmetologa'].includes(rol);
  const puedeAprobar = ['admin', 'medico'].includes(rol);

  const [d, setD] = useState({ linea: null, servicios: [], precios: [], ficha: null, alertas: [], consents: [], planes: [], sesiones: [] });
  const [loading, setLoading] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [modal, setModal] = useState(null);
  const [verCatalogo, setVerCatalogo] = useState(false);
  const [toast, setToast] = useState(null);
  const showToast = (msg, color = B.green) => { setToast({ msg, color }); setTimeout(() => setToast(null), 3200); };

  useEffect(() => { cargar(); }, [paciente.id]);

  const cargar = async () => {
    setLoading(true);
    const pid = paciente.id;
    const [lin, serv, pre, fic, ale, con, pla, ses] = await Promise.all([
      supabase.from('est_lineas').select('*').eq('codigo', 'depilacion').maybeSingle(),
      supabase.from('est_servicios').select('*').eq('activo', true).order('orden'),
      supabase.from('est_precios').select('*').order('vigente_desde', { ascending: false }).order('creado_en', { ascending: false }),
      clinico ? supabase.from('est_fichas').select('*').eq('paciente_id', pid).eq('vigente', true).order('creado_en', { ascending: false }).limit(1) : Promise.resolve({ data: [] }),
      supabase.from('est_alertas').select('*').eq('paciente_id', pid).order('creado_en', { ascending: false }),
      clinico ? supabase.from('est_consentimientos').select('*').eq('paciente_id', pid).order('firmado_en', { ascending: false }) : Promise.resolve({ data: [] }),
      supabase.from('est_planes').select('*').eq('paciente_id', pid).order('creado_en', { ascending: false }),
      clinico ? supabase.from('est_sesiones').select('*').eq('paciente_id', pid).order('numero', { ascending: false }) : Promise.resolve({ data: [] }),
    ]);
    if (lin.error || !lin.data) { setErrorCarga('El módulo estético todavía no está instalado en la base de datos.'); setLoading(false); return; }
    const linea = lin.data;
    setD({
      linea,
      servicios: (serv.data || []).filter(s => s.linea_id === linea.id),
      precios: pre.data || [],
      ficha: (fic.data || [])[0] || null,
      alertas: ale.data || [],
      consents: (con.data || []).filter(c => c.linea_id === linea.id),
      planes: (pla.data || []).filter(p => p.linea_id === linea.id),
      sesiones: ses.data || [],
    });
    setErrorCarga('');
    setLoading(false);
  };

  if (loading) return <div style={{ padding: 60, textAlign: 'center', color: B.gray, fontFamily: FUENTE }}>Cargando módulo estético…</div>;
  if (errorCarga) return <div style={{ ...card, fontFamily: FUENTE, color: B.red }}>{errorCarga}</div>;

  const activas = d.alertas.filter(a => a.activa && (!a.linea_id || a.linea_id === d.linea.id));
  const rojasPend = activas.filter(a => a.nivel === 'roja' && !a.aprobada_en);
  const consent = d.consents.find(c => c.vigente);
  const plan = d.planes.find(p => p.estado === 'activo');
  const sesPlan = plan ? d.sesiones.filter(s => s.plan_id === plan.id) : [];
  const hechas = sesPlan.length;
  const ultima = sesPlan[0];
  const precioDe = sid => d.precios.find(p => p.servicio_id === sid && p.vigente_desde <= hoy());

  let bloqueo = '';
  if (!d.ficha) bloqueo = 'Primero llena la ficha estética.';
  else if (!consent) bloqueo = 'Falta el consentimiento firmado.';
  else if (rojasPend.length) bloqueo = 'Hay una alerta roja sin aprobación médica.';
  else if (!plan) bloqueo = 'Crea el plan de tratamiento.';

  // ── Acciones sobre alertas ──────────────────────────────────────────
  const aprobar = async a => {
    const nota = window.prompt('Nota de la aprobación médica (obligatoria):');
    if (!nota || !nota.trim()) return;
    const { error } = await supabase.from('est_alertas').update({ aprobada_por: usuario.id, aprobada_en: new Date().toISOString(), aprobacion_nota: nota.trim() }).eq('id', a.id);
    if (error) showToast('Error: ' + error.message, B.red); else { showToast('Alerta aprobada'); cargar(); }
  };
  const desactivar = async a => {
    const motivo = window.prompt('Motivo para desactivar esta alerta (obligatorio):');
    if (!motivo || !motivo.trim()) return;
    const { error } = await supabase.from('est_alertas').update({ activa: false, desactivada_por: usuario.id, desactivada_en: new Date().toISOString(), desactivacion_motivo: motivo.trim() }).eq('id', a.id);
    if (error) showToast('Error: ' + error.message, B.red); else { showToast('Alerta desactivada'); cargar(); }
  };

  const paso = (n, titulo, ok, detalle, accion) => (
    <div style={{ ...card, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ width: 34, height: 34, borderRadius: 99, background: ok ? '#E7F4EC' : B.grayMd, color: ok ? B.green : B.teal, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, flexShrink: 0 }}>
        {ok ? <Icon name="check-circle-2" size={18} color={B.green} /> : n}
      </span>
      <div style={{ flex: 1, minWidth: 200 }}>
        <p style={{ margin: 0, fontWeight: 600, fontSize: 14 }}>{titulo}</p>
        <p style={{ margin: '2px 0 0', fontSize: 12.5, color: B.teal }}>{detalle}</p>
      </div>
      {accion}
    </div>
  );

  return (
    <div style={{ fontFamily: FUENTE, color: B.navy, display: 'flex', flexDirection: 'column', gap: 14 }}>
      {toast && <div style={{ position: 'fixed', top: 20, right: 20, zIndex: 2000, background: toast.color, color: B.white, padding: '11px 18px', borderRadius: 10, fontSize: 13.5, fontWeight: 600 }}>{toast.msg}</div>}

      <div style={{ background: '#FFF4DE', border: '1px solid #E5C27A', color: '#6B4200', borderRadius: 10, padding: '9px 14px', fontSize: 12.5 }}>
        <strong>Versión de prueba.</strong> El texto del consentimiento y la clasificación de alertas son provisionales, pendientes de aprobación de dirección médica.
      </div>

      {/* ALERTAS */}
      {activas.length > 0 && (
        <section aria-label="Alertas del paciente" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {activas.map(a => {
            const c = NIVEL[a.nivel];
            return (
              <div key={a.id} style={{ background: c.bg, border: `1.5px solid ${c.bd}`, color: c.fg, borderRadius: 10, padding: '11px 14px', fontSize: 13.5, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <strong style={{ background: c.chip, color: B.white, borderRadius: 6, padding: '3px 9px', fontSize: 11 }}>{c.label}</strong>
                <span style={{ flex: 1, minWidth: 200 }}>
                  <strong>{a.tipo}{a.zona ? ` · ${a.zona}` : ''}.</strong> {a.nota}
                  {a.nivel === 'roja' && (a.aprobada_en ? <em> Aprobada por médico el {fmtDate(a.aprobada_en)}: {a.aprobacion_nota}</em> : <strong> Bloquea las sesiones hasta que un médico la apruebe.</strong>)}
                </span>
                {a.nivel === 'roja' && !a.aprobada_en && puedeAprobar && <button onClick={() => aprobar(a)} style={{ ...btn('pri'), minHeight: 34, fontSize: 12.5 }}>Aprobar</button>}
                {clinico && <button onClick={() => desactivar(a)} style={{ ...btn('sec'), minHeight: 34, fontSize: 12.5 }}>Desactivar</button>}
              </div>
            );
          })}
        </section>
      )}

      {/* PASOS */}
      {clinico && paso(1, 'Ficha estética',
        !!d.ficha,
        d.ficha ? `Fototipo ${['I', 'II', 'III', 'IV', 'V', 'VI'][d.ficha.fototipo - 1] || '—'} · actualizada el ${fmtDate(d.ficha.creado_en)}` : 'Fototipo, antecedentes, medicamentos y hábitos.',
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={() => setModal({ tipo: 'ficha' })} style={btn(d.ficha ? 'sec' : 'pri')}>{d.ficha ? 'Actualizar ficha' : 'Llenar ficha'}</button>
          <button onClick={() => setModal({ tipo: 'alerta' })} style={btn('sec')}><Icon name="plus" size={15} color="#17679A" /> Alerta</button>
        </div>)}

      {clinico && paso(2, 'Consentimiento de depilación láser',
        !!consent,
        consent ? `Firmado por ${consent.nombre_firmante} el ${fmtDate(consent.firmado_en)} · versión ${consent.version} · ${consent.zonas.length} zona${consent.zonas.length !== 1 ? 's' : ''}` : 'Se firma en pantalla. Sin consentimiento no se registran sesiones.',
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {consent && <button onClick={() => setModal({ tipo: 'verConsent', consent })} style={btn('sec')}>Ver</button>}
          <button onClick={() => setModal({ tipo: 'consent' })} disabled={!d.ficha} style={{ ...btn(consent ? 'sec' : 'pri'), opacity: d.ficha ? 1 : .5 }}>{consent ? 'Firmar de nuevo' : 'Tomar consentimiento'}</button>
        </div>)}

      {paso(3, 'Plan de tratamiento',
        !!plan,
        plan ? `${plan.zonas.map(z => z.nombre).join(', ')} · ${plan.sesiones_previstas} sesiones · cada ${plan.intervalo_dias} días` : 'Zonas, número de sesiones e intervalo.',
        clinico && <button onClick={() => setModal({ tipo: 'plan' })} disabled={!!plan} style={{ ...btn('pri'), opacity: plan ? .5 : 1 }}>{plan ? 'Plan activo' : 'Crear plan'}</button>)}

      {/* PLAN ACTIVO */}
      {plan && (
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <div>
              <p style={{ margin: 0, fontSize: 12, color: B.teal }}>Depilación láser · Diamond 4D</p>
              <h3 style={{ ...h3, fontSize: 16 }}>{plan.zonas.map(z => z.nombre).join(' + ')}</h3>
            </div>
            {puedeSesion && (
              <button onClick={() => setModal({ tipo: 'sesion' })} disabled={!!bloqueo} title={bloqueo} style={{ ...btn('oro'), opacity: bloqueo ? .5 : 1 }}>
                <Icon name="plus" size={16} color={B.navy} /> Registrar sesión
              </button>
            )}
          </div>
          <div style={{ height: 10, background: B.grayMd, borderRadius: 99, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.min(100, (hechas / plan.sesiones_previstas) * 100)}%`, background: B.gold, borderRadius: 99 }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: 12.5, color: B.teal, marginTop: 7, fontVariantNumeric: 'tabular-nums' }}>
            <span>Sesión {hechas} de {plan.sesiones_previstas}</span>
            <span>Inicio: {fmtDate(plan.fecha_inicio)}</span>
            <span>Próxima sugerida: {ultima?.proxima_fecha ? fmtDate(ultima.proxima_fecha) : fmtDate(plan.fecha_inicio)}</span>
          </div>
          {bloqueo && puedeSesion && <p style={{ margin: '10px 0 0', fontSize: 12.5, color: B.red, fontWeight: 600 }}>{bloqueo}</p>}
        </div>
      )}

      {/* SESIONES */}
      {clinico && d.sesiones.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={h3}>Sesiones registradas</h3>
          {d.sesiones.map(s => (
            <div key={s.id} style={{ ...card, padding: 15 }}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'baseline', marginBottom: 8 }}>
                <strong style={{ fontSize: 14 }}>Sesión {s.numero}</strong>
                <span style={{ fontSize: 12.5, color: B.teal }}>{fmtDate(s.fecha)}</span>
                {s.reaccion && <span style={{ fontSize: 12.5, color: B.teal }}>· {s.reaccion}</span>}
                {s.dolor !== null && s.dolor !== undefined && <span style={{ fontSize: 12.5, color: B.teal }}>· dolor {s.dolor}/10</span>}
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', minWidth: 420, borderCollapse: 'collapse', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
                  <thead><tr style={{ textAlign: 'left', color: B.teal }}><th style={{ padding: '4px 6px', fontWeight: 500 }}>Zona</th><th style={{ padding: '4px 6px', fontWeight: 500 }}>Julios</th><th style={{ padding: '4px 6px', fontWeight: 500 }}>Ancho de pulso</th><th style={{ padding: '4px 6px', fontWeight: 500 }}>Frecuencia</th><th style={{ padding: '4px 6px', fontWeight: 500 }}>Disparos</th></tr></thead>
                  <tbody>{(s.parametros || []).map((p, i) => (
                    <tr key={i} style={{ borderTop: `1px solid ${B.grayMd}` }}><td style={{ padding: '5px 6px', fontWeight: 600 }}>{p.zona}</td><td style={{ padding: '5px 6px' }}>{p.julios || '—'}</td><td style={{ padding: '5px 6px' }}>{p.pulso || '—'}</td><td style={{ padding: '5px 6px' }}>{p.frecuencia || '—'}</td><td style={{ padding: '5px 6px' }}>{p.disparos || '—'}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              {s.observaciones && <p style={{ margin: '8px 0 0', fontSize: 12.5, color: B.teal }}>{s.observaciones}</p>}
            </div>
          ))}
        </div>
      )}

      {/* CATÁLOGO */}
      <div style={card}>
        <button onClick={() => setVerCatalogo(v => !v)} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, padding: 0, fontFamily: FUENTE, color: B.navy, minHeight: 32 }}>
          <Icon name={verCatalogo ? 'chevron-up' : 'chevron-down'} size={17} color={B.teal} />
          <span style={{ ...h3 }}>Catálogo de depilación{esAdmin ? ' (editable por administrador)' : ''}</span>
        </button>
        {verCatalogo && <Catalogo d={d} esAdmin={esAdmin} precioDe={precioDe} onGuardado={() => { showToast('Precio guardado'); cargar(); }} onError={m => showToast(m, B.red)} />}
      </div>

      {modal?.tipo === 'ficha' && <ModalFicha paciente={paciente} previa={d.ficha} alertas={d.alertas} linea={d.linea} onCerrar={() => setModal(null)} onListo={n => { setModal(null); showToast(n ? `Ficha guardada · ${n} alerta${n !== 1 ? 's' : ''} creada${n !== 1 ? 's' : ''}` : 'Ficha guardada'); cargar(); }} />}
      {modal?.tipo === 'alerta' && <ModalAlerta paciente={paciente} linea={d.linea} onCerrar={() => setModal(null)} onListo={() => { setModal(null); showToast('Alerta creada'); cargar(); }} />}
      {modal?.tipo === 'consent' && <ModalConsent paciente={paciente} linea={d.linea} servicios={d.servicios} onCerrar={() => setModal(null)} onListo={() => { setModal(null); showToast('Consentimiento firmado'); cargar(); }} />}
      {modal?.tipo === 'verConsent' && (
        <Modal titulo={`Consentimiento · versión ${modal.consent.version}`} onCerrar={() => setModal(null)}>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: FUENTE, fontSize: 12.5, lineHeight: 1.6, margin: 0 }}>{modal.consent.texto}</pre>
          <p style={{ fontSize: 13, margin: '14px 0 6px' }}><strong>Zonas:</strong> {modal.consent.zonas.join(', ')}</p>
          <p style={{ fontSize: 13, margin: '0 0 8px' }}><strong>Firma de {modal.consent.nombre_firmante}</strong>{modal.consent.cedula_firmante ? ` · C.C. ${modal.consent.cedula_firmante}` : ''} · {fmtDate(modal.consent.firmado_en)}</p>
          <img src={modal.consent.firma_paciente} alt="Firma del paciente" style={{ maxWidth: '100%', border: `1px solid ${B.grayMd}`, borderRadius: 8 }} />
        </Modal>
      )}
      {modal?.tipo === 'plan' && <ModalPlan paciente={paciente} linea={d.linea} servicios={d.servicios} consent={consent} precioDe={precioDe} onCerrar={() => setModal(null)} onListo={() => { setModal(null); showToast('Plan creado'); cargar(); }} />}
      {modal?.tipo === 'sesion' && <ModalSesion paciente={paciente} plan={plan} numero={hechas + 1} previa={ultima} alertas={activas} onCerrar={() => setModal(null)} onListo={() => { setModal(null); showToast('Sesión registrada'); cargar(); }} />}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════
function Catalogo({ d, esAdmin, precioDe, onGuardado, onError }) {
  const [edit, setEdit] = useState({});
  const guardar = async s => {
    const e = edit[s.id];
    const num = v => (v === '' || v === undefined || v === null) ? null : Number(v);
    const fila = { servicio_id: s.id, precio_sesion: num(e.precio_sesion), precio_paquete: num(e.precio_paquete), sesiones_paquete: num(e.sesiones_paquete) };
    if ([fila.precio_sesion, fila.precio_paquete, fila.sesiones_paquete].some(v => v !== null && (isNaN(v) || v < 0))) return onError('Revisa los valores: deben ser números positivos.');
    const { error } = await supabase.from('est_precios').insert([fila]);
    if (error) return onError('Error: ' + error.message);
    setEdit(x => { const y = { ...x }; delete y[s.id]; return y; });
    onGuardado();
  };
  const c = { padding: '6px 6px' };
  return (
    <div style={{ overflowX: 'auto', marginTop: 12 }}>
      <table style={{ width: '100%', minWidth: 560, borderCollapse: 'collapse', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
        <thead><tr style={{ textAlign: 'left', color: B.teal, fontSize: 11.5 }}>
          <th style={{ ...c, fontWeight: 500 }}>Zona</th><th style={{ ...c, fontWeight: 500 }}>Precio sesión</th><th style={{ ...c, fontWeight: 500 }}>Sesiones del paquete</th><th style={{ ...c, fontWeight: 500 }}>Precio paquete</th><th style={{ ...c, fontWeight: 500 }}>Rige desde</th>{esAdmin && <th style={c}></th>}
        </tr></thead>
        <tbody>
          {d.servicios.map(s => {
            const p = precioDe(s.id);
            const e = edit[s.id];
            const set = (k, v) => setEdit(x => ({ ...x, [s.id]: { ...(x[s.id] || { precio_sesion: p?.precio_sesion ?? '', precio_paquete: p?.precio_paquete ?? '', sesiones_paquete: p?.sesiones_paquete ?? s.sesiones_sugeridas }), [k]: v } }));
            return (
              <tr key={s.id} style={{ borderTop: `1px solid ${B.grayMd}` }}>
                <td style={{ ...c, fontWeight: 600 }}>{s.nombre}</td>
                {esAdmin ? (<>
                  <td style={c}><input aria-label={`Precio por sesión de ${s.nombre}`} inputMode="decimal" style={{ ...input, width: 100 }} value={e ? e.precio_sesion : (p?.precio_sesion ?? '')} onChange={ev => set('precio_sesion', ev.target.value)} /></td>
                  <td style={c}><input aria-label={`Sesiones del paquete de ${s.nombre}`} inputMode="numeric" style={{ ...input, width: 80 }} value={e ? e.sesiones_paquete : (p?.sesiones_paquete ?? s.sesiones_sugeridas)} onChange={ev => set('sesiones_paquete', ev.target.value)} /></td>
                  <td style={c}><input aria-label={`Precio del paquete de ${s.nombre}`} inputMode="decimal" style={{ ...input, width: 100 }} value={e ? e.precio_paquete : (p?.precio_paquete ?? '')} onChange={ev => set('precio_paquete', ev.target.value)} /></td>
                </>) : (<>
                  <td style={c}>{money(p?.precio_sesion)}</td><td style={c}>{p?.sesiones_paquete ?? '—'}</td><td style={c}>{money(p?.precio_paquete)}</td>
                </>)}
                <td style={{ ...c, color: B.teal }}>{p ? fmtDate(p.vigente_desde) : 'Sin precio'}</td>
                {esAdmin && <td style={c}>{e && <button onClick={() => guardar(s)} style={{ ...btn('oro'), minHeight: 34, fontSize: 12.5 }}>Guardar</button>}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p style={{ fontSize: 11.5, color: B.teal, margin: '10px 0 0' }}>Cada cambio de precio se guarda como un registro nuevo: los planes ya creados no se alteran.</p>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════
function ModalFicha({ paciente, previa, alertas, linea, onCerrar, onListo }) {
  const [f, setF] = useState({
    fototipo: previa?.fototipo || '', antecedentes: previa?.antecedentes || {}, medicamentos: previa?.medicamentos || {}, habitos: previa?.habitos || {},
    embarazo: !!previa?.embarazo, lactancia: !!previa?.lactancia, tutor_nombre: previa?.tutor_nombre || '', tutor_cedula: previa?.tutor_cedula || '', observaciones: previa?.observaciones || '',
    zona_tatuaje: previa?.habitos?.zona_tatuaje || '', otros_medicamentos: previa?.medicamentos?.otros || '',
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const guardar = async () => {
    if (!f.fototipo) return setError('Selecciona el fototipo.');
    if (f.habitos.tatuajes && !f.zona_tatuaje.trim()) return setError('Indica en qué zona está el tatuaje.');
    setGuardando(true); setError('');
    const habitos = { ...f.habitos, zona_tatuaje: f.habitos.tatuajes ? f.zona_tatuaje.trim() : '' };
    const medicamentos = { ...f.medicamentos, otros: f.otros_medicamentos.trim() };
    if (previa) await supabase.from('est_fichas').update({ vigente: false }).eq('id', previa.id);
    const { error: e1 } = await supabase.from('est_fichas').insert([{
      paciente_id: paciente.id, fototipo: Number(f.fototipo), antecedentes: f.antecedentes, medicamentos, habitos,
      embarazo: f.embarazo, lactancia: f.lactancia, tutor_nombre: f.tutor_nombre || null, tutor_cedula: f.tutor_cedula || null, observaciones: f.observaciones || null,
    }]);
    if (e1) { setGuardando(false); return setError('Error: ' + e1.message); }

    // Alertas automáticas: una por regla que se cumpla y que no exista ya activa.
    const grupos = { raiz: { embarazo: f.embarazo }, antecedentes: f.antecedentes, medicamentos: f.medicamentos, habitos: f.habitos };
    const nuevas = REGLAS.filter(r => grupos[r.g][r.k] && !alertas.some(a => a.activa && a.origen === 'ficha' && a.tipo === r.tipo))
      .map(r => ({ paciente_id: paciente.id, tipo: r.tipo, nivel: r.nivel, nota: r.nota, origen: 'ficha', zona: r.k === 'tatuajes' ? f.zona_tatuaje.trim() : null, linea_id: r.k === 'tatuajes' ? linea.id : null }));
    if (nuevas.length) {
      const { error: e2 } = await supabase.from('est_alertas').insert(nuevas);
      if (e2) { setGuardando(false); return setError('La ficha se guardó, pero falló la creación de alertas: ' + e2.message); }
    }
    onListo(nuevas.length);
  };

  const sec = { margin: '18px 0 8px', fontSize: 13, fontWeight: 600, color: B.navy };
  return (
    <Modal titulo="Ficha estética" onCerrar={onCerrar}>
      <p style={{ ...sec, marginTop: 0 }}>Fototipo cutáneo</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {['I', 'II', 'III', 'IV', 'V', 'VI'].map((t, i) => (
          <button key={t} type="button" onClick={() => setF({ ...f, fototipo: i + 1 })} aria-pressed={Number(f.fototipo) === i + 1}
            style={{ minWidth: 54, minHeight: 44, borderRadius: 10, cursor: 'pointer', fontFamily: FUENTE, fontWeight: 600, fontSize: 14, border: Number(f.fototipo) === i + 1 ? `2px solid ${B.navy}` : `1px solid #C3CCD6`, background: Number(f.fototipo) === i + 1 ? B.navy : B.white, color: Number(f.fototipo) === i + 1 ? B.white : B.navy }}>{t}</button>
        ))}
      </div>
      <p style={sec}>Antecedentes médicos</p>
      <Casillas opciones={ANTECEDENTES} valor={f.antecedentes} onChange={v => setF({ ...f, antecedentes: v })} />
      <p style={sec}>Medicamentos</p>
      <Casillas opciones={MEDICAMENTOS} valor={f.medicamentos} onChange={v => setF({ ...f, medicamentos: v })} />
      <label style={{ ...lbl, marginTop: 8 }}>Otros medicamentos o suplementos
        <input style={input} value={f.otros_medicamentos} onChange={e => setF({ ...f, otros_medicamentos: e.target.value })} />
      </label>
      <p style={sec}>Hábitos y piel</p>
      <Casillas opciones={HABITOS} valor={f.habitos} onChange={v => setF({ ...f, habitos: v })} />
      {f.habitos.tatuajes && (
        <label style={{ ...lbl, marginTop: 8 }}>¿En qué zona está el tatuaje?
          <input style={input} value={f.zona_tatuaje} onChange={e => setF({ ...f, zona_tatuaje: e.target.value })} placeholder="Ej.: antebrazo derecho" />
        </label>
      )}
      <p style={sec}>Embarazo y lactancia</p>
      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, minHeight: 32 }}><input type="checkbox" checked={f.embarazo} onChange={e => setF({ ...f, embarazo: e.target.checked })} style={{ width: 17, height: 17 }} /> Embarazo o posibilidad</label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, minHeight: 32 }}><input type="checkbox" checked={f.lactancia} onChange={e => setF({ ...f, lactancia: e.target.checked })} style={{ width: 17, height: 17 }} /> Lactancia</label>
      </div>
      <p style={sec}>Tutor responsable (solo menores de edad)</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
        <label style={lbl}>Nombre<input style={input} value={f.tutor_nombre} onChange={e => setF({ ...f, tutor_nombre: e.target.value })} /></label>
        <label style={lbl}>Cédula<input style={input} value={f.tutor_cedula} onChange={e => setF({ ...f, tutor_cedula: e.target.value })} /></label>
      </div>
      <label style={{ ...lbl, marginTop: 12 }}>Observaciones
        <textarea style={{ ...input, minHeight: 64, padding: 10 }} value={f.observaciones} onChange={e => setF({ ...f, observaciones: e.target.value })} />
      </label>
      {error && <p style={{ color: B.red, fontSize: 13, fontWeight: 600 }}>{error}</p>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
        <button onClick={onCerrar} style={btn('sec')}>Cancelar</button>
        <button onClick={guardar} disabled={guardando} style={btn('pri')}>{guardando ? 'Guardando…' : 'Guardar ficha'}</button>
      </div>
    </Modal>
  );
}

function ModalAlerta({ paciente, linea, onCerrar, onListo }) {
  const [a, setA] = useState({ tipo: '', zona: '', nivel: 'amarilla', nota: '', soloDepilacion: true });
  const [error, setError] = useState('');
  const guardar = async () => {
    if (!a.tipo.trim()) return setError('Escribe de qué se trata la alerta.');
    const { error: e } = await supabase.from('est_alertas').insert([{ paciente_id: paciente.id, tipo: a.tipo.trim(), zona: a.zona.trim() || null, nivel: a.nivel, nota: a.nota.trim() || null, origen: 'manual', linea_id: a.soloDepilacion ? linea.id : null }]);
    if (e) return setError('Error: ' + e.message);
    onListo();
  };
  return (
    <Modal titulo="Nueva alerta" onCerrar={onCerrar} ancho={520}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <label style={lbl}>Tipo<input style={input} value={a.tipo} onChange={e => setA({ ...a, tipo: e.target.value })} placeholder="Ej.: Tatuaje, lunar, cicatriz" /></label>
        <label style={lbl}>Zona del cuerpo<input style={input} value={a.zona} onChange={e => setA({ ...a, zona: e.target.value })} placeholder="Ej.: antebrazo derecho" /></label>
        <label style={lbl}>Nivel
          <select style={input} value={a.nivel} onChange={e => setA({ ...a, nivel: e.target.value })}>
            <option value="roja">Roja: bloquea hasta aprobación médica</option>
            <option value="amarilla">Precaución: se lee en cada sesión</option>
            <option value="informativa">Aviso: solo informativa</option>
          </select>
        </label>
        <label style={lbl}>Indicación<input style={input} value={a.nota} onChange={e => setA({ ...a, nota: e.target.value })} placeholder="Ej.: no disparar sobre la zona" /></label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, minHeight: 32 }}><input type="checkbox" checked={a.soloDepilacion} onChange={e => setA({ ...a, soloDepilacion: e.target.checked })} style={{ width: 17, height: 17 }} /> Aplica solo a depilación láser</label>
        {error && <p style={{ color: B.red, fontSize: 13, fontWeight: 600, margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button onClick={onCerrar} style={btn('sec')}>Cancelar</button>
          <button onClick={guardar} style={btn('pri')}>Crear alerta</button>
        </div>
      </div>
    </Modal>
  );
}

function ModalConsent({ paciente, linea, servicios, onCerrar, onListo }) {
  const [zonas, setZonas] = useState({});
  const [nombre, setNombre] = useState(`${paciente.nombre || ''} ${paciente.apellido || ''}`.trim());
  const [cedula, setCedula] = useState(paciente.cedula || '');
  const [firma, setFirma] = useState('');
  const [acepta, setAcepta] = useState(false);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    const z = servicios.filter(s => zonas[s.id]).map(s => s.nombre);
    if (!z.length) return setError('Marca al menos una zona.');
    if (!nombre.trim()) return setError('Escribe el nombre de quien firma.');
    if (!acepta) return setError('La paciente debe confirmar que leyó el documento.');
    if (!firma) return setError('Falta la firma.');
    setGuardando(true);
    const { error: e } = await supabase.from('est_consentimientos').insert([{ paciente_id: paciente.id, linea_id: linea.id, version: VERSION_CONSENT, texto: TEXTO_CONSENT, zonas: z, firma_paciente: firma, nombre_firmante: nombre.trim(), cedula_firmante: cedula.trim() || null }]);
    if (e) { setGuardando(false); return setError('Error: ' + e.message); }
    onListo();
  };
  return (
    <Modal titulo="Consentimiento informado · Depilación láser" onCerrar={onCerrar}>
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: FUENTE, fontSize: 12.5, lineHeight: 1.6, margin: 0, maxHeight: 260, overflowY: 'auto', background: B.grayLt, border: `1px solid ${B.grayMd}`, borderRadius: 10, padding: 14 }}>{TEXTO_CONSENT}</pre>
      <p style={{ margin: '16px 0 8px', fontSize: 13, fontWeight: 600 }}>Zonas autorizadas</p>
      <Casillas opciones={servicios.map(s => [s.id, s.nombre])} valor={zonas} onChange={setZonas} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginTop: 14 }}>
        <label style={lbl}>Nombre de quien firma<input style={input} value={nombre} onChange={e => setNombre(e.target.value)} /></label>
        <label style={lbl}>Cédula<input style={input} value={cedula} onChange={e => setCedula(e.target.value)} /></label>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, minHeight: 36, margin: '10px 0' }}><input type="checkbox" checked={acepta} onChange={e => setAcepta(e.target.checked)} style={{ width: 18, height: 18 }} /> Leí el documento, entendí su contenido y acepto.</label>
      <p style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 600 }}>Firma</p>
      <Firma onChange={setFirma} />
      {error && <p style={{ color: B.red, fontSize: 13, fontWeight: 600 }}>{error}</p>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
        <button onClick={onCerrar} style={btn('sec')}>Cancelar</button>
        <button onClick={guardar} disabled={guardando} style={btn('pri')}>{guardando ? 'Guardando…' : 'Guardar consentimiento'}</button>
      </div>
    </Modal>
  );
}

function ModalPlan({ paciente, linea, servicios, consent, precioDe, onCerrar, onListo }) {
  const autorizadas = consent ? servicios.filter(s => consent.zonas.includes(s.nombre)) : servicios;
  const [zonas, setZonas] = useState({});
  const [n, setN] = useState(8);
  const [intervalo, setIntervalo] = useState(30);
  const [inicio, setInicio] = useState(hoy());
  const [notas, setNotas] = useState('');
  const [error, setError] = useState('');
  const elegidas = autorizadas.filter(s => zonas[s.id]);
  const conPrecio = elegidas.length > 0 && elegidas.every(s => precioDe(s.id)?.precio_sesion != null);
  const total = elegidas.reduce((t, s) => t + Number(precioDe(s.id)?.precio_sesion || 0), 0);
  const guardar = async () => {
    if (!elegidas.length) return setError('Marca al menos una zona.');
    if (!(n > 0) || !(intervalo > 0)) return setError('Sesiones e intervalo deben ser mayores que cero.');
    const { error: e } = await supabase.from('est_planes').insert([{ paciente_id: paciente.id, linea_id: linea.id, zonas: elegidas.map(s => ({ servicio_id: s.id, nombre: s.nombre })), sesiones_previstas: Number(n), intervalo_dias: Number(intervalo), fecha_inicio: inicio, notas: notas.trim() || null }]);
    if (e) return setError('Error: ' + e.message);
    onListo();
  };
  return (
    <Modal titulo="Plan de tratamiento · Depilación láser" onCerrar={onCerrar} ancho={620}>
      <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 600 }}>Zonas {consent ? '(las autorizadas en el consentimiento)' : ''}</p>
      <Casillas opciones={autorizadas.map(s => [s.id, s.nombre])} valor={zonas} onChange={setZonas} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginTop: 14 }}>
        <label style={lbl}>Sesiones previstas<input style={input} inputMode="numeric" value={n} onChange={e => setN(e.target.value)} /></label>
        <label style={lbl}>Intervalo (días)<input style={input} inputMode="numeric" value={intervalo} onChange={e => setIntervalo(e.target.value)} /></label>
        <label style={lbl}>Fecha de inicio<input type="date" style={input} value={inicio} onChange={e => setInicio(e.target.value)} /></label>
      </div>
      <label style={{ ...lbl, marginTop: 12 }}>Notas<input style={input} value={notas} onChange={e => setNotas(e.target.value)} /></label>
      <p style={{ fontSize: 12.5, color: B.teal, margin: '12px 0 0' }}>
        {elegidas.length === 0 ? 'Marca las zonas para ver el precio de referencia.' : conPrecio ? `Precio de referencia por sesión: ${money(total)}. El cobro se registra en Caja.` : 'Alguna zona no tiene precio cargado en el catálogo. El cobro se registra en Caja.'}
      </p>
      {error && <p style={{ color: B.red, fontSize: 13, fontWeight: 600 }}>{error}</p>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
        <button onClick={onCerrar} style={btn('sec')}>Cancelar</button>
        <button onClick={guardar} style={btn('pri')}>Crear plan</button>
      </div>
    </Modal>
  );
}

function ModalSesion({ paciente, plan, numero, previa, alertas, onCerrar, onListo }) {
  const [leidas, setLeidas] = useState(alertas.length === 0);
  const [chk, setChk] = useState({});
  const [params, setParams] = useState(plan.zonas.map(z => {
    const p = (previa?.parametros || []).find(x => x.zona === z.nombre) || {};
    return { zona: z.nombre, julios: p.julios || '', pulso: p.pulso || '', frecuencia: p.frecuencia || '', disparos: '' };
  }));
  const [reaccion, setReaccion] = useState('Eritema leve esperado');
  const [dolor, setDolor] = useState('');
  const [obs, setObs] = useState('');
  const [fecha, setFecha] = useState(hoy());
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const completo = CHEQUEO.every(c => chk[c.k] !== undefined);
  const problemas = CHEQUEO.filter(c => chk[c.k] !== undefined && chk[c.k] === c.malo);
  const proxima = sumarDias(fecha, plan.intervalo_dias);
  const setP = (i, k, v) => setParams(ps => ps.map((p, j) => j === i ? { ...p, [k]: v } : p));

  const guardar = async () => {
    if (!leidas) return setError('Confirma que leíste las alertas.');
    if (!completo) return setError('Responde todas las preguntas del chequeo previo.');
    if (problemas.length) return setError('El chequeo previo indica que la sesión debe reprogramarse.');
    if (params.some(p => !p.julios || !p.pulso || !p.frecuencia)) return setError('Completa julios, ancho de pulso y frecuencia de cada zona.');
    if (dolor !== '' && !(Number(dolor) >= 0 && Number(dolor) <= 10)) return setError('La tolerancia al dolor va de 0 a 10.');
    setGuardando(true); setError('');
    const { error: e } = await supabase.from('est_sesiones').insert([{ plan_id: plan.id, paciente_id: paciente.id, fecha, numero, chequeo: chk, alertas_leidas: true, parametros: params, reaccion, dolor: dolor === '' ? null : Number(dolor), observaciones: obs.trim() || null, proxima_fecha: proxima }]);
    if (e) { setGuardando(false); return setError('Error: ' + e.message); }
    await supabase.from('citas').update({ estado: 'atendida' }).eq('paciente_id', paciente.id).eq('fecha', hoy()).in('estado', ['pendiente', 'preatendido', 'confirmada']);
    onListo();
  };

  const c = { padding: '5px 5px' };
  return (
    <Modal titulo={`Sesión ${numero} de ${plan.sesiones_previstas} · Depilación láser`} onCerrar={onCerrar} ancho={820}>
      {alertas.length > 0 && (
        <section aria-label="Alertas" style={{ background: '#FDECEC', border: `2px solid #A31F1F`, color: '#7A1616', borderRadius: 12, padding: '14px 16px', marginBottom: 16 }}>
          <p style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 700 }}>Recuerda antes de empezar</p>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.6 }}>
            {alertas.map(a => <li key={a.id}><strong>{a.tipo}{a.zona ? ` en ${a.zona}` : ''}.</strong> {a.nota}</li>)}
          </ul>
          <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, fontWeight: 600, minHeight: 44, marginTop: 8 }}><input type="checkbox" checked={leidas} onChange={e => setLeidas(e.target.checked)} style={{ width: 20, height: 20 }} /> Leí las alertas</label>
        </section>
      )}

      <p style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 600 }}>1 · Chequeo previo</p>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {CHEQUEO.map(q => (
          <div key={q.k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', borderBottom: `1px solid ${B.grayMd}`, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13.5 }}>{q.q}</span>
            <span style={{ display: 'flex', gap: 6 }}>
              {[[true, 'Sí'], [false, 'No']].map(([v, t]) => {
                const sel = chk[q.k] === v;
                const mal = sel && v === q.malo;
                return <button key={t} type="button" aria-pressed={sel} onClick={() => setChk({ ...chk, [q.k]: v })} style={{ minWidth: 56, minHeight: 40, borderRadius: 8, cursor: 'pointer', fontFamily: FUENTE, fontWeight: 600, fontSize: 13, border: sel ? 'none' : `1px solid #C3CCD6`, background: sel ? (mal ? B.red : B.green) : B.white, color: sel ? B.white : B.navy }}>{t}</button>;
              })}
            </span>
          </div>
        ))}
      </div>
      {problemas.length > 0 && <div style={{ background: '#FDECEC', color: '#7A1616', borderRadius: 8, padding: '10px 12px', fontSize: 13, fontWeight: 600, marginTop: 10 }}>No se recomienda hacer la sesión hoy. Reprograma la cita y explica el motivo a la paciente.</div>}
      {completo && problemas.length === 0 && <div style={{ background: '#E7F4EC', color: '#14532F', borderRadius: 8, padding: '10px 12px', fontSize: 13, fontWeight: 600, marginTop: 10 }}>Sin contraindicaciones hoy. Puede continuar.</div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', margin: '20px 0 8px' }}>
        <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>2 · Parámetros del equipo</p>
        <span style={{ fontSize: 12, color: B.teal }}>{previa ? `Precargados de la sesión ${previa.numero} (${fmtDate(previa.fecha)})` : 'Primera sesión: sin valores previos'}</span>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 520, borderCollapse: 'collapse', fontSize: 13.5 }}>
          <thead><tr style={{ textAlign: 'left', fontSize: 11.5, color: B.teal }}><th style={{ ...c, fontWeight: 500 }}>Zona</th><th style={{ ...c, fontWeight: 500 }}>Julios</th><th style={{ ...c, fontWeight: 500 }}>Ancho de pulso</th><th style={{ ...c, fontWeight: 500 }}>Frecuencia</th><th style={{ ...c, fontWeight: 500 }}>Disparos</th></tr></thead>
          <tbody>{params.map((p, i) => (
            <tr key={p.zona}>
              <td style={{ ...c, fontWeight: 600 }}>{p.zona}</td>
              <td style={c}><input aria-label={`Julios ${p.zona}`} style={input} value={p.julios} onChange={e => setP(i, 'julios', e.target.value)} /></td>
              <td style={c}><input aria-label={`Ancho de pulso ${p.zona}`} style={input} value={p.pulso} onChange={e => setP(i, 'pulso', e.target.value)} /></td>
              <td style={c}><input aria-label={`Frecuencia ${p.zona}`} style={input} value={p.frecuencia} onChange={e => setP(i, 'frecuencia', e.target.value)} /></td>
              <td style={c}><input aria-label={`Disparos ${p.zona}`} style={input} value={p.disparos} onChange={e => setP(i, 'disparos', e.target.value)} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      <p style={{ margin: '20px 0 8px', fontSize: 14, fontWeight: 600 }}>3 · Resultado</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
        <label style={lbl}>Fecha<input type="date" style={input} value={fecha} max={hoy()} onChange={e => setFecha(e.target.value)} /></label>
        <label style={lbl}>Reacción de la piel
          <select style={input} value={reaccion} onChange={e => setReaccion(e.target.value)}>
            <option>Eritema leve esperado</option><option>Sin reacción</option><option>Eritema marcado</option><option>Otra (describir en notas)</option>
          </select>
        </label>
        <label style={lbl}>Tolerancia al dolor (0 a 10)<input style={input} inputMode="numeric" value={dolor} onChange={e => setDolor(e.target.value)} /></label>
      </div>
      <label style={{ ...lbl, marginTop: 10 }}>Notas<textarea style={{ ...input, minHeight: 64, padding: 10 }} value={obs} onChange={e => setObs(e.target.value)} /></label>

      <div style={{ background: B.navy, color: B.white, borderRadius: 12, padding: '14px 18px', marginTop: 16, display: 'flex', gap: 16, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13 }}>Al guardar: el plan pasa a <strong>{numero} de {plan.sesiones_previstas}</strong> · próxima sugerida <strong>{fmtDate(proxima)}</strong></div>
        <button onClick={guardar} disabled={guardando} style={btn('oro')}>{guardando ? 'Guardando…' : 'Guardar sesión'}</button>
      </div>
      {error && <p style={{ color: B.red, fontSize: 13, fontWeight: 600 }}>{error}</p>}
    </Modal>
  );
}
