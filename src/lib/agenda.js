import { supabase } from './supabase';
import { hoyEC } from './fecha';
import { Clock, Check, UserRound, CheckCheck, X, Ban, Lock, CalendarDays, Sparkles, Stethoscope, Salad, Activity } from 'lucide-react';

// =====================================================================
//  Agenda: estados, catálogo y acceso a datos.
//  Quién ve qué y los choques de horario los decide la base, no esta capa.
// =====================================================================

// fondo / texto del bloque, y color fuerte / icono sobre ese color
export const ESTADOS = {
  pendiente: { n: 'Agendada', d: 'falta que el paciente confirme', bg: '#CFE6FA', fg: '#0C3A5E', c: '#2476B8', ct: '#fff', I: Clock },
  confirmada: { n: 'Confirmada', d: 'el paciente confirmó que viene', bg: '#FCE6AE', fg: '#4F3600', c: '#F0B429', ct: '#3F2B00', I: Check },
  preatendido: { n: 'Ya llegó', d: 'el paciente ya está en la clínica', bg: '#E3D8F8', fg: '#3A2270', c: '#7448BD', ct: '#fff', I: UserRound },
  atendida: { n: 'Atendida', d: 'la atención terminó', bg: '#C9EBD4', fg: '#0F4527', c: '#25804A', ct: '#fff', I: CheckCheck },
  no_asistio: { n: 'No asistió', d: 'el paciente no vino', bg: '#FAD2CD', fg: '#6B1710', c: '#C43A2C', ct: '#fff', I: X },
  cancelada: { n: 'Cancelada', d: 'la cita se canceló', bg: '#E3E6EA', fg: '#3D4854', c: '#66727F', ct: '#fff', I: Ban },
};
export const BLOQUEO = { n: 'Bloqueado', d: 'horario no disponible', bg: '#E9EDF2', fg: '#46596F', c: '#66727F', ct: '#fff', I: Lock };
// Anotado directamente en Google Calendar, por una persona o por el robot de WhatsApp.
export const GOOGLE = { n: 'En Google', d: 'anotado en Google Calendar, aún no es una cita de la app', bg: '#EEF1F4', fg: '#2F3E4E', c: '#fff', ct: '#1A66C2', I: CalendarDays };
export const sinPaciente = c => c.tipo === 'bloqueo' || c.tipo === 'google';
export const estadoDe = c => c.tipo === 'google' ? GOOGLE : c.tipo === 'bloqueo' ? BLOQUEO : ESTADOS[c.estado] || ESTADOS.pendiente;
export const ABIERTOS = ['pendiente', 'preatendido', 'confirmada'];

export const AREAS = {
  estetica: { n: 'Estética', I: Sparkles, tab: 'cosmetologia' },
  medica: { n: 'Médica', I: Stethoscope, tab: 'medico' },
  nutricion: { n: 'Nutrición', I: Salad, tab: 'nutricion' },
  fisioterapia: { n: 'Fisioterapia', I: Activity, tab: 'fisioterapia' },
};
// La depilación tiene su propio módulo; el resto de estética se registra en Cosmetología.
export const tabDe = s => !s ? 'resumen' : s.codigo === 'depilacion_laser' ? 'estetica' : AREAS[s.area].tab;

export const ROLES_AGENDA = ['cosmetologa', 'fisioterapeuta', 'nutricionista', 'medico', 'admin'];
export const aMin = h => { const [a, b] = String(h || '0:0').split(':'); return +a * 60 + +b; };
export const aHora = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export const finDe = c => aHora(aMin(c.hora) + (c.duracion || 60));
export const corto = u => {
  if (!u) return 'Sin asignar';
  const t = `${u.nombre.trim().split(/\s+/)[0]} ${(u.apellido || '').trim().split(/\s+/)[0]}`.trim();
  return ['medico', 'admin'].includes(u.rol) ? 'Dr. ' + t : t;
};
export const iniciales = t => t.replace('Dr. ', '').split(' ').filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase();
export const precio = n => n === null || n === undefined ? '' : '$' + Number(n).toLocaleString('es-EC', { maximumFractionDigits: 2 });

