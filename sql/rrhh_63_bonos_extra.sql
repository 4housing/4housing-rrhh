-- RRHH · 63: «Bonos Extra» (solapa dentro de «Bonos de proyecto»): bonos EXCEPCIONALES por proyecto, pagados por hitos.
-- Un bono extra (ej. un proyecto grande) tiene hitos (mes en que se paga y porcentaje) y personas con su base; el bono de cada persona en cada hito = base × porcentaje,
-- salvo que se cargue un importe a mano (ajuste, ej. alguien que no cobra un hito). La «Liquidación» de efectivo mensualizados toma, en la columna «Bono proyecto», lo que cae en cada mes.
-- Tablas: rrhh_bono_extra (proyecto), rrhh_bono_extra_hito, rrhh_bono_extra_persona (legajo + base), rrhh_bono_extra_ajuste (importe a mano). Sin datos personales: solo legajo e importes.
-- RLS siempre authenticated con la sección «costos» (ver / editar). Los datos NO van en este archivo (se cargan aparte, a mano). Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: drop table public.rrhh_bono_extra_ajuste, public.rrhh_bono_extra_persona, public.rrhh_bono_extra_hito, public.rrhh_bono_extra;
begin;

create table if not exists public.rrhh_bono_extra (
  id        bigint generated always as identity primary key,
  nombre    text not null check (length(btrim(nombre)) between 1 and 60),
  nota      text check (nota is null or length(nota) <= 300),
  activo    boolean not null default true,
  creado_en timestamptz not null default now()
);
create unique index if not exists rrhh_bono_extra_nombre_uq on public.rrhh_bono_extra (lower(btrim(nombre)));

create table if not exists public.rrhh_bono_extra_hito (
  bono_id     bigint   not null references public.rrhh_bono_extra(id) on delete cascade,
  nro         smallint not null check (nro > 0),
  descripcion text check (descripcion is null or length(descripcion) <= 80),
  referencia  text check (referencia is null or length(referencia) <= 20),                -- «#4», «#9»: el número de hito del proyecto, si se conoce
  periodo     text     not null check (periodo ~ '^\d{4}-\d{2}$'),                         -- mes en que se paga
  porcentaje  numeric(7,4) not null check (porcentaje >= 0 and porcentaje <= 1),          -- 0,30 = 30 %
  primary key (bono_id, nro)
);

create table if not exists public.rrhh_bono_extra_persona (
  bono_id bigint  not null references public.rrhh_bono_extra(id) on delete cascade,
  legajo  integer not null check (legajo > 0),
  base    numeric(14,2) not null check (base >= 0),                                        -- base sobre la que se aplica el porcentaje de cada hito
  primary key (bono_id, legajo)
);

create table if not exists public.rrhh_bono_extra_ajuste (
  bono_id bigint   not null,
  nro     smallint not null,
  legajo  integer  not null check (legajo > 0),
  importe numeric(14,2) not null check (importe >= 0),                                     -- reemplaza a base × porcentaje en ese hito (0 = no cobra ese hito)
  primary key (bono_id, nro, legajo),
  foreign key (bono_id, nro) references public.rrhh_bono_extra_hito (bono_id, nro) on delete cascade
);

do $$ declare t text; begin
  foreach t in array array['rrhh_bono_extra', 'rrhh_bono_extra_hito', 'rrhh_bono_extra_persona', 'rrhh_bono_extra_ajuste'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_sel', t);
    execute format('drop policy if exists %I on public.%I', t || '_ins', t);
    execute format('drop policy if exists %I on public.%I', t || '_upd', t);
    execute format('drop policy if exists %I on public.%I', t || '_del', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.rrhh_puede_ver(''costos''))', t || '_sel', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.rrhh_puede_editar(''costos''))', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.rrhh_puede_editar(''costos'')) with check (public.rrhh_puede_editar(''costos''))', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.rrhh_puede_editar(''costos''))', t || '_del', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

commit;

-- Verificación (solo lectura): 4 tablas con RLS activa y 4 políticas cada una; anon sin acceso
select c.relname, c.relrowsecurity as rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas,
       has_table_privilege('anon', c.oid, 'select') as anon_select
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('rrhh_bono_extra', 'rrhh_bono_extra_hito', 'rrhh_bono_extra_persona', 'rrhh_bono_extra_ajuste') order by 1;
