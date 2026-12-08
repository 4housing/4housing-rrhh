-- RRHH · 67: «Cerrar liquidación» — un mes cerrado no se puede modificar más (lo hace cumplir la base, no solo la pantalla).
-- Tabla rrhh_liquidacion_cierre (un renglón por mes cerrado) + log de cierres y reaperturas. Funciones: rrhh_mes_cerrado(periodo), rrhh_liquidacion_cerrar(periodo), rrhh_liquidacion_reabrir(periodo).
--   · Cerrar: quien tenga «Liquidación» con Editar. No se puede cerrar un mes con extras pendientes de autorización.
--   · Reabrir: solo dirección (es_direccion()), queda en el log.
-- Qué queda bloqueado en un mes cerrado (alta, cambio y baja): extras (por fecha), beneficios del mes y sus usos, bonos extra (hitos de ese mes, sus ajustes y las personas del bono),
--   adelantos de copar (si el mes de pago o algún mes de descuento está cerrado). NO bloquea (por ahora): escalas salariales y coeficientes de copar, ni la importación de informes de Tango.
-- Sin datos personales. RLS authenticated; la tabla de cierres solo se escribe con las funciones. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: drop trigger rrhh_cierre_* (ver abajo) y drop table public.rrhh_liquidacion_cierre_log, public.rrhh_liquidacion_cierre; drop function public.rrhh_mes_cerrado(text), rrhh_liquidacion_cerrar(text), rrhh_liquidacion_reabrir(text), rrhh_cierre_guardia_*().
begin;

