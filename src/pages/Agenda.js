import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Lock, Plus, Settings2, User, Users, Zap } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { aHora, aMin, cargarAlertas, cargarCatalogo, cargarCitas, corto, ESTADOS, estadoDe, finDe, iniciales, ROLES_AGENDA, sinPaciente, tabDe } from '../lib/agenda';
import { aFecha, diaSemana, formato, hoyEC, lunesDe, sumarDias } from '../lib/fecha';
import { btn, btnPri, chip, FUENTE, ico, Leyendas } from '../components/agenda/piezas';
import TarjetaCita from '../components/agenda/TarjetaCita';
import FichaCita from '../components/agenda/FichaCita';
import FormCita from '../components/agenda/FormCita';
import AjustesAgenda from '../components/agenda/AjustesAgenda';
import '../styles/agenda.css';

// ═══════════════════════════════════════════════════════════════════════
// Agenda — calendario por profesional, por equipo y por semana.
//
// Cada profesional ve solo su agenda; administración y quien tenga el permiso
// "ve toda la agenda" ven la de todos. Eso y los choques de horario los hace
// cumplir la base (migración agenda_fase1): aquí solo se dibuja.
// ═══════════════════════════════════════════════════════════════════════

const ALTO = 40;            // px por hora
const CAB = 46;             // alto de la cabecera de columnas
const px = min => min * ALTO / 60;

// Dónde se quedó la persona, para volver al mismo punto desde un expediente.
let memoria = null;

// Reparte en carriles las citas que coinciden (p. ej. dos equipos iguales).
function carriles(citas) {
  const r = []; let grupo = [], fin = -1;
  const cerrar = () => { const n = Math.max(0, ...grupo.map(g => g.carril)) + 1; grupo.forEach(g => { g.de = n; }); grupo = []; };
  [...citas].sort((a, b) => aMin(a.hora) - aMin(b.hora)).forEach(c => {
    const a = aMin(c.hora), b = a + (c.duracion || 60);
    if (a >= fin) cerrar();
    const usados = grupo.filter(g => g.b > a).map(g => g.carril);
    let k = 0; while (usados.includes(k)) k++;
    const g = { c, a, b, carril: k }; grupo.push(g); r.push(g); fin = Math.max(fin, b);
  });
  cerrar();
  return r;
}

