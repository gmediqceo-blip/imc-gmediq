-- =====================================================================
--  Inventario: productos de venta e insumos, por lotes y con caducidad.
--
--  El stock no se escribe: es la suma de los movimientos. Nada se borra;
--  un error se corrige anulando, y queda registrado quién y por qué.
--  Vender descuenta el stock y registra el cobro en Caja a la vez.
--  Atender una cita descuenta los insumos del servicio.
--  Reversa: 20261218120000_inventario_REVERTIR.sql
-- =====================================================================
begin;

create table public.inv_productos (
  id            uuid primary key default gen_random_uuid(),
  nombre        text not null check (trim(nombre) <> ''),
  tipo          text not null default 'insumo' check (tipo in ('venta','insumo','ambos')),
  empresa       public.caja_empresa not null default 'IMC' check (empresa <> 'COMPARTIDO'),
  categoria     text,
  marca         text,
  presentacion  text,                      -- "frasco 250 ml", "caja x 100"
  unidad        text not null default 'unidad',
  codigo        text,
  precio_venta  numeric(10,2) check (precio_venta >= 0),
  stock_minimo  numeric(12,2) not null default 0 check (stock_minimo >= 0),
  activo        boolean not null default true,
  creado_por    uuid default auth.uid(),
  creado_en     timestamptz not null default now()
);
create unique index inv_productos_nombre on public.inv_productos (empresa, lower(trim(nombre)), coalesce(lower(trim(presentacion)),''));

create table public.inv_lotes (
  id          uuid primary key default gen_random_uuid(),
  producto_id uuid not null references public.inv_productos,
  lote        text,
  caduca      date,
  costo_unit  numeric(12,4) check (costo_unit >= 0),
  creado_en   timestamptz not null default now()
);
create index inv_lotes_producto on public.inv_lotes (producto_id);

create table public.inv_movimientos (
  id           uuid primary key default gen_random_uuid(),
  grupo        uuid not null default gen_random_uuid(),   -- una venta o una atención puede tener varias filas
  producto_id  uuid not null references public.inv_productos,
  lote_id      uuid references public.inv_lotes,
  tipo         text not null check (tipo in ('entrada','venta','uso','merma','ajuste')),
  cantidad     numeric(12,2) not null,                    -- con signo: entra +, sale -
  faltante     numeric(12,2) not null default 0,          -- insumo que la receta pedía y no había
  precio_unit  numeric(10,2),
  paciente_id  uuid references public.pacientes on delete set null,
  cita_id      uuid,
  servicio_id  uuid references public.agenda_servicios,
  caja_id      uuid references public.caja_movimientos,
  nota         text,
  anulado_en   timestamptz,
  anulado_por  uuid,
  anulado_nota text,
  creado_por   uuid default auth.uid(),
  creado_en    timestamptz not null default now()
);
create index inv_mov_producto on public.inv_movimientos (producto_id, creado_en desc);
create index inv_mov_grupo    on public.inv_movimientos (grupo);
create index inv_mov_cita     on public.inv_movimientos (cita_id) where cita_id is not null;
create index inv_mov_caja     on public.inv_movimientos (caja_id) where caja_id is not null;

-- Qué gasta cada servicio por sesión.
create table public.inv_consumos (
  servicio_id uuid not null references public.agenda_servicios on delete cascade,
  producto_id uuid not null references public.inv_productos on delete cascade,
  cantidad    numeric(12,2) not null check (cantidad > 0),
  primary key (servicio_id, producto_id)
);

insert into public.caja_categorias (nombre, tipo, orden)
select 'Venta de productos', 'ingreso', coalesce((select max(orden) from public.caja_categorias where tipo='ingreso'),0)+1
on conflict (nombre, tipo) do nothing;
insert into public.caja_categorias (nombre, tipo, naturaleza, costo_directo, orden)
select 'Compra de productos e insumos', 'egreso', 'variable', true, coalesce((select max(orden) from public.caja_categorias where tipo='egreso'),0)+1
on conflict (nombre, tipo) do nothing;

