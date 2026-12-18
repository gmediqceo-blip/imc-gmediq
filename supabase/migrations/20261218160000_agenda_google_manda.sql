-- =====================================================================
--  Sincronización con Google: lo que se cambia en Google se respeta.
--  * Mover o alargar en Google mueve la cita en la app, aunque se cruce.
--  * El título escrito en Google ya no se reemplaza; "CANCELÓ" y "NO VINO"
--    cambian el estado de la cita en la app.
--  * "No asistió" en la app se ve en Google como "NO VINO".
--  * La app solo escribe en Google lo que cambió en la app.
--  Reversa: 20261218160000_agenda_google_manda_REVERTIR.sql
-- =====================================================================
begin;

alter table public.agenda_google_envios add column titulo text, add column titulo_google text;
-- '' obliga a reescribir una vez los títulos ya enviados, para que recuperen el número de sesión.
update public.agenda_google_envios e set titulo = '', titulo_google = null;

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
  -- Lo que se mueve en Google manda, aunque se cruce con otra cita. Solo lo activa agenda_google_sync.
  if coalesce(current_setting('imc.desde_google', true),'') = 'si' then return new; end if;
  -- Dos personas agendando a la vez el mismo día hacen fila aquí.
  perform pg_advisory_xact_lock(hashtext('agenda'), new.fecha - date '2000-01-01');
  -- La cita reemplaza al evento de Google del que salió: no choca con él.
  if new.google_evento is not null then delete from agenda_google where evento_id = new.google_evento; end if;
  v := public.agenda_choque(new.id, new.fecha, new.hora, new.duracion, new.profesional_id, new.servicio, new.paciente_id);
  if v is not null then raise exception '%', v using errcode = '23P01'; end if;
  return new;
end $$;

create or replace function public.agenda_google_sync(p_desde date, p_hasta date, p_google jsonb)
returns table (metodo text, evento text, cuerpo jsonb)
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  cfg agenda_google_config; hoy date := (now() at time zone 'America/Guayaquil')::date; r record;
  c_cancelo constant text := 'cancel[oóÓ]([^[:alpha:]]|$)';   -- "CANCELÓ"; no "CANCELADO", que suele ser pagado
  c_novino  constant text := 'no vino|no asisti';
  clave text := coalesce(nullif(current_setting('request.headers', true),'')::jsonb ->> 'x-imc-clave','');
