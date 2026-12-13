-- =====================================================================
-- RRHH · paso 19 · Copar de operarios: cierre de mes y tipo de cambio = dólar blue PROMEDIO del día
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_18_copar_operarios.sql y ANTES de publicar el HTML.
--
-- Qué hace
--   · rrhh_copar_base: agrega `orden` y `f_inicio` para mostrar la proyección tal cual el Excel (mismo orden de renglones y fecha de inicio).
--   · rrhh_copar_mes: agrega `cerrado`. Un mes CERRADO no se puede modificar (ni su tipo de cambio ni su ajuste) y tampoco se puede tocar la
--     proyección de ese mes; lo futuro sí se puede modificar. Se cierra una sola vez y no se reabre desde la app. Lo hace cumplir la base (RLS).
--   · rrhh_tc_blue_dia(fecha): ahora devuelve el dólar blue PROMEDIO del día (promedio entre comprador y vendedor, como muestra Compras), y también
--     comprador y vendedor, del día pedido o del último día anterior con dato (hasta 10 días atrás). Solo lectura.
-- Reversible: volver a correr rrhh_18 para la función y las políticas; alter table ... drop column para las columnas nuevas.
-- =====================================================================
begin;

alter table public.rrhh_copar_base add column if not exists orden integer;
alter table public.rrhh_copar_base add column if not exists f_inicio date;
alter table public.rrhh_copar_mes add column if not exists cerrado boolean not null default false;
alter table public.rrhh_copar_mes add column if not exists cerrado_en timestamptz;
alter table public.rrhh_copar_mes add column if not exists cerrado_por uuid;

-- La proyección de un mes cerrado no se toca
drop policy if exists rrhh_copar_base_ins on public.rrhh_copar_base;
drop policy if exists rrhh_copar_base_upd on public.rrhh_copar_base;
drop policy if exists rrhh_copar_base_del on public.rrhh_copar_base;
create policy rrhh_copar_base_ins on public.rrhh_copar_base for insert to authenticated
  with check (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_base.mes and m.cerrado));
create policy rrhh_copar_base_upd on public.rrhh_copar_base for update to authenticated
  using (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_base.mes and m.cerrado))
  with check (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_base.mes and m.cerrado));
create policy rrhh_copar_base_del on public.rrhh_copar_base for delete to authenticated
  using (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_base.mes and m.cerrado));

-- Un mes cerrado no se modifica ni se borra (cerrarlo es el único cambio permitido sobre un mes abierto)
drop policy if exists rrhh_copar_mes_upd on public.rrhh_copar_mes;
drop policy if exists rrhh_copar_mes_del on public.rrhh_copar_mes;
create policy rrhh_copar_mes_upd on public.rrhh_copar_mes for update to authenticated using (public.rrhh_puede_editar('costos') and not cerrado) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_copar_mes_del on public.rrhh_copar_mes for delete to authenticated using (public.rrhh_puede_editar('costos') and not cerrado);

-- Dólar blue promedio del día (o del último día anterior con dato)
create or replace function public.rrhh_tc_blue_dia(p_fecha date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.rrhh_puede_ver('costos') then
    raise exception 'Sin permiso para leer el tipo de cambio desde RRHH';
  end if;
  if p_fecha is null then raise exception 'Fecha inválida'; end if;
  select jsonb_build_object('fecha', x.f, 'valor', round(x.prom, 4), 'compra', x.c, 'venta', x.v) into r
    from (select (to_jsonb(u)->>'fecha')::date as f,
                 nullif(to_jsonb(u)->>'compra','')::numeric as c, nullif(to_jsonb(u)->>'venta','')::numeric as v,
                 case when nullif(to_jsonb(u)->>'compra','')::numeric > 0 and nullif(to_jsonb(u)->>'venta','')::numeric > 0
                      then (nullif(to_jsonb(u)->>'compra','')::numeric + nullif(to_jsonb(u)->>'venta','')::numeric) / 2
                      else coalesce(nullif(to_jsonb(u)->>'venta','')::numeric, nullif(to_jsonb(u)->>'compra','')::numeric) end as prom
            from public.compras_usd_diario u) x
   where x.f <= p_fecha and x.f >= p_fecha - 10 and x.prom > 0
   order by x.f desc limit 1;
  return r;
end $$;
revoke all on function public.rrhh_tc_blue_dia(date) from public, anon;
grant execute on function public.rrhh_tc_blue_dia(date) to authenticated;

commit;

-- Verificación (solo lectura): 5 columnas nuevas y la función. Después probá: select public.rrhh_tc_blue_dia(current_date);
select (select count(*) from information_schema.columns where table_schema='public' and ((table_name='rrhh_copar_base' and column_name in ('orden','f_inicio')) or (table_name='rrhh_copar_mes' and column_name in ('cerrado','cerrado_en','cerrado_por')))) as columnas_5_esperadas,
       (select count(*) from pg_proc where proname='rrhh_tc_blue_dia') as funcion_1_esperada;
