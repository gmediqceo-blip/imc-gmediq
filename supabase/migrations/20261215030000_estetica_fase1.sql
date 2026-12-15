-- =====================================================================
--  Módulo estético, fase 1: depilación láser.
--  Solo CREA tablas nuevas (prefijo est_). No toca ninguna tabla en uso.
--  Reversa: 20261215030000_estetica_fase1_REVERTIR.sql
-- =====================================================================
begin;

-- ---------- Catálogo ----------
create table public.est_lineas (
  id      uuid primary key default gen_random_uuid(),
  codigo  text not null unique,
  nombre  text not null,
  orden   int  not null default 0,
  activa  boolean not null default true
);

create table public.est_servicios (
  id                      uuid primary key default gen_random_uuid(),
  linea_id                uuid not null references public.est_lineas,
  nombre                  text not null,
  duracion_min            int,
  sesiones_sugeridas      int  not null default 8,
  intervalo_dias          int  not null default 30,
  requiere_consentimiento boolean not null default true,
  tipo_parametros         text not null default 'laser',
  activo                  boolean not null default true,
  orden                   int  not null default 0,
  creado_en               timestamptz not null default now()
);

-- Un cambio de precio es una fila nueva: lo ya vendido no cambia.
create table public.est_precios (
  id               uuid primary key default gen_random_uuid(),
  servicio_id      uuid not null references public.est_servicios on delete cascade,
  precio_sesion    numeric(10,2) check (precio_sesion >= 0),
  precio_paquete   numeric(10,2) check (precio_paquete >= 0),
  sesiones_paquete int check (sesiones_paquete > 0),
  vigente_desde    date not null default current_date,
  creado_por       uuid default auth.uid(),
  creado_en        timestamptz not null default now()
);

-- ---------- Ficha, alertas, consentimiento ----------
create table public.est_fichas (
  id            uuid primary key default gen_random_uuid(),
  paciente_id   uuid not null references public.pacientes on delete cascade,
  fototipo      int check (fototipo between 1 and 6),
  antecedentes  jsonb not null default '{}'::jsonb,
  medicamentos  jsonb not null default '{}'::jsonb,
  habitos       jsonb not null default '{}'::jsonb,
  embarazo      boolean not null default false,
  lactancia     boolean not null default false,
  tutor_nombre  text,
  tutor_cedula  text,
  observaciones text,
  vigente       boolean not null default true,
  creado_por    uuid default auth.uid(),
  creado_en     timestamptz not null default now()
);
create index est_fichas_paciente on public.est_fichas (paciente_id);

create table public.est_alertas (
  id                    uuid primary key default gen_random_uuid(),
  paciente_id           uuid not null references public.pacientes on delete cascade,
  tipo                  text not null,
  zona                  text,
  nivel                 text not null check (nivel in ('roja','amarilla','informativa')),
  linea_id              uuid references public.est_lineas,   -- null = todas las líneas
  nota                  text,
  origen                text not null default 'manual' check (origen in ('ficha','manual')),
  activa                boolean not null default true,
  aprobada_por          uuid,
  aprobada_en           timestamptz,
  aprobacion_nota       text,
  desactivada_por       uuid,
  desactivada_en        timestamptz,
  desactivacion_motivo  text,
  creado_por            uuid default auth.uid(),
  creado_en             timestamptz not null default now()
);
create index est_alertas_paciente on public.est_alertas (paciente_id);

create table public.est_consentimientos (
  id                 uuid primary key default gen_random_uuid(),
  paciente_id        uuid not null references public.pacientes on delete cascade,
  linea_id           uuid not null references public.est_lineas,
  version            text not null,
  texto              text not null,
  zonas              text[] not null default '{}',
  firma_paciente     text not null,           -- imagen de la firma (data URL)
  nombre_firmante    text not null,
  cedula_firmante    text,
  vigente            boolean not null default true,
  firmado_en         timestamptz not null default now(),
  creado_por         uuid default auth.uid()
);
create index est_consent_paciente on public.est_consentimientos (paciente_id);

