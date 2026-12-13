-- RRHH · 70: imputación del COPAR de operarios a proyectos (por mes).
-- Cada renglón de la proyección de facturación del mes (proyecto + concepto) se asigna a un proyecto de Compras (o «Gasto general»).
-- El copar del mes se reparte entre esos proyectos en proporción a los USD de cada renglón. La elección vale solo para ese mes.
-- RLS authenticated con la sección «costos» (Ver = select · Editar = insert/update/delete). Un mes de copar CERRADO no se modifica. Aditivo e idempotente.
-- Orden de deploy: este SQL primero, después el HTML/JS. Reversible: drop table public.rrhh_copar_imputacion;
begin;
create table if not exists public.rrhh_copar_imputacion (
  mes              text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  proyecto         text not null check (length(proyecto) <= 200),   -- proyecto de la proyección de facturación (texto tal cual está en rrhh_copar_base)
  concepto         text not null check (length(concepto) <= 200),
  proyecto_codigo  text not null check (length(proyecto_codigo) <= 60),   -- destino: código del proyecto de Compras o GG
  proyecto_nombre  text check (proyecto_nombre is null or length(proyecto_nombre) <= 120),
  actualizado_por  uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  primary key (mes, proyecto, concepto)
);
alter table public.rrhh_copar_imputacion enable row level security;
drop policy if exists rrhh_copar_imputacion_sel on public.rrhh_copar_imputacion;
drop policy if exists rrhh_copar_imputacion_ins on public.rrhh_copar_imputacion;
drop policy if exists rrhh_copar_imputacion_upd on public.rrhh_copar_imputacion;
drop policy if exists rrhh_copar_imputacion_del on public.rrhh_copar_imputacion;
create policy rrhh_copar_imputacion_sel on public.rrhh_copar_imputacion for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_copar_imputacion_ins on public.rrhh_copar_imputacion for insert to authenticated
  with check (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_imputacion.mes and m.cerrado));
create policy rrhh_copar_imputacion_upd on public.rrhh_copar_imputacion for update to authenticated
  using (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_imputacion.mes and m.cerrado))
  with check (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_imputacion.mes and m.cerrado));
create policy rrhh_copar_imputacion_del on public.rrhh_copar_imputacion for delete to authenticated
  using (public.rrhh_puede_editar('costos') and not exists (select 1 from public.rrhh_copar_mes m where m.mes = rrhh_copar_imputacion.mes and m.cerrado));
commit;
-- Verificación (esperado: 1 fila, 4 policies)
select (select count(*) from pg_policies where schemaname = 'public' and tablename = 'rrhh_copar_imputacion') as policies_4_esperado,
       (select count(*) from public.rrhh_copar_imputacion) as filas_0_al_inicio;
