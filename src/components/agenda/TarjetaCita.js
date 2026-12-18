import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileText, Pencil, Sparkles, Trash2, X } from 'lucide-react';
import { corto, ESTADOS, finDe, precio, telWhatsapp } from '../../lib/agenda';
import { formato } from '../../lib/fecha';
import { btnWa } from './piezas';

// ── Alertas del paciente ──────────────────────────────────────────────
export function Alertas({ lista }) {
  if (!lista?.length) return null;
  return lista.map((a, i) => (
    <div key={i} data-t="Alerta de seguridad del paciente" style={{ display: 'flex', gap: 5, color: a.nivel === 'roja' ? '#A01C1C' : '#8A4A00', lineHeight: '16px', fontSize: 12 }}>
      <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
      <span><strong style={{ fontWeight: 600 }}>{a.tipo}{a.zona ? ` en ${a.zona.charAt(0).toLowerCase()}${a.zona.slice(1)}` : ''}.</strong> {a.nota}{a.nivel === 'roja' && !a.aprobada_en ? ' Sin aprobación médica.' : ''}</span>
    </div>
  ));
}

// ── Cambio de estado con un toque ─────────────────────────────────────
export function Estados({ cita, onEstado, grande }) {
  const t = grande ? 28 : 20;
  return (
    <div role="group" aria-label="Cambiar estado" style={{ display: 'flex', alignItems: 'center', gap: grande ? 7 : 5 }}>
      {Object.entries(ESTADOS).map(([k, e]) => {
        const on = k === cita.estado;
        return (
          <button type="button" key={k} aria-pressed={on} aria-label={e.n} data-b="1" data-t={`${e.n}: ${e.d}`} onClick={() => !on && onEstado(cita, k)}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4, width: on ? 'auto' : t, height: t, padding: on ? (grande ? '0 10px' : '0 7px') : 0, border: 'none', borderRadius: t / 2, background: on ? e.c : e.bg, color: on ? e.ct : e.fg, fontSize: grande ? 12.5 : 11.5, fontWeight: 600, whiteSpace: 'nowrap', cursor: on ? 'default' : 'pointer', fontFamily: 'inherit' }}>
            <e.I size={grande ? 14 : 11} strokeWidth={2.2} />{on && <span>{e.n}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ── WhatsApp: abre el chat con el mensaje escrito; enviar lo decide la persona ──
const mensaje = (c, s) => {
  const nombre = c.paciente.nombre.trim().split(/\s+/)[0];
  return `Hola, ${nombre}. Te recordamos tu cita de ${s?.nombre || 'atención'} en IMC el ${formato(c.fecha, { weekday: 'long', day: 'numeric', month: 'long' }).toLowerCase()} a las ${c.hora.slice(0, 5)}. ¿Nos confirmas tu asistencia?`;
};
export function BotonWhatsapp({ cita, servicio, texto }) {
  const tel = telWhatsapp(cita.paciente?.telefono);
  const img = <img src="/whatsapp.png" alt="" width={16} height={16} style={{ display: 'block', opacity: tel ? 1 : .35 }} />;
  const est = texto ? btnWa : { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, borderRadius: 6, flexShrink: 0 };
  if (!tel) return <span role="img" aria-label="Sin número de WhatsApp" data-t="El paciente no tiene un celular válido" style={{ ...est, cursor: 'not-allowed', opacity: texto ? .6 : 1 }}>{img}{texto && 'Sin celular'}</span>;
  return <a href={`https://wa.me/${tel}?text=${encodeURIComponent(mensaje(cita, servicio))}`} target="_blank" rel="noreferrer" aria-label="Escribir por WhatsApp" data-t="Abre WhatsApp con el mensaje listo" style={{ ...est, textDecoration: 'none' }}>{img}{texto && 'WhatsApp'}</a>;
}

const mini = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, padding: 0, flexShrink: 0, border: 'none', borderRadius: 6, background: 'transparent', color: '#5A6C81', cursor: 'pointer' };
const accion = { flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, height: 28, padding: 0, border: 'none', borderRadius: 6, background: '#F1F5FA', color: 'var(--ink)', fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' };

// ── Tarjeta junto a la cita ───────────────────────────────────────────
export default function TarjetaCita({ cita, cat, alertas, pos, onEstado, onFicha, onSesion, onMover, onPasar, onQuitar, onBorrar, onCerrar }) {
  const [confirma, setConfirma] = useState(false);
  const s = cat.servicios.find(x => x.codigo === cita.servicio);
  const google = cita.tipo === 'google', bloqueo = google || cita.tipo === 'bloqueo';
  const p = cita.paciente;
  // Si el calendario está desplazado (celular), trae la tarjeta completa a la vista.
  const caja = useRef(null);
  useEffect(() => { caja.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); setConfirma(false); }, [cita.id]);
  return (
    <aside ref={caja} aria-label="Resumen de la cita" className="ag-pop" style={pos}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {bloqueo ? <span className={google ? 'ag-notas' : undefined} style={{ fontSize: 13, fontWeight: 600, fontStyle: 'normal' }}>{cita.notas || 'Horario bloqueado'}</span>
            : <button type="button" onClick={() => onFicha('paciente')} data-t="Ver paciente" style={{ maxWidth: '100%', border: 'none', background: 'none', padding: 0, fontSize: 13, lineHeight: '18px', fontWeight: 600, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer' }}>{p ? `${p.nombre} ${p.apellido || ''}` : 'Sin paciente'}</button>}
        </div>
        {!bloqueo && p && <BotonWhatsapp cita={cita} servicio={s} />}
        {!google && <button type="button" onClick={onMover} aria-label="Cambiar horario" data-t="Cambiar fecha, hora o profesional" style={mini}><Pencil size={14} /></button>}
        {!bloqueo && onBorrar && <button type="button" onClick={() => setConfirma(true)} aria-label="Borrar cita" data-t="Borrar la cita de la app y de Google" style={{ ...mini, color: '#A01C1C' }}><Trash2 size={14} /></button>}
        <button type="button" onClick={onCerrar} aria-label="Cerrar" data-t="Cerrar" style={mini}><X size={14} /></button>
      </div>
      <div style={{ color: '#46596F' }}>
        {!bloqueo && <div style={{ display: 'flex', gap: 8, color: 'var(--ink)' }}><span style={{ flex: 1, minWidth: 0 }}>{s?.nombre || cita.servicio}</span><span>{precio(s?.precio)}</span></div>}
        <div>{formato(cita.fecha, { weekday: 'short', day: 'numeric', month: 'short' })} · {cita.hora.slice(0, 5)} a {finDe(cita)}</div>
        <div>{corto(cat.usuarios.find(u => u.id === cita.profesional_id))}</div>
        {!bloqueo && cita.notas && <div className="ag-notas">{cita.notas}</div>}
      </div>
      {!bloqueo && <div style={{ maxHeight: 68, overflowY: 'auto', display: alertas?.length ? 'block' : 'none' }}><Alertas lista={alertas} /></div>}
      {google ? <>
        <span style={{ fontSize: 11.5, lineHeight: 1.4, color: '#46596F' }}>{cita.ocupa ? 'Anotado en Google Calendar.' : 'Anotado en Google; no ocupa el horario.'}</span>
        <button type="button" onClick={onPasar} data-t="Elegir el paciente y el servicio para tenerla completa en la app" style={{ ...accion, flex: 'none' }}>Convertir en cita</button>
      </> : bloqueo ? <button type="button" onClick={onQuitar} style={{ ...accion, flex: 'none', background: '#FDF0EE', color: '#A01C1C' }}>Quitar bloqueo</button> : confirma ? <>
        <span role="alert" style={{ fontSize: 12, lineHeight: '20px', color: '#8E1B1B' }}>¿Borrarla del todo? No se puede deshacer.</span>
        <div style={{ display: 'flex', gap: 5 }}>
          <button type="button" onClick={onBorrar} style={{ ...accion, background: '#A01C1C', color: '#fff' }}>Sí, borrar</button>
          <button type="button" onClick={() => setConfirma(false)} style={accion}>No</button>
        </div>
      </> : <>
        <Estados cita={cita} onEstado={onEstado} />
        <div style={{ display: 'flex', gap: 5 }}>
          <button type="button" onClick={() => onFicha('cita')} data-t="Ver la ficha de la cita" style={accion}><FileText size={13} />Ficha</button>
          {p && <button type="button" onClick={() => onSesion(s)} data-t="Registrar lo que se hizo hoy" style={accion}><Sparkles size={13} />Atención</button>}
        </div>
      </>}
    </aside>
  );
}
