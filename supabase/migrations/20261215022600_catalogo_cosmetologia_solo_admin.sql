-- El catálogo de tratamientos solo lo puede crear, editar o borrar el administrador.
-- La lectura no cambia: cualquier usuario con sesión sigue viendo los tratamientos.
-- Aplicada en producción el 14 dic 2026.
begin;
drop policy if exists trat_cosm_insert on public.tratamientos_cosmetologia;
drop policy if exists trat_cosm_update on public.tratamientos_cosmetologia;
drop policy if exists trat_cosm_delete on public.tratamientos_cosmetologia;

create policy trat_cosm_insert on public.tratamientos_cosmetologia
  for insert to authenticated
  with check (public.rol_actual() = 'admin');

create policy trat_cosm_update on public.tratamientos_cosmetologia
  for update to authenticated
  using (public.rol_actual() = 'admin')
  with check (public.rol_actual() = 'admin');

create policy trat_cosm_delete on public.tratamientos_cosmetologia
  for delete to authenticated
  using (public.rol_actual() = 'admin');
commit;
