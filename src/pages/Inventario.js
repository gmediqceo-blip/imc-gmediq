import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownToLine, CalendarClock, ClipboardCheck, ClipboardPaste, Copy, Hand, Package, Pencil, Plus, Search, ShoppingCart, Undo2, Wallet } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formato, hoyEC, sumarDias } from '../lib/fecha';
import { cargarConsumos, cargarCuentas, cargarInventario, cargarMovimientos, cargarResumen, cargarServicios, DIAS_AVISO, mensaje, MOV, num, ponerConsumo, POR_SESION, quitarConsumo, TIPOS, usd } from '../lib/inventario';
import { btn, btnPri, campo, chip, FUENTE, ico, Leyendas } from '../components/agenda/piezas';
import { ModalAnular, ModalCarga, ModalContar, ModalEntrada, ModalProducto, ModalUsar, ModalVenta } from '../components/inventario/Modales';
import '../styles/inventario.css';

// ═══════════════════════════════════════════════════════════════════════
// Inventario — qué hay, qué falta comprar y qué está por caducar.
// Vender cobra en Caja; lo que se usa en la clínica se anota con «Usar».
// Las reglas están en la base (migración inventario).
// ═══════════════════════════════════════════════════════════════════════

const corta = f => formato(f, { day: 'numeric', month: 'short', year: 'numeric' });
const caja = { background: '#fff', border: '1px solid #E0E8F1', borderRadius: 12 };
const nombreDe = p => p.presentacion ? `${p.nombre} · ${p.presentacion}` : p.nombre;

const falta = p => p.activo && p.disponible <= p.stock_minimo && (p.stock_minimo > 0 || p.lotes.length > 0 || p.disponible > 0);
const porCaducar = (p, hoy) => p.vencido > 0 || (p.proxima && p.proxima <= sumarDias(hoy, DIAS_AVISO));

function Marca({ p, hoy }) {
  const m = p.disponible <= 0 ? ['Agotado', '#A01C1C', '#FDECEA'] : falta(p) ? ['Por comprar', '#6B4A00', '#FFF0C7'] : null;
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 4 }}>
      {m && <span style={{ padding: '1px 7px', borderRadius: 9, fontSize: 11, fontWeight: 600, color: m[1], background: m[2] }}>{m[0]}</span>}
      {p.vencido > 0 && <span style={{ padding: '1px 7px', borderRadius: 9, fontSize: 11, fontWeight: 600, color: '#A01C1C', background: '#FDECEA' }}>{num(p.vencido)} vencido</span>}
      {p.proxima && p.proxima <= sumarDias(hoy, DIAS_AVISO) && <span style={{ padding: '1px 7px', borderRadius: 9, fontSize: 11, fontWeight: 600, color: '#8A3B00', background: '#FFE9D6' }}>Caduca {corta(p.proxima)}</span>}
    </span>
  );
}