// 0984058395 → 593984058395. Devuelve null si el número no sirve para WhatsApp.
export const telWhatsapp = t => {
  const d = String(t || '').replace(/\D/g, '');
  if (/^09\d{8}$/.test(d)) return '593' + d.slice(1);
  if (/^9\d{8}$/.test(d)) return '593' + d;
  if (/^5930?9\d{8}$/.test(d)) return '593' + d.slice(-9);
  if (d.length >= 11 && d[0] !== '0') return d;
  return null;
};

export async function cargarCatalogo() {
  const [s, e, sp, cfg, vt, u] = await Promise.all([
    supabase.from('agenda_servicios').select('*').order('orden'),
    supabase.from('agenda_equipos').select('*').order('orden'),
    supabase.from('agenda_servicio_prof').select('*'),
    supabase.from('agenda_config').select('*').eq('id', 1).maybeSingle(),
    supabase.from('agenda_ven_todo').select('usuario_id'),
    supabase.from('usuarios').select('id, nombre, apellido, rol, especialidad, activo').order('nombre'),
  ]);
  const error = [s, e, sp, cfg, vt, u].find(r => r.error)?.error;
  if (error) throw error;
  const quien = {};
  sp.data.forEach(r => { (quien[r.servicio_id] = quien[r.servicio_id] || []).push(r.usuario_id); });
  const orden = r => { const i = ROLES_AGENDA.indexOf(r); return i < 0 ? 9 : i; };
  return {
    servicios: s.data.map(x => ({ ...x, quien: quien[x.id] || [] })),
    equipos: e.data,
    config: cfg.data || { hora_inicio: '07:00', hora_fin: '19:00', dias: [1, 2, 3, 4, 5, 6] },
    venTodo: vt.data.map(r => r.usuario_id),
    usuarios: [...u.data].sort((a, b) => orden(a.rol) - orden(b.rol)),
  };
}

const CAMPOS = '*, paciente:paciente_id(id, nombre, apellido, cedula, historia_clinica, grupo, telefono, email)';

export async function cargarCitas(desde, hasta) {
  const [c, g] = await Promise.all([
    supabase.from('citas').select(CAMPOS).gte('fecha', desde).lte('fecha', hasta).order('fecha').order('hora'),
    supabase.from('agenda_google').select('*').gte('fecha', desde).lte('fecha', hasta),
  ]);
  if (c.error) throw c.error;
  if (g.error) throw g.error;
  return [...c.data, ...g.data.map(e => ({ ...e, id: 'g:' + e.evento_id, tipo: 'google', notas: e.titulo }))];
}

export async function cargarHistorial(pacienteId) {
  const { data, error } = await supabase.from('citas').select('id, fecha, hora, servicio, estado, profesional_id').eq('paciente_id', pacienteId)
    .order('fecha', { ascending: false }).order('hora', { ascending: false }).limit(50);
  if (error) throw error;
  return data;
}

// Alertas del módulo estético (tatuajes, medicamentos, embarazo…), por paciente.
export async function cargarAlertas(ids) {
  if (!ids.length) return {};
  const { data, error } = await supabase.from('est_alertas').select('paciente_id, tipo, zona, nivel, nota, aprobada_en').eq('activa', true).in('nivel', ['roja', 'amarilla']).in('paciente_id', ids);
  if (error) throw error;
  const r = {};
  data.forEach(a => { (r[a.paciente_id] = r[a.paciente_id] || []).push(a); });
  return r;
}

// Al guardar una atención, cierra la cita de hoy de ese paciente. Si tiene
// varias el mismo día, solo la de quien atendió: antes se cerraban todas.
export async function marcarCitaAtendida(pacienteId) {
  const { data: { session } } = await supabase.auth.getSession();
  const { data } = await supabase.from('citas').select('id, profesional_id').eq('paciente_id', pacienteId).eq('fecha', hoyEC()).in('estado', ABIERTOS);
  if (!data || !data.length) return;
  const mias = data.filter(c => c.profesional_id === session?.user?.id);
  const cerrar = mias.length ? mias : data.length === 1 ? data : [];
  if (cerrar.length) await supabase.from('citas').update({ estado: 'atendida' }).in('id', cerrar.map(c => c.id));
}
