-- El consentimiento se imprime y se firma a mano. La firma en pantalla deja de ser
-- obligatoria y se puede adjuntar el documento firmado, escaneado o en foto.
-- Aplicada en producción el 14 dic 2026. Se deshace junto con estetica_fase1.
alter table public.est_consentimientos alter column firma_paciente drop not null;
alter table public.est_consentimientos
  add column modalidad text not null default 'papel' check (modalidad in ('papel','pantalla')),
  add column archivo_path text,
  add column archivo_nombre text;

-- El personal clínico puede adjuntar el escaneado después, pero nada más:
-- solo el administrador puede cambiar el resto del registro.
create or replace function public.est_consent_validar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.rol_actual(), '') <> 'admin' and (
       new.paciente_id is distinct from old.paciente_id or new.linea_id is distinct from old.linea_id
    or new.version is distinct from old.version or new.texto is distinct from old.texto
    or new.zonas is distinct from old.zonas or new.firma_paciente is distinct from old.firma_paciente
    or new.nombre_firmante is distinct from old.nombre_firmante or new.cedula_firmante is distinct from old.cedula_firmante
    or new.vigente is distinct from old.vigente or new.firmado_en is distinct from old.firmado_en
    or new.modalidad is distinct from old.modalidad or new.creado_por is distinct from old.creado_por) then
    raise exception 'Solo se puede adjuntar el documento escaneado. El resto del consentimiento no se modifica.';
  end if;
  return new;
end $$;
create trigger est_consent_validar before update on public.est_consentimientos
  for each row execute function public.est_consent_validar();
revoke all on function public.est_consent_validar() from public, anon, authenticated;

create policy est_consent_adjuntar on public.est_consentimientos for update to authenticated
  using (public.rol_actual() in ('medico','cosmetologa'))
  with check (public.rol_actual() in ('medico','cosmetologa'));