-- ---------- Plan y sesiones ----------
create table public.est_planes (
  id                 uuid primary key default gen_random_uuid(),
  paciente_id        uuid not null references public.pacientes on delete cascade,
  linea_id           uuid not null references public.est_lineas,
  zonas              jsonb not null default '[]'::jsonb,   -- [{servicio_id, nombre}]
  sesiones_previstas int  not null default 8 check (sesiones_previstas > 0),
  intervalo_dias     int  not null default 30 check (intervalo_dias > 0),
  fecha_inicio       date not null default current_date,
  estado             text not null default 'activo' check (estado in ('activo','terminado','cancelado')),
  notas              text,
  creado_por         uuid default auth.uid(),
  creado_en          timestamptz not null default now()
);
create index est_planes_paciente on public.est_planes (paciente_id);

create table public.est_sesiones (
  id              uuid primary key default gen_random_uuid(),
  plan_id         uuid not null references public.est_planes on delete cascade,
  paciente_id     uuid not null references public.pacientes on delete cascade,
  fecha           date not null default current_date,
  numero          int  not null check (numero > 0),
  chequeo         jsonb not null default '{}'::jsonb,
  alertas_leidas  boolean not null default false,
  parametros      jsonb not null default '[]'::jsonb,     -- [{zona, julios, pulso, frecuencia, disparos}]
  reaccion        text,
  dolor           int check (dolor between 0 and 10),
  observaciones   text,
  proxima_fecha   date,
  creado_por      uuid default auth.uid(),
  creado_en       timestamptz not null default now()
);
create index est_sesiones_plan on public.est_sesiones (plan_id);
create index est_sesiones_paciente on public.est_sesiones (paciente_id);

-- ---------- Reglas que la base hace cumplir ----------
-- 1) Solo médico o admin pueden aprobar una alerta.
create or replace function public.est_alerta_validar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.aprobada_en is distinct from old.aprobada_en or new.aprobada_por is distinct from old.aprobada_por)
     and coalesce(public.rol_actual(), '') not in ('admin','medico') then
    raise exception 'Solo un médico o el administrador pueden aprobar una alerta.';
  end if;
  return new;
end $$;
create trigger est_alerta_validar before update on public.est_alertas
  for each row execute function public.est_alerta_validar();

-- 2) No se registra una sesión sin consentimiento vigente, ni con una
--    alerta roja activa sin aprobar, ni sin haber leído las alertas.
create or replace function public.est_sesion_validar()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_linea uuid;
begin
  select linea_id into v_linea from public.est_planes where id = new.plan_id and paciente_id = new.paciente_id;
  if v_linea is null then
    raise exception 'El plan no existe o no pertenece a este paciente.';
  end if;
  if not exists (select 1 from public.est_consentimientos c
                 where c.paciente_id = new.paciente_id and c.linea_id = v_linea and c.vigente) then
    raise exception 'Falta el consentimiento firmado para esta línea.';
  end if;
  if exists (select 1 from public.est_alertas a
             where a.paciente_id = new.paciente_id and a.activa and a.nivel = 'roja'
               and a.aprobada_en is null and (a.linea_id is null or a.linea_id = v_linea)) then
    raise exception 'Hay una alerta roja sin aprobación médica.';
  end if;
  if not new.alertas_leidas then
    raise exception 'Debe confirmar que leyó las alertas del paciente.';
  end if;
  return new;
end $$;
create trigger est_sesion_validar before insert on public.est_sesiones
  for each row execute function public.est_sesion_validar();

revoke all on function public.est_alerta_validar() from public, anon, authenticated;
revoke all on function public.est_sesion_validar() from public, anon, authenticated;

-- ---------- Permisos por rol (RLS) ----------
alter table public.est_lineas          enable row level security;
alter table public.est_servicios       enable row level security;
alter table public.est_precios         enable row level security;
alter table public.est_fichas          enable row level security;
alter table public.est_alertas         enable row level security;
alter table public.est_consentimientos enable row level security;
alter table public.est_planes          enable row level security;
alter table public.est_sesiones        enable row level security;

-- Catálogo: el personal lo ve, solo admin lo cambia.
create policy est_lineas_ver    on public.est_lineas    for select to authenticated using (public.rol_actual() is not null);
create policy est_lineas_admin  on public.est_lineas    for all    to authenticated using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');
create policy est_serv_ver      on public.est_servicios for select to authenticated using (public.rol_actual() is not null);
create policy est_serv_admin    on public.est_servicios for all    to authenticated using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');
create policy est_precios_ver   on public.est_precios   for select to authenticated using (public.rol_actual() is not null);
create policy est_precios_admin on public.est_precios   for insert to authenticated with check (public.rol_actual() = 'admin');

