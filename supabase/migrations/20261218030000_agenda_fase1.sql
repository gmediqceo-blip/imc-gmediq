-- =====================================================================
--  Agenda nueva, fase 1.
--  Crea el catálogo (servicios, equipos, quién los hace), el horario y el
--  permiso "ve toda la agenda". A `citas` solo le AGREGA columnas y reglas:
--  no borra ni cambia ninguna cita existente.
--  Reversa: 20261218030000_agenda_fase1_REVERTIR.sql
-- =====================================================================
begin;

-- ---------- Catálogo ----------
create table public.agenda_equipos (
  id        uuid primary key default gen_random_uuid(),
  nombre    text not null unique,
  cantidad  int  not null default 1 check (cantidad > 0),
  activo    boolean not null default true,
  orden     int  not null default 0
);

-- `codigo` es lo que se guarda en citas.servicio. Los cinco códigos que ya
-- existían se conservan, así que las citas anteriores siguen siendo válidas.
create table public.agenda_servicios (
  id            uuid primary key default gen_random_uuid(),
  codigo        text not null unique,
  nombre        text not null,
  area          text not null check (area in ('estetica','medica','nutricion','fisioterapia')),
  duracion_min  int  not null default 60 check (duracion_min between 5 and 720),
  equipo_id     uuid references public.agenda_equipos,
  precio        numeric(10,2) check (precio >= 0),   -- referencial; el cobro sigue en Caja
  activo        boolean not null default true,
  orden         int  not null default 0
);

create table public.agenda_servicio_prof (
  servicio_id uuid not null references public.agenda_servicios on delete cascade,
  usuario_id  uuid not null references public.usuarios on delete cascade,
  primary key (servicio_id, usuario_id)
);

create table public.agenda_config (
  id          int primary key default 1 check (id = 1),
  hora_inicio time not null default '07:00',
  hora_fin    time not null default '19:00',
  dias        int[] not null default '{1,2,3,4,5,6}',   -- 1 = lunes … 7 = domingo
  check (hora_inicio < hora_fin)
);

-- Personal que ve y agenda para todos, además de admin y secretaria.
create table public.agenda_ven_todo (
  usuario_id uuid primary key references public.usuarios on delete cascade
);

-- ---------- Datos iniciales (editables desde la app por el administrador) ----------
insert into public.agenda_config default values;

insert into public.agenda_equipos (nombre, orden) values
  ('Diamond 4D',1),('EmZero',2),('Exilis',3),('Aquapure',4),('Celluma',5),('Head spa',6);

insert into public.agenda_servicios (codigo, nombre, area, duracion_min, equipo_id, precio, orden)
select v.codigo, v.nombre, v.area, v.dur, e.id, v.precio, v.orden
from (values
  ('depilacion_laser',   'Depilación láser',           'estetica',     60, 'Diamond 4D', null,  1),
  ('aparatologia',       'EmZero',                     'estetica',     30, 'EmZero',     50,    2),
  ('exilis_corporal',    'Exilis corporal',            'estetica',     60, 'Exilis',     65,    3),
  ('exilis_facial',      'Exilis facial',              'estetica',     45, 'Exilis',     50,    4),
  ('maderoterapia',      'Maderoterapia',              'estetica',     60, null,         null,  5),
  ('drenaje_linfatico',  'Drenaje linfático',          'estetica',     60, null,         null,  6),
  ('masaje_tonificante', 'Masaje tonificante',         'estetica',     60, null,         null,  7),
  ('limpieza_aquapure',  'Limpieza facial Aquapure',   'estetica',     60, 'Aquapure',   80,    8),
  ('celluma',            'Celluma',                    'estetica',     30, 'Celluma',    20,    9),
  ('head_spa',           'Head spa',                   'estetica',     60, 'Head spa',   80,   10),
  ('consulta_medica',    'Consulta médica',            'medica',       60, null,         null, 11),
  ('nutricion',          'Consulta de nutrición',      'nutricion',    60, null,         null, 12),
  ('valoracion_fisio',   'Valoración fisioterapéutica','fisioterapia', 60, null,         null, 13)
) as v(codigo, nombre, area, dur, equipo, precio, orden)
left join public.agenda_equipos e on e.nombre = v.equipo;

