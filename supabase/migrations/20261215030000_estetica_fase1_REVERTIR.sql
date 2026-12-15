-- Deshace estetica_fase1: borra las ocho tablas est_ y sus funciones.
-- CUIDADO: borra también todo lo registrado en ellas (fichas, alertas,
-- consentimientos y sesiones de depilación). No toca ninguna otra tabla.
begin;
drop table if exists public.est_sesiones;
drop table if exists public.est_planes;
drop table if exists public.est_consentimientos;
drop table if exists public.est_alertas;
drop table if exists public.est_fichas;
drop table if exists public.est_precios;
drop table if exists public.est_servicios;
drop table if exists public.est_lineas;
drop function if exists public.est_sesion_validar();
drop function if exists public.est_alerta_validar();
drop function if exists public.est_consent_validar();
commit;
