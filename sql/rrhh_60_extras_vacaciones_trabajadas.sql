-- RRHH · 60: nuevo concepto «Vacaciones trabajadas» en las extras de mensualizados (caso no habitual: se liquidan las vacaciones y la persona igual trabaja, así que se le pagan además).
-- Lo cargan RRHH o los supervisores (los mismos que cargan extras: permiso Editar en «Autorizar solicitudes»), directo en la solapa «Horas extra y feriados»: legajo, fecha y días. No hay pedido de la persona.
-- Solo amplía el tipo permitido (tabla y función de carga). No toca datos. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: volver a la lista de tipos anterior (extra50, extra50oc, sabado, feriado) en el check y en rrhh_extra_cargar (solo si no hay cargas de tipo 'vacaciones').
begin;

do $$
declare r record;
begin
  for r in select conname from pg_constraint where conrelid = 'public.rrhh_extras'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%extra50oc%' loop
    execute format('alter table public.rrhh_extras drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.rrhh_extras add constraint rrhh_extras_tipo_check check (tipo in ('extra50', 'extra50oc', 'sabado', 'feriado', 'vacaciones'));

create or replace function public.rrhh_extra_cargar(p_legajo integer, p_fecha date, p_tipo text, p_cantidad numeric, p_comentario text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.rrhh_puede_editar('autorizar') then raise exception 'Sin permiso para cargar extras.'; end if;
  if p_tipo not in ('extra50', 'extra50oc', 'sabado', 'feriado', 'vacaciones') then raise exception 'Tipo inválido.'; end if;
  if p_fecha is null then raise exception 'Falta la fecha.'; end if;
  if p_cantidad is null or p_cantidad <= 0 or p_cantidad > 24 then raise exception 'La cantidad tiene que ser mayor que 0 y hasta 24.'; end if;
  if p_comentario is not null and length(p_comentario) > 200 then raise exception 'El comentario pasa los 200 caracteres.'; end if;
  if not exists (select 1 from public.rrhh_empleados e where e.legajo = p_legajo) then raise exception 'El legajo % no existe en Legajos.', p_legajo; end if;
  if exists (select 1 from public.rrhh_extras x where x.legajo = p_legajo and x.fecha = p_fecha and x.tipo = p_tipo and x.estado <> 'anulada') then
    raise exception 'Ya hay una carga del legajo % para ese día y tipo. Anulala primero si hay que corregirla.', p_legajo;
  end if;
  insert into public.rrhh_extras (legajo, fecha, tipo, cantidad, comentario) values (p_legajo, p_fecha, p_tipo, p_cantidad, nullif(btrim(p_comentario), '')) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.rrhh_extra_cargar(integer, date, text, numeric, text) from public, anon;
grant execute on function public.rrhh_extra_cargar(integer, date, text, numeric, text) to authenticated;

commit;

-- Verificación (solo lectura)
select conname, pg_get_constraintdef(oid) as definicion from pg_constraint where conrelid = 'public.rrhh_extras'::regclass and contype = 'c';
select has_function_privilege('anon', 'public.rrhh_extra_cargar(integer, date, text, numeric, text)', 'execute') as anon_ejecuta_esperado_false;
