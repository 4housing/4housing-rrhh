-- =====================================================================
-- RRHH · paso 32: escala de los jornalizados de Neuquén (solapa «NQN» de Escalas)
--   · rrhh_escala_nqn: una fila por mes con el jornal EFECTIVO por día (el que sube con la paritaria UOM, base de 11 días por quincena).
--       recibo_quincenal_ref / efectivo_quincenal_ref: la base de partida (solo se carga en el primer mes). El recibo real sale de Tango.
--   · rrhh_escala_nqn_quincena: totales de cada quincena liquidada (días hábiles, jornal aplicado, neto recibo, neto efectivo, cantidad de personas).
--       Son totales, NO datos por persona.
--   Los valores se cargan desde la pantalla (Escalas → NQN → «Cargar desde Excel…»); NO van en este archivo (el repo es público).
--   RLS solo para authenticated, nunca anon; ver/editar con la sección «costos».
-- Reversible: drop table public.rrhh_escala_nqn_quincena; drop table public.rrhh_escala_nqn;
-- =====================================================================
begin;

create table if not exists public.rrhh_escala_nqn (
  periodo                text primary key check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  jornal_efectivo        numeric(14,2) not null check (jornal_efectivo > 0),
  recibo_quincenal_ref   numeric(14,2),
  efectivo_quincenal_ref numeric(14,2),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        uuid default auth.uid()
);

create table if not exists public.rrhh_escala_nqn_quincena (
  periodo         text not null check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  quincena        smallint not null check (quincena in (1,2)),
  dias            smallint,
  jornal_base     numeric(14,2),
  neto_recibo     numeric(14,2),
  neto_efectivo   numeric(14,2),
  personas        smallint,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (periodo, quincena)
);

do $$
declare t text;
begin
  foreach t in array array['rrhh_escala_nqn','rrhh_escala_nqn_quincena'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_sel', t);
    execute format('drop policy if exists %I on public.%I', t||'_ins', t);
    execute format('drop policy if exists %I on public.%I', t||'_upd', t);
    execute format('drop policy if exists %I on public.%I', t||'_del', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.rrhh_puede_ver(%L))', t||'_sel', t, 'costos');
    execute format('create policy %I on public.%I for insert to authenticated with check (public.rrhh_puede_editar(%L))', t||'_ins', t, 'costos');
    execute format('create policy %I on public.%I for update to authenticated using (public.rrhh_puede_editar(%L)) with check (public.rrhh_puede_editar(%L))', t||'_upd', t, 'costos', 'costos');
    execute format('create policy %I on public.%I for delete to authenticated using (public.rrhh_puede_editar(%L))', t||'_del', t, 'costos');
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

commit;

-- Verificación (solo lectura): 2 tablas
select count(*) as tablas_2_esperadas from information_schema.tables
 where table_schema='public' and table_name in ('rrhh_escala_nqn','rrhh_escala_nqn_quincena');
