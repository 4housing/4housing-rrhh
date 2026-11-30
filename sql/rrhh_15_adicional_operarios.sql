-- =====================================================================
-- RRHH · paso 15 · Adicional por hora de operarios (tabla AACFA del libro de bonos)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_14_categorias_tango.sql y ANTES de publicar el HTML.
--
-- Qué hace (solo agrega; no borra ni cambia datos)
--   · rrhh_adicional_hora: el adicional por hora de cada categoría UOM (código de Tango: OP, OPC, OFM, SPROY1…) y mes de vigencia.
--     En el libro de bonos entra así: sueldo diario bruto de un operario = valor hora × 9 + adicional × 8 (el adicional se suma a las horas
--     de la jornada menos la de descanso). Los valores se cargan desde la pantalla (Bonos de proyecto → Categorías) leyendo la hoja AACFA del
--     libro, o a mano; NO van en este archivo.
--   · RLS solo para authenticated, nunca anon; ver/editar con la sección «costos».
-- Reversible: drop table public.rrhh_adicional_hora;
-- =====================================================================
begin;

create table if not exists public.rrhh_adicional_hora (
  categoria       text not null,
  periodo         text not null check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  adicional_hora  numeric(12,4) not null check (adicional_hora >= 0),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (categoria, periodo)
);

alter table public.rrhh_adicional_hora enable row level security;
do $$
declare t text := 'rrhh_adicional_hora';
begin
  execute format('drop policy if exists %I on public.%I', t||'_sel', t);
  execute format('drop policy if exists %I on public.%I', t||'_ins', t);
  execute format('drop policy if exists %I on public.%I', t||'_upd', t);
  execute format('drop policy if exists %I on public.%I', t||'_del', t);
  execute format('create policy %I on public.%I for select to authenticated using (public.rrhh_puede_ver(%L))', t||'_sel', t, 'costos');
  execute format('create policy %I on public.%I for insert to authenticated with check (public.rrhh_puede_editar(%L))', t||'_ins', t, 'costos');
  execute format('create policy %I on public.%I for update to authenticated using (public.rrhh_puede_editar(%L)) with check (public.rrhh_puede_editar(%L))', t||'_upd', t, 'costos', 'costos');
  execute format('create policy %I on public.%I for delete to authenticated using (public.rrhh_puede_editar(%L))', t||'_del', t, 'costos');
end $$;
revoke all on public.rrhh_adicional_hora from anon;
grant select, insert, update, delete on public.rrhh_adicional_hora to authenticated;

commit;

-- Verificación (solo lectura): 1 tabla
select count(*) as tabla_1_esperada from information_schema.tables where table_schema='public' and table_name='rrhh_adicional_hora';