begin
  select * into cfg from agenda_google_config where id = 1;
  if cfg.clave_hash is null or clave = '' or encode(sha256(convert_to(clave,'utf8')),'hex') <> cfg.clave_hash then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  -- Una respuesta incompleta nunca debe tomarse como "ya no hay citas".
  if jsonb_typeof(p_google -> 'items') is distinct from 'array' then raise exception 'Respuesta de Google no válida'; end if;
  if p_google ? 'nextPageToken' then raise exception 'La respuesta de Google vino incompleta'; end if;
  if p_desde > hoy or p_hasta < hoy then raise exception 'Rango no válido'; end if;
  perform pg_advisory_xact_lock(hashtext('agenda_google'));

  create temp table _g on commit drop as
  select x.id, x.vivo, x.titulo, x.ini::date as fecha, x.ini::time as hora,
         least(greatest((extract(epoch from x.fin - x.ini)/60)::int, 5), 1440 - (extract(epoch from x.ini::time)/60)::int) as duracion, x.ocupa
  from (select i ->> 'id' as id, i ->> 'status' <> 'cancelled' as vivo, coalesce(nullif(trim(regexp_replace(i ->> 'summary','\s+',' ','g')),''),'Ocupado') as titulo,
          coalesce((i #>> '{start,dateTime}')::timestamptz at time zone 'America/Guayaquil', (i #>> '{start,date}')::timestamp) as ini,
          coalesce((i #>> '{end,dateTime}')::timestamptz at time zone 'America/Guayaquil', (i #>> '{end,date}')::timestamp) as fin,
          coalesce(i ->> 'transparency','') <> 'transparent' as ocupa
        from jsonb_array_elements(p_google -> 'items') i) x;

  create temp table _c on commit drop as
  select c.id, coalesce(c.google_evento, 'imc' || replace(c.id::text,'-','')) as ev, c.fecha, c.hora, coalesce(c.duracion,60) as duracion, c.estado, c.tipo,
         (c.fecha between hoy and p_hasta and coalesce(c.estado,'') <> 'cancelada'
           and (s.area = 'estetica' or (c.tipo = 'bloqueo' and c.profesional_id = cfg.profesional_id))) as va
  from citas c left join agenda_servicios s on s.codigo = c.servicio;

  -- 1) Lo anotado directamente en Google.
  delete from agenda_google a where a.fecha between p_desde and p_hasta
    and not exists (select 1 from _g g where g.id = a.evento_id and g.vivo);
  delete from agenda_google a where exists (select 1 from _c c where c.ev = a.evento_id);
  insert into agenda_google (evento_id, profesional_id, fecha, hora, duracion, titulo, ocupa)
  select g.id, cfg.profesional_id, g.fecha, g.hora, g.duracion, g.titulo, g.ocupa and g.titulo !~* (c_cancelo || '|reagend|' || c_novino)
  from _g g where g.vivo and g.fecha is not null and g.id !~ '^imc[0-9a-f]{32}$' and not exists (select 1 from _c c where c.ev = g.id)
    and not exists (select 1 from agenda_google_envios e where e.evento_id = g.id)   -- era de una cita que se borró en la app: abajo se borra
  on conflict (evento_id) do update set (profesional_id, fecha, hora, duracion, titulo, ocupa)
    = (excluded.profesional_id, excluded.fecha, excluded.hora, excluded.duracion, excluded.titulo, excluded.ocupa);

  -- 2) Lo que alguien (o el robot) cambió en Google sobre una cita de la app. Google manda.
  for r in select c.id, c.tipo, c.estado, g.vivo, g.titulo, g.fecha, g.hora, g.duracion, e.titulo_google, e.fecha as ef, e.hora as eh, e.duracion as ed, c.fecha as cf, c.hora as ch, c.duracion as cd
           from agenda_google_envios e join _c c on c.id = e.cita_id join _g g on g.id = e.evento_id
           where c.va
  loop
    if not r.vivo then
      -- Una cita ya atendida no se pierde por borrarla en Google.
      continue when r.estado not in ('pendiente','confirmada','bloqueo');
      if r.tipo = 'bloqueo' then delete from citas where id = r.id;
      else update citas set estado = 'cancelada', notas = concat_ws(' · ', nullif(notas,''), 'Cancelada desde Google Calendar') where id = r.id; end if;
      delete from agenda_google_envios where cita_id = r.id;
      update _c set va = false where id = r.id;
      continue;
    end if;
    if (r.fecha, r.hora, r.duracion) is distinct from (r.ef, r.eh, r.ed) and (r.cf, r.ch, r.cd) = (r.ef, r.eh, r.ed) then
      begin
        perform set_config('imc.desde_google', 'si', true);
        update citas set fecha = r.fecha, hora = r.hora, duracion = r.duracion where id = r.id;
        update _c set fecha = r.fecha, hora = r.hora, duracion = r.duracion, va = r.fecha between hoy and p_hasta where id = r.id;
      exception when others then null;  -- horario imposible: abajo se corrige Google
      end;
      perform set_config('imc.desde_google', '', true);
    end if;
    -- El equipo anota "CANCELÓ CITA" o "NO VINO" en el título.
    if r.tipo = 'cita' and r.estado in ('pendiente','confirmada') and r.titulo is distinct from r.titulo_google then
      if r.titulo ~* c_cancelo then
        update citas set estado = 'cancelada', notas = concat_ws(' · ', nullif(notas,''), 'Cancelada desde Google Calendar') where id = r.id;
        delete from agenda_google_envios where cita_id = r.id;
        update _c set va = false, estado = 'cancelada' where id = r.id;
      elsif r.titulo ~* c_novino then
        update citas set estado = 'no_asistio' where id = r.id;
        update _c set estado = 'no_asistio' where id = r.id;
      end if;
    end if;
  end loop;

  -- 3) Lo que hay que escribir en Google: solo lo que cambió en la app.
  --    El título que alguien escribió en Google se respeta.
  for r in select z.*, not z.vivo or (z.fecha, z.hora, z.duracion) is distinct from (z.gf, z.gh, z.gd) as va_hora,
             z.titulo is distinct from z.gt and (not z.vivo or (z.enviada and z.et is distinct from z.titulo and not (z.estado = 'no_asistio' and z.gt ~* c_novino))
               or (z.estado in ('pendiente','confirmada') and z.gt ~* (c_cancelo || '|' || c_novino))) as va_titulo
           from (
             select c.id, c.ev, c.fecha, c.hora, c.duracion, c.estado, g.id as gid, coalesce(g.vivo,false) as vivo, e.cita_id is not null as enviada, e.titulo as et,
               trim(regexp_replace(case when c.tipo = 'bloqueo' then concat_ws(' - ','BLOQUEADO', nullif(trim(x.notas),''))
                  else concat_ws(' - ', trim(p.nombre||' '||coalesce(p.apellido,'')), s.nombre) || coalesce(' '||substring(x.notas from '\m[0-9]{1,2}/[0-9]{1,2}\M'),'')
                       || coalesce(' ('||split_part(trim(u.nombre),' ',1)||')','') || case when c.estado = 'no_asistio' then ' - NO VINO' else '' end end,'\s+',' ','g')) as titulo,
               g.titulo as gt, g.fecha as gf, g.hora as gh, g.duracion as gd
             from _c c join citas x on x.id = c.id left join pacientes p on p.id = x.paciente_id left join usuarios u on u.id = x.profesional_id
               left join agenda_servicios s on s.codigo = x.servicio left join _g g on g.id = c.ev left join agenda_google_envios e on e.cita_id = c.id
             where c.va) z
  loop
    continue when r.gid is not null and not r.vivo and r.enviada and r.estado not in ('pendiente','confirmada','bloqueo');   -- atendida y borrada en Google: no se vuelve a crear
    if not r.va_hora and not r.va_titulo then
      insert into agenda_google_envios (cita_id, evento_id, fecha, hora, duracion, titulo, titulo_google) values (r.id, r.ev, r.fecha, r.hora, r.duracion, r.titulo, r.gt)
      on conflict (cita_id) do update set (evento_id, fecha, hora, duracion, titulo, titulo_google)
        = (excluded.evento_id, excluded.fecha, excluded.hora, excluded.duracion, excluded.titulo, excluded.titulo_google);
    else
      metodo := case when r.gid is null and not r.enviada then 'POST' else 'PATCH' end; evento := r.ev;
      cuerpo := case when r.vivo then '{}'::jsonb else jsonb_build_object('status','confirmed') end
        || case when r.va_titulo then jsonb_build_object('summary', r.titulo) else '{}' end
        || case when r.va_hora then jsonb_build_object(
          'start', jsonb_build_object('dateTime', to_char(r.fecha + r.hora,'YYYY-MM-DD"T"HH24:MI:SS')||'-05:00', 'timeZone','America/Guayaquil'),
          'end', jsonb_build_object('dateTime', to_char(r.fecha + r.hora + make_interval(mins => r.duracion),'YYYY-MM-DD"T"HH24:MI:SS')||'-05:00', 'timeZone','America/Guayaquil')) else '{}' end
        || case when metodo = 'POST' then jsonb_build_object('id', r.ev, 'description','Cita creada en IMC360') else '{}' end;
      return next;
    end if;
  end loop;
  -- Lo que el equipo dejó anotado como "CANCELÓ" se queda a la vista.
  for r in select g.id, c.id as cita from _g g left join _c c on c.ev = g.id
             left join agenda_google_envios e on e.evento_id = g.id and c.id is null
           where g.vivo and (c.id is null or g.titulo !~* c_cancelo) and g.fecha >= hoy and coalesce(c.va,false) = false and coalesce(c.fecha,hoy) <= p_hasta
             and (c.id is not null and coalesce(c.fecha,hoy) >= hoy or (c.id is null and (g.id ~ '^imc[0-9a-f]{32}$' or e.cita_id is not null)))
  loop
    delete from agenda_google_envios where cita_id = r.cita;
    metodo := 'DELETE'; evento := r.id; cuerpo := '{}'; return next;
  end loop;

  -- Cita borrada en la app y ya borrada en Google: no queda nada por recordar.
  delete from agenda_google_envios e where not exists (select 1 from citas c where c.id = e.cita_id)
    and exists (select 1 from _g g where g.id = e.evento_id and not g.vivo);

  update agenda_google_config set ultima = now() where id = 1;
end $$;

commit;
