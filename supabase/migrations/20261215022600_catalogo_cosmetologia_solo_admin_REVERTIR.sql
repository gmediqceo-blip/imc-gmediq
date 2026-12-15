-- Deshace catalogo_cosmetologia_solo_admin: vuelve a las reglas anteriores
-- (cualquier usuario con sesión podía crear y editar; nadie podía borrar).
-- NO correr salvo que el cambio haya roto algo.
begin;
drop policy if exists trat_cosm_insert on public.tratamientos_cosmetologia;
drop policy if exists trat_cosm_update on public.tratamientos_cosmetologia;
drop policy if exists trat_cosm_delete on public.tratamientos_cosmetologia;

create policy trat_cosm_insert on public.tratamientos_cosmetologia
  for insert to public
  with check (auth.uid() is not null);

create policy trat_cosm_update on public.tratamientos_cosmetologia
  for update to public
  using (auth.uid() is not null);
commit;
