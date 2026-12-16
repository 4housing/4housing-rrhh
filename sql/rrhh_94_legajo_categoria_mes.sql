-- RRHH · 94: categoría administrativa de cada legajo POR MES (vigencia). Sirve para calcular «Liquidación efectivo mensualizados» de meses pasados con la categoría que la persona tenía entonces.
-- Cada fila = «desde el mes AAAA-MM la persona está en esta categoría» (código de la escala: TRA, PPT, INT I, INT II, INT III, AVZ I, AVZ II, COO I…). Un mes usa la última fila con desde ≤ mes;
-- antes de la primera fila se usa la primera; un legajo sin filas usa su categoría actual del padrón (nada cambia para ellos).
-- Sin datos personales: solo legajo y categoría (los carga una persona a mano). RLS siempre authenticated, sección «costos» (Ver = select · Editar = insert/update/delete).
-- Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS. Reversible: drop table public.rrhh_legajo_categoria_mes;
begin;

create table if not exists public.rrhh_legajo_categoria_mes (
  legajo     integer not null check (legajo > 0),
  desde      text    not null check (desde ~ '^\d{4}-\d{2}$'),
  categoria  text    not null check (length(categoria) between 1 and 20),
  creado_por uuid default auth.uid(),
  creado_en  timestamptz not null default now(),
  primary key (legajo, desde)
);

alter table public.rrhh_legajo_categoria_mes enable row level security;
drop policy if exists rrhh_legajo_categoria_mes_sel on public.rrhh_legajo_categoria_mes;
drop policy if exists rrhh_legajo_categoria_mes_ins on public.rrhh_legajo_categoria_mes;
drop policy if exists rrhh_legajo_categoria_mes_upd on public.rrhh_legajo_categoria_mes;
drop policy if exists rrhh_legajo_categoria_mes_del on public.rrhh_legajo_categoria_mes;
create policy rrhh_legajo_categoria_mes_sel on public.rrhh_legajo_categoria_mes for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_legajo_categoria_mes_ins on public.rrhh_legajo_categoria_mes for insert to authenticated with check (public.rrhh_puede_editar('costos'));
create policy rrhh_legajo_categoria_mes_upd on public.rrhh_legajo_categoria_mes for update to authenticated using (public.rrhh_puede_editar('costos')) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_legajo_categoria_mes_del on public.rrhh_legajo_categoria_mes for delete to authenticated using (public.rrhh_puede_editar('costos'));

commit;

-- Verificación (solo lectura): rls = true, 4 políticas y ninguna para anon.
select c.relrowsecurity as rls, (select count(*) from pg_policies p where p.schemaname='public' and p.tablename=c.relname) as politicas,
       (select count(*) from pg_policies p where p.schemaname='public' and p.tablename=c.relname and 'anon' = any(p.roles)) as politicas_anon
from pg_class c where c.oid = 'public.rrhh_legajo_categoria_mes'::regclass;