-- ---------- Permisos ----------
create function public.inv_es_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(rol_actual() = 'admin', false) or caja_es_gerente()
$$;
-- Administración maneja las dos empresas; el resto, solo la suya.
create function public.inv_ve(p_empresa public.caja_empresa) returns boolean language sql stable security definer set search_path = public as $$
  select inv_es_admin()
      or ((coalesce(rol_actual() in ('cosmetologa','secretaria'), false) or caja_es_miembro())
          and p_empresa = coalesce(caja_mi_empresa(), 'IMC'))
$$;
create function public.inv_acceso() returns text language sql stable security definer set search_path = public as $$
  select case when inv_es_admin() then 'admin' when inv_ve('IMC') or inv_ve('GMEDIQ') then 'equipo' end
$$;

alter table public.inv_productos   enable row level security;
alter table public.inv_lotes       enable row level security;
alter table public.inv_movimientos enable row level security;
alter table public.inv_consumos    enable row level security;
create policy inv_prod_ver  on public.inv_productos for select to authenticated using (inv_ve(empresa));
create policy inv_prod_adm  on public.inv_productos for insert to authenticated with check (inv_es_admin());
create policy inv_prod_edi  on public.inv_productos for update to authenticated using (inv_es_admin()) with check (inv_es_admin());
create policy inv_lotes_ver on public.inv_lotes for select to authenticated using (inv_es_admin());   -- tiene los costos
create policy inv_mov_ver   on public.inv_movimientos for select to authenticated
  using (exists (select 1 from public.inv_productos p where p.id = producto_id and inv_ve(p.empresa)));
create policy inv_con_ver   on public.inv_consumos for select to authenticated using (inv_acceso() is not null);
create policy inv_con_adm   on public.inv_consumos for all to authenticated using (inv_es_admin()) with check (inv_es_admin());
revoke all on public.inv_productos, public.inv_lotes, public.inv_movimientos, public.inv_consumos from anon, authenticated;
grant select, insert, update on public.inv_productos to authenticated;
grant select on public.inv_lotes, public.inv_movimientos to authenticated;   -- se escriben solo por las funciones
grant select, insert, update, delete on public.inv_consumos to authenticated;

-- ---------- Existencias ----------
create function public.inv_hoy() returns date language sql stable as $$ select (now() at time zone 'America/Guayaquil')::date $$;

create function public.inv_existencias()
returns table (producto_id uuid, disponible numeric, vencido numeric, proxima_caducidad date, valor numeric, lotes jsonb)
language sql stable security definer set search_path = public as $$
  with l as (
    select m.producto_id, x.id, x.lote, x.caduca, x.costo_unit, sum(m.cantidad) as queda
    from inv_movimientos m join inv_lotes x on x.id = m.lote_id join inv_productos p on p.id = m.producto_id
    where m.anulado_en is null and inv_ve(p.empresa)
    group by 1,2,3,4,5 having sum(m.cantidad) > 0)
  select l.producto_id,
    coalesce(sum(queda) filter (where caduca is null or caduca >= inv_hoy()), 0),
    coalesce(sum(queda) filter (where caduca < inv_hoy()), 0),
    min(caduca) filter (where caduca >= inv_hoy()),
    case when inv_es_admin() then round(sum(queda * coalesce(costo_unit,0)), 2) end,
    jsonb_agg(jsonb_build_object('lote', lote, 'caduca', caduca, 'queda', queda) order by caduca nulls last)
  from l group by 1
$$;

-- Saca del lote que caduca primero. Devuelve lo que no alcanzó a sacar.
create function public.inv_sacar(p_mov public.inv_movimientos, p_cantidad numeric, p_vencidos boolean)
returns numeric language plpgsql security definer set search_path = public as $$
declare r record; v_falta numeric := p_cantidad; v_toma numeric;
begin
  for r in
    select x.id, sum(m.cantidad) as queda from inv_lotes x join inv_movimientos m on m.lote_id = x.id and m.anulado_en is null
    where x.producto_id = p_mov.producto_id and (p_vencidos or x.caduca is null or x.caduca >= inv_hoy())
    group by x.id, x.caduca, x.creado_en having sum(m.cantidad) > 0 order by x.caduca nulls last, x.creado_en
  loop
    exit when v_falta <= 0;
    v_toma := least(v_falta, r.queda);
    insert into inv_movimientos (grupo, producto_id, lote_id, tipo, cantidad, precio_unit, paciente_id, cita_id, servicio_id, caja_id, nota, creado_por)
    values (p_mov.grupo, p_mov.producto_id, r.id, p_mov.tipo, -v_toma, p_mov.precio_unit, p_mov.paciente_id, p_mov.cita_id, p_mov.servicio_id, p_mov.caja_id, p_mov.nota, auth.uid());
    v_falta := v_falta - v_toma;
  end loop;
  return v_falta;