insert into public.agenda_servicio_prof (servicio_id, usuario_id)
select s.id, u.id from public.agenda_servicios s join public.usuarios u on u.activo
where (s.area = 'estetica'     and u.rol = 'cosmetologa')
   or (s.codigo in ('aparatologia','drenaje_linfatico') and u.rol = 'fisioterapeuta')
   or (s.area = 'medica'       and u.rol in ('medico','admin'))
   or (s.area = 'nutricion'    and u.rol = 'nutricionista')
   or (s.area = 'fisioterapia' and u.rol = 'fisioterapeuta');

-- Las cosmetólogas ya veían toda la agenda: se conserva y se puede quitar en Ajustes.
insert into public.agenda_ven_todo (usuario_id)
select id from public.usuarios where rol = 'cosmetologa' and activo;

-- Tratamientos que faltaban para poder registrar las sesiones en Cosmetología.
insert into public.tratamientos_cosmetologia (nombre, descripcion, icono, orden)
select v.nombre, v.descripcion, v.icono, v.orden from (values
  ('Exilis corporal',          'Radiofrecuencia corporal',       '✨', 3),
  ('Exilis facial',            'Radiofrecuencia facial',         '✨', 4),
  ('Maderoterapia',            'Masaje con instrumentos de madera','🪵', 5),
  ('Drenaje linfático',        'Drenaje linfático manual',       '💧', 6),
  ('Limpieza facial Aquapure', 'Limpieza facial con Aquapure',   '💦', 7),
  ('Celluma',                  'Terapia de luz',                 '💡', 8),
  ('Head spa',                 'Tratamiento capilar',            '💆', 9)
) as v(nombre, descripcion, icono, orden)
where not exists (select 1 from public.tratamientos_cosmetologia t where lower(t.nombre) = lower(v.nombre));

-- ---------- Citas: columnas nuevas ----------
alter table public.citas add column tipo text not null default 'cita' check (tipo in ('cita','bloqueo'));
alter table public.citas add column serie_id uuid;          -- citas creadas juntas al repetir
alter table public.citas alter column servicio drop not null;
alter table public.citas add constraint citas_tipo_datos check
  ((tipo = 'bloqueo' and paciente_id is null and profesional_id is not null) or (tipo = 'cita' and servicio is not null));
alter table public.citas add constraint citas_servicio_fkey
  foreign key (servicio) references public.agenda_servicios (codigo) on update cascade;
create index citas_fecha_prof on public.citas (fecha, profesional_id);
create index citas_paciente   on public.citas (paciente_id, fecha);

-- ---------- Permisos ----------
create or replace function public.agenda_ve_todo()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.rol_actual() in ('admin','secretaria'), false)
      or (public.rol_actual() is not null and exists (select 1 from public.agenda_ven_todo where usuario_id = auth.uid()))
$$;

drop policy citas_select on public.citas;
drop policy citas_insert on public.citas;
drop policy citas_update on public.citas;
drop policy citas_delete on public.citas;
create policy citas_select on public.citas for select to authenticated
  using (public.agenda_ve_todo() or (public.rol_actual() is not null and profesional_id = auth.uid()));
create policy citas_insert on public.citas for insert to authenticated
  with check (public.agenda_ve_todo() or (public.rol_actual() is not null and profesional_id = auth.uid()));
create policy citas_update on public.citas for update to authenticated
  using (public.agenda_ve_todo() or (public.rol_actual() is not null and profesional_id = auth.uid()))
  with check (public.agenda_ve_todo() or (public.rol_actual() is not null and profesional_id = auth.uid()));
-- Una cita se cancela, no se borra. Solo el admin borra citas; los bloqueos los quita quien los maneja.
create policy citas_delete on public.citas for delete to authenticated
  using (public.rol_actual() = 'admin'
     or (tipo = 'bloqueo' and (public.agenda_ve_todo() or (public.rol_actual() is not null and profesional_id = auth.uid()))));

