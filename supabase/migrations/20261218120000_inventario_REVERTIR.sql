-- Quita el inventario completo (productos, lotes y movimientos se pierden).
-- Lo cobrado o pagado en Caja se conserva, con sus dos categorías.
begin;
drop trigger inv_por_cita on public.citas;
drop trigger inv_caja_anulada on public.caja_movimientos;
drop table public.inv_consumos, public.inv_movimientos, public.inv_lotes, public.inv_productos cascade;
drop function if exists public.inv_por_cita(), public.inv_caja_anulada(), public.inv_marcar_anulado(uuid,text), public.inv_anular(uuid,text), public.inv_resumen(date,date,public.caja_empresa), public.inv_contar(uuid,numeric,text),
  public.inv_salida(uuid,numeric,text,text,uuid), public.inv_vender(jsonb,uuid,uuid,text), public.inv_entrada(uuid,numeric,numeric,text,date,text,uuid,text), public.inv_existencias(),
  public.inv_acceso(), public.inv_ve(public.caja_empresa), public.inv_es_admin(), public.inv_hoy();
commit;