end $$;

create function public.inv_abrir(p_producto uuid) returns public.inv_productos
language plpgsql security definer set search_path = public as $$
declare p inv_productos;
begin
  select * into p from inv_productos where id = p_producto for update;   -- dos salidas a la vez hacen fila
  if p.id is null or not inv_ve(p.empresa) then raise exception 'No tienes permiso sobre ese producto.'; end if;
  return p;
end $$;

-- Llegó mercadería. Si se pagó, p_cuenta registra el egreso en Caja.
create function public.inv_entrada(p_producto uuid, p_cantidad numeric, p_costo_total numeric default null, p_lote text default null,
  p_caduca date default null, p_proveedor text default null, p_cuenta uuid default null, p_nota text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare p inv_productos := inv_abrir(p_producto); v_lote uuid; v_caja uuid; v_grupo uuid := gen_random_uuid();
begin
  if not coalesce(p_cantidad > 0, false) then raise exception 'La cantidad debe ser mayor que cero.'; end if;
  if p_costo_total < 0 then raise exception 'El costo no es válido.'; end if;
  if p_caduca < inv_hoy() then raise exception 'Esa fecha de caducidad ya pasó.'; end if;
  if p_cuenta is not null then
    if not coalesce(p_costo_total > 0, false) then raise exception 'Pon cuánto costó para registrarlo en Caja.'; end if;
    if not (caja_es_gerente() or (caja_es_miembro() and caja_mi_empresa() = p.empresa)) then raise exception 'No tienes permiso para registrar pagos en Caja.'; end if;
    if not exists (select 1 from caja_cuentas where id = p_cuenta and activa and tipo <> 'transito') then raise exception 'Elige un banco o efectivo.'; end if;
    insert into caja_movimientos (tipo, fecha, monto, cuenta_id, categoria_id, empresa, contraparte, descripcion, creado_por)
    values ('egreso', inv_hoy(), round(p_costo_total,2), p_cuenta, (select id from caja_categorias where nombre = 'Compra de productos e insumos' and tipo = 'egreso'),
      p.empresa, nullif(trim(p_proveedor),''), 'Compra: ' || trim_scale(p_cantidad)::text || ' ' || p.unidad || ' de ' || p.nombre, auth.uid())
    returning id into v_caja;
  end if;
  insert into inv_lotes (producto_id, lote, caduca, costo_unit) values (p.id, nullif(trim(p_lote),''), p_caduca, p_costo_total / p_cantidad) returning id into v_lote;
  insert into inv_movimientos (grupo, producto_id, lote_id, tipo, cantidad, caja_id, nota)
  values (v_grupo, p.id, v_lote, 'entrada', p_cantidad, v_caja, nullif(concat_ws(' · ', nullif(trim(p_proveedor),''), nullif(trim(p_nota),'')),''));
  return v_grupo;
end $$;

-- Venta: p_items = [{"producto": uuid, "cantidad": n, "precio": n}]. O se guarda todo, o nada.
create function public.inv_vender(p_items jsonb, p_cuenta uuid, p_paciente uuid default null, p_comprador text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare i record; p inv_productos; v_empresa caja_empresa; v_total numeric := 0; v_desc text := ''; v_caja uuid; v_grupo uuid := gen_random_uuid(); v_falta numeric; m inv_movimientos;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Agrega al menos un producto.'; end if;
  if (select count(*) <> count(distinct x->>'producto') from jsonb_array_elements(p_items) x) then raise exception 'Hay un producto repetido.'; end if;
  for i in select (x->>'producto')::uuid prod, (x->>'cantidad')::numeric cant, (x->>'precio')::numeric precio from jsonb_array_elements(p_items) x order by 1 loop
    p := inv_abrir(i.prod);
    if p.tipo = 'insumo' or not p.activo then raise exception '% no está a la venta.', p.nombre; end if;
    if not coalesce(i.cant > 0, false) or not coalesce(i.precio >= 0, false) then raise exception 'Revisa la cantidad y el precio de %.', p.nombre; end if;
    if v_empresa is not null and v_empresa <> p.empresa then raise exception 'No mezcles productos de IMC y Gmediq en una misma venta.'; end if;
    v_empresa := p.empresa; v_total := v_total + round(i.cant * i.precio, 2);
    v_desc := v_desc || case when v_desc = '' then '' else ', ' end || trim_scale(i.cant)::text || ' ' || p.nombre;
  end loop;
  if v_total <= 0 then raise exception 'El total debe ser mayor que cero. Para regalar o dar una muestra usa "Usar".'; end if;
  if not (caja_es_gerente() or (caja_es_miembro() and caja_mi_empresa() = v_empresa)) then raise exception 'No tienes permiso para cobrar en Caja.'; end if;
  if not exists (select 1 from caja_cuentas where id = p_cuenta and activa) then raise exception 'Elige cómo pagó.'; end if;
  insert into caja_movimientos (tipo, fecha, monto, cuenta_id, categoria_id, empresa, contraparte, descripcion, creado_por)
  values ('ingreso', inv_hoy(), v_total, p_cuenta, (select id from caja_categorias where nombre = 'Venta de productos' and tipo = 'ingreso'), v_empresa,
    coalesce((select trim(nombre||' '||coalesce(apellido,'')) from pacientes where id = p_paciente), nullif(trim(p_comprador),'')), 'Venta: ' || v_desc, auth.uid())
  returning id into v_caja;
  for i in select (x->>'producto')::uuid prod, (x->>'cantidad')::numeric cant, (x->>'precio')::numeric precio from jsonb_array_elements(p_items) x order by 1 loop
    m := null; m.grupo := v_grupo; m.producto_id := i.prod; m.tipo := 'venta'; m.precio_unit := i.precio; m.paciente_id := p_paciente; m.caja_id := v_caja; m.nota := nullif(trim(p_comprador),'');
    v_falta := inv_sacar(m, i.cant, false);
    if v_falta > 0 then
      raise exception 'No alcanza % : faltan %.', (select nombre from inv_productos where id = i.prod), trim_scale(v_falta)::text;
    end if;
  end loop;
  return v_grupo;
end $$;

-- Salida que no es venta: se usó, se dañó, caducó, muestra.
create function public.inv_salida(p_producto uuid, p_cantidad numeric, p_tipo text, p_nota text default null, p_paciente uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare p inv_productos := inv_abrir(p_producto); v_falta numeric; v_grupo uuid := gen_random_uuid(); m inv_movimientos;
begin
  if p_tipo not in ('uso','merma') then raise exception 'Tipo de salida no válido.'; end if;
  if not coalesce(p_cantidad > 0, false) then raise exception 'La cantidad debe ser mayor que cero.'; end if;
  if p_tipo = 'merma' and coalesce(trim(p_nota),'') = '' then raise exception 'Escribe qué pasó con el producto.'; end if;
  m.grupo := v_grupo; m.producto_id := p.id; m.tipo := p_tipo; m.nota := nullif(trim(p_nota),''); m.paciente_id := p_paciente;
  v_falta := inv_sacar(m, p_cantidad, p_tipo = 'merma');
  if v_falta > 0 then raise exception 'No hay tanto: faltan % de %.', trim_scale(v_falta)::text, p.nombre; end if;
  return v_grupo;
end $$;

-- Conteo físico: deja el total igual a lo contado y guarda la diferencia.
create function public.inv_contar(p_producto uuid, p_contado numeric, p_nota text default null)
returns numeric language plpgsql security definer set search_path = public as $$
declare p inv_productos := inv_abrir(p_producto); v_hay numeric; v_dif numeric; v_lote uuid; m inv_movimientos;
begin
  if not coalesce(p_contado >= 0, false) then raise exception 'Pon cuántos hay.'; end if;
  select coalesce(sum(cantidad),0) into v_hay from inv_movimientos where producto_id = p.id and anulado_en is null;
  v_dif := p_contado - v_hay;
  m.grupo := gen_random_uuid(); m.producto_id := p.id; m.tipo := 'ajuste';
  m.nota := concat_ws(' · ', 'Conteo: había ' || trim_scale(v_hay)::text || ', hay ' || trim_scale(p_contado)::text, nullif(trim(p_nota),''));
  if v_dif < 0 then
    perform inv_sacar(m, -v_dif, true);
  elsif v_dif > 0 then
    -- Lo que aparece de más va al último lote vigente, para no perder su costo ni su caducidad.
    select x.id into v_lote from inv_lotes x where x.producto_id = p.id and (x.caduca is null or x.caduca >= inv_hoy()) order by x.creado_en desc limit 1;
    if v_lote is null then insert into inv_lotes (producto_id) values (p.id) returning id into v_lote; end if;
    insert into inv_movimientos (grupo, producto_id, lote_id, tipo, cantidad, nota) values (m.grupo, p.id, v_lote, 'ajuste', v_dif, m.nota);
  end if;
  return v_dif;
end $$;

-- Anular: si tiene cobro o pago, se anula también en Caja, y al revés.
create function public.inv_marcar_anulado(p_grupo uuid, p_nota text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from inv_movimientos e where e.grupo = p_grupo and e.cantidad > 0 and e.anulado_en is null
             and (select coalesce(sum(m.cantidad),0) from inv_movimientos m where m.lote_id = e.lote_id and m.anulado_en is null) < e.cantidad) then
    raise exception 'Parte de ese producto ya se usó o se vendió. Corrige con un conteo en vez de anular la entrada.';
  end if;
  update inv_movimientos set anulado_en = now(), anulado_por = auth.uid(), anulado_nota = p_nota where grupo = p_grupo and anulado_en is null;
end $$;

create function public.inv_anular(p_grupo uuid, p_nota text)
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_caja uuid;
begin
  if coalesce(trim(p_nota),'') = '' then raise exception 'Escribe por qué se anula.'; end if;
  select m.*, p.empresa into r from inv_movimientos m join inv_productos p on p.id = m.producto_id where m.grupo = p_grupo and m.anulado_en is null limit 1;
  if r.id is null or not inv_ve(r.empresa) then raise exception 'No se encontró ese movimiento.'; end if;
  if not (inv_es_admin() or r.creado_por = auth.uid()) then raise exception 'Solo administración o quien lo registró puede anularlo.'; end if;
  if r.cita_id is not null then raise exception 'Salió de una cita atendida: cambia el estado de la cita y el insumo regresa solo.'; end if;
  perform inv_abrir(x.producto_id) from (select distinct producto_id from inv_movimientos where grupo = p_grupo order by 1) x;
  perform inv_marcar_anulado(p_grupo, trim(p_nota));
  if r.caja_id is not null then
    update caja_movimientos set anulado = true, motivo_anulacion = 'Inventario: ' || trim(p_nota), anulado_por = auth.uid(), anulado_en = now() where id = r.caja_id and not anulado;
  end if;
end $$;

create function public.inv_caja_anulada() returns trigger language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  for g in select distinct grupo from inv_movimientos where caja_id = new.id and anulado_en is null loop
    perform inv_marcar_anulado(g, 'Anulado en Caja: ' || coalesce(new.motivo_anulacion,''));
  end loop;
  return null;
end $$;
create trigger inv_caja_anulada after update of anulado on public.caja_movimientos
  for each row when (new.anulado and not old.anulado) execute function public.inv_caja_anulada();

-- ---------- Insumos por cita atendida ----------
-- Nunca impide atender: si falta insumo, lo anota como faltante.
create function public.inv_por_cita() returns trigger language plpgsql security definer set search_path = public as $$
declare r record; m inv_movimientos; v_falta numeric; v_id uuid := case when tg_op = 'DELETE' then old.id else new.id end;
  antes boolean := tg_op <> 'INSERT' and old.estado = 'atendida'; ahora boolean := tg_op <> 'DELETE' and new.estado = 'atendida' and new.tipo = 'cita';
begin
  if antes = ahora and (tg_op <> 'UPDATE' or new.servicio is not distinct from old.servicio) then return null; end if;
  begin
    if antes then
      update inv_movimientos set anulado_en = now(), anulado_por = auth.uid(), anulado_nota = 'La cita dejó de estar atendida' where cita_id = v_id and anulado_en is null;
    end if;
    if ahora then
      for r in select c.producto_id, c.cantidad, c.servicio_id from inv_consumos c join agenda_servicios s on s.id = c.servicio_id join inv_productos p on p.id = c.producto_id
               where s.codigo = new.servicio and p.activo order by c.producto_id loop
        perform 1 from inv_productos where id = r.producto_id for update;
        m := null; m.grupo := new.id; m.producto_id := r.producto_id; m.tipo := 'uso'; m.paciente_id := new.paciente_id; m.cita_id := new.id; m.servicio_id := r.servicio_id;
        v_falta := inv_sacar(m, r.cantidad, false);
        if v_falta > 0 then
          insert into inv_movimientos (grupo, producto_id, tipo, cantidad, faltante, paciente_id, cita_id, servicio_id) values (new.id, r.producto_id, 'uso', 0, v_falta, new.paciente_id, new.id, r.servicio_id);
        end if;
      end loop;
    end if;
  exception when others then raise warning 'inventario: %', sqlerrm;
  end;
  return null;
end $$;
create trigger inv_por_cita after insert or delete or update of estado, servicio on public.citas
  for each row execute function public.inv_por_cita();

-- Resumen del mes para administración: ventas, costo y consumo por servicio.
create function public.inv_resumen(p_desde date, p_hasta date, p_empresa public.caja_empresa)
returns table (clase text, nombre text, veces bigint, cantidad numeric, ingreso numeric, costo numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not inv_es_admin() then raise exception 'No autorizado'; end if;
  return query
  select case when m.tipo = 'venta' then 'venta' when m.servicio_id is not null then 'servicio' else m.tipo end,
    case when m.servicio_id is not null then s.nombre else p.nombre end, count(distinct m.grupo), sum(-m.cantidad),
    coalesce(sum(-m.cantidad * m.precio_unit) filter (where m.tipo = 'venta'), 0), round(coalesce(sum(-m.cantidad * l.costo_unit), 0), 2)
  from inv_movimientos m join inv_productos p on p.id = m.producto_id left join inv_lotes l on l.id = m.lote_id left join agenda_servicios s on s.id = m.servicio_id
  where m.anulado_en is null and p.empresa = p_empresa and m.tipo in ('venta','uso','merma') and (m.creado_en at time zone 'America/Guayaquil')::date between p_desde and p_hasta
  group by 1, 2 order by 1, 6 desc;
end $$;

revoke execute on function public.inv_sacar(public.inv_movimientos,numeric,boolean), public.inv_abrir(uuid), public.inv_marcar_anulado(uuid,text), public.inv_caja_anulada(), public.inv_por_cita() from public, anon, authenticated;
revoke execute on function public.inv_es_admin(), public.inv_ve(public.caja_empresa), public.inv_acceso(), public.inv_existencias(), public.inv_entrada(uuid,numeric,numeric,text,date,text,uuid,text),
  public.inv_vender(jsonb,uuid,uuid,text), public.inv_salida(uuid,numeric,text,text,uuid), public.inv_contar(uuid,numeric,text), public.inv_anular(uuid,text), public.inv_resumen(date,date,public.caja_empresa) from public, anon;
grant execute on function public.inv_es_admin(), public.inv_ve(public.caja_empresa), public.inv_acceso(), public.inv_existencias(), public.inv_entrada(uuid,numeric,numeric,text,date,text,uuid,text),
  public.inv_vender(jsonb,uuid,uuid,text), public.inv_salida(uuid,numeric,text,text,uuid), public.inv_contar(uuid,numeric,text), public.inv_anular(uuid,text), public.inv_resumen(date,date,public.caja_empresa) to authenticated;

commit;