alter table public.agenda_equipos       enable row level security;
alter table public.agenda_servicios     enable row level security;
alter table public.agenda_servicio_prof enable row level security;
alter table public.agenda_config        enable row level security;
alter table public.agenda_ven_todo      enable row level security;
create policy agenda_equipos_ver   on public.agenda_equipos       for select to authenticated using (public.rol_actual() is not null);
create policy agenda_servicios_ver on public.agenda_servicios     for select to authenticated using (true);  -- el paciente ve el nombre en su app
create policy agenda_sp_ver        on public.agenda_servicio_prof for select to authenticated using (public.rol_actual() is not null);
create policy agenda_config_ver    on public.agenda_config        for select to authenticated using (public.rol_actual() is not null);
create policy agenda_vt_ver        on public.agenda_ven_todo      for select to authenticated using (public.rol_actual() is not null);
create policy agenda_equipos_adm   on public.agenda_equipos       for all to authenticated using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');
create policy agenda_servicios_adm on public.agenda_servicios     for all to authenticated using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');
create policy agenda_sp_adm        on public.agenda_servicio_prof for all to authenticated using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');
create policy agenda_config_adm    on public.agenda_config        for all to authenticated using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');
create policy agenda_vt_adm        on public.agenda_ven_todo      for all to authenticated using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');
revoke all on public.agenda_equipos, public.agenda_servicios, public.agenda_servicio_prof, public.agenda_config, public.agenda_ven_todo from anon;
grant select, insert, update, delete on public.agenda_equipos, public.agenda_servicios, public.agenda_servicio_prof, public.agenda_config, public.agenda_ven_todo to authenticated;

