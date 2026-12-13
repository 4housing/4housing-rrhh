-- =====================================================================
-- RRHH · paso 23 · Familias de concepto (rrhh_concepto_familia) para «Costo por concepto»
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, ANTES de publicar el HTML.
--
-- Qué hace
--   · rrhh_concepto_familia: qué familia le asigna administración a cada concepto (empresa + número) cuando NO quiere la que sale por defecto
--     del catálogo (sueldos trabajados, licencias pagadas, SAC, bajas, contribuciones, bonos, efectivo, beneficios). Una fila por concepto.
--     La familia se aplica al LEER: cambiarla reclasifica todos los meses ya cargados; no toca ninguna liquidación.
--   · Sin datos personales ni importes. Sección «costos» de RRHH (ver / editar). RLS solo para authenticated, nunca anon. Idempotente.
-- Reversible: drop table public.rrhh_concepto_familia;
-- =====================================================================
begin;
create table if not exists public.rrhh_concepto_familia (
  nro_concepto text not null,
  empresa      text not null check (empresa in ('4H','4H_OC')),
  familia      text not null check (length(trim(familia)) between 1 and 60),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (nro_concepto, empresa)
);
alter table public.rrhh_concepto_familia enable row level security;
drop policy if exists rrhh_concepto_familia_sel on public.rrhh_concepto_familia;
drop policy if exists rrhh_concepto_familia_ins on public.rrhh_concepto_familia;
drop policy if exists rrhh_concepto_familia_upd on public.rrhh_concepto_familia;
drop policy if exists rrhh_concepto_familia_del on public.rrhh_concepto_familia;
create policy rrhh_concepto_familia_sel on public.rrhh_concepto_familia for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_concepto_familia_ins on public.rrhh_concepto_familia for insert to authenticated with check (public.rrhh_puede_editar('costos'));
create policy rrhh_concepto_familia_upd on public.rrhh_concepto_familia for update to authenticated using (public.rrhh_puede_editar('costos')) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_concepto_familia_del on public.rrhh_concepto_familia for delete to authenticated using (public.rrhh_puede_editar('costos'));
revoke all on public.rrhh_concepto_familia from anon;
grant select, insert, update, delete on public.rrhh_concepto_familia to authenticated;
commit;
select count(*) as tabla_1_esperada from information_schema.tables where table_schema='public' and table_name='rrhh_concepto_familia';
