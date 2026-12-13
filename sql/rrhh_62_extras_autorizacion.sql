-- RRHH · 62: las novedades de extras (horas extra, sábados, feriados, vacaciones trabajadas) pasan a necesitar AUTORIZACIÓN de otra persona.
-- Quien carga (en esta pantalla o desde la app del celular) deja la novedad «pendiente»; la autoriza cualquiera de los que tienen «Autorizar solicitudes» con Editar, MENOS quien la cargó (se valida acá en la base).
-- La Liquidación solo cuenta las autorizadas. Lo ya cargado antes (estado «autorizada» o «pasada») no cambia.
-- Cambios: estado nuevo 'pendiente', columnas autorizada_por / autorizada_en, función rrhh_extra_autorizar, y se redefinen rrhh_extra_cargar (carga pendiente), rrhh_extra_anular (acepta pendientes) y rrhh_extra_listar (trae pendientes y si la carga es propia).
-- No guarda sueldos, C.U.I.L., teléfono ni correo. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: volver el check de estado a ('autorizada','pasada','anulada') (solo si no hay filas pendientes), restaurar las 3 funciones de rrhh_54 / rrhh_60 y drop function public.rrhh_extra_autorizar(uuid[]).
begin;

do $$
declare r record;
begin
  for r in select conname from pg_constraint where conrelid = 'public.rrhh_extras'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%estado%' loop
    execute format('alter table public.rrhh_extras drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.rrhh_extras add constraint rrhh_extras_estado_check check (estado in ('pendiente', 'autorizada', 'pasada', 'anulada'));
alter table public.rrhh_extras add column if not exists autorizada_por uuid;
alter table public.rrhh_extras add column if not exists autorizada_en timestamptz;

create or replace function public.rrhh_extra_listar(p_dias integer default 90)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.rrhh_puede_ver('autorizar') or public.rrhh_puede_ver('liquidacion')) then raise exception 'Sin permiso para ver las extras.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'legajo', x.legajo, 'persona', e.nombre, 'fecha', x.fecha, 'tipo', x.tipo, 'cantidad', x.cantidad, 'comentario', x.comentario,
             'estado', x.estado, 'motivo_anulada', x.motivo_anulada, 'creado_en', x.creado_en, 'cargado_por', coalesce(p.nombre, split_part(p.email, '@', 1)),
             'propia', (x.cargado_por is not distinct from auth.uid()), 'autorizada_por', coalesce(pa.nombre, split_part(pa.email, '@', 1)), 'autorizada_en', x.autorizada_en, 'pasada_en', x.pasada_en)
           order by x.fecha desc, x.legajo)
      from public.rrhh_extras x
      left join public.rrhh_empleados e on e.legajo = x.legajo
      left join public.perfiles p on p.id = x.cargado_por
      left join public.perfiles pa on pa.id = x.autorizada_por
     where x.estado in ('pendiente', 'autorizada') or x.fecha >= public.rrhh_hoy_ar() - greatest(coalesce(p_dias, 90), 1)), '[]'::jsonb);
end $$;

-- Cargar: queda PENDIENTE hasta que otra persona la autorice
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
  insert into public.rrhh_extras (legajo, fecha, tipo, cantidad, comentario, estado) values (p_legajo, p_fecha, p_tipo, p_cantidad, nullif(btrim(p_comentario), ''), 'pendiente') returning id into v_id;
  return v_id;
end $$;

-- Autorizar: otra persona distinta de quien cargó
create or replace function public.rrhh_extra_autorizar(p_ids uuid[])
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.rrhh_puede_editar('autorizar') then raise exception 'Sin permiso para autorizar extras.'; end if;
  if exists (select 1 from public.rrhh_extras x where x.id = any(p_ids) and x.estado = 'pendiente' and x.cargado_por is not distinct from auth.uid()) then
    raise exception 'No podés autorizar una carga que hiciste vos: la tiene que autorizar otra persona.';
  end if;
  update public.rrhh_extras set estado = 'autorizada', autorizada_por = auth.uid(), autorizada_en = now() where id = any(p_ids) and estado = 'pendiente';
  get diagnostics n = row_count;
  return n;
end $$;

-- Anular: acepta pendientes y autorizadas (una pasada a Delta no)
create or replace function public.rrhh_extra_anular(p_id uuid, p_motivo text)
returns text
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.rrhh_puede_editar('autorizar') then raise exception 'Sin permiso para anular extras.'; end if;
  if p_motivo is null or btrim(p_motivo) = '' then raise exception 'Para anular escribí el motivo.'; end if;
  if length(p_motivo) > 200 then raise exception 'El motivo pasa los 200 caracteres.'; end if;
  update public.rrhh_extras set estado = 'anulada', motivo_anulada = btrim(p_motivo), anulada_por = auth.uid(), anulada_en = now() where id = p_id and estado in ('pendiente', 'autorizada');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No se puede anular: ya fue pasada a Delta, ya estaba anulada o no existe.'; end if;
  return 'Anulada';
end $$;

revoke all on function public.rrhh_extra_autorizar(uuid[]) from public, anon;
grant execute on function public.rrhh_extra_autorizar(uuid[]) to authenticated;
commit;

-- Verificación (solo lectura): el check de estado, las columnas nuevas y la función
select conname, pg_get_constraintdef(oid) as definicion from pg_constraint where conrelid = 'public.rrhh_extras'::regclass and contype = 'c';
select column_name from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_extras' and column_name in ('autorizada_por', 'autorizada_en') order by 1;
select proname, has_function_privilege('anon', oid, 'execute') as anon_ejecuta, has_function_privilege('authenticated', oid, 'execute') as auth_ejecuta from pg_proc where proname = 'rrhh_extra_autorizar' and pronamespace = 'public'::regnamespace;
