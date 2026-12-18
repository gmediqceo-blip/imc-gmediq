-- Reversa de agenda_fase1. Las citas se conservan.
-- Los BLOQUEOS de horario no caben en la estructura anterior y se eliminan.
-- Las citas de servicios nuevos conservan su código como texto.
-- Los tratamientos agregados a Cosmetología se desactivan (pueden tener sesiones).
begin;
drop trigger if exists agenda_validar on public.citas;
drop function if exists public.agenda_validar();
drop function if exists public.agenda_primer_libre(date,int,uuid,text,uuid,uuid);
drop function if exists public.agenda_choque(uuid,date,time,int,uuid,text,uuid);
drop policy citas_select on public.citas;
drop policy citas_insert on public.citas;
drop policy citas_update on public.citas;
drop policy citas_delete on public.citas;
create policy citas_select on public.citas for select using (public.rol_actual() is not null);
create policy citas_insert on public.citas for insert with check (public.rol_actual() is not null);
create policy citas_update on public.citas for update using (public.rol_actual() is not null);
create policy citas_delete on public.citas for delete using (public.rol_actual() is not null);
delete from public.citas where tipo = 'bloqueo';
alter table public.citas drop constraint citas_servicio_fkey;
alter table public.citas drop constraint citas_tipo_datos;
drop index if exists public.citas_fecha_prof;
drop index if exists public.citas_paciente;
alter table public.citas drop column tipo;
alter table public.citas drop column serie_id;
alter table public.citas alter column servicio set not null;
drop function if exists public.agenda_ve_todo();
drop table public.agenda_servicio_prof, public.agenda_ven_todo, public.agenda_config, public.agenda_servicios, public.agenda_equipos;
update public.tratamientos_cosmetologia set activo = false
 where nombre in ('Exilis corporal','Exilis facial','Maderoterapia','Drenaje linfático','Limpieza facial Aquapure','Celluma','Head spa');
drop policy est_ses_editar on public.est_sesiones;
create policy est_ses_editar on public.est_sesiones for update to authenticated
  using (public.rol_actual() = 'admin' or (public.rol_actual() = 'cosmetologa' and creado_por = auth.uid() and fecha = current_date))
  with check (public.rol_actual() = 'admin' or (public.rol_actual() = 'cosmetologa' and creado_por = auth.uid()));
commit;
