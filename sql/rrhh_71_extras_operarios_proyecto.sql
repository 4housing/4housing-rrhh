-- RRHH · 71: proyecto al que se imputan los sábados, domingos/feriados y horas extra de los OPERARIOS (jornaleros), por día y por persona.
-- Las novedades salen de Tango (rrhh_novedades) o de Fichadas; acá solo se guarda a qué proyecto de Compras (o «Gasto general») va cada una.
-- RLS authenticated con la sección «costos» (Ver = select · Editar = insert/update/delete; también puede clasificar quien tiene «autorizar»).
-- Un mes de liquidación CERRADO no se modifica (usa la guardia de sql/rrhh_67). Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: drop table public.rrhh_extra_ope_proyecto;
begin;
create table if not exists public.rrhh_extra_ope_proyecto (
  fecha            date    not null,
  legajo           integer not null check (legajo > 0),
  tipo             text    not null check (tipo in ('sabado', 'feriado', 'extra50oc')),
  proyecto_codigo  text    not null check (length(proyecto_codigo) <= 60),
  proyecto_nombre  text    check (proyecto_nombre is null or length(proyecto_nombre) <= 120),
  actualizado_por  uuid    default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  primary key (fecha, legajo, tipo)
);
alter table public.rrhh_extra_ope_proyecto enable row level security;
drop policy if exists rrhh_extra_ope_proyecto_sel on public.rrhh_extra_ope_proyecto;
drop policy if exists rrhh_extra_ope_proyecto_ins on public.rrhh_extra_ope_proyecto;
drop policy if exists rrhh_extra_ope_proyecto_upd on public.rrhh_extra_ope_proyecto;
drop policy if exists rrhh_extra_ope_proyecto_del on public.rrhh_extra_ope_proyecto;
create policy rrhh_extra_ope_proyecto_sel on public.rrhh_extra_ope_proyecto for select to authenticated using (public.rrhh_puede_ver('costos') or public.rrhh_puede_ver('autorizar'));
create policy rrhh_extra_ope_proyecto_ins on public.rrhh_extra_ope_proyecto for insert to authenticated with check (public.rrhh_puede_editar('costos') or public.rrhh_puede_editar('autorizar'));
create policy rrhh_extra_ope_proyecto_upd on public.rrhh_extra_ope_proyecto for update to authenticated using (public.rrhh_puede_editar('costos') or public.rrhh_puede_editar('autorizar')) with check (public.rrhh_puede_editar('costos') or public.rrhh_puede_editar('autorizar'));
create policy rrhh_extra_ope_proyecto_del on public.rrhh_extra_ope_proyecto for delete to authenticated using (public.rrhh_puede_editar('costos') or public.rrhh_puede_editar('autorizar'));

-- mes de liquidación cerrado: no se toca (misma guardia que rrhh_extras, por la columna fecha)
drop trigger if exists rrhh_cierre_extra_ope on public.rrhh_extra_ope_proyecto;
create trigger rrhh_cierre_extra_ope before insert or update or delete on public.rrhh_extra_ope_proyecto for each row execute function public.rrhh_cierre_guardia_extras();
commit;
-- Verificación (esperado: policies 4, trigger 1)
select (select count(*) from pg_policies where schemaname = 'public' and tablename = 'rrhh_extra_ope_proyecto') as policies_4_esperado,
       (select count(*) from pg_trigger where tgrelid = 'public.rrhh_extra_ope_proyecto'::regclass and not tgisinternal) as trigger_1_esperado;
