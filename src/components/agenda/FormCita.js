import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Search, X } from 'lucide-react';
import { aHora, aMin, corto } from '../../lib/agenda';
import { diaSemana, sumarDias } from '../../lib/fecha';
import { btn, btnPri, campo, chip, ico, rotulo } from './piezas';

const DURACIONES = [30, 45, 60, 90, 120];

// Crear, mover o editar una cita, y bloquear horarios.
// `inicial`: { tipo, id?, paciente?, servicio?, prof, fecha, hora, dur?, notas?, google?, textoGoogle? }
export default function FormCita({ inicial, cat, usuario, todos, onCerrar, onListo, onFecha }) {
  const cita = inicial.tipo === 'cita', editar = !!inicial.id;
  const [pac, setPac] = useState(inicial.paciente || null);
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [servicio, setServicio] = useState(inicial.servicio || '');
  const [prof, setProf] = useState(inicial.prof || '');
  const [fecha, setFecha] = useState(inicial.fecha);
  const [hora, setHora] = useState(inicial.hora);
  const [dur, setDur] = useState(inicial.dur || cat.servicios.find(s => s.codigo === inicial.servicio)?.duracion_min || 60);
  const [notas, setNotas] = useState(inicial.notas || '');
  const [veces, setVeces] = useState(1);
  const [cada, setCada] = useState(7);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const turno = useRef(0);

  useEffect(() => {
    const t = q.replace(/[,()%\\"]/g, ' ').trim();
    const n = ++turno.current;
    if (pac || t.length < 2) { setRes(null); return undefined; }
    const id = setTimeout(async () => {
      // Cada palabra debe aparecer en algún campo: "ana torres" encuentra nombre y apellido.
      let c = supabase.from('pacientes').select('id, nombre, apellido, cedula, historia_clinica, telefono, email');
      t.split(/\s+/).slice(0, 4).forEach(p => { c = c.or(`nombre.ilike.%${p}%,apellido.ilike.%${p}%,cedula.ilike.%${p}%,historia_clinica.ilike.%${p}%`); });
      const { data, error: e } = await c.order('nombre').limit(8);
      if (n === turno.current) { setRes(data || []); if (e) setError('No se pudo buscar: ' + e.message); }
    }, 250);
    return () => clearTimeout(id);
  }, [q, pac]);

  const puede = s => !s.quien.length || s.quien.includes(prof);
  const sv = cat.servicios.find(s => s.codigo === servicio);
  const servicios = cat.servicios.filter(s => s.codigo === servicio || (s.activo && (todos || !s.quien.length || s.quien.includes(usuario.id))));
  const profs = !todos ? cat.usuarios.filter(u => u.id === usuario.id)
    : cat.usuarios.filter(u => u.id === prof || (u.activo && u.rol !== 'secretaria' && (!sv || !sv.quien.length || sv.quien.includes(u.id))));

  const elegir = s => {
    setServicio(s.codigo); setDur(s.duracion_min); setError('');
    if (todos && !puede(s)) setProf(s.quien.find(id => cat.usuarios.find(u => u.id === id)?.activo) || prof);
  };

  // Si una repetición cae en un día que no se atiende, pasa al siguiente que sí.
  const fechas = () => Array.from({ length: cita && !editar ? veces : 1 }, (_, i) => {
    let f = sumarDias(fecha, i * cada);
    for (let k = 0; i && k < 7 && !cat.config.dias.includes(diaSemana(f)); k++) f = sumarDias(f, 1);
    return f;
  });

  const guardar = async () => {
    if (cita && !pac) return setError('Elige un paciente de la lista.');
    if (cita && !servicio) return setError('Elige un servicio.');
    if (!prof) return setError('Elige un profesional.');
    if (!fecha || !hora) return setError('Faltan la fecha o la hora.');
    if (!(dur >= 5)) return setError('La duración no es válida.');
    const ini = aMin(cat.config.hora_inicio), fin = aMin(cat.config.hora_fin);
    if (aMin(hora) < ini || aMin(hora) + Number(dur) > fin) return setError(`El horario de atención es de ${aHora(ini)} a ${aHora(fin)}.`);
    setOcupado(true); setError('');
    const datos = { hora, duracion: Number(dur), profesional_id: prof, servicio: cita ? servicio : null, notas: notas.trim() || null };
    const fs = fechas(), serie = fs.length > 1 ? crypto.randomUUID() : null;
    const r = editar
      ? await supabase.from('citas').update({ ...datos, fecha }).eq('id', inicial.id).select('id')
      : await supabase.from('citas').insert(fs.map(f => ({
        ...datos, fecha: f, tipo: inicial.tipo, paciente_id: cita ? pac.id : null, estado: cita ? 'pendiente' : 'bloqueo',
        created_by: usuario.id, serie_id: serie, ...(inicial.google ? { google_evento: inicial.google } : {}),
      }))).select('id');
    setOcupado(false);
    if (r.error) return setError(r.error.message);
    if (!r.data?.length) return setError('No se guardó: no tienes permiso para cambiar esta cita.');
    return onListo(fecha, editar ? 'Cita actualizada' : !cita ? 'Horario bloqueado' : fs.length > 1 ? `${fs.length} citas agendadas` : 'Cita agendada');
  };

  const buscarLibre = async () => {
    if (!prof) return setError('Elige primero un profesional.');
    setOcupado(true); setError('');
    const { data, error: e } = await supabase.rpc('agenda_primer_libre', { p_desde: fecha || null, p_dur: Number(dur), p_prof: prof, p_servicio: servicio || null, p_paciente: pac?.id || null, p_id: inicial.id || null });
    setOcupado(false);
    if (e) return setError(e.message);
    if (!data?.length) return setError('No hay espacio libre en los próximos 60 días.');
    setFecha(data[0].fecha); setHora(data[0].hora.slice(0, 5));
    return onFecha(data[0].fecha);
  };

  const fila = { display: 'flex', flexWrap: 'wrap', gap: 5 };
  return (
    <aside className="ag-form" aria-label={cita ? 'Formulario de cita' : 'Bloquear horario'}>
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <h2 style={{ margin: 0, flex: 1, fontSize: 15, fontWeight: 600 }}>{editar ? (cita ? 'Cambiar cita' : 'Cambiar bloqueo') : cita ? 'Nueva cita' : 'Bloquear horario'}</h2>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" data-t="Cerrar" style={ico}><X size={16} /></button>
      </div>

      {inicial.google && <p style={{ margin: 0, padding: '8px 10px', borderRadius: 8, background: '#EEF1F4', fontSize: 12.5, lineHeight: 1.45 }}>En Google dice: <strong style={{ fontWeight: 600 }}>{inicial.textoGoogle}</strong></p>}

      {cita && (
        <div>
          <label htmlFor="ag-pac" style={rotulo}>Paciente</label>
          {pac ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 34, padding: '4px 4px 4px 10px', borderRadius: 8, background: '#EFF6FC', fontSize: 13 }}>
              <span style={{ flex: 1, minWidth: 0 }}><strong style={{ fontWeight: 600 }}>{pac.nombre} {pac.apellido}</strong> <span style={{ color: '#46596F', fontSize: 12 }}>{pac.historia_clinica}</span></span>
              {!editar && <button type="button" onClick={() => { setPac(null); setQ(''); }} aria-label="Quitar paciente" data-t="Elegir otro paciente" style={ico}><X size={14} /></button>}
            </div>
          ) : (
            <>
              <input id="ag-pac" autoFocus autoComplete="off" value={q} onChange={e => setQ(e.target.value)} placeholder="Nombre, cédula o historia clínica" style={campo} />
              {res && res.length > 0 && (
                <div style={{ marginTop: 5, border: '1px solid var(--line)', borderRadius: 8, maxHeight: 190, overflowY: 'auto' }}>
                  {res.map(p => (
                    <button type="button" key={p.id} className="ag-op" onClick={() => { setPac(p); setError(''); }}>
                      <span style={{ fontWeight: 600 }}>{p.nombre} {p.apellido}</span>
                      <span style={{ color: '#46596F', fontSize: 11.5 }}>{p.historia_clinica} · CI {p.cedula || '—'}</span>
                    </button>
                  ))}
                </div>
              )}
              {res && !res.length && <p style={{ margin: '6px 0 0', fontSize: 12, color: '#8A4A00' }}>Sin resultados. Crea al paciente desde la sección Pacientes.</p>}
            </>
          )}
        </div>
      )}

      {cita && (
        <div role="group" aria-label="Servicio">
          <div style={rotulo}>Servicio</div>
          <div style={fila}>{servicios.map(s => <button type="button" key={s.id} aria-pressed={s.codigo === servicio} onClick={() => elegir(s)} style={chip(s.codigo === servicio)}>{s.nombre}</button>)}</div>
        </div>
      )}

      <div role="group" aria-label="Profesional">
        <div style={rotulo}>Profesional</div>
        <div style={fila}>{profs.map(u => <button type="button" key={u.id} aria-pressed={u.id === prof} onClick={() => { setProf(u.id); setError(''); }} style={chip(u.id === prof)}>{corto(u)}</button>)}</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '3fr 2fr', gap: 8 }}>
        <div><label htmlFor="ag-f" style={rotulo}>Fecha</label><input id="ag-f" type="date" value={fecha} onChange={e => { setFecha(e.target.value); setError(''); }} style={campo} /></div>
        <div><label htmlFor="ag-h" style={rotulo}>Hora</label><input id="ag-h" type="time" step="900" value={hora} onChange={e => { setHora(e.target.value); setError(''); }} style={campo} /></div>
      </div>
      <button type="button" onClick={buscarLibre} disabled={ocupado} data-t="Busca la próxima hora disponible" style={{ ...btn, background: '#EFF6FC', borderColor: '#A9CBE4', color: '#14608F' }}><Search size={14} /> Primer espacio libre</button>

      <div>
        <label htmlFor="ag-d" style={rotulo}>Duración (minutos)</label>
        <div style={{ ...fila, alignItems: 'center' }}>
          {DURACIONES.map(m => <button type="button" key={m} aria-pressed={m === Number(dur)} onClick={() => setDur(m)} style={chip(m === Number(dur))}>{m}</button>)}
          <input id="ag-d" type="number" min="5" step="5" value={dur} onChange={e => setDur(e.target.value)} style={{ ...campo, width: 64, height: 28 }} />
        </div>
      </div>

      {cita && !editar && !inicial.google && (
        <div role="group" aria-label="Repetir">
          <div style={rotulo}>Repetir</div>
          <div style={fila}>
            {[[1, 7, 'Una sola vez'], [4, 7, '4 semanales'], [8, 30, '8 cada 30 días']].map(([v, c, n]) => <button type="button" key={n} aria-pressed={veces === v && (v === 1 || cada === c)} onClick={() => { setVeces(v); setCada(c); }} style={chip(veces === v && (v === 1 || cada === c))}>{n}</button>)}
          </div>
          {veces > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 12.5 }}>
              <input aria-label="Número de citas" type="number" min="2" max="24" value={veces} onChange={e => setVeces(Math.max(2, Math.min(24, +e.target.value || 2)))} style={{ ...campo, width: 56, height: 28 }} /> citas cada
              <input aria-label="Días entre citas" type="number" min="1" max="90" value={cada} onChange={e => setCada(Math.max(1, Math.min(90, +e.target.value || 1)))} style={{ ...campo, width: 56, height: 28 }} /> días
            </div>
          )}
        </div>
      )}

      <div>
        <label htmlFor="ag-n" style={rotulo}>{cita ? 'Notas (opcional)' : 'Motivo'}</label>
        <input id="ag-n" value={notas} onChange={e => setNotas(e.target.value)} placeholder={cita ? 'Preparación, zona, indicaciones' : 'Quirófano, almuerzo, reunión'} style={campo} />
      </div>

      <div style={{ position: 'sticky', bottom: -14, margin: '0 -14px -14px', padding: '10px 14px 14px', background: '#fff', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {error && <p role="alert" style={{ margin: 0, padding: '8px 10px', borderRadius: 8, background: '#FDF0EE', color: '#8E1B1B', fontSize: 12.5, lineHeight: 1.45 }}>{error}</p>}
        <button type="button" onClick={guardar} disabled={ocupado} style={{ ...btnPri, height: 36, opacity: ocupado ? .6 : 1 }}>{ocupado ? 'Un momento…' : editar ? 'Guardar cambio' : cita ? 'Agendar' : 'Bloquear'}</button>
      </div>
    </aside>
  );
}
