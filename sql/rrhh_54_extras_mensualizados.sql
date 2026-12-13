-- RRHH · 54: Extras, sábados y feriados trabajados por mensualizados que no fichan.
-- Los carga y autoriza a la vez el supervisor (quien tiene «Autorizar solicitudes» con Editar; dirección también). RRHH después los pasa a Delta y los marca como pasados.
-- La persona no pide nada: no hay circuito de pedido del empleado para esto.
--   tipo        → empresa / código de novedad en Delta (según las novedades reales de estos legajos):
--   extra50     → 4H     HRSEX1  «Horas extra 50% trabajadas» (horas)         extra50oc → 4H_OC  HRSEX1 (horas)
--   sabado      → 4H_OC  SABADO  (1 = un día)                                 feriado   → 4H_OC  FERIADO (1 = un día)
-- La tabla no se toca directo: todo pasa por funciones security definer que validan el permiso (anon no tiene acceso a nada de esto).
-- No guarda sueldos, C.U.I.L., teléfono ni correo: solo legajo, fecha, tipo, cantidad y un comentario. Sin topes de horas (decisión de administración), salvo cantidad > 0 y hasta 24.
-- Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: drop function public.rrhh_extra_pasar(uuid[], boolean), public.rrhh_extra_anular(uuid, text), public.rrhh_extra_cargar(integer, date, text, numeric, text),
--             public.rrhh_extra_listar(integer), public.rrhh_extra_personas(); drop table public.rrhh_extras;
begin;

create table if not exists public.rrhh_extras (
  id              uuid primary key default gen_random_uuid(),
  legajo          integer not null check (legajo > 0),
  fecha           date not null,
  tipo            text not null check (tipo in ('extra50', 'extra50oc', 'sabado', 'feriado')),
  cantidad        numeric(5,2) not null check (cantidad > 0 and cantidad <= 24),
  comentario      text check (comentario is null or length(comentario) <= 200),
  estado          text not null default 'autorizada' check (estado in ('autorizada', 'pasada', 'anulada')),
  motivo_anulada  text check (motivo_anulada is null or length(motivo_anulada) <= 200),
  cargado_por     uuid default auth.uid(),
  creado_en       timestamptz not null default now(),
  pasada_por      uuid,
  pasada_en       timestamptz,
  anulada_por     uuid,
  anulada_en      timestamptz
);
-- Un mismo legajo, fecha y tipo no se carga dos veces (evita pagarlo doble); una anulada no cuenta
create unique index if not exists rrhh_extras_unico on public.rrhh_extras (legajo, fecha, tipo) where estado <> 'anulada';
create index if not exists rrhh_extras_fecha_idx on public.rrhh_extras (fecha);

alter table public.rrhh_extras enable row level security;     -- sin políticas: nadie la toca directo
revoke all on public.rrhh_extras from anon, authenticated;

-- Personas a las que se les puede cargar: activas que no son jornalizadas (los jornalizados fichan)
create or replace function public.rrhh_extra_personas()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.rrhh_puede_ver('autorizar') or public.rrhh_puede_ver('liquidacion')) then raise exception 'Sin permiso para ver las extras.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('legajo', e.legajo, 'nombre', e.nombre) order by e.nombre)
                     from public.rrhh_empleados e where coalesce(e.activo, true) and coalesce(e.tipo_pago, '') <> 'jornalizado'), '[]'::jsonb);
end $$;

-- Lo pendiente de pasar a Delta (cualquier fecha) y todo lo de los últimos p_dias días
create or replace function public.rrhh_extra_listar(p_dias integer default 90)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.rrhh_puede_ver('autorizar') or public.rrhh_puede_ver('liquidacion')) then raise exception 'Sin permiso para ver las extras.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'legajo', x.legajo, 'persona', e.nombre, 'fecha', x.fecha, 'tipo', x.tipo, 'cantidad', x.cantidad, 'comentario', x.comentario,
             'estado', x.estado, 'motivo_anulada', x.motivo_anulada, 'creado_en', x.creado_en, 'cargado_por', coalesce(p.nombre, split_part(p.email, '@', 1)), 'pasada_en', x.pasada_en)
           order by x.fecha desc, x.legajo)
      from public.rrhh_extras x
      left join public.rrhh_empleados e on e.legajo = x.legajo
      left join public.perfiles p on p.id = x.cargado_por
     where x.estado = 'autorizada' or x.fecha >= public.rrhh_hoy_ar() - greatest(coalesce(p_dias, 90), 1)), '[]'::jsonb);
end $$;

create or replace function public.rrhh_extra_cargar(p_legajo integer, p_fecha date, p_tipo text, p_cantidad numeric, p_comentario text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.rrhh_puede_editar('autorizar') then raise exception 'Sin permiso para cargar extras.'; end if;
  if p_tipo not in ('extra50', 'extra50oc', 'sabado', 'feriado') then raise exception 'Tipo inválido.'; end if;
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

create or replace function public.rrhh_extra_anular(p_id uuid, p_motivo text)
returns text
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.rrhh_puede_editar('autorizar') then raise exception 'Sin permiso para anular extras.'; end if;
  if p_motivo is null or btrim(p_motivo) = '' then raise exception 'Para anular escribí el motivo.'; end if;
  if length(p_motivo) > 200 then raise exception 'El motivo pasa los 200 caracteres.'; end if;
  update public.rrhh_extras set estado = 'anulada', motivo_anulada = btrim(p_motivo), anulada_por = auth.uid(), anulada_en = now() where id = p_id and estado = 'autorizada';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No se puede anular: ya fue pasada a Delta, ya estaba anulada o no existe.'; end if;
  return 'Anulada';
end $$;

-- RRHH marca como pasadas a Delta (o deshace la marca)
create or replace function public.rrhh_extra_pasar(p_ids uuid[], p_pasada boolean default true)
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.rrhh_puede_editar('liquidacion') then raise exception 'Sin permiso para marcar extras como pasadas a Delta.'; end if;
  if p_pasada then
    update public.rrhh_extras set estado = 'pasada', pasada_por = auth.uid(), pasada_en = now() where id = any(p_ids) and estado = 'autorizada';
  else
    update public.rrhh_extras set estado = 'autorizada', pasada_por = null, pasada_en = null where id = any(p_ids) and estado = 'pasada';
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.rrhh_extra_personas()', 'public.rrhh_extra_listar(integer)', 'public.rrhh_extra_cargar(integer, date, text, numeric, text)',
                           'public.rrhh_extra_anular(uuid, text)', 'public.rrhh_extra_pasar(uuid[], boolean)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- Verificación (solo lectura): tabla con RLS activa y sin políticas; 5 funciones; anon sin acceso
select c.relname, c.relrowsecurity as rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas,
       has_table_privilege('anon', 'public.rrhh_extras', 'select') as anon_select, has_table_privilege('authenticated', 'public.rrhh_extras', 'select') as auth_select_directo
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = 'rrhh_extras';
select count(*) as funciones_esperado_5 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('rrhh_extra_personas', 'rrhh_extra_listar', 'rrhh_extra_cargar', 'rrhh_extra_anular', 'rrhh_extra_pasar');
select has_function_privilege('anon', 'public.rrhh_extra_cargar(integer, date, text, numeric, text)', 'execute') as anon_ejecuta_esperado_false;