export default function Inventario({ acceso, miembro }) {
  const admin = acceso === 'admin', hoy = hoyEC();
  const [prods, setProds] = useState(null);
  const [cuentas, setCuentas] = useState([]);
  const [tab, setTab] = useState('productos');
  const [empresa, setEmpresa] = useState('IMC');
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [modal, setModal] = useState(null);
  const [fallo, setFallo] = useState('');
  const [toast, setToast] = useState(null);
  const [vuelta, setVuelta] = useState(0);

  const traer = useCallback(async () => {
    try { setProds(await cargarInventario()); setFallo(''); setVuelta(v => v + 1); } catch (e) { setFallo('No se pudo cargar el inventario: ' + e.message); }
  }, []);
  useEffect(() => { traer(); if (miembro) cargarCuentas().then(setCuentas).catch(() => {}); }, [traer, miembro]);
  useEffect(() => { if (!admin && prods?.length) setEmpresa(prods[0].empresa); else if (!admin && miembro?.empresa) setEmpresa(miembro.empresa); }, [admin, prods, miembro]);
  useEffect(() => { if (!toast) return undefined; const id = setTimeout(() => setToast(null), toast.mal ? 6000 : 3500); return () => clearTimeout(id); }, [toast]);

  const lista = useMemo(() => (prods || []).filter(p => p.empresa === empresa), [prods, empresa]);
  const activos = lista.filter(p => p.activo);
  const faltan = activos.filter(falta), caducan = activos.filter(p => porCaducar(p, hoy));
  const vista = lista.filter(p => filtro === 'inactivos' ? !p.activo : p.activo && (filtro === 'todos' || (filtro === 'falta' && falta(p)) || (filtro === 'caduca' && porCaducar(p, hoy)) || (filtro === 'venta' && p.tipo !== 'insumo') || (filtro === 'insumo' && p.tipo !== 'venta')))
    .filter(p => { const t = [p.nombre, p.marca, p.categoria, p.presentacion, p.codigo].join(' ').toLowerCase(); return q.toLowerCase().trim().split(/\s+/).every(w => t.includes(w)); });

  const listo = msg => { setModal(null); setToast({ msg }); traer(); };
  const copiarCompra = async () => {
    const txt = `Compras ${empresa === 'IMC' ? 'IMC' : 'Gmediq'}:\n` + faltan.map(p => `- ${nombreDe(p)}${p.marca ? ` (${p.marca})` : ''}: hay ${num(p.disponible)}, mínimo ${num(p.stock_minimo)}`).join('\n');
    try { await navigator.clipboard.writeText(txt); setToast({ msg: 'Lista copiada: pégala en WhatsApp' }); } catch { setToast({ msg: 'El navegador no dejó copiar la lista.', mal: true }); }
  };

  if (!prods) return <p role={fallo ? 'alert' : undefined} style={{ padding: 40, textAlign: 'center', fontFamily: FUENTE, color: 'var(--ink-3)' }}>{fallo || 'Cargando inventario…'}{fallo && <><br /><button type="button" onClick={traer} style={{ ...btn, marginTop: 10 }}>Reintentar</button></>}</p>;

  const tarjeta = (k, I, n, v, sub, color) => (
    <button type="button" key={k} aria-pressed={filtro === k} onClick={() => { setTab('productos'); setFiltro(filtro === k ? 'todos' : k); }} style={{ ...caja, display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--ink)', borderColor: filtro === k ? 'var(--ink)' : '#E0E8F1' }}>
      <span style={{ display: 'inline-flex', padding: 8, borderRadius: 9, background: color[0], color: color[1] }}><I size={17} /></span>
      <span><span style={{ display: 'block', fontSize: 18, fontWeight: 600, lineHeight: '22px' }}>{v}</span><span style={{ fontSize: 12, color: '#46596F' }}>{n}{sub && ` · ${sub}`}</span></span>
    </button>
  );
  const valor = activos.reduce((a, p) => a + Number(p.valor || 0), 0);

  return (
    <Leyendas style={{ fontFamily: FUENTE, minHeight: '100vh', background: 'var(--canvas)' }}>
      <div className="inv">
        <header style={{ background: '#fff', borderBottom: '1px solid var(--line)', padding: '10px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 10px' }}>
          <h1 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Inventario</h1>
          {admin && <div role="group" aria-label="Empresa" style={{ display: 'flex', gap: 4 }}>{[['IMC', 'IMC'], ['GMEDIQ', 'Gmediq']].map(([k, n]) => <button type="button" key={k} aria-pressed={empresa === k} onClick={() => setEmpresa(k)} style={chip(empresa === k)}>{n}</button>)}</div>}
          <div role="tablist" style={{ display: 'flex', gap: 2, padding: 3, background: '#E6EDF6', borderRadius: 9 }}>
            {[['productos', 'Productos'], ['movimientos', 'Movimientos'], ...(admin && POR_SESION ? [['consumos', 'Insumos por servicio']] : []), ...(admin ? [['resumen', 'Resumen del mes']] : [])].map(([k, n]) => <button type="button" role="tab" key={k} aria-selected={tab === k} onClick={() => setTab(k)} style={{ height: 26, padding: '0 10px', border: 'none', borderRadius: 7, background: tab === k ? '#fff' : 'transparent', color: 'var(--ink)', fontSize: 12.5, fontWeight: tab === k ? 600 : 400, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>{n}</button>)}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginLeft: 'auto' }}>
            {admin && <button type="button" onClick={() => setModal({ t: 'carga' })} data-t="Pega la lista desde Excel" style={btn}><ClipboardPaste size={14} />Carga masiva</button>}
            {admin && <button type="button" onClick={() => setModal({ t: 'producto' })} style={btn}><Plus size={14} />Producto</button>}
            {miembro && <button type="button" onClick={() => setModal({ t: 'venta' })} data-t="Cobra en Caja y descuenta el stock" style={btnPri}><ShoppingCart size={14} />Vender</button>}
          </div>
        </header>

        {fallo && <p role="alert" style={{ margin: '10px 16px 0', padding: '8px 12px', borderRadius: 8, background: '#FDF0EE', color: '#8E1B1B' }}>{fallo}</p>}

        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {tab === 'productos' && <>
            <div className="inv-rej">
              {tarjeta('falta', AlertTriangle, 'por comprar', faltan.length, '', ['#FFF0C7', '#6B4A00'])}
              {tarjeta('caduca', CalendarClock, `vencido o caduca en ${DIAS_AVISO} días`, caducan.length, '', ['#FFE9D6', '#8A3B00'])}
              {tarjeta('todos', Package, 'productos activos', activos.length, '', ['#E3EFFA', '#14608F'])}
              {admin && <div style={{ ...caja, display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px' }}><span style={{ display: 'inline-flex', padding: 8, borderRadius: 9, background: '#E4F5EA', color: '#17663F' }}><Wallet size={17} /></span><span><span style={{ display: 'block', fontSize: 18, fontWeight: 600, lineHeight: '22px' }}>{usd(valor)}</span><span style={{ fontSize: 12, color: '#46596F' }}>en inventario, al costo</span></span></div>}
            </div>
            <section style={{ ...caja, overflow: 'hidden' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '10px 12px', borderBottom: '1px solid var(--line)' }}>
                <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 300 }}><Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: '#5A6C81' }} /><input value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar producto" placeholder="Buscar por nombre, marca o código" style={{ ...campo, paddingLeft: 30 }} /></div>
                {[['todos', 'Todos'], ['venta', 'Para vender'], ['insumo', 'Para usar'], ['inactivos', 'Inactivos']].map(([k, n]) => <button type="button" key={k} aria-pressed={filtro === k} onClick={() => setFiltro(k)} style={chip(filtro === k)}>{n}</button>)}
                {faltan.length > 0 && <button type="button" onClick={copiarCompra} style={{ ...btn, marginLeft: 'auto', height: 28 }}><Copy size={13} />Copiar lista de compras</button>}
              </div>
              {vista.length === 0 ? (
                <div style={{ padding: '36px 20px', textAlign: 'center', color: '#46596F' }}>
                  <p style={{ margin: '0 0 12px' }}>{lista.length === 0 ? 'Todavía no hay productos.' : 'Ningún producto coincide con la búsqueda.'}</p>
                  {lista.length === 0 && admin && <button type="button" onClick={() => setModal({ t: 'producto' })} style={btnPri}><Plus size={14} />Agregar el primero</button>}
                </div>
              ) : (
                <table className="inv-tabla inv-prod">
                  <thead><tr><th>Producto</th><th>Para</th><th className="der">Hay</th><th className="der">Mínimo</th><th className="der">Precio</th><th>Aviso</th><th /></tr></thead>
                  <tbody>{vista.map(p => (
                    <tr key={p.id}>
                      <td><span style={{ fontWeight: 600 }}>{p.nombre}</span><span style={{ display: 'block', fontSize: 11.5, color: '#5A6C81' }}>{[p.marca, p.presentacion, p.categoria].filter(Boolean).join(' · ')}</span></td>
                      <td className="ocu">{TIPOS[p.tipo]}</td>
                      <td className="der" data-t={p.lotes.length ? p.lotes.map(l => `${num(l.queda)}${l.caduca ? ` caduca ${corta(l.caduca)}` : ''}`).join(' · ') : undefined}><strong style={{ fontWeight: 600, fontSize: 14 }}>{num(p.disponible)}</strong> <span style={{ color: '#5A6C81' }}>{p.unidad}</span></td>
                      <td className="der ocu">{num(p.stock_minimo)}</td>
                      <td className="der ocu">{p.tipo === 'insumo' ? '—' : usd(p.precio_venta)}</td>
                      <td><Marca p={p} hoy={hoy} /></td>
                      <td className="acc"><div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                        {p.activo && <>
                          <button type="button" onClick={() => setModal({ t: 'entrada', p })} data-t="Llegó mercadería" style={{ ...btn, height: 28, padding: '0 9px', fontSize: 12 }}><ArrowDownToLine size={13} />Entrada</button>
                          <button type="button" onClick={() => setModal({ t: 'usar', p })} data-t="Se usó, se dañó o caducó" style={{ ...btn, height: 28, padding: '0 9px', fontSize: 12 }}><Hand size={13} />Usar</button>
                          <button type="button" onClick={() => setModal({ t: 'contar', p })} aria-label={`Contar ${p.nombre}`} data-t="Corregir con un conteo" style={ico}><ClipboardCheck size={15} /></button>
                        </>}
                        {admin && <button type="button" onClick={() => setModal({ t: 'producto', p })} aria-label={`Editar ${p.nombre}`} data-t="Editar producto" style={ico}><Pencil size={14} /></button>}
                      </div></td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </section>
          </>}
          {tab === 'movimientos' && <Movimientos prods={lista} vuelta={vuelta} admin={admin} onAnular={m => setModal({ t: 'anular', m })} />}
          {tab === 'consumos' && <Consumos prods={activos.filter(p => p.tipo !== 'venta')} avisar={setToast} />}
          {tab === 'resumen' && <Resumen vuelta={vuelta} empresa={empresa} />}
        </div>

        {modal?.t === 'producto' && <ModalProducto p={modal.p} empresa={empresa} prods={lista} onCerrar={() => setModal(null)} onListo={listo} />}
        {modal?.t === 'carga' && <ModalCarga empresa={empresa} onCerrar={() => { setModal(null); traer(); }} onListo={listo} />}
        {modal?.t === 'entrada' && <ModalEntrada p={modal.p} cuentas={cuentas} onCerrar={() => setModal(null)} onListo={listo} />}
        {modal?.t === 'usar' && <ModalUsar p={modal.p} onCerrar={() => setModal(null)} onListo={listo} />}
        {modal?.t === 'contar' && <ModalContar p={modal.p} onCerrar={() => setModal(null)} onListo={listo} />}
        {modal?.t === 'venta' && <ModalVenta prods={activos.filter(p => p.tipo !== 'insumo')} cuentas={cuentas} onCerrar={() => setModal(null)} onListo={listo} />}
        {modal?.t === 'anular' && <ModalAnular m={modal.m} onCerrar={() => setModal(null)} onListo={listo} />}
        {toast && <div role="status" style={{ position: 'fixed', zIndex: 2500, left: '50%', bottom: 20, transform: 'translateX(-50%)', maxWidth: '90%', padding: '10px 16px', borderRadius: 10, background: toast.mal ? '#8E1B1B' : 'var(--ink)', color: '#fff' }}>{toast.msg}</div>}
      </div>
    </Leyendas>
  );
}

// ── Movimientos ───────────────────────────────────────────────────────
function Movimientos({ prods, vuelta, admin, onAnular }) {
  const [movs, setMovs] = useState(null);
  const [tipo, setTipo] = useState('');
  const [yo, setYo] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { cargarMovimientos().then(setMovs).catch(e => setError(e.message)); }, [vuelta]);
  useEffect(() => { supabase.auth.getSession().then(({ data }) => setYo(data.session?.user?.id)); }, []);
  const de = Object.fromEntries(prods.map(p => [p.id, p]));
  // Una misma salida puede tomar de varios lotes: se muestra como una sola fila.
  const filas = [];
  (movs || []).filter(m => de[m.producto_id] && (!tipo || m.tipo === tipo)).forEach(m => {
    const k = [m.grupo, m.producto_id, m.anulado_en].join(), f = filas.find(x => x.k === k);
    if (f) { f.cantidad += Number(m.cantidad); f.faltante += Number(m.faltante); } else filas.push({ ...m, k, cantidad: Number(m.cantidad), faltante: Number(m.faltante) });
  });
  if (error) return <p role="alert">{error}</p>;
  return (
    <section style={{ ...caja, overflowX: 'auto' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, padding: '10px 12px' }}>{[['', 'Todos'], ...Object.entries(MOV).map(([k, x]) => [k, x.n])].map(([k, n]) => <button type="button" key={k} aria-pressed={tipo === k} onClick={() => setTipo(k)} style={chip(tipo === k)}>{n}</button>)}</div>
      {!movs ? <p style={{ padding: 20 }}>Cargando…</p> : filas.length === 0 ? <p style={{ padding: 20, color: '#46596F' }}>Sin movimientos.</p> : (
        <table className="inv-tabla">
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Producto</th><th className="der">Cantidad</th><th>Detalle</th><th /></tr></thead>
          <tbody>{filas.map((m, i) => {
            const t = MOV[m.tipo], p = de[m.producto_id];
            // La anulación es de toda la venta: el botón va una sola vez por grupo.
            const primera = filas.findIndex(x => x.grupo === m.grupo && !x.anulado_en) === i;
            return (
              <tr key={m.k} style={{ opacity: m.anulado_en ? .55 : 1 }}>
                <td style={{ whiteSpace: 'nowrap' }}>{new Date(m.creado_en).toLocaleString('es-EC', { timeZone: 'America/Guayaquil', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}</td>
                <td><span style={{ padding: '2px 8px', borderRadius: 9, background: t.bg, color: t.c, fontWeight: 600, fontSize: 11.5 }}>{t.n}</span></td>
                <td style={{ fontWeight: 500, textDecoration: m.anulado_en ? 'line-through' : 'none' }}>{p.nombre}</td>
                <td className="der">{m.cantidad > 0 ? '+' : ''}{num(m.cantidad)} {p.unidad}</td>
                <td style={{ color: '#46596F' }}>{[m.cita_id && 'Cita atendida', m.precio_unit !== null && `a ${usd(m.precio_unit)}`, m.nota, m.anulado_en && `Anulado: ${m.anulado_nota}`].filter(Boolean).join(' · ')}{m.faltante > 0 && <span style={{ color: '#A01C1C', fontWeight: 600 }}> Faltó {num(m.faltante)} {p.unidad}: haz un conteo</span>}</td>
                <td className="der">{!m.anulado_en && !m.cita_id && m.tipo !== 'ajuste' && primera && (admin || m.creado_por === yo) && <button type="button" onClick={() => onAnular({ ...m, producto: p.nombre })} aria-label={`Anular ${t.n} de ${p.nombre}`} data-t="Anular" style={ico}><Undo2 size={14} /></button>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
    </section>
  );
}

// ── Qué gasta cada servicio por sesión ────────────────────────────────
function Consumos({ prods, avisar }) {
  const [serv, setServ] = useState(null);
  const [cons, setCons] = useState([]);
  const [nuevo, setNuevo] = useState({});
  const traer = useCallback(async () => {
    try { const [s, c] = await Promise.all([cargarServicios(), cargarConsumos()]); setServ(s); setCons(c); } catch (e) { avisar({ msg: e.message, mal: true }); }
  }, [avisar]);
  useEffect(() => { traer(); }, [traer]);
  const hacer = async f => { try { await f(); await traer(); } catch (e) { avisar({ msg: mensaje(e), mal: true }); } };
  if (!serv) return <p>Cargando…</p>;
  const de = Object.fromEntries(prods.map(p => [p.id, p]));
  return (
    <section style={{ ...caja, padding: '12px 14px' }}>
      <p style={{ margin: '0 0 10px', color: '#46596F' }}>Al marcar una cita como <strong style={{ fontWeight: 600 }}>Atendida</strong>, estos insumos se descuentan solos. Puedes usar decimales: 0,1 de un frasco.</p>
      {prods.length === 0 ? <p>Primero agrega productos de tipo insumo.</p> : serv.map(s => {
        const n = nuevo[s.id] || {}, suyos = cons.filter(c => c.servicio_id === s.id && de[c.producto_id]);
        return (
          <div key={s.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '8px 0', borderTop: '1px solid var(--line)' }}>
            <strong style={{ flex: '0 0 190px', fontWeight: 600 }}>{s.nombre}</strong>
            {suyos.map(c => <span key={c.producto_id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 4px 3px 10px', borderRadius: 14, background: '#EEF3F9', fontSize: 12 }}>{num(c.cantidad)} {de[c.producto_id].unidad} de {de[c.producto_id].nombre}<button type="button" aria-label={`Quitar ${de[c.producto_id].nombre} de ${s.nombre}`} onClick={() => hacer(() => quitarConsumo(s.id, c.producto_id))} style={{ ...ico, width: 20, height: 20 }}>✕</button></span>)}
            <form onSubmit={e => { e.preventDefault(); const k = Number(String(n.c || '').replace(',', '.')); if (!n.p || !(k > 0)) return avisar({ msg: 'Elige el insumo y pon una cantidad mayor que cero.', mal: true }); setNuevo({ ...nuevo, [s.id]: {} }); return hacer(() => ponerConsumo(s.id, n.p, k)); }} style={{ display: 'flex', gap: 4 }}>
              <select aria-label={`Insumo para ${s.nombre}`} value={n.p || ''} onChange={e => setNuevo({ ...nuevo, [s.id]: { ...n, p: e.target.value } })} style={{ ...campo, width: 170, height: 28, padding: '0 6px', fontSize: 12 }}><option value="">Agregar insumo…</option>{prods.filter(p => !suyos.some(c => c.producto_id === p.id)).map(p => <option key={p.id} value={p.id}>{nombreDe(p)}</option>)}</select>
              {n.p && <><input aria-label={`Cantidad para ${s.nombre}`} inputMode="decimal" placeholder={de[n.p]?.unidad} value={n.c || ''} onChange={e => setNuevo({ ...nuevo, [s.id]: { ...n, c: e.target.value } })} style={{ ...campo, width: 74, height: 28, fontSize: 12 }} /><button type="submit" style={{ ...btnPri, height: 28 }}>Agregar</button></>}
            </form>
          </div>
        );
      })}
    </section>
  );
}

// ── Resumen del mes ───────────────────────────────────────────────────
function Resumen({ vuelta, empresa }) {
  const [mes, setMes] = useState(hoyEC().slice(0, 7));
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const [y, m] = mes.split('-').map(Number);
    cargarResumen(`${mes}-01`, `${mes}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`, empresa).then(x => { setD(x); setError(''); }).catch(e => setError(e.message));
  }, [mes, vuelta, empresa]);
  const de = k => (d || []).filter(x => x.clase === k);
  const suma = (l, k) => l.reduce((a, x) => a + Number(x[k] || 0), 0);
  const v = de('venta'), s = de('servicio'), otros = [...de('uso'), ...de('merma')];
  const tabla = (t, l, cols) => (
    <section style={{ ...caja, overflowX: 'auto' }}>
      <h2 style={{ margin: 0, padding: '10px 12px', fontSize: 13.5, fontWeight: 600 }}>{t}</h2>
      {l.length === 0 ? <p style={{ margin: 0, padding: '0 12px 12px', color: '#46596F' }}>Nada este mes.</p> : <table className="inv-tabla"><thead><tr>{cols.map(([n], i) => <th key={n} className={i ? 'der' : ''}>{n}</th>)}</tr></thead><tbody>{l.map(x => <tr key={x.clase + x.nombre}>{cols.map(([n, f], i) => <td key={n} className={i ? 'der' : ''}>{f(x)}</td>)}</tr>)}</tbody></table>}
    </section>
  );
  return (
    <>
      <input type="month" aria-label="Mes" value={mes} max={hoyEC().slice(0, 7)} onChange={e => e.target.value && setMes(e.target.value)} style={{ ...campo, width: 170 }} />
      {error && <p role="alert">{error}</p>}
      <div className="inv-rej">{[['Vendido en productos', suma(v, 'ingreso')], ['Ganancia de esas ventas', suma(v, 'ingreso') - suma(v, 'costo')], ...(POR_SESION ? [['Insumos usados en citas', suma(s, 'costo')]] : []), ['Usado y perdido', suma(otros, 'costo')]].map(([n, x]) => <div key={n} style={{ ...caja, padding: '11px 14px' }}><div style={{ fontSize: 18, fontWeight: 600 }}>{usd(x)}</div><div style={{ fontSize: 12, color: '#46596F' }}>{n}</div></div>)}</div>
      {tabla('Productos vendidos', v, [['Producto', x => x.nombre], ['Unidades', x => num(x.cantidad)], ['Vendido', x => usd(x.ingreso)], ['Costo', x => usd(x.costo)], ['Ganancia', x => usd(x.ingreso - x.costo)]])}
      {POR_SESION && tabla('Insumos por servicio', s, [['Servicio', x => x.nombre], ['Sesiones', x => num(x.veces)], ['Costo total', x => usd(x.costo)], ['Costo por sesión', x => usd(x.costo / x.veces)]])}
      {tabla('Usado y perdido', otros, [['Producto', x => `${x.nombre} (${MOV[x.clase].n.toLowerCase()})`], ['Cantidad', x => num(x.cantidad)], ['Costo', x => usd(x.costo)]])}
    </>
  );
}
