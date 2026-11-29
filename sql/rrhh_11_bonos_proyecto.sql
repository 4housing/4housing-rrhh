-- =====================================================================
-- RRHH · paso 11 · Bonos de proyecto (precálculo): escalas, planificación de producción y tipo de cambio
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, ANTES de publicar el HTML.
--
-- Qué hace
--   · rrhh_escalas: lo que cobra cada persona, lo carga RRHH (administrativo: bruto + coparticipación · operario: jornal + adicional).
--     Es información de sueldos: sección «costos» de RRHH (ver / editar).
--   · rrhh_bonoproy: un precálculo por proyecto (nombre, tipo de cambio, presupuesto y tercerizado en USD, criterios de fin de semana).
--   · rrhh_bonoproy_persona: la planificación que manda producción (llegada, inicio, fin, salida, horas extra) y «sin bono» por persona.
--     Los importes NO se guardan: se calculan en pantalla con las escalas vigentes.
--   · rrhh_tc_blue_promedio(desde, hasta): SOLO LECTURA. Promedio del dólar blue (TC vendedor, o compra si falta) del registro diario de
--     Compras (compras_usd_diario). Corre con permisos propios (security definer) y exige «Ver» en «costos». No escribe nada.
--   · RLS solo para authenticated, nunca anon. Idempotente. No guarda nombres de personas (el legajo alcanza).
--
-- Reversible: drop function public.rrhh_tc_blue_promedio(date,date);
--             drop table public.rrhh_bonoproy_persona, public.rrhh_bonoproy, public.rrhh_escalas;
-- =====================================================================
begin;

create table if not exists public.rrhh_escalas (
  legajo         integer primary key,
  grupo          text not null check (grupo in ('administrativo','operario')),
  bruto          numeric(14,2),     -- administrativo: sueldo bruto mensual
  copar          numeric(14,2),     -- administrativo: coparticipación (neta)
  jornal         numeric(14,2),     -- operario: valor hora de jornal
  adicional      numeric(14,2),     -- operario: adicional por hora
  vigente_desde  date,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid()
);

create table if not exists public.rrhh_bonoproy (
  id               uuid primary key default gen_random_uuid(),
  nombre           text not null,
  proyecto         text,
  tipo             text not null default 'montaje' check (tipo in ('montaje','posventa','produccion','otro')),
  tipo_cambio      numeric(14,4),
  presupuesto_usd  numeric(14,2),
  tercerizado_usd  numeric(14,2),
  fin_de_semana    boolean not null default false,
  domingo_adicional boolean not null default false,
  feriados         date[] not null default '{}',
  estado           text not null default 'precalculo' check (estado in ('precalculo','aprobado')),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid()
);

create table if not exists public.rrhh_bonoproy_persona (
  bono_id     uuid not null references public.rrhh_bonoproy(id) on delete cascade,
  legajo      integer not null,
  llegada     date not null,
  inicio      date,
  fin         date,
  salida      date not null,
  horas_extra numeric(6,2),
  sin_bono    boolean not null default false,
  obs         text,
  primary key (bono_id, legajo),
  check (salida >= llegada)
);

alter table public.rrhh_escalas enable row level security;
alter table public.rrhh_bonoproy enable row level security;
alter table public.rrhh_bonoproy_persona enable row level security;
do $$
declare t text;
begin
  foreach t in array array['rrhh_escalas','rrhh_bonoproy','rrhh_bonoproy_persona'] loop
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
revoke all on public.rrhh_escalas, public.rrhh_bonoproy, public.rrhh_bonoproy_persona from anon;
grant select, insert, update, delete on public.rrhh_escalas, public.rrhh_bonoproy, public.rrhh_bonoproy_persona to authenticated;

-- Dólar blue promedio del período (registro diario de Compras). Lee las columnas por nombre desde el json de la fila,
-- así no falla si alguna no existe (ESTOY SUPONIENDO que el registro tiene fecha y venta/compra: verificar con la fila de prueba de abajo).
create or replace function public.rrhh_tc_blue_promedio(p_desde date, p_hasta date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.rrhh_puede_ver('costos') then
    raise exception 'Sin permiso para leer el tipo de cambio desde RRHH';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'Período inválido';
  end if;
  select jsonb_build_object('promedio', round(avg(v)::numeric, 4), 'dias', count(*), 'desde', min(f), 'hasta', max(f))
    into r
    from (select (to_jsonb(u)->>'fecha')::date as f,
                 coalesce(nullif(to_jsonb(u)->>'venta','')::numeric, nullif(to_jsonb(u)->>'compra','')::numeric) as v
            from public.compras_usd_diario u) x
   where f between p_desde and p_hasta and v > 0;
  return r;
end $$;
revoke all on function public.rrhh_tc_blue_promedio(date,date) from public, anon;
grant execute on function public.rrhh_tc_blue_promedio(date,date) to authenticated;

commit;

-- Verificación (solo lectura): 3 tablas y la función. Probar la función con un mes que tenga datos en Compras.
select (select count(*) from information_schema.tables where table_schema='public' and table_name in ('rrhh_escalas','rrhh_bonoproy','rrhh_bonoproy_persona')) as tablas_3_esperadas,
       (select count(*) from pg_proc where proname='rrhh_tc_blue_promedio') as funcion_1_esperada;
-- select public.rrhh_tc_blue_promedio('2026-10-01','2026-10-31');
