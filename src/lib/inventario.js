import { supabase } from './supabase';

// =====================================================================
//  Inventario: acceso a datos. El stock lo calcula la base sumando los
//  movimientos; desde aquí solo se piden entradas, ventas, salidas y conteos.
// =====================================================================

export const TIPOS = { venta: 'Para vender', insumo: 'Para usar', ambos: 'Vender y usar' };

// Descuento automático por cita atendida: está listo en la base pero oculto
// por decisión de Diego (18-dic-2026). Con true vuelve la pestaña para definirlo.
export const POR_SESION = false;
export const MOV = {
  entrada: { n: 'Entrada', c: '#17663F', bg: '#E4F5EA' },
  venta: { n: 'Venta', c: '#14608F', bg: '#E3EFFA' },
  uso: { n: 'Uso', c: '#5B3A9C', bg: '#EEE7FA' },
  merma: { n: 'Pérdida', c: '#A01C1C', bg: '#FDECEA' },
  ajuste: { n: 'Conteo', c: '#6B4A00', bg: '#FFF4D6' },
};
export const DIAS_AVISO = 60;

export const num = n => Number(n || 0).toLocaleString('es-EC', { maximumFractionDigits: 2 });
export const usd = n => n === null || n === undefined || n === '' ? '—' : '$' + Number(n).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const exige = async p => { const { data, error } = await p; if (error) throw error; return data; };

export async function accesoInventario() {
  const { data, error } = await supabase.rpc('inv_acceso');
  return error ? null : data;
}

export async function cargarInventario() {
  const [prods, ex] = await Promise.all([
    exige(supabase.from('inv_productos').select('*').order('nombre')),
    exige(supabase.rpc('inv_existencias')),
  ]);
  const m = Object.fromEntries((ex || []).map(e => [e.producto_id, e]));
  return prods.map(p => {
    const e = m[p.id] || {};
    return { ...p, disponible: Number(e.disponible || 0), vencido: Number(e.vencido || 0), proxima: e.proxima_caducidad || null, valor: e.valor ?? null, lotes: e.lotes || [] };
  });
}

export const cargarMovimientos = () => exige(supabase.from('inv_movimientos').select('*').order('creado_en', { ascending: false }).limit(300));
export const cargarCuentas = () => exige(supabase.from('caja_cuentas').select('id, nombre, tipo').eq('activa', true).order('orden'));
export const cargarServicios = () => exige(supabase.from('agenda_servicios').select('id, nombre, area, activo').eq('activo', true).order('orden'));
export const cargarConsumos = () => exige(supabase.from('inv_consumos').select('*'));
export const cargarResumen = (desde, hasta, empresa) => exige(supabase.rpc('inv_resumen', { p_desde: desde, p_hasta: hasta, p_empresa: empresa }));
export const rpc = (f, p) => exige(supabase.rpc(f, p));

export const guardarProducto = (id, fila) => exige(id
  ? supabase.from('inv_productos').update(fila).eq('id', id).select().single()
  : supabase.from('inv_productos').insert(fila).select().single());
export const ponerConsumo = (servicio_id, producto_id, cantidad) => exige(supabase.from('inv_consumos').upsert({ servicio_id, producto_id, cantidad }, { onConflict: 'servicio_id,producto_id' }).select());
export const quitarConsumo = (s, p) => exige(supabase.from('inv_consumos').delete().eq('servicio_id', s).eq('producto_id', p));

export async function buscarPacientes(t) {
  const limpio = t.replace(/[,()%\\"]/g, ' ').trim();
  if (limpio.length < 2) return [];
  let c = supabase.from('pacientes').select('id, nombre, apellido, cedula');
  limpio.split(/\s+/).slice(0, 4).forEach(p => { c = c.or(`nombre.ilike.%${p}%,apellido.ilike.%${p}%,cedula.ilike.%${p}%`); });
  const { data } = await c.order('nombre').limit(6);
  return data || [];
}

export const mensaje = e => e.code === '23505' ? 'Ya existe un producto con ese nombre y presentación.' : e.message;

// Filas pegadas desde Excel: nombre, cantidad, mínimo, costo unitario, precio, caduca (dd/mm/aaaa).
export function leerPegado(texto) {
  const n = v => { let t = String(v || '').replace(/[$\s]/g, ''); if (!t) return null; t = /,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''); return t === '' || isNaN(t) ? NaN : Number(t); };
  const f = v => {
    const t = String(v || '').trim(); if (!t) return null;
    const a = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), b = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    const [y, m, d] = a ? [a[1], a[2], a[3]] : b ? [b[3], b[2], b[1]] : [];
    if (!y || +m < 1 || +m > 12 || +d < 1 || +d > new Date(+y, +m, 0).getDate()) return NaN;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  return texto.split(/\r?\n/).map(l => l.split(l.includes('\t') ? '\t' : ';')).filter(c => c[0]?.trim())
    .filter((c, i) => i || !/^(nombre|producto)$/i.test(c[0].trim()))
    .map(c => {
      const x = { nombre: c[0].trim(), cantidad: n(c[1]), minimo: n(c[2]), costo: n(c[3]), precio: n(c[4]), caduca: f(c[5]) };
      const malo = [['cantidad', 'cantidad'], ['minimo', 'mínimo'], ['costo', 'costo'], ['precio', 'precio'], ['caduca', 'fecha']].find(([k]) => Number.isNaN(x[k]) || x[k] < 0);
      return { ...x, error: malo ? `Revisa: ${malo[1]}` : '' };
    });
}
