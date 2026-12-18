-- Quita la sincronización con Google. No toca citas ni el calendario de Google.
-- Antes, desactiva el flujo de n8n "IMC360 - Google Calendar".
begin;
drop function public.agenda_google_sync(date,date,jsonb);
drop function public.agenda_google_estado();
drop function public.agenda_google_clave();
drop function public.agenda_google_profesional(uuid);
drop function public.agenda_choque(uuid,date,time,int,uuid,text,uuid);
alter function public.agenda_choque_app(uuid,date,time,int,uuid,text,uuid) rename to agenda_choque;
do $$ declare f text := pg_get_functiondef('public.agenda_validar()'::regprocedure);
begin execute regexp_replace(f, '\n[^\n]*La cita reemplaza al evento[^\n]*\n[^\n]*delete from agenda_google[^\n]*', ''); end $$;
drop table public.agenda_google, public.agenda_google_envios, public.agenda_google_config;
alter table public.citas drop column google_evento;
commit;
