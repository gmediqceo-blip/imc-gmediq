import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { AREAS, corto, ROLES_AGENDA } from '../../lib/agenda';
import { btn, btnPri, campo, chip, rotulo, Ventana } from './piezas';

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const codigoDe = n => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const chico = { ...campo, height: 30, padding: '0 7px', fontSize: 12.5 };

// Conexión con el calendario "IMC cosmetología". La clave la usa el flujo de n8n que sincroniza.
function Google({ personal }) {
  const [e, setE] = useState(null);
  const [clave, setClave] = useState('');
  const [seguro, setSeguro] = useState(false);
  const [error, setError] = useState('');
  const traer = useCallback(async () => {
    const { data, error: x } = await supabase.rpc('agenda_google_estado');
    if (x) setError(x.message); else setE(data?.[0] || {});
  }, []);
  useEffect(() => { traer(); }, [traer]);
  const generar = async () => {
    if (e.conectado && !seguro) return setSeguro(true);
    const { data, error: x } = await supabase.rpc('agenda_google_clave');
    if (x) return setError(x.message);
    setClave(data); setSeguro(false); return traer();
  };
  const elegir = async id => { const { error: x } = await supabase.rpc('agenda_google_profesional', { p_prof: id }); if (x) setError(x.message); return traer(); };
  if (!e) return <p>{error || 'Cargando…'}</p>;
  const min = e.ultima ? Math.floor((Date.now() - new Date(e.ultima)) / 60000) : null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 620 }}>
      <p role="status" style={{ margin: 0, padding: '9px 12px', borderRadius: 8, background: min === null || min > 15 ? '#FFF6E0' : '#E9F7EF' }}>
        {min === null ? 'Todavía no se ha sincronizado con Google Calendar.' : min < 1 ? 'Sincronizado hace menos de un minuto.' : min <= 15 ? `Sincronizado hace ${min} min.` : `Sin sincronizar desde el ${new Date(e.ultima).toLocaleString('es-EC', { timeZone: 'America/Guayaquil', dateStyle: 'short', timeStyle: 'short' })}. Revisa el flujo en n8n.`}
      </p>
      <div role="group" aria-label="Profesional del calendario">
        <div style={rotulo}>¿De quién es la agenda del calendario?</div>
        <p style={{ margin: '0 0 6px', color: '#46596F' }}>Lo que se anote directo en Google aparece como ocupado en su columna.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{personal.map(u => <button type="button" key={u.id} aria-pressed={u.id === e.profesional_id} onClick={() => elegir(u.id)} style={chip(u.id === e.profesional_id)}>{corto(u)}</button>)}</div>
      </div>
      <div>
        <div style={rotulo}>Clave de conexión</div>
        {clave ? <>
          <input readOnly aria-label="Clave de conexión" value={clave} onFocus={x => x.target.select()} style={{ ...campo, fontFamily: 'monospace', fontSize: 12.5 }} />
          <p style={{ margin: '6px 0 0', color: '#46596F' }}>Cópiala ahora y pégala en n8n: no se vuelve a mostrar.</p>
        </> : <button type="button" onClick={generar} style={btn}>{seguro ? 'Sí, reemplazar la clave' : e.conectado ? 'Generar una clave nueva' : 'Generar clave'}</button>}
        {seguro && <p style={{ margin: '6px 0 0', color: '#8E1B1B' }}>La clave actual dejará de funcionar y la sincronización se detendrá hasta que pongas la nueva en n8n.</p>}
      </div>
      {error && <p role="alert" style={{ margin: 0, color: '#A01C1C' }}>{error}</p>}
    </div>
  );
}

