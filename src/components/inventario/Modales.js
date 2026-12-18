import { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { hoyEC } from '../../lib/fecha';
import { buscarPacientes, guardarProducto, leerPegado, mensaje, num, rpc, TIPOS, usd } from '../../lib/inventario';
import { btn, btnPri, campo, chip, ico, rotulo, Ventana } from '../agenda/piezas';

const aNum = v => { const t = String(v ?? '').trim().replace(',', '.'); return t === '' ? null : Number(t); };
const cuerpo = { padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 };
const dos = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 };
const Dato = ({ t, children }) => <label style={{ display: 'block' }}><span style={rotulo}>{t}</span>{children}</label>;

// Guardar una sola vez aunque se pulse dos veces, y mostrar el error sin cerrar.
function useGuardar(onListo) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const corre = useRef(false);
  const guardar = async (f, msg) => {
    if (corre.current) return;
    corre.current = true; setOcupado(true); setError('');
    try { const r = await f(); onListo(typeof msg === 'function' ? msg(r) : msg); } catch (e) { setError(mensaje(e)); setOcupado(false); corre.current = false; }
  };
  return { ocupado, error, setError, guardar };
}
const Pie = ({ g, texto, onClick }) => (
  <>
    {g.error && <p role="alert" style={{ margin: 0, padding: '8px 10px', borderRadius: 8, background: '#FDF0EE', color: '#8E1B1B' }}>{g.error}</p>}
    <button type="button" onClick={onClick} disabled={g.ocupado} style={{ ...btnPri, height: 38, opacity: g.ocupado ? .6 : 1 }}>{g.ocupado ? 'Guardando…' : texto}</button>
  </>
);
const Cuentas = ({ lista, v, set, titulo, extra }) => (
  <div role="group" aria-label={titulo}><div style={rotulo}>{titulo}</div><div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>{extra && <button type="button" aria-pressed={!v} onClick={() => set('')} style={chip(!v)}>{extra}</button>}{lista.map(c => <button type="button" key={c.id} aria-pressed={v === c.id} onClick={() => set(c.id)} style={chip(v === c.id)}>{c.nombre}</button>)}</div></div>
);

