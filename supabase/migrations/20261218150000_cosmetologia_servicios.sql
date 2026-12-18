-- Servicios que faltaban en la pestaña Cosmetología, mientras se termina el módulo Estética.
-- La depilación láser no va aquí: exige ficha, alertas y consentimiento, que están en Estética.
insert into public.tratamientos_cosmetologia (nombre, descripcion, icono, orden)
select v.nombre, v.descripcion, v.icono, v.orden from (values
  ('EMZero + Exilis (combinada)', 'Los dos equipos en la misma sesión', '🔥', 3),
  ('Masaje reductor',             'Masaje manual reductor',             '🙌', 7),
  ('Dermapen capilar',            'Microagujas en cuero cabelludo',     '🪡', 10),
  ('Dermapen facial',             'Microagujas en rostro',              '🪡', 12)
) as v(nombre, descripcion, icono, orden)
where not exists (select 1 from public.tratamientos_cosmetologia t where lower(t.nombre) = lower(v.nombre));

-- Orden por línea: tonificación, capilar, piel.
update public.tratamientos_cosmetologia t set orden = v.orden from (values
  ('aparatología emzero', 1), ('exilis corporal', 2), ('exilis facial', 4), ('maderoterapia', 5), ('drenaje linfático', 6),
  ('masaje tonificante', 8), ('head spa', 9), ('limpieza facial aquapure', 11), ('celluma', 13)
) as v(nombre, orden) where lower(t.nombre) = v.nombre;