// Solo para el administrador; la base rechaza los cambios de cualquier otro rol.
export default function AjustesAgenda({ cat, onCerrar, onCambio }) {
  const [tab, setTab] = useState('servicios');
  const [servicios, setServicios] = useState(() => cat.servicios.map(s => ({ ...s, precio: s.precio ?? '' })));
  const [equipos, setEquipos] = useState(cat.equipos);
  const [cfg, setCfg] = useState({ ...cat.config, hora_inicio: cat.config.hora_inicio.slice(0, 5), hora_fin: cat.config.hora_fin.slice(0, 5) });
  const [ven, setVen] = useState(cat.venTodo);
  const [msg, setMsg] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const personal = cat.usuarios.filter(u => u.activo && ROLES_AGENDA.includes(u.rol));
  const cambia = (set, i, x) => { setMsg(null); set(l => l.map((y, k) => k === i ? { ...y, ...x } : y)); };
  const exige = async p => { const { data, error } = await p; if (error) throw error; return data; };

  const guardar = async () => {
    setOcupado(true); setMsg(null);
    try {
      if (tab === 'servicios') {
        for (const s of servicios) {
          const n = s.nombre.trim(), d = Number(s.duracion_min);
          if (!n) throw new Error('Hay un servicio sin nombre.');
          if (!(d >= 5 && d <= 720)) throw new Error(`${n}: la duración debe estar entre 5 y 720 minutos.`);
          if (s.precio !== '' && !(Number(s.precio) >= 0)) throw new Error(`${n}: el precio no es válido.`);
        }
        const nuevos = [];
        for (const s of servicios) {
          const fila = { nombre: s.nombre.trim(), area: s.area, duracion_min: Number(s.duracion_min), precio: s.precio === '' ? null : Number(s.precio), equipo_id: s.equipo_id || null, activo: s.activo, orden: s.orden };
          const [g] = await exige(s.id ? supabase.from('agenda_servicios').update(fila).eq('id', s.id).select() : supabase.from('agenda_servicios').insert({ ...fila, codigo: codigoDe(s.nombre) }).select());
          const antes = cat.servicios.find(x => x.id === s.id)?.quien || [];
          const mas = s.quien.filter(u => !antes.includes(u)), menos = antes.filter(u => !s.quien.includes(u));
          if (mas.length) await exige(supabase.from('agenda_servicio_prof').insert(mas.map(u => ({ servicio_id: g.id, usuario_id: u }))));
          if (menos.length) await exige(supabase.from('agenda_servicio_prof').delete().eq('servicio_id', g.id).in('usuario_id', menos));
          nuevos.push({ ...g, precio: g.precio ?? '', quien: s.quien });
        }
        setServicios(nuevos);
      } else if (tab === 'equipos') {
        const nuevos = [];
        for (const e of equipos) {
          if (!e.nombre.trim() || !(Number(e.cantidad) >= 1)) throw new Error('Cada equipo necesita nombre y una cantidad de al menos 1.');
          const fila = { nombre: e.nombre.trim(), cantidad: Number(e.cantidad), activo: e.activo, orden: e.orden };
          const [g] = await exige(e.id ? supabase.from('agenda_equipos').update(fila).eq('id', e.id).select() : supabase.from('agenda_equipos').insert(fila).select());
          nuevos.push(g);
        }
        setEquipos(nuevos);
      } else {
        if (!(cfg.hora_inicio < cfg.hora_fin)) throw new Error('La hora de cierre debe ser después de la de apertura.');
        if (!cfg.dias.length) throw new Error('Elige al menos un día de atención.');
        await exige(supabase.from('agenda_config').update({ hora_inicio: cfg.hora_inicio, hora_fin: cfg.hora_fin, dias: cfg.dias }).eq('id', 1).select());
        const mas = ven.filter(u => !cat.venTodo.includes(u)), menos = cat.venTodo.filter(u => !ven.includes(u));
        if (mas.length) await exige(supabase.from('agenda_ven_todo').insert(mas.map(u => ({ usuario_id: u }))));
        if (menos.length) await exige(supabase.from('agenda_ven_todo').delete().in('usuario_id', menos));
      }
      setMsg({ t: 'Cambios guardados' });
    } catch (e) { setMsg({ t: e.code === '23505' ? 'Ya existe uno con ese nombre.' : e.message, mal: true }); }
    await onCambio();
    setOcupado(false);
  };

  const alterna = (l, x) => l.includes(x) ? l.filter(y => y !== x) : [...l, x];
  return (
    <Ventana titulo="Ajustes de la agenda" sub="Solo el administrador puede cambiarlos" onCerrar={onCerrar} ancho={1080}>
      <div role="tablist" style={{ display: 'flex', gap: 5, padding: '6px 16px 10px', borderBottom: '1px solid var(--line)' }}>
        {[['servicios', 'Servicios'], ['equipos', 'Equipos'], ['horario', 'Horario y permisos'], ['google', 'Google Calendar']].map(([k, n]) => <button type="button" role="tab" key={k} aria-selected={k === tab} onClick={() => { setTab(k); setMsg(null); }} style={chip(k === tab)}>{n}</button>)}
      </div>
      <div style={{ padding: 16, fontSize: 13 }}>
        {tab === 'servicios' && <>
          <div style={{ overflowX: 'auto' }}>
            <table className="ag-tabla" style={{ minWidth: 980 }}>
              <thead><tr><th>Servicio</th><th>Área</th><th>Minutos</th><th>Precio</th><th>Equipo</th><th>Quién lo hace</th><th>Activo</th></tr></thead>
              <tbody>{servicios.map((s, i) => (
                <tr key={s.id || `n${i}`}>
                  <td style={{ width: 180 }}><input aria-label="Nombre del servicio" value={s.nombre} onChange={e => cambia(setServicios, i, { nombre: e.target.value })} style={chico} /></td>
                  <td><select aria-label="Área" value={s.area} onChange={e => cambia(setServicios, i, { area: e.target.value })} style={{ ...chico, width: 108 }}>{Object.entries(AREAS).map(([k, a]) => <option key={k} value={k}>{a.n}</option>)}</select></td>
                  <td><input aria-label={`Minutos de ${s.nombre}`} type="number" min="5" step="5" value={s.duracion_min} onChange={e => cambia(setServicios, i, { duracion_min: e.target.value })} style={{ ...chico, width: 62 }} /></td>
                  <td><input aria-label={`Precio de ${s.nombre}`} type="number" min="0" step="0.01" value={s.precio} placeholder="—" onChange={e => cambia(setServicios, i, { precio: e.target.value })} style={{ ...chico, width: 70 }} /></td>
                  <td><select aria-label={`Equipo de ${s.nombre}`} value={s.equipo_id || ''} onChange={e => cambia(setServicios, i, { equipo_id: e.target.value })} style={{ ...chico, width: 108 }}><option value="">No usa</option>{equipos.filter(e => e.id).map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></td>
                  <td style={{ width: 470 }}><div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>{personal.map(u => <button type="button" key={u.id} aria-pressed={s.quien.includes(u.id)} onClick={() => cambia(setServicios, i, { quien: alterna(s.quien, u.id) })} style={{ ...chip(s.quien.includes(u.id)), minHeight: 24, padding: '0 8px', fontSize: 11.5 }}>{corto(u).replace('Dr. ', '')}</button>)}</div></td>
                  <td style={{ textAlign: 'center' }}><input aria-label={`${s.nombre} activo`} type="checkbox" checked={s.activo} onChange={e => cambia(setServicios, i, { activo: e.target.checked })} style={{ width: 17, height: 17, marginTop: 6 }} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <button type="button" style={{ ...btn, marginTop: 10 }} onClick={() => setServicios(l => [...l, { nombre: '', area: 'estetica', duracion_min: 60, precio: '', equipo_id: '', quien: [], activo: true, orden: l.length + 1 }])}><Plus size={14} />Agregar servicio</button>
        </>}
        {tab === 'equipos' && <>
          <p style={{ margin: '0 0 8px', color: '#46596F' }}>La agenda no deja usar un equipo en más citas a la vez que la cantidad que tengas.</p>
          <table className="ag-tabla" style={{ maxWidth: 460 }}>
            <thead><tr><th>Equipo o cabina</th><th>Cantidad</th><th>Activo</th></tr></thead>
            <tbody>{equipos.map((e, i) => (
              <tr key={e.id || `n${i}`}>
                <td><input aria-label="Nombre del equipo" value={e.nombre} onChange={x => cambia(setEquipos, i, { nombre: x.target.value })} style={chico} /></td>
                <td><input aria-label={`Cantidad de ${e.nombre}`} type="number" min="1" value={e.cantidad} onChange={x => cambia(setEquipos, i, { cantidad: x.target.value })} style={{ ...chico, width: 70 }} /></td>
                <td><input aria-label={`${e.nombre} activo`} type="checkbox" checked={e.activo} onChange={x => cambia(setEquipos, i, { activo: x.target.checked })} style={{ width: 17, height: 17, marginTop: 6 }} /></td>
              </tr>
            ))}</tbody>
          </table>
          <button type="button" style={{ ...btn, marginTop: 10 }} onClick={() => setEquipos(l => [...l, { nombre: '', cantidad: 1, activo: true, orden: l.length + 1 }])}><Plus size={14} />Agregar equipo</button>
        </>}
        {tab === 'horario' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <label style={rotulo}>Abre<input type="time" step="1800" value={cfg.hora_inicio} onChange={e => setCfg({ ...cfg, hora_inicio: e.target.value })} style={{ ...chico, marginTop: 4, width: 120, display: 'block' }} /></label>
              <label style={rotulo}>Cierra<input type="time" step="1800" value={cfg.hora_fin} onChange={e => setCfg({ ...cfg, hora_fin: e.target.value })} style={{ ...chico, marginTop: 4, width: 120, display: 'block' }} /></label>
              <div role="group" aria-label="Días de atención"><div style={rotulo}>Días de atención</div><div style={{ display: 'flex', gap: 4 }}>{DIAS.map((n, i) => <button type="button" key={n} aria-pressed={cfg.dias.includes(i + 1)} onClick={() => setCfg({ ...cfg, dias: alterna(cfg.dias, i + 1).sort() })} style={chip(cfg.dias.includes(i + 1))}>{n}</button>)}</div></div>
            </div>
            <div role="group" aria-label="Quién ve toda la agenda">
              <div style={rotulo}>Quién ve y agenda para todo el equipo</div>
              <p style={{ margin: '0 0 6px', color: '#46596F' }}>Administración y recepción siempre ven a todos. El resto ve solo su propia agenda, salvo que lo marques aquí.</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{personal.filter(u => u.rol !== 'admin').map(u => <button type="button" key={u.id} aria-pressed={ven.includes(u.id)} onClick={() => setVen(alterna(ven, u.id))} style={chip(ven.includes(u.id))}>{corto(u)}</button>)}</div>
            </div>
          </div>
        )}
        {tab === 'google' && <Google personal={personal} />}
        {tab !== 'google' && <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 }}>
          <button type="button" onClick={guardar} disabled={ocupado} style={{ ...btnPri, opacity: ocupado ? .6 : 1 }}>{ocupado ? 'Guardando…' : 'Guardar cambios'}</button>
          {msg && <span role="status" style={{ color: msg.mal ? '#A01C1C' : '#17663F' }}>{msg.t}</span>}
        </div>}
      </div>
    </Ventana>
  );
}
