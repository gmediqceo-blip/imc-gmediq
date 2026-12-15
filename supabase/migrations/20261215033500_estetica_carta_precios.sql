-- Carga la carta de precios de depilación (Excel "Carta de precios depilacion IMC",
-- 14 dic 2026): 16 zonas con precio por sesión y por paquete de 8. Precios en USD
-- con IVA incluido. Renombra las zonas iniciales que coinciden, agrega las que
-- faltan y desactiva (no borra) las que no están en la carta.
-- Aplicada en producción el 14 dic 2026. No tiene reversa propia: se deshace
-- junto con estetica_fase1.
with lin as (select id from public.est_lineas where codigo='depilacion'),
carta(nombre, anterior, orden, sesion, paquete) as (values
  ('Manos/pies (incluido dedos)', null, 1, 15, 59),
  ('Bozo / bigote', 'Bigote', 2, 25, 119),
  ('Nuca', 'Nuca', 3, 30, 129),
  ('Cuello', null, 4, 30, 129),
  ('Ingles', null, 5, 30, 129),
  ('Coxis', null, 6, 30, 129),
  ('Axilas', 'Axilas', 7, 35, 149),
  ('Barba', null, 8, 45, 249),
  ('Bikini brasileño', 'Brasilero', 9, 55, 259),
  ('Media pierna', 'Media pierna', 10, 55, 259),
  ('Medio brazo (de codo a muñeca)', 'Antebrazos', 11, 45, 219),
  ('Rostro completo', 'Rostro', 12, 55, 259),
  ('Pecho', 'Pecho', 13, 55, 259),
  ('Brazos completos (de hombro a muñeca)', 'Brazos', 14, 75, 349),
  ('Espalda completa', null, 15, 75, 349),
  ('Piernas completas', null, 16, 85, 379)),
ren as (update public.est_servicios s set nombre=c.nombre, orden=c.orden from carta c, lin
        where s.linea_id=lin.id and s.nombre=c.anterior returning s.id, s.nombre),
ins as (insert into public.est_servicios (linea_id, nombre, orden)
        select lin.id, c.nombre, c.orden from carta c, lin where c.anterior is null returning id, nombre),
off as (update public.est_servicios s set activo=false from lin
        where s.linea_id=lin.id and s.id not in (select id from ren) and s.nombre not in (select nombre from carta) returning s.nombre),
todos as (select id, nombre from ren union all select id, nombre from ins),
pre as (insert into public.est_precios (servicio_id, precio_sesion, precio_paquete, sesiones_paquete)
        select t.id, c.sesion, c.paquete, 8 from todos t join carta c on c.nombre=t.nombre returning servicio_id)
select (select count(*) from ren) renombradas, (select count(*) from ins) nuevas,
       (select count(*) from off) desactivadas, (select count(*) from pre) precios;