-- Ficha: admin, médico y cosmetóloga. No se edita: se reemplaza por una nueva.
create policy est_fichas_ver    on public.est_fichas for select to authenticated using (public.rol_actual() in ('admin','medico','cosmetologa'));
create policy est_fichas_crear  on public.est_fichas for insert to authenticated with check (public.rol_actual() in ('admin','medico','cosmetologa'));
create policy est_fichas_editar on public.est_fichas for update to authenticated using (public.rol_actual() in ('admin','medico','cosmetologa')) with check (public.rol_actual() in ('admin','medico','cosmetologa'));

-- Alertas: todo el personal las ve; clínicos las crean y desactivan. No se borran.
create policy est_alertas_ver    on public.est_alertas for select to authenticated using (public.rol_actual() is not null);
create policy est_alertas_crear  on public.est_alertas for insert to authenticated with check (public.rol_actual() in ('admin','medico','cosmetologa'));
create policy est_alertas_editar on public.est_alertas for update to authenticated using (public.rol_actual() in ('admin','medico','cosmetologa')) with check (public.rol_actual() in ('admin','medico','cosmetologa'));

-- Consentimientos: se crean y se ven. Solo admin puede marcarlos como no vigentes.
create policy est_consent_ver      on public.est_consentimientos for select to authenticated using (public.rol_actual() in ('admin','medico','cosmetologa'));
create policy est_consent_paciente on public.est_consentimientos for select to authenticated using (paciente_id = public.paciente_actual());
create policy est_consent_crear    on public.est_consentimientos for insert to authenticated with check (public.rol_actual() in ('admin','medico','cosmetologa'));
create policy est_consent_admin    on public.est_consentimientos for update to authenticated using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');

-- Planes.
create policy est_planes_ver    on public.est_planes for select to authenticated using (public.rol_actual() is not null);
create policy est_planes_crear  on public.est_planes for insert to authenticated with check (public.rol_actual() in ('admin','medico','cosmetologa'));
create policy est_planes_editar on public.est_planes for update to authenticated using (public.rol_actual() in ('admin','medico','cosmetologa')) with check (public.rol_actual() in ('admin','medico','cosmetologa'));

-- Sesiones: registran admin y cosmetóloga. La cosmetóloga corrige solo las
-- suyas y el mismo día. Solo admin borra. El paciente ve las suyas.
create policy est_ses_ver      on public.est_sesiones for select to authenticated using (public.rol_actual() in ('admin','medico','cosmetologa'));
create policy est_ses_paciente on public.est_sesiones for select to authenticated using (paciente_id = public.paciente_actual());
create policy est_ses_crear    on public.est_sesiones for insert to authenticated with check (public.rol_actual() in ('admin','cosmetologa'));
create policy est_ses_editar   on public.est_sesiones for update to authenticated
  using (public.rol_actual() = 'admin' or (public.rol_actual() = 'cosmetologa' and creado_por = auth.uid() and fecha = current_date))
  with check (public.rol_actual() = 'admin' or (public.rol_actual() = 'cosmetologa' and creado_por = auth.uid()));
create policy est_ses_borrar   on public.est_sesiones for delete to authenticated using (public.rol_actual() = 'admin');

-- Sin sesión iniciada no hay acceso a nada de esto.
revoke all on public.est_lineas, public.est_servicios, public.est_precios, public.est_fichas,
              public.est_alertas, public.est_consentimientos, public.est_planes, public.est_sesiones from anon;

-- ---------- Datos iniciales ----------
insert into public.est_lineas (codigo, nombre, orden) values
  ('depilacion',   'Depilación láser',       1),
  ('tonificacion', 'Tonificación corporal',  2),
  ('capilar',      'Capilar',                3),
  ('dermatologica','Dermatológica',          4);

-- Zonas tomadas del consentimiento del proveedor. Sin precio: lo carga el admin.
insert into public.est_servicios (linea_id, nombre, orden)
select l.id, z.nombre, z.orden
from public.est_lineas l,
     (values ('Bigote',1),('Mentón',2),('Rostro',3),('Nuca',4),('Axilas',5),('Brazos',6),('Antebrazos',7),
             ('Pecho',8),('Abdomen',9),('Línea alba',10),('Espalda alta',11),('Espalda baja',12),
             ('Línea del bikini',13),('Brasilero',14),('Glúteos',15),('Muslo anterior',16),
             ('Muslo posterior',17),('Media pierna',18)) as z(nombre, orden)
where l.codigo = 'depilacion';

commit;
