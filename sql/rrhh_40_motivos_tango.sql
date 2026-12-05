-- =====================================================================
-- RRHH · paso 40 · Motivos de los avisos de ausencia = conceptos de Tango + marca «cargada en Tango»
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS. Requiere haber corrido el paso 39.
--
-- Qué hace
--   · rrhh_avisos_ausencia.motivo pasa a aceptar los conceptos que Tango ya tiene parametrizados para exportar a Sueldos (modelo JORNALIZA):
--       'medico' (anormalidad MÉDICO, con horas) · 'enfermedad' (ausencia ENFERMEDAD, día entero) · 'tramites' (TRAMITES: anormalidad si lleva horas, lo habitual; ausencia si es el día entero).
--     Los motivos viejos (tramite, salud, familiar, otro) se SIGUEN aceptando en los avisos ya guardados (no se pierde nada); el operario ya no puede elegirlos.
--   · rrhh_avisos_ausencia.tango_cargado_en / tango_cargado_por: RRHH marca que ya cargó esa previsión en Tango (pantalla «Previsiones para Tango»).
--   · rrhh_op_avisar_ausencia: solo acepta los tres motivos nuevos; exige horas para Médico y día entero para Enfermedad; Trámites admite las dos cosas. Mantiene los permisos del paso 39.
-- Acceso: igual que el paso 39 (RLS authenticated, compuerta rrhh_puede_ver/editar('liquidacion')). No modifica datos existentes.
-- Reversible: alter table public.rrhh_avisos_ausencia drop column tango_cargado_en, drop column tango_cargado_por; volver el check de motivo y la función a como quedaron en el paso 39.
-- =====================================================================
begin;

alter table public.rrhh_avisos_ausencia drop constraint if exists rrhh_avisos_ausencia_motivo_check;
alter table public.rrhh_avisos_ausencia add constraint rrhh_avisos_ausencia_motivo_check
  check (motivo in ('medico', 'enfermedad', 'tramites', 'tramite', 'salud', 'familiar', 'otro'));

alter table public.rrhh_avisos_ausencia add column if not exists tango_cargado_en  timestamptz;
alter table public.rrhh_avisos_ausencia add column if not exists tango_cargado_por uuid;

create or replace function public.rrhh_op_avisar_ausencia(p_fecha date, p_desde time, p_hasta time, p_motivo text, p_comentario text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_leg integer := public.rrhh_mi_legajo();
  v_id uuid;
begin
  if v_leg is null then raise exception 'Tu usuario no está habilitado. Avisá a RRHH.'; end if;
  if p_fecha is null then raise exception 'Falta la fecha.'; end if;
  if p_fecha < public.rrhh_hoy_ar() then raise exception 'Para días que ya pasaron usá «Justificar una ausencia».'; end if;
  if p_fecha > public.rrhh_hoy_ar() + 120 then raise exception 'La fecha es demasiado lejana.'; end if;
  if (p_desde is null) <> (p_hasta is null) then raise exception 'Completá la hora de inicio y la de fin, o dejá las dos vacías si es el día entero.'; end if;
  if p_desde is not null and p_hasta <= p_desde then raise exception 'La hora de fin tiene que ser posterior a la de inicio.'; end if;
  if p_motivo is null or p_motivo not in ('medico', 'enfermedad', 'tramites') then raise exception 'Elegí un motivo.'; end if;
  -- Cada motivo es un concepto de Tango: Médico = anormalidad (horas); Enfermedad = ausencia (día entero); Trámites = anormalidad si lleva horas (lo habitual) o ausencia si es el día entero.
  if p_motivo = 'medico' and p_desde is null then raise exception 'Para un turno médico indicá desde y hasta qué hora.'; end if;
  if p_motivo = 'enfermedad' and p_desde is not null then raise exception 'Enfermedad se avisa por el día entero. Si es solo por unas horas, elegí Médico o Trámites.'; end if;
  if public.rrhh_vac_ya_cargada(v_leg, p_fecha, p_fecha)
     or exists (select 1 from public.rrhh_vac_pedidos x where x.legajo = v_leg and x.estado in ('pedido', 'aprobado_jefe', 'aprobado') and x.desde <= p_fecha and x.hasta >= p_fecha) then
    raise exception 'Ese día ya figura de vacaciones.';
  end if;
  if p_comentario is not null and length(p_comentario) > 200 then raise exception 'El comentario pasa los 200 caracteres.'; end if;
  if exists (select 1 from public.rrhh_avisos_ausencia a where a.legajo = v_leg and a.fecha = p_fecha and a.estado in ('pendiente', 'autorizada')
              and (a.hora_desde is null or p_desde is null or (a.hora_desde < p_hasta and a.hora_hasta > p_desde))) then
    raise exception 'Ya avisaste una ausencia ese día en ese horario.';
  end if;
  if (select count(*) from public.rrhh_avisos_ausencia a where a.legajo = v_leg and a.estado = 'pendiente' and a.fecha >= public.rrhh_hoy_ar()) >= 10 then
    raise exception 'Tenés demasiados avisos pendientes. Esperá a que se resuelvan.';
  end if;
  insert into public.rrhh_avisos_ausencia (legajo, fecha, hora_desde, hora_hasta, motivo, comentario)
  values (v_leg, p_fecha, p_desde, p_hasta, p_motivo, nullif(btrim(p_comentario), '')) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

commit;

-- Verificación (solo lectura): 2 columnas nuevas, check con los motivos nuevos y la función con la regla nueva
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_avisos_ausencia' and column_name in ('tango_cargado_en', 'tango_cargado_por')) as columnas_2_esperadas,
       (select pg_get_constraintdef(c.oid) like '%medico%' from pg_constraint c where c.conname = 'rrhh_avisos_ausencia_motivo_check') as check_con_motivos_nuevos,
       (select prosrc like '%turno médico%' from pg_proc where proname = 'rrhh_op_avisar_ausencia') as funcion_nueva;