export function ModalProducto({ p, empresa, prods, onCerrar, onListo }) {
  const [x, setX] = useState(() => ({ nombre: '', tipo: 'insumo', categoria: '', marca: '', presentacion: '', unidad: 'unidad', codigo: '', precio_venta: '', stock_minimo: '', activo: true, ...(p ? Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v ?? ''])) : {}) }));
  const g = useGuardar(onListo);
  const pon = k => e => setX({ ...x, [k]: e.target.value });
  const unicos = k => [...new Set(prods.map(y => y[k]).filter(Boolean))];
  const guardar = () => {
    const precio = aNum(x.precio_venta), min = aNum(x.stock_minimo) ?? 0, t = k => x[k].trim() || null;
    if (!x.nombre.trim()) return g.setError('Escribe el nombre.');
    if (!(min >= 0)) return g.setError('El mínimo no es válido.');
    if (precio !== null && !(precio >= 0)) return g.setError('El precio no es válido.');
    return g.guardar(() => guardarProducto(p?.id, { nombre: x.nombre.trim(), tipo: x.tipo, categoria: t('categoria'), marca: t('marca'), presentacion: t('presentacion'), unidad: t('unidad') || 'unidad', codigo: t('codigo'), precio_venta: x.tipo === 'insumo' ? null : precio, stock_minimo: min, activo: x.activo, ...(p ? {} : { empresa }) }), p ? 'Producto actualizado' : 'Producto creado. Ahora registra una entrada.');
  };
  return (
    <Ventana titulo={p ? 'Editar producto' : 'Nuevo producto'} sub={empresa === 'IMC' ? 'IMC' : 'Gmediq'} onCerrar={onCerrar} ancho={520}>
      <div style={cuerpo}>
        <Dato t="Nombre"><input autoFocus value={x.nombre} onChange={pon('nombre')} style={campo} /></Dato>
        <div role="group" aria-label="Para qué es"><div style={rotulo}>¿Para qué es?</div><div style={{ display: 'flex', gap: 5 }}>{Object.entries(TIPOS).map(([k, n]) => <button type="button" key={k} aria-pressed={x.tipo === k} onClick={() => setX({ ...x, tipo: k })} style={chip(x.tipo === k)}>{n}</button>)}</div></div>
        <div style={dos}>
          <Dato t="Marca"><input list="inv-marcas" value={x.marca} onChange={pon('marca')} style={campo} /></Dato>
          <Dato t="Categoría"><input list="inv-cats" value={x.categoria} onChange={pon('categoria')} placeholder="Facial, capilar, descartable…" style={campo} /></Dato>
          <Dato t="Presentación"><input value={x.presentacion} onChange={pon('presentacion')} placeholder="Frasco 250 ml" style={campo} /></Dato>
          <Dato t="Se cuenta en"><input list="inv-unidades" value={x.unidad} onChange={pon('unidad')} style={campo} /></Dato>
          <Dato t="Avisar cuando queden"><input inputMode="decimal" value={x.stock_minimo} onChange={pon('stock_minimo')} placeholder="0" style={campo} /></Dato>
          {x.tipo !== 'insumo' && <Dato t="Precio de venta ($)"><input inputMode="decimal" value={x.precio_venta} onChange={pon('precio_venta')} style={campo} /></Dato>}
          <Dato t="Código (opcional)"><input value={x.codigo} onChange={pon('codigo')} style={campo} /></Dato>
        </div>
        <datalist id="inv-marcas">{unicos('marca').map(m => <option key={m} value={m} />)}</datalist>
        <datalist id="inv-cats">{unicos('categoria').map(m => <option key={m} value={m} />)}</datalist>
        <datalist id="inv-unidades">{['unidad', 'frasco', 'caja', 'par', 'ml', 'g', 'ampolla', 'sesión'].map(m => <option key={m} value={m} />)}</datalist>
        {p && <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={!!x.activo} onChange={e => setX({ ...x, activo: e.target.checked })} style={{ width: 17, height: 17 }} />Activo (si lo quitas, deja de aparecer pero conserva su historial)</label>}
        <Pie g={g} texto={p ? 'Guardar cambios' : 'Crear producto'} onClick={guardar} />
      </div>
    </Ventana>
  );
}

export function ModalEntrada({ p, cuentas, onCerrar, onListo }) {
  const [x, setX] = useState({ cant: '', costo: '', lote: '', caduca: '', prov: '', cuenta: '' });
  const g = useGuardar(onListo);
  const pon = k => e => setX({ ...x, [k]: e.target.value });
  const cant = aNum(x.cant), costo = aNum(x.costo);
  const guardar = () => {
    if (!(cant > 0)) return g.setError('Pon cuántas unidades llegaron.');
    if (costo !== null && !(costo >= 0)) return g.setError('El costo no es válido.');
    if (x.cuenta && !(costo > 0)) return g.setError('Pon cuánto costó para registrarlo en Caja.');
    return g.guardar(() => rpc('inv_entrada', { p_producto: p.id, p_cantidad: cant, p_costo_total: costo, p_lote: x.lote || null, p_caduca: x.caduca || null, p_proveedor: x.prov || null, p_cuenta: x.cuenta || null }), `Entraron ${num(cant)} de ${p.nombre}${x.cuenta ? ' y se registró el pago en Caja' : ''}`);
  };
  return (
    <Ventana titulo="Llegó mercadería" sub={`${p.nombre} · hay ${num(p.disponible)} ${p.unidad}`} onCerrar={onCerrar} ancho={460}>
      <div style={cuerpo}>
        <div style={dos}>
          <Dato t={`Cantidad (${p.unidad})`}><input autoFocus inputMode="decimal" value={x.cant} onChange={pon('cant')} style={campo} /></Dato>
          <Dato t="Costo total ($)"><input inputMode="decimal" value={x.costo} onChange={pon('costo')} style={campo} /></Dato>
          <Dato t="Caduca"><input type="date" min={hoyEC()} value={x.caduca} onChange={pon('caduca')} style={campo} /></Dato>
          <Dato t="Lote (opcional)"><input value={x.lote} onChange={pon('lote')} style={campo} /></Dato>
        </div>
        {cant > 0 && costo > 0 && <div style={{ color: '#46596F' }}>Cada {p.unidad} sale en {usd(costo / cant)}.</div>}
        <Dato t="Proveedor (opcional)"><input value={x.prov} onChange={pon('prov')} style={campo} /></Dato>
        {cuentas.length > 0 && <Cuentas titulo="¿Registrar el pago en Caja?" extra="No, ya está registrado" lista={cuentas.filter(c => c.tipo !== 'transito')} v={x.cuenta} set={c => setX({ ...x, cuenta: c })} />}
        <Pie g={g} texto="Guardar entrada" onClick={guardar} />
      </div>
    </Ventana>
  );
}

