import { useEffect, useState } from 'react';
import { CalendarDays, UserRound, Zap, DollarSign, Phone, Mail, IdCard, History, Pencil, FileText, Sparkles, Repeat, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cargarHistorial, corto, estadoDe, finDe, iniciales, precio } from '../../lib/agenda';
import { formato, hoyEC } from '../../lib/fecha';
import { Alertas, BotonWhatsapp, Estados } from './TarjetaCita';
import { btn, btnPri, btnRojo, Ventana } from './piezas';

function Dato({ I, k, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 30, height: 30, borderRadius: 8, background: '#EFF6FC', color: '#14608F' }}><I size={15} /></span>
      <div style={{ minWidth: 0 }}><div style={{ fontSize: 11.5, color: '#5A6C81' }}>{k}</div><div style={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{children || '—'}</div></div>
    </div>
  );
}
const Datos = ({ children }) => <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px 20px' }}>{children}</div>;
const PESTANAS = [['cita', 'Cita', CalendarDays, 'Horario, estado y recordatorio'], ['paciente', 'Paciente', UserRound, 'Contacto y alertas'], ['historial', 'Historial', History, 'Citas anteriores y próximas']];

export default function FichaCita({ cita, tabInicial, cat, usuario, alertas, onEstado, onMover, onSesion, onExpediente, onProxima, onCambio, onCerrar }) {
  const [tab, setTab] = useState(tabInicial || 'cita');
  const [hist, setHist] = useState(null);
  const [confirma, setConfirma] = useState(null); // 'serie' | 'borrar'
  const [error, setError] = useState('');
  const p = cita.paciente, s = cat.servicios.find(x => x.codigo === cita.servicio);
  const prof = corto(cat.usuarios.find(u => u.id === cita.profesional_id));
  const equipo = cat.equipos.find(e => e.id === s?.equipo_id);

  useEffect(() => {
    if (tab !== 'historial' || !p) return;
    cargarHistorial(p.id).then(setHist).catch(e => { setHist([]); setError(e.message); });
  }, [tab, p, cita.estado]);

  const hacer = async () => {
    setError('');
    const r = confirma === 'borrar'
      ? await supabase.from('citas').delete().eq('id', cita.id).select('id')
      : await supabase.from('citas').update({ estado: 'cancelada' }).eq('serie_id', cita.serie_id).gt('fecha', cita.fecha).in('estado', ['pendiente', 'confirmada']).select('id');
    setConfirma(null);
    if (r.error) return setError(r.error.message);
    return onCambio(confirma === 'borrar' ? 'Cita eliminada' : r.data.length ? `${r.data.length} citas siguientes canceladas` : 'No había citas siguientes por cancelar', confirma === 'borrar');
  };

  const acciones = { display: 'flex', flexWrap: 'wrap', gap: 8 };
  const nombre = p ? `${p.nombre} ${p.apellido || ''}`.trim() : 'Sin paciente';
  return (
    <Ventana titulo={nombre} sub={`${s?.nombre || cita.servicio} · ${formato(cita.fecha, { weekday: 'short', day: 'numeric', month: 'short' })} · ${cita.hora.slice(0, 5)} a ${finDe(cita)}`} onCerrar={onCerrar}
      cabecera={<span aria-hidden="true" className="ag-ini" style={{ width: 32, height: 32, fontSize: 12 }}>{iniciales(nombre)}</span>}>
      <div role="tablist" aria-label="Secciones de la ficha" style={{ display: 'flex', overflowX: 'auto', padding: '0 12px', borderBottom: '1px solid var(--line)' }}>
        {PESTANAS.map(([k, n, I, d]) => {
          const on = tab === k;
          return <button type="button" role="tab" key={k} aria-selected={on} data-t={d} onClick={() => setTab(k)} style={{ flex: '1 0 auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, height: 34, border: 'none', borderBottom: '2px solid ' + (on ? 'var(--accent)' : 'transparent'), background: 'none', color: on ? 'var(--ink)' : '#46596F', fontSize: 13, fontWeight: on ? 600 : 400, cursor: 'pointer' }}><I size={15} />{n}</button>;
        })}
      </div>
      <div role="tabpanel" style={{ padding: '14px 16px 16px', minHeight: 210, display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13 }}>
        {tab !== 'historial' && <Alertas lista={alertas} />}
        {tab === 'cita' && <>
          <Datos>
            <Dato I={CalendarDays} k="Fecha y hora">{formato(cita.fecha, { weekday: 'short', day: 'numeric', month: 'short' })} · {cita.hora.slice(0, 5)} a {finDe(cita)}</Dato>
            <Dato I={UserRound} k="Profesional">{prof}</Dato>
            <Dato I={Zap} k="Equipo">{equipo?.nombre || 'No usa'}</Dato>
            <Dato I={DollarSign} k="Precio de referencia">{precio(s?.precio) || 'Sin definir'}</Dato>
          </Datos>
          {cita.notas && <p style={{ margin: 0, padding: '8px 12px', background: '#F5F8FC', borderRadius: 8, lineHeight: 1.5 }}>{cita.notas}</p>}
          <Estados cita={cita} onEstado={onEstado} grande />
          <div style={acciones}>
            <button type="button" onClick={() => onSesion(s)} data-t="Abre el expediente donde se registra" style={btnPri}><Sparkles size={15} />Registrar atención</button>
            <BotonWhatsapp cita={cita} servicio={s} texto />
            <button type="button" onClick={onMover} style={btn} data-t="Cambiar fecha, hora o profesional"><Pencil size={14} />Cambiar</button>
            <button type="button" onClick={onProxima} style={btn} data-t="Agenda otra cita con los mismos datos"><Repeat size={14} />Agendar la próxima</button>
          </div>
          {(cita.serie_id || usuario.rol === 'admin') && (
            <div style={{ ...acciones, alignItems: 'center', paddingTop: 12, borderTop: '1px solid var(--line)' }}>
              {confirma ? <>
                <span style={{ color: '#8E1B1B' }}>{confirma === 'borrar' ? '¿Eliminar esta cita? No se puede deshacer.' : '¿Cancelar todas las citas siguientes de este paquete?'}</span>
                <button type="button" onClick={hacer} style={btnRojo}>{confirma === 'borrar' ? 'Sí, eliminar' : 'Sí, cancelarlas'}</button>
                <button type="button" onClick={() => setConfirma(null)} style={btn}>No</button>
              </> : <>
                {cita.serie_id && <button type="button" onClick={() => setConfirma('serie')} style={btn}>Cancelar las siguientes del paquete</button>}
                {usuario.rol === 'admin' && <button type="button" onClick={() => setConfirma('borrar')} style={btnRojo} data-t="Solo para citas creadas por error"><Trash2 size={14} />Eliminar</button>}
              </>}
            </div>
          )}
        </>}
        {tab === 'paciente' && p && <>
          <Datos>
            <Dato I={Phone} k="Teléfono">{p.telefono}</Dato>
            <Dato I={Mail} k="Correo">{p.email}</Dato>
            <Dato I={IdCard} k="Cédula">{p.cedula}</Dato>
            <Dato I={FileText} k="Historia clínica">{p.historia_clinica}</Dato>
          </Datos>
          <div style={acciones}><button type="button" onClick={onExpediente} style={btnPri}><FileText size={15} />Ver expediente completo</button></div>
        </>}
        {tab === 'historial' && (!hist ? <p style={{ margin: 0, color: '#46596F' }}>Cargando…</p> : hist.length === 0 ? <p style={{ margin: 0, color: '#46596F' }}>No hay otras citas.</p> : (
          <div style={{ maxHeight: 340, overflowY: 'auto' }}>{hist.map(c => {
            const e = estadoDe(c);
            return (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                <span style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 22, height: 22, borderRadius: 11, background: e.c, color: e.ct }}><e.I size={12} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{cat.servicios.find(x => x.codigo === c.servicio)?.nombre || c.servicio}{c.id === cita.id && ' (esta cita)'}</div>
                  <div style={{ color: '#46596F', fontSize: 12 }}>{corto(cat.usuarios.find(u => u.id === c.profesional_id))} · {formato(c.fecha, { day: 'numeric', month: 'short', year: 'numeric' })}, {c.hora.slice(0, 5)}</div>
                </div>
                <span style={{ fontSize: 12, fontWeight: 500 }}>{c.fecha < hoyEC() && ['pendiente', 'confirmada'].includes(c.estado) ? 'Sin cerrar' : e.n}</span>
              </div>
            );
          })}</div>
        ))}
        {error && <p role="alert" style={{ margin: 0, color: '#A01C1C' }}>{error}</p>}
      </div>
    </Ventana>
  );
}