-- ---------- Control de choques ----------
-- Devuelve el motivo del choque, o null si el horario está libre. No nombra pacientes.
create or replace function public.agenda_choque(
  p_id uuid, p_fecha date, p_hora time, p_dur int, p_prof uuid, p_servicio text, p_paciente uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  a int := extract(epoch from p_hora)::int / 60;
  b int := a + coalesce(p_dur, 60);
  c record; v_eq uuid; v_eq_nombre text; v_cant int; v_usados int; v_cuando text;
begin
  select ci.hora, ci.duracion, trim(u.nombre) || ' ' || trim(u.apellido) as prof into c
  from citas ci left join usuarios u on u.id = ci.profesional_id
  where ci.fecha = p_fecha and ci.id is distinct from p_id and coalesce(ci.estado,'') <> 'cancelada'
    and ci.profesional_id = p_prof
    and extract(epoch from ci.hora)::int/60 < b and extract(epoch from ci.hora)::int/60 + coalesce(ci.duracion,60) > a
  order by ci.hora limit 1;
  v_cuando := to_char(p_fecha, 'DD/MM/YYYY');
  if found then
    return format('%s ya tiene ocupado ese horario el %s, de %s a %s.', c.prof, v_cuando,
      to_char(c.hora,'HH24:MI'), to_char(c.hora + make_interval(mins => coalesce(c.duracion,60)),'HH24:MI'));
  end if;

  select e.id, e.nombre, e.cantidad into v_eq, v_eq_nombre, v_cant
  from agenda_servicios s join agenda_equipos e on e.id = s.equipo_id where s.codigo = p_servicio;
  if v_eq is not null then
    select count(*) into v_usados from citas ci join agenda_servicios s on s.codigo = ci.servicio
    where ci.fecha = p_fecha and ci.id is distinct from p_id and coalesce(ci.estado,'') <> 'cancelada' and s.equipo_id = v_eq
      and extract(epoch from ci.hora)::int/60 < b and extract(epoch from ci.hora)::int/60 + coalesce(ci.duracion,60) > a;
    if v_usados >= v_cant then
      return format('El equipo %s ya está en uso a esa hora el %s.', v_eq_nombre, v_cuando);
    end if;
  end if;

  if p_paciente is not null and exists (
    select 1 from citas ci where ci.fecha = p_fecha and ci.id is distinct from p_id and coalesce(ci.estado,'') <> 'cancelada'
      and ci.paciente_id = p_paciente
      and extract(epoch from ci.hora)::int/60 < b and extract(epoch from ci.hora)::int/60 + coalesce(ci.duracion,60) > a) then
    return format('El paciente ya tiene otra cita a esa hora el %s.', v_cuando);
  end if;
  return null;
end $$;

create or replace function public.agenda_validar()
returns trigger language plpgsql security definer set search_path = public as $$
declare v text;
begin
  if coalesce(new.estado,'') = 'cancelada' then return new; end if;
  if tg_op = 'UPDATE' then
    -- Cambiar solo el estado o las notas no vuelve a revisar el horario.
    if (new.fecha, new.hora, new.duracion, new.profesional_id, new.servicio, new.paciente_id)
       is not distinct from (old.fecha, old.hora, old.duracion, old.profesional_id, old.servicio, old.paciente_id)
       and coalesce(old.estado,'') <> 'cancelada' then
      return new;
    end if;
  end if;
  if coalesce(new.duracion, 60) < 5 then raise exception 'La duración no es válida.'; end if;
  if extract(epoch from new.hora)::int/60 + coalesce(new.duracion,60) > 1440 then
    raise exception 'La cita no puede terminar después de medianoche.';
  end if;
  -- Dos personas agendando a la vez el mismo día hacen fila aquí.
  perform pg_advisory_xact_lock(hashtext('agenda'), new.fecha - date '2000-01-01');
  v := public.agenda_choque(new.id, new.fecha, new.hora, new.duracion, new.profesional_id, new.servicio, new.paciente_id);
  if v is not null then raise exception '%', v using errcode = '23P01'; end if;
  return new;
end $$;
create trigger agenda_validar before insert or update on public.citas
  for each row execute function public.agenda_validar();

-- Primer espacio libre en los próximos 60 días, dentro del horario de atención.
create or replace function public.agenda_primer_libre(
  p_desde date, p_dur int, p_prof uuid, p_servicio text, p_paciente uuid default null, p_id uuid default null)
returns table (fecha date, hora time) language plpgsql stable security definer set search_path = public as $$
declare
  cfg agenda_config; ahora timestamp := now() at time zone 'America/Guayaquil';
  d date := greatest(p_desde, ahora::date); i int; m int; fin int; ini int;
begin
  if public.rol_actual() is null or not (public.agenda_ve_todo() or p_prof = auth.uid()) then
    raise exception 'No autorizado';
  end if;
  select * into cfg from agenda_config where id = 1;
  ini := extract(epoch from cfg.hora_inicio)::int/60; fin := extract(epoch from cfg.hora_fin)::int/60;
  for i in 0..60 loop
    if extract(isodow from d + i)::int = any (cfg.dias) then
      m := ini;
      while m + p_dur <= fin loop
        if (d + i) + make_interval(mins => m) >= ahora
           and public.agenda_choque(p_id, d + i, time '00:00' + make_interval(mins => m), p_dur, p_prof, p_servicio, p_paciente) is null then
          fecha := d + i; hora := time '00:00' + make_interval(mins => m); return next; return;
        end if;
        m := m + 30;
      end loop;
    end if;
  end loop;
end $$;

revoke execute on function public.agenda_choque(uuid,date,time,int,uuid,text,uuid) from public, anon, authenticated;
revoke execute on function public.agenda_validar() from public, anon, authenticated;
revoke execute on function public.agenda_ve_todo() from public, anon;
revoke execute on function public.agenda_primer_libre(date,int,uuid,text,uuid,uuid) from public, anon;
grant execute on function public.agenda_ve_todo() to authenticated;
grant execute on function public.agenda_primer_libre(date,int,uuid,text,uuid,uuid) to authenticated;

-- "Hoy" en Ecuador, no en UTC: si no, desde las 19:00 no se podía corregir la sesión del día.
drop policy est_ses_editar on public.est_sesiones;
create policy est_ses_editar on public.est_sesiones for update to authenticated
  using (public.rol_actual() = 'admin' or (public.rol_actual() = 'cosmetologa' and creado_por = auth.uid()
         and fecha = (now() at time zone 'America/Guayaquil')::date))
  with check (public.rol_actual() = 'admin' or (public.rol_actual() = 'cosmetologa' and creado_por = auth.uid()));

commit;
