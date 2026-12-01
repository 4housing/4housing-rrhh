-- =====================================================================
-- RRHH · paso 25 · Catálogo de motivos (rrhh_motivos) para resolver anomalías y corregir fichadas
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, ANTES de publicar el HTML.
--
-- Qué hace: una lista de motivos para que los motivos sean parejos («Estudios médicos 4H (pedido por la empresa)», «En montaje»…).
-- La pantalla de Fichadas los ofrece en un desplegable y se administran desde el botón «Motivos». Sin datos personales ni importes.
-- Sección «liquidacion» de RRHH (ver / editar). RLS solo authenticated, nunca anon. Se puede volver a correr (no duplica).
-- Si no se corre, la pantalla usa una lista de arranque propia (la misma de abajo) y no se pueden agregar motivos.
-- Reversible: drop table public.rrhh_motivos;
-- =====================================================================
begin;
create table if not exists public.rrhh_motivos (
  id bigint generated always as identity primary key,
  nombre text not null check (length(trim(nombre)) between 2 and 80),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);
create unique index if not exists rrhh_motivos_nombre_uq on public.rrhh_motivos (lower(trim(nombre)));
alter table public.rrhh_motivos enable row level security;
drop policy if exists rrhh_motivos_sel on public.rrhh_motivos;
drop policy if exists rrhh_motivos_ins on public.rrhh_motivos;
drop policy if exists rrhh_motivos_upd on public.rrhh_motivos;
create policy rrhh_motivos_sel on public.rrhh_motivos for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_motivos_ins on public.rrhh_motivos for insert to authenticated with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_motivos_upd on public.rrhh_motivos for update to authenticated using (public.rrhh_puede_editar('liquidacion')) with check (public.rrhh_puede_editar('liquidacion'));
revoke all on public.rrhh_motivos from anon;
grant select, insert, update on public.rrhh_motivos to authenticated;
insert into public.rrhh_motivos (nombre) values
  ('Estudios médicos 4H (pedidos por la empresa)'),
  ('En montaje'),
  ('Olvidó fichar'),
  ('Falla del reloj'),
  ('Turno médico personal'),
  ('Trámite personal autorizado')
on conflict do nothing;
commit;
select count(*) as motivos_6_esperados_o_mas from public.rrhh_motivos;
