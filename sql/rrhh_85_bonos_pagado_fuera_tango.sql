-- =====================================================================
-- RRHH · Bonos: marca «pagado fuera de Tango» y concepto de Tango pagado por persona.
--   · rrhh_bonos.pagado_fuera_tango: los bonos del libro histórico se liquidaron y pagaron aparte de Tango; no están en las conciliaciones
--     mensuales pero sí en lo que cobró cada persona. Los bonos que se emitan desde la app quedan en false.
--   · rrhh_bonos_persona.concepto: número de concepto de Tango con que se pagó (se completa a mano o cruzando los pagos de meses anteriores).
--   · rrhh_importar_bonos() ahora conserva el concepto ya cargado al volver a importar el libro (cruza por bono y legajo).
-- No lleva datos de personas ni importes. Idempotente. Correr ENTERO en el SQL Editor de Supabase, ANTES de publicar el HTML.
-- =====================================================================
begin;

alter table public.rrhh_bonos add column if not exists pagado_fuera_tango boolean not null default false;
update public.rrhh_bonos set pagado_fuera_tango = true where origen = 'historico';
alter table public.rrhh_bonos_persona add column if not exists concepto integer;

create or replace function public.rrhh_importar_bonos(p_bonos jsonb, p_personas jsonb)
returns integer
language plpgsql security definer set search_path = public as $$
begin
  if not public.rrhh_puede_editar('costos') then raise exception 'Sin permiso para cargar bonos'; end if;
  if jsonb_typeof(p_bonos) <> 'array' or jsonb_typeof(p_personas) <> 'array' then raise exception 'Los datos tienen que venir como lista'; end if;
  drop table if exists _bonos_conceptos;
  create temp table _bonos_conceptos on commit drop as
    select p.num_bono, p.legajo, p.concepto from public.rrhh_bonos_persona p join public.rrhh_bonos b using (num_bono) where b.origen = 'historico' and p.concepto is not null;
  delete from public.rrhh_bonos where origen = 'historico';        -- borra también sus personas (cascade)
  insert into public.rrhh_bonos (num_bono, nombre, proyecto, tipo, etiqueta_periodo, periodo_desde, periodo_hasta, monto, caja, planilla_cerrada, origen, pagado_fuera_tango)
    select (x->>'num_bono')::integer, x->>'nombre', x->>'proyecto', coalesce(x->>'tipo', 'sin_discriminar'), x->>'etiqueta_periodo',
           nullif(x->>'periodo_desde', ''), nullif(x->>'periodo_hasta', ''), coalesce((x->>'monto')::numeric, 0),
           (x->>'caja')::numeric, (x->>'planilla_cerrada')::numeric, 'historico', true
      from jsonb_array_elements(p_bonos) x;
  insert into public.rrhh_bonos_persona (num_bono, legajo, importe)
    select (x->>'num_bono')::integer, (x->>'legajo')::integer, (x->>'importe')::numeric
      from jsonb_array_elements(p_personas) x;
  update public.rrhh_bonos_persona p set concepto = c.concepto from _bonos_conceptos c where c.num_bono = p.num_bono and c.legajo = p.legajo;
  return jsonb_array_length(p_personas);
end $$;
revoke all on function public.rrhh_importar_bonos(jsonb, jsonb) from public, anon;
grant execute on function public.rrhh_importar_bonos(jsonb, jsonb) to authenticated;

commit;

-- Comprobación (debería devolver 2 columnas nuevas y, en pagados_fuera, la cantidad de bonos del histórico):
select (select count(*) from information_schema.columns where table_schema = 'public' and ((table_name = 'rrhh_bonos' and column_name = 'pagado_fuera_tango') or (table_name = 'rrhh_bonos_persona' and column_name = 'concepto'))) as columnas,
       (select count(*) from public.rrhh_bonos where pagado_fuera_tango) as pagados_fuera;
