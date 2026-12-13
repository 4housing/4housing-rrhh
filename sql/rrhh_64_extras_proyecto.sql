-- RRHH · 64: a qué PROYECTO se imputa cada novedad de extras (horas extra, sábados, feriados, vacaciones trabajadas).
-- · rrhh_extras.proyecto / proyecto_nombre: código y nombre del proyecto (la lista sale de Compras: rrhh_proyectos(), instructivos de fabricación). Vacío = todavía sin clasificar.
-- · rrhh_extra_cargar: ahora acepta el proyecto (parámetros opcionales: la app del celular que llama con 5 parámetros sigue funcionando y deja la carga sin clasificar).
-- · rrhh_extra_proyecto(ids, proyecto, nombre): clasifica (o reclasifica) novedades ya cargadas. Lo puede hacer quien tiene «Autorizar solicitudes» Editar o «Costos» Editar. Solo cambia la imputación, no importes ni estados.
-- · rrhh_extra_listar: devuelve también el proyecto.
-- Sin datos personales ni de sueldos. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: drop function public.rrhh_extra_proyecto(uuid[], text, text); restaurar rrhh_extra_cargar y rrhh_extra_listar de rrhh_62; alter table public.rrhh_extras drop column proyecto, drop column proyecto_nombre.
begin;

alter table public.rrhh_extras add column if not exists proyecto text check (proyecto is null or length(proyecto) between 1 and 40);
alter table public.rrhh_extras add column if not exists proyecto_nombre text check (proyecto_nombre is null or length(proyecto_nombre) <= 120);

create or replace function public.rrhh_extra_listar(p_dias integer default 90)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.rrhh_puede_ver('autorizar') or public.rrhh_puede_ver('liquidacion')) then raise exception 'Sin permiso para ver las extras.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'legajo', x.legajo, 'persona', e.nombre, 'fecha', x.fecha, 'tipo', x.tipo, 'cantidad', x.cantidad, 'comentario', x.comentario,
             'estado', x.estado, 'motivo_anulada', x.motivo_anulada, 'creado_en', x.creado_en, 'cargado_por', coalesce(p.nombre, split_part(p.email, '@', 1)),
             'propia', (x.cargado_por is not distinct from auth.uid()), 'autorizada_por', coalesce(pa.nombre, split_part(pa.email, '@', 1)), 'autorizada_en', x.autorizada_en, 'pasada_en', x.pasada_en,
             'proyecto', x.proyecto, 'proyecto_nombre', x.proyecto_nombre)
           order by x.fecha desc, x.legajo)
      from public.rrhh_extras x
      left join public.rrhh_empleados e on e.legajo = x.legajo
      left join public.perfiles p on p.id = x.cargado_por
      left join public.perfiles pa on pa.id = x.autorizada_por
     where x.estado in ('pendiente', 'autorizada') or x.fecha >= public.rrhh_hoy_ar() - greatest(coalesce(p_dias, 90), 1)), '[]'::jsonb);
end $$;

-- Cargar (queda PENDIENTE hasta que otra persona la autorice), ahora con proyecto opcional
drop function if exists public.rrhh_extra_cargar(integer, date, text, numeric, text);
create or replace function public.rrhh_extra_cargar(p_legajo integer, p_fecha date, p_tipo text, p_cantidad numeric, p_comentario text default null, p_proyecto text default null, p_proyecto_nombre text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.rrhh_puede_editar('autorizar') then raise exception 'Sin permiso para cargar extras.'; end if;
  if p_tipo not in ('extra50', 'extra50oc', 'sabado', 'feriado', 'vacaciones') then raise exception 'Tipo inválido.'; end if;
  if p_fecha is null then raise exception 'Falta la fecha.'; end if;
  if p_cantidad is null or p_cantidad <= 0 or p_cantidad > 24 then raise exception 'La cantidad tiene que ser mayor que 0 y hasta 24.'; end if;
  if p_comentario is not null and length(p_comentario) > 200 then raise exception 'El comentario pasa los 200 caracteres.'; end if;
  if p_proyecto is not null and length(btrim(p_proyecto)) not between 1 and 40 then raise exception 'El código de proyecto no es válido.'; end if;
  if p_proyecto_nombre is not null and length(p_proyecto_nombre) > 120 then raise exception 'El nombre del proyecto es demasiado largo.'; end if;
  if not exists (select 1 from public.rrhh_empleados e where e.legajo = p_legajo) then raise exception 'El legajo % no existe en Legajos.', p_legajo; end if;
  if exists (select 1 from public.rrhh_extras x where x.legajo = p_legajo and x.fecha = p_fecha and x.tipo = p_tipo and x.estado <> 'anulada') then
    raise exception 'Ya hay una carga del legajo % para ese día y tipo. Anulala primero si hay que corregirla.', p_legajo;
  end if;
  insert into public.rrhh_extras (legajo, fecha, tipo, cantidad, comentario, estado, proyecto, proyecto_nombre)
  values (p_legajo, p_fecha, p_tipo, p_cantidad, nullif(btrim(p_comentario), ''), 'pendiente', nullif(btrim(p_proyecto), ''), nullif(btrim(p_proyecto_nombre), '')) returning id into v_id;
  return v_id;
end $$;

-- Clasificar / reclasificar novedades ya cargadas (no toca importes ni estados; las anuladas no se tocan). p_proyecto vacío = quitar la clasificación.
create or replace function public.rrhh_extra_proyecto(p_ids uuid[], p_proyecto text, p_nombre text default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not (public.rrhh_puede_editar('autorizar') or public.rrhh_puede_editar('costos')) then raise exception 'Sin permiso para clasificar extras por proyecto.'; end if;
  if p_proyecto is not null and btrim(p_proyecto) <> '' and length(btrim(p_proyecto)) > 40 then raise exception 'El código de proyecto no es válido.'; end if;
  if p_nombre is not null and length(p_nombre) > 120 then raise exception 'El nombre del proyecto es demasiado largo.'; end if;
  update public.rrhh_extras set proyecto = nullif(btrim(p_proyecto), ''), proyecto_nombre = case when nullif(btrim(p_proyecto), '') is null then null else nullif(btrim(p_nombre), '') end
   where id = any(p_ids) and estado <> 'anulada';
  get diagnostics n = row_count;
  return n;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.rrhh_extra_cargar(integer, date, text, numeric, text, text, text)', 'public.rrhh_extra_proyecto(uuid[], text, text)', 'public.rrhh_extra_listar(integer)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Verificación (solo lectura): columnas nuevas, una sola rrhh_extra_cargar (con 7 parámetros), la función de clasificar y anon sin acceso
select column_name from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_extras' and column_name in ('proyecto', 'proyecto_nombre') order by 1;
select proname, pronargs, has_function_privilege('anon', oid, 'execute') as anon_ejecuta, has_function_privilege('authenticated', oid, 'execute') as auth_ejecuta
  from pg_proc where pronamespace = 'public'::regnamespace and proname in ('rrhh_extra_cargar', 'rrhh_extra_proyecto') order by 1;