export function ModalUsar({ p, onCerrar, onListo }) {
  const [x, setX] = useState({ cant: '', tipo: p.disponible <= 0 && p.vencido > 0 ? 'merma' : 'uso', nota: '' });
  const g = useGuardar(onListo);
  const guardar = () => {
    const cant = aNum(x.cant);
    if (!(cant > 0)) return g.setError('Pon la cantidad.');
    if (x.tipo === 'merma' && !x.nota.trim()) return g.setError('Escribe qué pasó con el producto.');
    return g.guardar(() => rpc('inv_salida', { p_producto: p.id, p_cantidad: cant, p_tipo: x.tipo, p_nota: x.nota || null }), `Se descontaron ${num(cant)} de ${p.nombre}`);
  };
  return (
    <Ventana titulo="Sacar del inventario" sub={`${p.nombre} · hay ${num(p.disponible)} ${p.unidad}${p.vencido > 0 ? ` y ${num(p.vencido)} vencido` : ''}`} onCerrar={onCerrar} ancho={420}>
      <div style={cuerpo}>
        <div role="group" aria-label="Motivo" style={{ display: 'flex', gap: 5 }}>{[['uso', 'Se usó o se regaló'], ['merma', 'Se dañó o caducó']].map(([k, n]) => <button type="button" key={k} aria-pressed={x.tipo === k} onClick={() => setX({ ...x, tipo: k })} style={chip(x.tipo === k)}>{n}</button>)}</div>
        <Dato t={`Cantidad (${p.unidad})`}><input autoFocus inputMode="decimal" value={x.cant} onChange={e => setX({ ...x, cant: e.target.value })} style={campo} /></Dato>
        <Dato t={x.tipo === 'merma' ? '¿Qué pasó?' : 'Nota (opcional)'}><input value={x.nota} onChange={e => setX({ ...x, nota: e.target.value })} style={campo} /></Dato>
        <Pie g={g} texto="Descontar" onClick={guardar} />
      </div>
    </Ventana>
  );
}

