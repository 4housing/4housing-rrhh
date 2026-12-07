-- RRHH · 52: Beneficios (Combo Hogar, cochera y los que se agreguen).
-- · rrhh_beneficio       : el catálogo. signo -1 = se le DESCUENTA a la persona del efectivo (Combo Hogar) · +1 = es a su favor (cochera).
--                          modo 'uniforme' = un mismo valor por mes para todos (Combo Hogar; algunas personas pueden estar «bonificadas», o sea que lo usan sin pagarlo)
--                          modo 'individual' = el importe es distinto por persona y por mes (cochera: depende de la zona donde vive).
-- · rrhh_beneficio_mes   : el valor de cada beneficio en cada mes. La existencia de la fila = «ese mes está guardado».
-- · rrhh_beneficio_uso   : quién lo usó ese mes (solo las personas tildadas; legajo = rrhh_empleados.legajo, sin datos personales), con su importe (individual) o si está bonificado (uniforme).
-- Sección «costos» (ver / editar). RLS solo `authenticated`. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: drop table public.rrhh_beneficio_uso, public.rrhh_beneficio_mes, public.rrhh_beneficio;
begin;

create table if not exists public.rrhh_beneficio (
  id      bigint generated always as identity primary key,
  nombre  text not null check (length(btrim(nombre)) between 1 and 60),
  signo   smallint not null check (signo in (-1, 1)),
  modo    text not null default 'uniforme' check (modo in ('uniforme', 'individual')),
  activo  boolean not null default true,
  orden   integer not null default 0
);
alter table public.rrhh_beneficio add column if not exists modo text not null default 'uniforme' check (modo in ('uniforme', 'individual'));
create unique index if not exists rrhh_beneficio_nombre_uq on public.rrhh_beneficio (lower(btrim(nombre)));

create table if not exists public.rrhh_beneficio_mes (
  beneficio_id bigint not null references public.rrhh_beneficio(id) on delete cascade,
  periodo      text   not null check (periodo ~ '^\d{4}-\d{2}$'),
  valor        numeric(14,2) not null check (valor >= 0),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid default auth.uid(),
  primary key (beneficio_id, periodo)
);

create table if not exists public.rrhh_beneficio_uso (
  beneficio_id bigint  not null references public.rrhh_beneficio(id) on delete cascade,
  periodo      text    not null check (periodo ~ '^\d{4}-\d{2}$'),
  legajo       integer not null check (legajo > 0),
  importe      numeric(14,2) check (importe is null or importe >= 0),   -- solo beneficios 'individual'
  bonificado   boolean not null default false,                          -- solo beneficios 'uniforme': lo usa sin pagarlo
  primary key (beneficio_id, periodo, legajo)
);
alter table public.rrhh_beneficio_uso add column if not exists importe numeric(14,2) check (importe is null or importe >= 0);
alter table public.rrhh_beneficio_uso add column if not exists bonificado boolean not null default false;

do $$ declare t text; begin
  foreach t in array array['rrhh_beneficio', 'rrhh_beneficio_mes', 'rrhh_beneficio_uso'] loop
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

-- Los dos beneficios que ya existen en el catálogo de conceptos (55035 «Descuento - Combo Hogar», 55300 «Cochera»)
insert into public.rrhh_beneficio (nombre, signo, modo, orden)
select v.n, v.s, v.m, v.o from (values ('Combo Hogar', -1::smallint, 'uniforme', 1), ('Cochera', 1::smallint, 'individual', 2)) v(n, s, m, o)
where not exists (select 1 from public.rrhh_beneficio b where lower(btrim(b.nombre)) = lower(v.n));

commit;

-- Verificación (solo lectura): 3 tablas con RLS activa, 4 políticas cada una, y los 2 beneficios iniciales
select c.relname, c.relrowsecurity as rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('rrhh_beneficio', 'rrhh_beneficio_mes', 'rrhh_beneficio_uso') order by 1;
select id, nombre, signo, modo, activo from public.rrhh_beneficio order by orden, id;
