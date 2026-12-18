-- Vuelve a la versión anterior, en la que ganaba la app.
begin;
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
  select g.id, cfg.profesional_id, g.fecha, g.hora, g.duracion, g.titulo, g.ocupa and g.titulo !~* 'cancel|reagend|no vino'
  from _g g where g.vivo and g.fecha is not null and g.id !~ '^imc[0-9a-f]{32}$' and not exists (select 1 from _c c where c.ev = g.id)
  on conflict (evento_id) do update set (profesional_id, fecha, hora, duracion, titulo, ocupa)
    = (excluded.profesional_id, excluded.fecha, excluded.hora, excluded.duracion, excluded.titulo, excluded.ocupa);

  -- 2) Lo que alguien (o el robot) cambió en Google sobre una cita de la app.
  for r in select c.id, c.tipo, g.vivo, g.fecha, g.hora, g.duracion, e.fecha as ef, e.hora as eh, e.duracion as ed, c.fecha as cf, c.hora as ch, c.duracion as cd
           from agenda_google_envios e join _c c on c.id = e.cita_id join _g g on g.id = e.evento_id
           where c.va and c.estado in ('pendiente','confirmada','bloqueo')
  loop
    if not r.vivo then
      if r.tipo = 'bloqueo' then delete from citas where id = r.id;
      else update citas set estado = 'cancelada', notas = concat_ws(' · ', nullif(notas,''), 'Cancelada desde Google Calendar') where id = r.id; end if;
      delete from agenda_google_envios where cita_id = r.id;
      update _c set va = false where id = r.id;
    elsif (r.fecha, r.hora, r.duracion) is distinct from (r.ef, r.eh, r.ed) and (r.cf, r.ch, r.cd) = (r.ef, r.eh, r.ed) then
      begin
        update citas set fecha = r.fecha, hora = r.hora, duracion = r.duracion where id = r.id;
        update _c set fecha = r.fecha, hora = r.hora, duracion = r.duracion, va = r.fecha between hoy and p_hasta where id = r.id;
      exception when others then null;  -- choca con otra cita: se queda como está en la app y abajo se corrige Google
      end;
    end if;
  end loop;

  -- 3) Lo que hay que escribir en Google.
  for r in select c.id, c.ev, c.fecha, c.hora, c.duracion, g.id as gid, coalesce(g.vivo,false) as vivo, e.cita_id is not null as enviada,
             case when c.tipo = 'bloqueo' then concat_ws(' - ','BLOQUEADO', nullif(trim(x.notas),''))
                  else concat_ws(' - ', trim(p.nombre||' '||coalesce(p.apellido,'')), s.nombre) || coalesce(' ('||split_part(trim(u.nombre),' ',1)||')','') end as titulo,
             g.titulo as gt, g.fecha as gf, g.hora as gh, g.duracion as gd
           from _c c join citas x on x.id = c.id left join pacientes p on p.id = x.paciente_id left join usuarios u on u.id = x.profesional_id
             left join agenda_servicios s on s.codigo = x.servicio left join _g g on g.id = c.ev left join agenda_google_envios e on e.cita_id = c.id
           where c.va
  loop
    r.titulo := trim(regexp_replace(r.titulo,'\s+',' ','g'));
    if r.vivo and (r.titulo, r.fecha, r.hora, r.duracion) = (r.gt, r.gf, r.gh, r.gd) then
      insert into agenda_google_envios values (r.id, r.ev, r.fecha, r.hora, r.duracion)
      on conflict (cita_id) do update set (evento_id, fecha, hora, duracion) = (excluded.evento_id, excluded.fecha, excluded.hora, excluded.duracion);
    else
      metodo := case when r.gid is null and not r.enviada then 'POST' else 'PATCH' end; evento := r.ev;
      cuerpo := jsonb_build_object('summary', r.titulo, 'status', 'confirmed',
        'start', jsonb_build_object('dateTime', to_char(r.fecha + r.hora,'YYYY-MM-DD"T"HH24:MI:SS')||'-05:00', 'timeZone','America/Guayaquil'),
        'end', jsonb_build_object('dateTime', to_char(r.fecha + r.hora + make_interval(mins => r.duracion),'YYYY-MM-DD"T"HH24:MI:SS')||'-05:00', 'timeZone','America/Guayaquil'))
        || case when metodo = 'POST' then jsonb_build_object('id', r.ev, 'description','Cita creada en IMC360') else '{}' end;
      return next;
    end if;
  end loop;
  for r in select g.id, c.id as cita from _g g left join _c c on c.ev = g.id
           where g.vivo and g.fecha >= hoy and coalesce(c.va,false) = false and coalesce(c.fecha,hoy) <= p_hasta
             and (c.id is not null and coalesce(c.fecha,hoy) >= hoy or (c.id is null and g.id ~ '^imc[0-9a-f]{32}$'))
  loop
    delete from agenda_google_envios where cita_id = r.cita;
    metodo := 'DELETE'; evento := r.id; cuerpo := '{}'; return next;
  end loop;

  update agenda_google_config set ultima = now() where id = 1;
end $$;
alter table public.agenda_google_envios drop column titulo, drop column titulo_google;
commit;