export function ModalContar({ p, onCerrar, onListo }) {
  const [c, setC] = useState('');
  const [nota, setNota] = useState('');
  const g = useGuardar(onListo);
  const hay = p.disponible + p.vencido, n = aNum(c);
  const guardar = () => n === null || !(n >= 0) ? g.setError('Pon cuántos contaste.')
    : g.guardar(() => rpc('inv_contar', { p_producto: p.id, p_contado: n, p_nota: nota || null }), d => Number(d) === 0 ? 'Conteo correcto, no cambió nada' : `Conteo guardado: ${Number(d) > 0 ? '+' : ''}${num(d)}`);
  return (
    <Ventana titulo="Conteo" sub={`${p.nombre} · el sistema dice ${num(hay)} ${p.unidad}`} onCerrar={onCerrar} ancho={400}>
      <div style={cuerpo}>
        <Dato t="¿Cuántos hay de verdad? (cuenta también los vencidos)"><input autoFocus inputMode="decimal" value={c} onChange={e => setC(e.target.value)} style={campo} /></Dato>
        {n !== null && n >= 0 && n !== hay && <div style={{ color: n < hay ? '#A01C1C' : '#17663F', fontWeight: 600 }}>{n < hay ? `Faltan ${num(hay - n)}` : `Sobran ${num(n - hay)}`}</div>}
        <Dato t="Nota (opcional)"><input value={nota} onChange={e => setNota(e.target.value)} style={campo} /></Dato>
        <Pie g={g} texto="Guardar conteo" onClick={guardar} />
      </div>
    </Ventana>
  );
}

export function ModalVenta({ prods, cuentas, onCerrar, onListo }) {
  const [items, setItems] = useState([]);
  const [cuenta, setCuenta] = useState('');
  const [pac, setPac] = useState(null);
  const [quien, setQuien] = useState('');
  const [res, setRes] = useState([]);
  const g = useGuardar(onListo);
  useEffect(() => {
    if (pac) { setRes([]); return undefined; }
    let vivo = true;
    const id = setTimeout(() => buscarPacientes(quien).then(r => vivo && setRes(r)), 250);
    return () => { vivo = false; clearTimeout(id); };
  }, [quien, pac]);
  const cambia = (i, k, v) => { g.setError(''); setItems(items.map((y, j) => j === i ? { ...y, [k]: v } : y)); };
  const total = items.reduce((a, i) => a + (Math.round((aNum(i.cant) || 0) * (aNum(i.precio) || 0) * 100) / 100), 0);
  const guardar = () => {
    if (!items.length) return g.setError('Agrega al menos un producto.');
    const malo = items.find(i => !(aNum(i.cant) > 0) || aNum(i.precio) === null || !(aNum(i.precio) >= 0));
    if (malo) return g.setError(`Revisa la cantidad y el precio de ${malo.p.nombre}.`);
    const poco = items.find(i => aNum(i.cant) > i.p.disponible);
    if (poco) return g.setError(`De ${poco.p.nombre} solo hay ${num(poco.p.disponible)}.`);
    if (!cuenta) return g.setError('Elige cómo pagó.');
    return g.guardar(() => rpc('inv_vender', { p_items: items.map(i => ({ producto: i.p.id, cantidad: aNum(i.cant), precio: aNum(i.precio) })), p_cuenta: cuenta, p_paciente: pac?.id || null, p_comprador: pac ? null : quien || null }), `Venta de ${usd(total)} registrada en Caja`);
  };
  return (
    <Ventana titulo="Vender productos" sub="Se cobra en Caja y se descuenta del stock" onCerrar={onCerrar} ancho={540}>
      <div style={cuerpo}>
        {items.map((i, k) => (
          <div key={i.p.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8, paddingBottom: 8, borderBottom: '1px solid var(--line)' }}>
            <div style={{ flex: '1 1 160px' }}><strong style={{ fontWeight: 600 }}>{i.p.nombre}</strong><div style={{ fontSize: 11.5, color: '#5A6C81' }}>hay {num(i.p.disponible)} {i.p.unidad}</div></div>
            <label style={{ width: 70 }}><span style={rotulo}>Cantidad</span><input aria-label={`Cantidad de ${i.p.nombre}`} inputMode="decimal" value={i.cant} onChange={e => cambia(k, 'cant', e.target.value)} style={campo} /></label>
            <label style={{ width: 84 }}><span style={rotulo}>Precio</span><input aria-label={`Precio de ${i.p.nombre}`} inputMode="decimal" value={i.precio} onChange={e => cambia(k, 'precio', e.target.value)} style={campo} /></label>
            <button type="button" onClick={() => setItems(items.filter((_, j) => j !== k))} aria-label={`Quitar ${i.p.nombre}`} style={{ ...ico, marginBottom: 3 }}><X size={15} /></button>
          </div>
        ))}
        {prods.length === 0 ? <p style={{ margin: 0 }}>No hay productos para vender. Créalos con el tipo Venta.</p> : (
          <select aria-label="Agregar producto" value="" onChange={e => { const p = prods.find(y => y.id === e.target.value); if (p) setItems([...items, { p, cant: '1', precio: p.precio_venta ?? '' }]); }} style={campo}>
            <option value="">Agregar producto…</option>
            {prods.filter(p => !items.some(i => i.p.id === p.id)).map(p => <option key={p.id} value={p.id} disabled={p.disponible <= 0}>{p.nombre}{p.presentacion ? ` · ${p.presentacion}` : ''} — {p.disponible > 0 ? `${usd(p.precio_venta)}, hay ${num(p.disponible)}` : 'agotado'}</option>)}
          </select>
        )}
        <div>
          <label htmlFor="inv-quien" style={rotulo}>¿Quién compra? (opcional)</label>
          {pac ? <div style={{ display: 'flex', alignItems: 'center', padding: '4px 4px 4px 10px', borderRadius: 8, background: '#EFF6FC' }}><strong style={{ flex: 1, fontWeight: 600 }}>{pac.nombre} {pac.apellido}</strong><button type="button" onClick={() => { setPac(null); setQuien(''); }} aria-label="Quitar paciente" style={ico}><X size={14} /></button></div>
            : <input id="inv-quien" autoComplete="off" value={quien} onChange={e => setQuien(e.target.value)} placeholder="Busca al paciente o escribe un nombre" style={campo} />}
          {res.length > 0 && <div style={{ marginTop: 4, border: '1px solid var(--line)', borderRadius: 8, maxHeight: 150, overflowY: 'auto' }}>{res.map(r => <button type="button" key={r.id} className="ag-op" onClick={() => { setPac(r); setRes([]); }}>{r.nombre} {r.apellido}</button>)}</div>}
        </div>
        <Cuentas titulo="¿Cómo pagó?" lista={cuentas} v={cuenta} set={setCuenta} />
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 600 }}><span>Total</span><span>{usd(total)}</span></div>
        <Pie g={g} texto={total > 0 ? `Cobrar ${usd(total)}` : 'Cobrar'} onClick={guardar} />
      </div>
    </Ventana>
  );
}

