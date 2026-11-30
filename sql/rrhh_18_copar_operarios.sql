-- =====================================================================
-- RRHH · paso 18 · Coparticipación de operarios sobre la facturación (base de cálculo mensual)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_17_ipc_indice.sql y ANTES de publicar el HTML.
--
-- Qué hace (solo agrega; no borra ni cambia datos)
--   · rrhh_copar_base: la proyección de facturación en dólares por proyecto, concepto y mes (la hoja COPAR del Excel de base de cálculo).
--     A futuro se alimentará de las ventas. Se carga desde la pantalla «Copar operarios».
--   · rrhh_copar_mes: por mes, si se liquida o queda impago, el tipo de cambio de cierre (propuesto y ajustable por RRHH) y un ajuste en dólares.
--   · rrhh_copar_coef: el coeficiente de cada categoría de coparticipación (descripción de la categoría de Tango). Los valores no van en este archivo.
--   · rrhh_tc_blue_dia(fecha): función de SOLO LECTURA que devuelve el dólar blue (vendedor, o compra si falta) del día de Compras o el último día anterior
--     con dato (hasta 10 días atrás). Exige «Ver» en «costos». No escribe nada.
--   · RLS solo para authenticated, nunca anon; ver/editar con la sección «costos».
-- Reversible: drop function public.rrhh_tc_blue_dia(date); drop table public.rrhh_copar_base, public.rrhh_copar_mes, public.rrhh_copar_coef;
-- =====================================================================
begin;

create table if not exists public.rrhh_copar_base (
  id              bigint generated always as identity primary key,
  proyecto        text not null,
  concepto        text not null,
  mes             text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  usd             numeric(16,2) not null,
  actualizado_en  timestamptz not null default now(),
  unique (proyecto, concepto, mes)
);

create table if not exists public.rrhh_copar_mes (
  mes             text primary key check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  estado          text not null default 'liquida' check (estado in ('liquida','impago')),
  tc              numeric(14,4),
  tc_fuente       text,
  ajuste_usd      numeric(16,2) not null default 0,
  nota            text,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid()
);

create table if not exists public.rrhh_copar_coef (
  categoria       text primary key,
  coef            numeric(12,8) not null check (coef >= 0),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid()
);

alter table public.rrhh_copar_base enable row level security;
alter table public.rrhh_copar_mes enable row level security;
alter table public.rrhh_copar_coef enable row level security;
do $$
declare t text;
begin
  foreach t in array array['rrhh_copar_base','rrhh_copar_mes','rrhh_copar_coef'] loop
    execute format('drop policy if exists %I on public.%I', t||'_sel', t);
    execute format('drop policy if exists %I on public.%I', t||'_ins', t);
    execute format('drop policy if exists %I on public.%I', t||'_upd', t);
    execute format('drop policy if exists %I on public.%I', t||'_del', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.rrhh_puede_ver(%L))', t||'_sel', t, 'costos');
    execute format('create policy %I on public.%I for insert to authenticated with check (public.rrhh_puede_editar(%L))', t||'_ins', t, 'costos');
    execute format('create policy %I on public.%I for update to authenticated using (public.rrhh_puede_editar(%L)) with check (public.rrhh_puede_editar(%L))', t||'_upd', t, 'costos', 'costos');
    execute format('create policy %I on public.%I for delete to authenticated using (public.rrhh_puede_editar(%L))', t||'_del', t, 'costos');
  end loop;
end $$;
revoke all on public.rrhh_copar_base, public.rrhh_copar_mes, public.rrhh_copar_coef from anon;
grant select, insert, update, delete on public.rrhh_copar_base, public.rrhh_copar_mes, public.rrhh_copar_coef to authenticated;
grant usage, select on sequence public.rrhh_copar_base_id_seq to authenticated;

-- Dólar blue del día (o del último día anterior con dato) del registro diario de Compras. Lee las columnas por nombre desde el json de la fila.
create or replace function public.rrhh_tc_blue_dia(p_fecha date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.rrhh_puede_ver('costos') then
    raise exception 'Sin permiso para leer el tipo de cambio desde RRHH';
  end if;
  if p_fecha is null then raise exception 'Fecha inválida'; end if;
  select jsonb_build_object('fecha', x.f, 'valor', x.v) into r
    from (select (to_jsonb(u)->>'fecha')::date as f,
                 coalesce(nullif(to_jsonb(u)->>'venta','')::numeric, nullif(to_jsonb(u)->>'compra','')::numeric) as v
            from public.compras_usd_diario u) x
   where x.f <= p_fecha and x.f >= p_fecha - 10 and x.v > 0
   order by x.f desc limit 1;
  return r;
end $$;
revoke all on function public.rrhh_tc_blue_dia(date) from public, anon;
grant execute on function public.rrhh_tc_blue_dia(date) to authenticated;

commit;

-- Verificación (solo lectura): 3 tablas y 1 función. Después probá: select public.rrhh_tc_blue_dia(current_date);
select (select count(*) from information_schema.tables where table_schema='public' and table_name in ('rrhh_copar_base','rrhh_copar_mes','rrhh_copar_coef')) as tablas_3_esperadas,
       (select count(*) from pg_proc where proname='rrhh_tc_blue_dia') as funcion_1_esperada;
