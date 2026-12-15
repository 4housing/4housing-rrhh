-- RRHH · 92: «Adelantos de bono» — registro de los adelantos de bono (por ejemplo, de montaje); los carga RRHH.
-- Cada solicitud: fecha de solicitud, legajo, importe, mes en que se paga (valor adelantado) y cómo se descuenta: cantidad de cuotas iguales desde un mes.
-- Por ahora es solo registro y proyección: no alimenta la Liquidación ni el costo (un adelanto se recupera del bono, no es costo).
-- Sin datos personales: solo legajo e importes (el nombre sale del padrón). RLS siempre authenticated con la sección «liquidacion» (Ver = select · Editar = insert/update/delete).
-- Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS. Reversible: drop table public.rrhh_adelanto_bono;
begin;

create table if not exists public.rrhh_adelanto_bono (
  id              bigint generated always as identity primary key,
  fecha_solicitud date    not null,
  legajo          integer not null check (legajo > 0),
  importe         numeric(14,2) not null check (importe > 0),
  mes_pago        text    not null check (mes_pago ~ '^\d{4}-\d{2}$'),       -- mes en que se paga el adelanto (suma en la Liquidación)
  cuotas          smallint not null default 1 check (cuotas between 1 and 60),
  mes_desde       text    not null check (mes_desde ~ '^\d{4}-\d{2}$'),      -- primer mes de descuento (resta una cuota por mes, cuotas iguales)
  nota            text check (nota is null or length(nota) <= 200),
  creado_por      uuid default auth.uid(),
  creado_en       timestamptz not null default now()
);
create index if not exists rrhh_adelanto_bono_legajo_idx on public.rrhh_adelanto_bono (legajo);

alter table public.rrhh_adelanto_bono enable row level security;
drop policy if exists rrhh_adelanto_bono_sel on public.rrhh_adelanto_bono;
drop policy if exists rrhh_adelanto_bono_ins on public.rrhh_adelanto_bono;
drop policy if exists rrhh_adelanto_bono_upd on public.rrhh_adelanto_bono;
drop policy if exists rrhh_adelanto_bono_del on public.rrhh_adelanto_bono;
create policy rrhh_adelanto_bono_sel on public.rrhh_adelanto_bono for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_adelanto_bono_ins on public.rrhh_adelanto_bono for insert to authenticated with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_adelanto_bono_upd on public.rrhh_adelanto_bono for update to authenticated using (public.rrhh_puede_editar('liquidacion')) with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_adelanto_bono_del on public.rrhh_adelanto_bono for delete to authenticated using (public.rrhh_puede_editar('liquidacion'));
revoke all on public.rrhh_adelanto_bono from anon;
grant select, insert, update, delete on public.rrhh_adelanto_bono to authenticated;

commit;

-- Verificación (solo lectura): RLS activa, 4 políticas, anon sin acceso
select c.relname, c.relrowsecurity as rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas,
       has_table_privilege('anon', c.oid, 'select') as anon_select
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = 'rrhh_adelanto_bono';