export function ModalAnular({ m, onCerrar, onListo }) {
  const [nota, setNota] = useState('');
  const g = useGuardar(onListo);
  return (
    <Ventana titulo={m.tipo === 'venta' ? 'Anular venta' : 'Anular movimiento'} sub={m.producto} onCerrar={onCerrar} ancho={420}>
      <div style={cuerpo}>
        <p style={{ margin: 0 }}>{m.tipo === 'entrada' ? 'Se quita del stock lo que entró.' : 'Todo lo que salió en este movimiento regresa al stock.'}{m.caja_id && ' También se anula en Caja.'}</p>
        <Dato t="¿Por qué se anula?"><input autoFocus value={nota} onChange={e => setNota(e.target.value)} style={campo} /></Dato>
        <Pie g={g} texto="Anular" onClick={() => nota.trim() ? g.guardar(() => rpc('inv_anular', { p_grupo: m.grupo, p_nota: nota }), 'Movimiento anulado') : g.setError('Escribe por qué se anula.')} />
      </div>
    </Ventana>
  );
}

// Carga inicial pegando desde Excel. Cada fila se guarda por separado: si
// una falla, las demás quedan y se ve cuál corregir.
export function ModalCarga({ empresa, onCerrar, onListo }) {
  const [texto, setTexto] = useState('');
  const [tipo, setTipo] = useState('insumo');
  const [hechas, setHechas] = useState({});
  const [ocupado, setOcupado] = useState(false);
  const [creados, setCreados] = useState({});
  const filas = leerPegado(texto), malas = filas.filter(f => f.error).length;
  const guardar = async () => {
    setOcupado(true);
    const r = { ...hechas }, ids = { ...creados };
    for (let i = 0; i < filas.length; i++) {
      if (r[i] === 'ok') continue;
      const f = filas[i];
      try {
        if (!ids[i]) ids[i] = (await guardarProducto(null, { nombre: f.nombre, tipo, empresa, stock_minimo: f.minimo || 0, precio_venta: tipo === 'insumo' ? null : f.precio })).id;
        if (f.cantidad > 0) await rpc('inv_entrada', { p_producto: ids[i], p_cantidad: f.cantidad, p_costo_total: f.costo === null ? null : f.costo * f.cantidad, p_caduca: f.caduca, p_nota: 'Inventario inicial' });
        r[i] = 'ok';
      } catch (e) { r[i] = mensaje(e); }
      setHechas({ ...r }); setCreados({ ...ids });
    }
    setOcupado(false);
    if (filas.every((_, i) => r[i] === 'ok')) onListo(`${filas.length} productos cargados`);
  };
  const empezo = Object.keys(hechas).length > 0;
  return (
    <Ventana titulo="Carga masiva" sub={empresa === 'IMC' ? 'IMC' : 'Gmediq'} onCerrar={onCerrar} ancho={720}>
      <div style={cuerpo}>
        <p style={{ margin: 0, color: '#46596F' }}>Copia las filas desde Excel y pégalas aquí, con las columnas en este orden: <strong style={{ fontWeight: 600, color: 'var(--ink)' }}>nombre, cantidad, mínimo, costo por unidad, precio de venta, caduca</strong>. Solo el nombre es obligatorio.</p>
        <div role="group" aria-label="Tipo" style={{ display: 'flex', gap: 5 }}>{Object.entries(TIPOS).map(([k, n]) => <button type="button" key={k} aria-pressed={tipo === k} disabled={empezo} onClick={() => setTipo(k)} style={chip(tipo === k)}>{n}</button>)}</div>
        <textarea aria-label="Filas de Excel" rows={5} value={texto} disabled={empezo} onChange={e => setTexto(e.target.value)} style={{ ...campo, height: 'auto', padding: 10, fontFamily: 'monospace', fontSize: 12, resize: 'vertical' }} />
        {filas.length > 0 && <div style={{ maxHeight: 260, overflow: 'auto', border: '1px solid var(--line)', borderRadius: 8 }}><table className="inv-tabla"><thead><tr><th>Nombre</th><th className="der">Cantidad</th><th className="der">Mínimo</th><th className="der">Costo</th><th className="der">Precio</th><th>Caduca</th><th /></tr></thead><tbody>{filas.map((f, i) => <tr key={i}><td>{f.nombre}</td><td className="der">{num(f.cantidad)}</td><td className="der">{num(f.minimo)}</td><td className="der">{usd(f.costo)}</td><td className="der">{tipo === 'insumo' ? '—' : usd(f.precio)}</td><td>{f.caduca || '—'}</td><td style={{ color: hechas[i] === 'ok' ? '#17663F' : '#A01C1C' }}>{hechas[i] === 'ok' ? 'Guardado' : hechas[i] || f.error}</td></tr>)}</tbody></table></div>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={guardar} disabled={ocupado || !filas.length || malas > 0} style={{ ...btnPri, opacity: ocupado || !filas.length || malas ? .5 : 1 }}><Plus size={14} />{ocupado ? 'Guardando…' : empezo ? 'Reintentar las que fallaron' : `Cargar ${filas.length || ''} productos`}</button>
          {malas > 0 && <span style={{ alignSelf: 'center', color: '#A01C1C' }}>Corrige {malas} {malas === 1 ? 'fila' : 'filas'} primero.</span>}
          {empezo && !ocupado && <button type="button" onClick={onCerrar} style={btn}>Cerrar</button>}
        </div>
      </div>
    </Ventana>
  );
}