export default function Agenda({ usuario, onAbrirPaciente }) {
  const [cat, setCat] = useState(null);
  const [fallo, setFallo] = useState('');
  const [citas, setCitas] = useState([]);
  const [alertas, setAlertas] = useState({});
  const [cargando, setCargando] = useState(true);
  const [fecha, setFecha] = useState(memoria?.fecha || hoyEC());
  const [vista, setVista] = useState(memoria?.vista || null);       // prof | equipo | semana
  const [alcance, setAlcance] = useState(memoria?.alcance || null);  // todos | mio
  const [prof, setProf] = useState(memoria?.prof || usuario.id);
  const [ocultos, setOcultos] = useState(['cancelada']);
  const [sel, setSel] = useState(null);
  const [ficha, setFicha] = useState(null);
  const [form, setForm] = useState(null);
  const [ajustes, setAjustes] = useState(false);
  const [toast, setToast] = useState(null);
  const turno = useRef(0);
  const hoy = hoyEC();

  const avisar = (msg, mal) => setToast({ msg, mal });
  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => setToast(null), toast.mal ? 6000 : 3000);
    return () => clearTimeout(id);
  }, [toast]);

  const verTodo = !!cat && (['admin', 'secretaria'].includes(usuario.rol) || cat.venTodo.includes(usuario.id));
  const todos = verTodo && alcance === 'todos';
  const semana = vista === 'semana';

  const traerCatalogo = useCallback(async () => {
    try {
      const c = await cargarCatalogo();
      setCat(c); setFallo('');
      // Administración y recepción entran viendo a todos; el resto, su propia agenda.
      setAlcance(a => a || (['admin', 'secretaria'].includes(usuario.rol) ? 'todos' : 'mio'));
      // En el celular la semana no cabe: se entra por el día.
      setVista(v => v || (['admin', 'secretaria'].includes(usuario.rol) || window.innerWidth < 768 ? 'prof' : 'semana'));
    } catch (e) { setFallo('No se pudo cargar la agenda: ' + e.message); }
  }, [usuario.rol]);
  useEffect(() => { traerCatalogo(); }, [traerCatalogo]);

  const lunes = lunesDe(fecha);
  const desde = semana ? lunes : fecha, hasta = semana ? sumarDias(lunes, 6) : fecha;
  const traer = useCallback(async (silencio) => {
    const n = ++turno.current;
    if (!silencio) setCargando(true);
    try {
      const d = await cargarCitas(desde, hasta);
      if (n !== turno.current) return;
      setCitas(d); setFallo('');
      const a = await cargarAlertas([...new Set(d.map(c => c.paciente_id).filter(Boolean))]);
      if (n === turno.current) setAlertas(a);
    } catch (e) {
      if (n === turno.current && !silencio) setFallo('No se pudieron cargar las citas: ' + e.message);
    } finally { if (n === turno.current) setCargando(false); }
  }, [desde, hasta]);
  useEffect(() => { if (cat) traer(); }, [cat, traer]);

  // Otra persona puede estar agendando: se actualiza sola cada minuto y al volver a la ventana.
  useEffect(() => {
    if (!cat) return undefined;
    const f = () => document.visibilityState === 'visible' && traer(true);
    const id = setInterval(f, 60000);
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', f); };
  }, [cat, traer]);

  useEffect(() => { if (vista) memoria = { fecha, vista, alcance, prof }; }, [fecha, vista, alcance, prof]);

  const ver = semana && todos ? prof : usuario.id;
  const propias = useMemo(() => todos && !semana ? citas : citas.filter(c => c.profesional_id === ver), [citas, todos, semana, ver]);
  const visibles = propias.filter(c => c.id === sel || sinPaciente(c) || !ocultos.includes(c.estado));

  // ── Columnas ────────────────────────────────────────────────────────
  const cols = useMemo(() => {
    if (!cat || !vista) return [];
    if (semana) {
      return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i))
        .filter(f => cat.config.dias.includes(diaSemana(f)) || propias.some(c => c.fecha === f))
        .map(f => ({ k: f, t: formato(f, { weekday: 'short', day: 'numeric' }), s: f === hoy ? 'Hoy' : formato(f, { month: 'long' }), i: String(aFecha(f).getDate()), hoy: f === hoy, es: c => c.fecha === f, base: { fecha: f, prof: ver } }));
    }
    if (vista === 'equipo') {
      const eq = s => cat.servicios.find(x => x.codigo === s)?.equipo_id;
      return cat.equipos.filter(e => e.activo).map(e => {
        const s = cat.servicios.find(x => x.equipo_id === e.id && x.activo);
        return { k: e.id, t: e.nombre, s: e.cantidad > 1 ? `${e.cantidad} equipos` : 'Equipo', i: iniciales(e.nombre), es: c => !sinPaciente(c) && eq(c.servicio) === e.id, base: { servicio: s?.codigo, prof: s?.quien[0] || usuario.id } };
      });
    }
    const us = !todos ? cat.usuarios.filter(u => u.id === usuario.id)
      : cat.usuarios.filter(u => (u.activo && ROLES_AGENDA.includes(u.rol)) || citas.some(c => c.profesional_id === u.id));
    const r = us.map(u => ({ k: u.id, t: corto(u), s: u.especialidad?.trim() || '', i: iniciales(corto(u)), es: c => c.profesional_id === u.id, base: { prof: u.id } }));
    if (citas.some(c => !c.profesional_id)) r.push({ k: 'sin', t: 'Sin asignar', s: '', i: '?', es: c => !c.profesional_id, base: {} });
    return r;
  }, [cat, vista, semana, lunes, hoy, propias, citas, todos, ver, usuario.id]);

  if (fallo && !cat) {
    return <div style={{ padding: 40, textAlign: 'center', fontFamily: FUENTE }}><p role="alert" style={{ marginTop: 0 }}>{fallo}</p><button type="button" onClick={traerCatalogo} style={btnPri}>Reintentar</button></div>;
  }
  if (!cat || !vista) return <p style={{ padding: 40, textAlign: 'center', color: 'var(--ink-3)', fontFamily: FUENTE }}>Cargando agenda…</p>;

  // Si hay una cita fuera del horario de atención, el calendario se estira para mostrarla.
  const ini = Math.floor(Math.min(aMin(cat.config.hora_inicio), ...propias.map(c => aMin(c.hora))) / 60) * 60;
  const fin = Math.ceil(Math.max(aMin(cat.config.hora_fin), ...propias.map(c => aMin(c.hora) + (c.duracion || 60))) / 60) * 60;
  const altoGrilla = px(fin - ini);

  const cita = citas.find(c => c.id === sel);
  const enCol = cols.findIndex(c => cita && c.es(cita));
  const limpiar = () => { setSel(null); setFicha(null); setForm(null); };
  const abrirForm = x => { setSel(null); setFicha(null); setForm({ llave: Date.now(), tipo: 'cita', fecha, hora: aHora(aMin(cat.config.hora_inicio)), prof: semana ? ver : usuario.id, ...x }); };
  const mover = c => abrirForm({ tipo: c.tipo, id: c.id, paciente: c.paciente, servicio: c.servicio, prof: c.profesional_id, fecha: c.fecha, hora: c.hora.slice(0, 5), dur: c.duracion, notas: c.notas });
  const pasar = c => abrirForm({ google: c.evento_id, textoGoogle: c.titulo, prof: c.profesional_id, fecha: c.fecha, hora: c.hora.slice(0, 5), dur: c.duracion });
  const proxima = c => abrirForm({ paciente: c.paciente, servicio: c.servicio, prof: c.profesional_id, fecha: sumarDias(c.fecha, c.servicio === 'depilacion_laser' ? 30 : 7), hora: c.hora.slice(0, 5), dur: c.duracion });

  const cambiarEstado = async (c, estado) => {
    const antes = c.estado;
    setCitas(l => l.map(x => x.id === c.id ? { ...x, estado } : x));
    const { data, error } = await supabase.from('citas').update({ estado }).eq('id', c.id).select('id');
    if (error || !data?.length) {
      setCitas(l => l.map(x => x.id === c.id ? { ...x, estado: antes } : x));
      avisar(error ? error.message : 'No tienes permiso para cambiar esta cita.', true);
    } else avisar(`${ESTADOS[estado].n}: ${c.paciente ? c.paciente.nombre : 'cita'}`);
  };
  const quitar = async c => {
    const { data, error } = await supabase.from('citas').delete().eq('id', c.id).select('id');
    if (error || !data?.length) return avisar(error ? error.message : 'No tienes permiso para borrarla.', true);
    limpiar(); avisar(c.tipo === 'bloqueo' ? 'Bloqueo quitado' : 'Cita borrada'); return traer(true);
  };
  const paso = n => {
    limpiar();
    let f = sumarDias(fecha, semana ? n * 7 : n);
    for (let k = 0; !semana && k < 6 && !cat.config.dias.includes(diaSemana(f)); k++) f = sumarDias(f, n);
    setFecha(f);
  };

  const dom = sumarDias(lunes, 6);
  const titulo = semana ? `${aFecha(lunes).getMonth() === aFecha(dom).getMonth() ? aFecha(lunes).getDate() : formato(lunes, { day: 'numeric', month: 'short' })} al ${formato(dom, { day: 'numeric', month: 'long' })}` : formato(fecha, { weekday: 'long', day: 'numeric', month: 'long' });
  const vistas = todos ? [['prof', 'Profesionales', Users, 'El día de todo el equipo'], ['equipo', 'Equipos', Zap, 'Ocupación de cada aparato'], ['semana', 'Semana', Calendar, 'La semana de un profesional']]
    : [['prof', 'Mi día', User, 'Tus citas del día'], ['semana', 'Mi semana', Calendar, 'Tus citas de la semana']];
  const alerta = cita && cita.paciente_id ? alertas[cita.paciente_id] : null;

  // La tarjeta sale al costado de la cita; en las dos últimas columnas, al lado izquierdo.
  const posTarjeta = () => {
    const n = cols.length, der = enCol < n - 2;
    const altoT = cita.tipo === 'google' ? 150 : cita.tipo === 'bloqueo' ? 100 : 150 + (cita.notas ? 34 : 0) + (alerta?.length ? 68 : 0);
    const top = Math.max(CAB, Math.min(CAB + px(aMin(cita.hora) - ini) + 1, CAB + altoGrilla - altoT - 8));
    return der ? { top, left: `calc(48px + (100% - 48px) * ${enCol + 1} / ${n} + 3px)` } : n === 1 ? { top, right: 8 } : { top, right: `calc((100% - 48px) * ${n - enCol} / ${n} + 3px)` };
  };

  return (
    <Leyendas style={{ fontFamily: FUENTE, color: 'var(--ink)', fontSize: 13, minHeight: '100vh', background: 'var(--canvas)' }}>
      <div className="ag">
        <header style={{ background: '#fff', borderBottom: '1px solid var(--line)', padding: '7px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 10px' }}>
          <button type="button" onClick={() => { limpiar(); setFecha(hoyEC()); }} data-t="Volver a hoy" style={btn}>Hoy</button>
          <div style={{ display: 'flex' }}>
            <button type="button" onClick={() => paso(-1)} aria-label="Anterior" data-t="Anterior" style={ico}><ChevronLeft size={17} /></button>
            <button type="button" onClick={() => paso(1)} aria-label="Siguiente" data-t="Siguiente" style={ico}><ChevronRight size={17} /></button>
          </div>
          <h1 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{titulo}</h1>
          <input type="date" aria-label="Ir a una fecha" data-t="Ir a otra fecha" value={fecha} onChange={e => { if (e.target.value) { limpiar(); setFecha(e.target.value); } }} style={{ height: 32, width: 134, padding: '0 8px', border: '1px solid #D5E0EC', borderRadius: 8, fontSize: 12.5, color: 'var(--ink)', background: '#fff' }} />
          <div role="group" aria-label="Vista" style={{ display: 'flex', gap: 2, padding: 3, background: '#E6EDF6', borderRadius: 9, marginLeft: 'auto' }}>
            {vistas.map(([k, n, I, d]) => <button type="button" key={k} aria-pressed={k === vista} data-t={d} onClick={() => { limpiar(); setVista(k); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 26, padding: '0 10px', border: 'none', borderRadius: 7, background: k === vista ? '#fff' : 'transparent', color: 'var(--ink)', fontSize: 12.5, fontWeight: k === vista ? 600 : 400, cursor: 'pointer' }}><I size={14} />{n}</button>)}
          </div>
          <button type="button" onClick={() => abrirForm({ tipo: 'bloqueo' })} data-t="Reservar un horario sin paciente" style={btn}><Lock size={14} />Bloquear</button>
          <button type="button" onClick={() => abrirForm({})} data-t="Agendar una cita" style={btnPri}><Plus size={15} />Nueva cita</button>
          {usuario.rol === 'admin' && <button type="button" onClick={() => setAjustes(true)} aria-label="Ajustes de la agenda" data-t="Servicios, equipos, horario y permisos" style={ico}><Settings2 size={17} /></button>}
        </header>

        <div style={{ padding: '7px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
          {Object.entries(ESTADOS).map(([k, e]) => {
            const off = ocultos.includes(k);
            return (
              <button type="button" key={k} aria-pressed={!off} data-t={`${e.n}: ${e.d}. Toca para ${off ? 'mostrar' : 'ocultar'}`} onClick={() => setOcultos(o => off ? o.filter(x => x !== k) : [...o, k])}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, height: 24, padding: '0 8px 0 3px', border: '1px solid #E0E8F1', borderRadius: 14, background: '#fff', color: 'var(--ink)', fontSize: 12.5, opacity: off ? .5 : 1, cursor: 'pointer' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 18, height: 18, borderRadius: 9, background: e.c, color: e.ct }}><e.I size={12} strokeWidth={2.2} /></span>
                {e.n} <strong style={{ fontWeight: 600 }}>{propias.filter(c => !sinPaciente(c) && c.estado === k).length}</strong>
              </button>
            );
          })}
          {cargando && <span style={{ fontSize: 12, color: '#5A6C81' }}>Actualizando…</span>}
          {verTodo && (
            <div role="group" aria-label="Qué agenda ver" style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
              {[['mio', 'Mi agenda'], ['todos', 'Todo el equipo']].map(([k, n]) => <button type="button" key={k} aria-pressed={alcance === k} onClick={() => { limpiar(); setAlcance(k); if (k === 'mio' && vista === 'equipo') setVista('prof'); if (k === 'todos' && !semana) setVista('prof'); }} style={{ ...chip(alcance === k), minHeight: 24 }}>{n}</button>)}
            </div>
          )}
          {semana && todos && (
            <div role="group" aria-label="Profesional" style={{ flex: '1 0 100%', display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {cat.usuarios.filter(u => (u.activo && ROLES_AGENDA.includes(u.rol)) || u.id === prof).map(u => <button type="button" key={u.id} aria-pressed={u.id === prof} onClick={() => { limpiar(); setProf(u.id); }} style={chip(u.id === prof)}>{corto(u)}</button>)}
            </div>
          )}
        </div>

        {fallo && <p role="alert" style={{ margin: '0 16px 10px', padding: '8px 12px', borderRadius: 8, background: '#FDF0EE', color: '#8E1B1B' }}>{fallo} <button type="button" onClick={() => traer()} style={{ ...btn, height: 26, marginLeft: 8 }}>Reintentar</button></p>}

        <div style={{ position: 'relative', padding: '0 16px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
          <section aria-label="Calendario" style={{ flex: '999 1 480px', minWidth: 0, overflowX: 'auto', background: '#fff', border: '1px solid #E0E8F1', borderRadius: 12 }}>
            <div style={{ position: 'relative', display: 'flex', minWidth: Math.max(300, cols.length * 122 + 48) }}>
              <div style={{ flex: '0 0 48px', borderRight: '1px solid var(--line)' }}>
                <div style={{ height: CAB, borderBottom: '1px solid var(--line)' }} />
                {Array.from({ length: (fin - ini) / 60 }, (_, i) => <div key={i} style={{ height: ALTO, padding: '1px 6px 0 0', textAlign: 'right', fontSize: 11.5, color: '#5A6C81' }}>{aHora(ini + i * 60)}</div>)}
              </div>
              {cols.map(col => (
                <div key={col.k} style={{ flex: '1 1 0', minWidth: 112, borderRight: '1px solid var(--line)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: CAB, padding: '0 8px', borderBottom: '1px solid var(--line)', background: col.hoy ? '#EFF6FC' : '#fff' }}>
                    <span aria-hidden="true" className="ag-ini">{col.i}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="ag-una" style={{ fontSize: 12.5, fontWeight: 600, lineHeight: '16px' }}>{col.t}</div>
                      <div className="ag-una" style={{ fontSize: 11.5, lineHeight: '15px', color: '#5A6C81' }}>{col.s}</div>
                    </div>
                  </div>
                  <div style={{ position: 'relative', height: altoGrilla }}>
                    {Array.from({ length: (fin - ini) / 30 }, (_, i) => {
                      const h = aHora(ini + i * 30);
                      return <button type="button" key={h} className="ag-slot" tabIndex={-1} aria-label={`Agendar ${col.t} a las ${h}`} onClick={() => abrirForm({ ...col.base, hora: h })} style={{ borderBottom: `1px ${i % 2 ? 'solid' : 'dotted'} var(--line)` }} />;
                    })}
                    {carriles(visibles.filter(col.es)).map(({ c, a, carril, de }) => {
                      const e = estadoDe(c), dur = c.duracion || 60, alto = dur >= 45, bloqueo = sinPaciente(c);
                      const srv = cat.servicios.find(x => x.codigo === c.servicio)?.nombre || c.servicio;
                      const nom = bloqueo ? c.notas || 'Bloqueado' : c.paciente ? `${c.paciente.nombre} ${c.paciente.apellido || ''}`.trim() : 'Sin paciente';
                      const sub = bloqueo ? `${c.hora.slice(0, 5)} a ${finDe(c)}` : vista === 'equipo' ? corto(cat.usuarios.find(u => u.id === c.profesional_id)) : srv;
                      const tacha = c.estado === 'no_asistio' || c.estado === 'cancelada';
                      return (
                        <button type="button" key={c.id} className="ag-cita" aria-label={`${nom}, ${c.tipo === 'google' ? 'anotado en Google' : bloqueo ? 'bloqueo' : `${srv}, ${e.n}`}, ${c.hora.slice(0, 5)}`} onClick={() => { setForm(null); setFicha(null); setSel(c.id === sel ? null : c.id); }}
                          style={{ left: `calc(${100 * carril / de}% + 2px)`, width: `calc(${100 / de}% - 4px)`, top: px(a - ini) + 1, height: Math.max(14, px(dur) - 2), padding: alto ? (dur < 60 ? '0 5px' : '3px 5px') : '0 5px', outline: c.id === sel ? '2px solid var(--ink)' : undefined, background: e.bg, color: e.fg }}>
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <span className="ag-una" style={{ fontSize: 11.5, lineHeight: '16px', fontWeight: 600, textDecoration: tacha ? 'line-through' : 'none' }}>{alto || bloqueo ? nom : `${nom.split(' ')[0]} · ${vista === 'equipo' ? sub : srv}`}</span>
                            {alto && <span className="ag-una" style={{ fontSize: 11, lineHeight: '14px' }}>{sub}</span>}
                          </span>
                          <span data-t={`${e.n}: ${e.d}`} style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginTop: 1, width: 14, height: 14, borderRadius: 7, background: e.c, color: e.ct }}><e.I size={9} strokeWidth={2.4} /></span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {cita && enCol >= 0 && !ficha && !form && (
                <TarjetaCita cita={cita} cat={cat} alertas={alerta} pos={posTarjeta()} onEstado={cambiarEstado} onFicha={setFicha} onMover={() => mover(cita)} onPasar={() => pasar(cita)} onQuitar={() => quitar(cita)} onBorrar={usuario.rol === 'admin' ? () => quitar(cita) : null} onCerrar={limpiar}
                  onSesion={s => onAbrirPaciente(cita.paciente, tabDe(s), 'agenda')} />
              )}
            </div>
          </section>
          {form && <FormCita key={form.llave} inicial={form} cat={cat} usuario={usuario} todos={verTodo} onCerrar={limpiar} onFecha={setFecha} onListo={(f, msg) => { limpiar(); setFecha(f); avisar(msg); traer(true); }} />}
        </div>

        {cita && ficha && (
          <FichaCita cita={cita} tabInicial={ficha} cat={cat} usuario={usuario} alertas={alerta} onEstado={cambiarEstado} onMover={() => mover(cita)} onProxima={() => proxima(cita)} onCerrar={() => setFicha(null)}
            onSesion={s => cita.paciente && onAbrirPaciente(cita.paciente, tabDe(s), 'agenda')} onExpediente={() => onAbrirPaciente(cita.paciente, 'resumen', 'agenda')}
            onCambio={(msg, cerrar) => { avisar(msg); if (cerrar) limpiar(); traer(true); }} />
        )}
        {ajustes && <AjustesAgenda cat={cat} onCerrar={() => setAjustes(false)} onCambio={traerCatalogo} />}
        {toast && <div role="status" style={{ position: 'fixed', zIndex: 2500, left: '50%', bottom: 20, transform: 'translateX(-50%)', maxWidth: '90%', padding: '10px 16px', borderRadius: 10, background: toast.mal ? '#8E1B1B' : 'var(--ink)', color: '#fff' }}>{toast.msg}</div>}
      </div>
    </Leyendas>
  );
}