create table if not exists public.rrhh_liquidacion_cierre (
  periodo    text primary key check (periodo ~ '^\d{4}-\d{2}$'),
  cerrado_en timestamptz not null default now(),
  cerrado_por uuid default auth.uid()
);
create table if not exists public.rrhh_liquidacion_cierre_log (
  id      bigint generated always as identity primary key,
  periodo text not null,
  accion  text not null check (accion in ('cerrar', 'reabrir')),
  por     uuid default auth.uid(),
  en      timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['rrhh_liquidacion_cierre', 'rrhh_liquidacion_cierre_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_sel', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.rrhh_puede_ver(''liquidacion'') or public.rrhh_puede_ver(''costos'') or public.rrhh_puede_ver(''autorizar''))', t || '_sel', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

create or replace function public.rrhh_mes_cerrado(p_periodo text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rrhh_liquidacion_cierre where periodo = p_periodo);
$$;
revoke all on function public.rrhh_mes_cerrado(text) from public, anon;
grant execute on function public.rrhh_mes_cerrado(text) to authenticated;

create or replace function public.rrhh_liquidacion_cerrar(p_periodo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_pend integer;
begin
  if not coalesce(public.rrhh_puede_editar('liquidacion'), false) then raise exception 'Sin permiso para cerrar la liquidación.'; end if;
  if p_periodo is null or p_periodo !~ '^\d{4}-\d{2}$' then raise exception 'Período inválido.'; end if;
  if public.rrhh_mes_cerrado(p_periodo) then raise exception 'El mes % ya está cerrado.', p_periodo; end if;
  select count(*) into v_pend from public.rrhh_extras where estado = 'pendiente' and to_char(fecha, 'YYYY-MM') = p_periodo;
  if v_pend > 0 then raise exception 'No se puede cerrar %: hay % extra(s) pendiente(s) de autorización.', p_periodo, v_pend; end if;
  insert into public.rrhh_liquidacion_cierre (periodo) values (p_periodo);
  insert into public.rrhh_liquidacion_cierre_log (periodo, accion) values (p_periodo, 'cerrar');
end $$;

create or replace function public.rrhh_liquidacion_reabrir(p_periodo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.es_direccion(), false) then raise exception 'Solo dirección puede reabrir una liquidación cerrada.'; end if;
  if not public.rrhh_mes_cerrado(p_periodo) then raise exception 'El mes % no está cerrado.', p_periodo; end if;
  delete from public.rrhh_liquidacion_cierre where periodo = p_periodo;
  insert into public.rrhh_liquidacion_cierre_log (periodo, accion) values (p_periodo, 'reabrir');
end $$;
revoke all on function public.rrhh_liquidacion_cerrar(text), public.rrhh_liquidacion_reabrir(text) from public, anon;
grant execute on function public.rrhh_liquidacion_cerrar(text), public.rrhh_liquidacion_reabrir(text) to authenticated;

-- Guardias: cada una mira los meses de la fila vieja y de la nueva (un cambio de mes también cuenta)
create or replace function public.rrhh_cierre_avisar(p_mes text) returns void language plpgsql as $$
begin
  if p_mes is not null and public.rrhh_mes_cerrado(p_mes) then raise exception 'El mes % está cerrado: no se puede modificar. Pedile a dirección que lo reabra.', p_mes using errcode = 'P0001'; end if;
end $$;

create or replace function public.rrhh_cierre_guardia_periodo() returns trigger language plpgsql as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then perform public.rrhh_cierre_avisar(old.periodo); end if;
  if tg_op in ('INSERT', 'UPDATE') then perform public.rrhh_cierre_avisar(new.periodo); end if;
  return coalesce(new, old);
end $$;

create or replace function public.rrhh_cierre_guardia_extras() returns trigger language plpgsql as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then perform public.rrhh_cierre_avisar(to_char(old.fecha, 'YYYY-MM')); end if;
  if tg_op in ('INSERT', 'UPDATE') then perform public.rrhh_cierre_avisar(to_char(new.fecha, 'YYYY-MM')); end if;
  return coalesce(new, old);
end $$;

create or replace function public.rrhh_cierre_guardia_bono_ajuste() returns trigger language plpgsql as $$
declare v text;
begin
  if tg_op in ('UPDATE', 'DELETE') then select periodo into v from public.rrhh_bono_extra_hito where bono_id = old.bono_id and nro = old.nro; perform public.rrhh_cierre_avisar(v); end if;
  if tg_op in ('INSERT', 'UPDATE') then select periodo into v from public.rrhh_bono_extra_hito where bono_id = new.bono_id and nro = new.nro; perform public.rrhh_cierre_avisar(v); end if;
  return coalesce(new, old);
end $$;

create or replace function public.rrhh_cierre_guardia_bono_persona() returns trigger language plpgsql as $$
declare v text; b bigint;
begin
  for b in select x from unnest(array[case when tg_op in ('UPDATE', 'DELETE') then old.bono_id end, case when tg_op in ('INSERT', 'UPDATE') then new.bono_id end]) x where x is not null loop
    for v in select periodo from public.rrhh_bono_extra_hito where bono_id = b loop perform public.rrhh_cierre_avisar(v); end loop;
  end loop;
  return coalesce(new, old);
end $$;

create or replace function public.rrhh_cierre_guardia_adelanto() returns trigger language plpgsql as $$
declare r public.rrhh_adelanto_copar; i integer; ym text; y integer; m integer;
begin
  foreach r in array array[case when tg_op in ('UPDATE', 'DELETE') then old end, case when tg_op in ('INSERT', 'UPDATE') then new end] loop
    if r.id is null and r.legajo is null then continue; end if;
    perform public.rrhh_cierre_avisar(r.mes_pago);
    y := substr(r.mes_desde, 1, 4)::integer; m := substr(r.mes_desde, 6, 2)::integer;
    for i in 0 .. greatest(r.cuotas, 1) - 1 loop
      perform public.rrhh_cierre_avisar(to_char(make_date(y, m, 1) + make_interval(months => i), 'YYYY-MM'));
    end loop;
  end loop;
  return coalesce(new, old);
end $$;

drop trigger if exists rrhh_cierre_beneficio_mes on public.rrhh_beneficio_mes;
create trigger rrhh_cierre_beneficio_mes before insert or update or delete on public.rrhh_beneficio_mes for each row execute function public.rrhh_cierre_guardia_periodo();
drop trigger if exists rrhh_cierre_beneficio_uso on public.rrhh_beneficio_uso;
create trigger rrhh_cierre_beneficio_uso before insert or update or delete on public.rrhh_beneficio_uso for each row execute function public.rrhh_cierre_guardia_periodo();
drop trigger if exists rrhh_cierre_extras on public.rrhh_extras;
create trigger rrhh_cierre_extras before insert or update or delete on public.rrhh_extras for each row execute function public.rrhh_cierre_guardia_extras();
drop trigger if exists rrhh_cierre_bono_hito on public.rrhh_bono_extra_hito;
create trigger rrhh_cierre_bono_hito before insert or update or delete on public.rrhh_bono_extra_hito for each row execute function public.rrhh_cierre_guardia_periodo();
drop trigger if exists rrhh_cierre_bono_ajuste on public.rrhh_bono_extra_ajuste;
create trigger rrhh_cierre_bono_ajuste before insert or update or delete on public.rrhh_bono_extra_ajuste for each row execute function public.rrhh_cierre_guardia_bono_ajuste();
drop trigger if exists rrhh_cierre_bono_persona on public.rrhh_bono_extra_persona;
create trigger rrhh_cierre_bono_persona before insert or update or delete on public.rrhh_bono_extra_persona for each row execute function public.rrhh_cierre_guardia_bono_persona();
drop trigger if exists rrhh_cierre_adelanto on public.rrhh_adelanto_copar;
create trigger rrhh_cierre_adelanto before insert or update or delete on public.rrhh_adelanto_copar for each row execute function public.rrhh_cierre_guardia_adelanto();

commit;

-- Verificación (solo lectura): tablas con RLS, 7 triggers de guardia
select (select count(*) from pg_trigger where tgname like 'rrhh\_cierre\_%' and not tgisinternal) as triggers_guardia,
       (select count(*) from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname in ('rrhh_liquidacion_cierre', 'rrhh_liquidacion_cierre_log') and c.relrowsecurity) as tablas_con_rls;
