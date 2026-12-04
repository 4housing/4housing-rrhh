-- =====================================================================
-- RRHH · paso 39 · Solicitudes del operario (vacaciones y avisos de ausencia) + autorización del supervisor
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, DESPUÉS del paso 38 y ANTES de publicar el HTML/JS.
--
-- Qué hace
--   · rrhh_vac_pedidos: agrega «origen» ('rrhh' = cargado por RRHH, como hasta ahora · 'operario' = pedido desde «Mi día»). Nada más cambia ahí.
--   · rrhh_avisos_ausencia: avisos anticipados de ausencia (día entero o de una hora a otra) con motivo. RRHH decide después si es justificada o no.
--   · Funciones del operario (security definer, siempre sobre SU legajo, el de rrhh_mi_legajo()):
--       rrhh_op_solicitar_vacaciones(desde, dias, obs) · rrhh_op_avisar_ausencia(fecha, hora_desde, hora_hasta, motivo, comentario)
--       rrhh_op_mis_solicitudes() · rrhh_op_cancelar(tipo, id)
--   · Funciones del supervisor (sección nueva de permisos «autorizar» en RRHH; dirección también puede):
--       rrhh_aut_listar() · rrhh_aut_decidir(tipo, id, ok, motivo)
--     Autorizar una vacaciones la deja en estado «aprobado» (alcanza con el OK del supervisor); RRHH después genera la novedad como siempre.
--   · NO guarda sueldos, C.U.I.L., teléfono ni correo. anon no tiene acceso a nada de esto.
--
-- Supuestos (verificar): la empresa del pedido (4H / 4H_OC) se toma de la última liquidación del legajo (si no hay, 4H);
--   el código es VACJOR para jornalizados y VACM para el resto. RRHH puede corregir ambos desde Vacaciones.
-- Reversible: drop function public.rrhh_vac_ya_cargada(integer, date, date), public.rrhh_aut_decidir(text, uuid, boolean, text), public.rrhh_aut_listar(), public.rrhh_op_cancelar(text, uuid),
--   public.rrhh_op_mis_solicitudes(), public.rrhh_op_avisar_ausencia(date, time, time, text, text), public.rrhh_op_solicitar_vacaciones(date, numeric, text);
--   drop table public.rrhh_avisos_ausencia; alter table public.rrhh_vac_pedidos drop column origen;
-- =====================================================================
begin;

alter table public.rrhh_vac_pedidos add column if not exists origen text not null default 'rrhh';
alter table public.rrhh_vac_pedidos drop constraint if exists rrhh_vac_pedidos_origen_check;
alter table public.rrhh_vac_pedidos add constraint rrhh_vac_pedidos_origen_check check (origen in ('rrhh', 'operario'));

create table if not exists public.rrhh_avisos_ausencia (
  id             uuid primary key default gen_random_uuid(),
  legajo         integer not null check (legajo > 0),
  fecha          date not null,
  hora_desde     time,
  hora_hasta     time,
  motivo         text not null check (motivo in ('tramite', 'salud', 'familiar', 'otro')),
  comentario     text check (comentario is null or length(comentario) <= 200),
  estado         text not null default 'pendiente' check (estado in ('pendiente', 'autorizada', 'rechazada', 'cancelada')),
  motivo_rechazo text check (motivo_rechazo is null or length(motivo_rechazo) <= 200),
  creado_en      timestamptz not null default now(),
  creado_por     uuid default auth.uid(),
  decidido_por   uuid,
  decidido_en    timestamptz,
  check ((hora_desde is null) = (hora_hasta is null)),
  check (hora_desde is null or hora_hasta > hora_desde)
);
create index if not exists rrhh_avisos_ausencia_leg_idx on public.rrhh_avisos_ausencia (legajo, fecha);

alter table public.rrhh_avisos_ausencia enable row level security;
drop policy if exists rrhh_avisos_ausencia_sel on public.rrhh_avisos_ausencia;
drop policy if exists rrhh_avisos_ausencia_ins on public.rrhh_avisos_ausencia;
drop policy if exists rrhh_avisos_ausencia_upd on public.rrhh_avisos_ausencia;
drop policy if exists rrhh_avisos_ausencia_del on public.rrhh_avisos_ausencia;
create policy rrhh_avisos_ausencia_sel on public.rrhh_avisos_ausencia for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_avisos_ausencia_ins on public.rrhh_avisos_ausencia for insert to authenticated with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_avisos_ausencia_upd on public.rrhh_avisos_ausencia for update to authenticated using (public.rrhh_puede_editar('liquidacion')) with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_avisos_ausencia_del on public.rrhh_avisos_ausencia for delete to authenticated using (public.rrhh_puede_editar('liquidacion'));
revoke all on public.rrhh_avisos_ausencia from anon;
grant select, insert, update, delete on public.rrhh_avisos_ausencia to authenticated;

-- Hoy en Argentina (la base está en UTC)
create or replace function public.rrhh_hoy_ar() returns date
language sql stable as $$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$;
revoke all on function public.rrhh_hoy_ar() from public, anon;
grant execute on function public.rrhh_hoy_ar() to authenticated;

-- ¿El legajo ya tiene vacaciones cargadas que toquen ese rango? Mira las tres fuentes: el export de Tango (tramos), las novedades de Delta ya importadas
-- y las novedades cargadas en la app. Una novedad de vacaciones = fecha de inicio + cantidad de días corridos. Uso interno (no se expone al operario).
create or replace function public.rrhh_vac_ya_cargada(p_leg integer, p_desde date, p_hasta date)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rrhh_vac_tango_tramos t where t.legajo = p_leg and t.desde <= p_hasta and t.hasta >= p_desde)
      or exists (select 1 from public.rrhh_novedades n where n.legajo = p_leg and n.cod_novedad in ('VACJOR', 'VACM')
                  and n.fecha <= p_hasta and n.fecha + (greatest(ceil(coalesce(n.cantidad, 1)), 1)::integer - 1) >= p_desde)
      or exists (select 1 from public.rrhh_novedades_carga c where c.legajo = p_leg and c.codigo in ('VACJOR', 'VACM')
                  and c.fecha <= p_hasta and c.fecha + (greatest(ceil(coalesce(c.cantidad, 1)), 1)::integer - 1) >= p_desde)
$$;
revoke all on function public.rrhh_vac_ya_cargada(integer, date, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Operario: pedir vacaciones (fecha de inicio + días corridos; el último día lo calcula la base)
-- ---------------------------------------------------------------------
create or replace function public.rrhh_op_solicitar_vacaciones(p_desde date, p_dias numeric, p_obs text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_leg integer := public.rrhh_mi_legajo();
  v_hoy date := public.rrhh_hoy_ar();
  v_hasta date;
  v_emp text;
  v_cod text;
  v_id uuid;
begin
  if v_leg is null then raise exception 'Tu usuario no está habilitado. Avisá a RRHH.'; end if;
  if p_desde is null or p_dias is null then raise exception 'Faltan datos.'; end if;
  if p_dias <> floor(p_dias) or p_dias < 1 or p_dias > 60 then raise exception 'Los días tienen que ser un número entero entre 1 y 60.'; end if;
  if p_desde <= v_hoy then raise exception 'La fecha de inicio tiene que ser posterior a hoy.'; end if;
  if p_obs is not null and length(p_obs) > 200 then raise exception 'La observación pasa los 200 caracteres.'; end if;
  v_hasta := p_desde + (p_dias::integer - 1);
  if exists (select 1 from public.rrhh_vac_pedidos x where x.legajo = v_leg and x.estado in ('pedido', 'aprobado_jefe', 'aprobado') and x.desde <= v_hasta and x.hasta >= p_desde) then
    raise exception 'Ya tenés vacaciones pedidas que se superponen con esas fechas.';
  end if;
  if public.rrhh_vac_ya_cargada(v_leg, p_desde, v_hasta) then
    raise exception 'Esas fechas se superponen con vacaciones que ya están cargadas. Si es un error, avisá a RRHH.';
  end if;
  if (select count(*) from public.rrhh_vac_pedidos x where x.legajo = v_leg and x.origen = 'operario' and x.estado = 'pedido') >= 5 then
    raise exception 'Tenés demasiados pedidos pendientes. Esperá a que se resuelvan.';
  end if;
  select l.empresa into v_emp from public.rrhh_liquidacion_filas l where l.legajo = v_leg order by l.periodo desc limit 1;
  v_emp := coalesce(v_emp, '4H');
  select case when e.tipo_pago = 'jornalizado' then 'VACJOR' else 'VACM' end into v_cod from public.rrhh_empleados e where e.legajo = v_leg;
  v_cod := coalesce(v_cod, 'VACJOR');
  insert into public.rrhh_vac_pedidos (empresa, legajo, anio, desde, hasta, dias, codigo, cantidad, estado, observaciones, origen)
  values (v_emp, v_leg, extract(year from p_desde)::integer, p_desde, v_hasta, p_dias, v_cod, p_dias, 'pedido', nullif(btrim(p_obs), ''), 'operario')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'desde', p_desde, 'hasta', v_hasta, 'dias', p_dias);
end $$;

-- ---------------------------------------------------------------------
-- Operario: avisar una ausencia (hoy o futura). Sin horas = día entero.
-- ---------------------------------------------------------------------
create or replace function public.rrhh_op_avisar_ausencia(p_fecha date, p_desde time, p_hasta time, p_motivo text, p_comentario text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_leg integer := public.rrhh_mi_legajo();
  v_id uuid;
begin
  if v_leg is null then raise exception 'Tu usuario no está habilitado. Avisá a RRHH.'; end if;
  if p_fecha is null then raise exception 'Falta la fecha.'; end if;
  if p_fecha < public.rrhh_hoy_ar() then raise exception 'Para días que ya pasaron usá «Justificar una ausencia».'; end if;
  if p_fecha > public.rrhh_hoy_ar() + 120 then raise exception 'La fecha es demasiado lejana.'; end if;
  if (p_desde is null) <> (p_hasta is null) then raise exception 'Completá la hora de inicio y la de fin, o dejá las dos vacías si es el día entero.'; end if;
  if p_desde is not null and p_hasta <= p_desde then raise exception 'La hora de fin tiene que ser posterior a la de inicio.'; end if;
  if p_motivo is null or p_motivo not in ('tramite', 'salud', 'familiar', 'otro') then raise exception 'Elegí un motivo.'; end if;
  if public.rrhh_vac_ya_cargada(v_leg, p_fecha, p_fecha)
     or exists (select 1 from public.rrhh_vac_pedidos x where x.legajo = v_leg and x.estado in ('pedido', 'aprobado_jefe', 'aprobado') and x.desde <= p_fecha and x.hasta >= p_fecha) then
    raise exception 'Ese día ya figura de vacaciones.';
  end if;
  if p_comentario is not null and length(p_comentario) > 200 then raise exception 'El comentario pasa los 200 caracteres.'; end if;
  if exists (select 1 from public.rrhh_avisos_ausencia a where a.legajo = v_leg and a.fecha = p_fecha and a.estado in ('pendiente', 'autorizada')
              and (a.hora_desde is null or p_desde is null or (a.hora_desde < p_hasta and a.hora_hasta > p_desde))) then
    raise exception 'Ya avisaste una ausencia ese día en ese horario.';
  end if;
  if (select count(*) from public.rrhh_avisos_ausencia a where a.legajo = v_leg and a.estado = 'pendiente' and a.fecha >= public.rrhh_hoy_ar()) >= 10 then
    raise exception 'Tenés demasiados avisos pendientes. Esperá a que se resuelvan.';
  end if;
  insert into public.rrhh_avisos_ausencia (legajo, fecha, hora_desde, hora_hasta, motivo, comentario)
  values (v_leg, p_fecha, p_desde, p_hasta, p_motivo, nullif(btrim(p_comentario), '')) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- ---------------------------------------------------------------------
-- Operario: lo suyo (últimos 30 días y futuro)
-- ---------------------------------------------------------------------
create or replace function public.rrhh_op_mis_solicitudes()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_leg integer := public.rrhh_mi_legajo();
  v_ini date := public.rrhh_hoy_ar() - 30;
begin
  if v_leg is null then raise exception 'Tu usuario no está habilitado. Avisá a RRHH.'; end if;
  return jsonb_build_object(
    'vacaciones', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'desde', x.desde, 'hasta', x.hasta, 'dias', x.dias, 'estado', x.estado, 'motivo_rechazo', x.motivo_rechazo) order by x.desde desc)
                              from public.rrhh_vac_pedidos x where x.legajo = v_leg and x.origen = 'operario' and x.hasta >= v_ini), '[]'::jsonb),
    'ausencias', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'fecha', a.fecha, 'hora_desde', a.hora_desde, 'hora_hasta', a.hora_hasta, 'motivo', a.motivo, 'estado', a.estado, 'motivo_rechazo', a.motivo_rechazo) order by a.fecha desc)
                             from public.rrhh_avisos_ausencia a where a.legajo = v_leg and a.fecha >= v_ini), '[]'::jsonb));
end $$;

-- Operario: cancelar lo suyo mientras siga pendiente
create or replace function public.rrhh_op_cancelar(p_tipo text, p_id uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_leg integer := public.rrhh_mi_legajo();
  n integer;
begin
  if v_leg is null then raise exception 'Tu usuario no está habilitado. Avisá a RRHH.'; end if;
  if p_tipo = 'vacaciones' then
    update public.rrhh_vac_pedidos set estado = 'cancelado', decidido_por = auth.uid(), decidido_en = now()
     where id = p_id and legajo = v_leg and origen = 'operario' and estado = 'pedido' and novedades_generadas_en is null;
  elsif p_tipo = 'ausencia' then
    update public.rrhh_avisos_ausencia set estado = 'cancelada', decidido_por = auth.uid(), decidido_en = now()
     where id = p_id and legajo = v_leg and estado = 'pendiente';
  else
    raise exception 'Tipo inválido.';
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No se puede cancelar: ya fue resuelta o no es tuya.'; end if;
  return 'Cancelada';
end $$;

-- ---------------------------------------------------------------------
-- Supervisor: ver y decidir (permiso «autorizar» en la sección RRHH; dirección también)
-- ---------------------------------------------------------------------
create or replace function public.rrhh_aut_listar()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_ini date := public.rrhh_hoy_ar() - 45;
begin
  if not public.rrhh_puede_ver('autorizar') then raise exception 'Sin permiso para ver solicitudes.'; end if;
  return coalesce((
    select jsonb_agg(f order by (f ->> 'estado') <> 'pendiente', f ->> 'desde')
      from (
        select jsonb_build_object('tipo', 'vacaciones', 'id', x.id, 'legajo', x.legajo, 'persona', e.nombre, 'desde', x.desde, 'hasta', x.hasta, 'dias', x.dias,
                 'hora_desde', null, 'hora_hasta', null, 'motivo', null, 'comentario', x.observaciones,
                 'estado', case x.estado when 'pedido' then 'pendiente' when 'aprobado_jefe' then 'pendiente' when 'aprobado' then 'autorizada' when 'rechazado' then 'rechazada' else x.estado end,
                 'motivo_rechazo', x.motivo_rechazo, 'creado_en', x.creado_en) as f
          from public.rrhh_vac_pedidos x left join public.rrhh_empleados e on e.legajo = x.legajo
         where x.origen = 'operario' and x.estado <> 'cancelado' and x.hasta >= v_ini
        union all
        select jsonb_build_object('tipo', 'ausencia', 'id', a.id, 'legajo', a.legajo, 'persona', e.nombre, 'desde', a.fecha, 'hasta', a.fecha, 'dias', null,
                 'hora_desde', a.hora_desde, 'hora_hasta', a.hora_hasta, 'motivo', a.motivo, 'comentario', a.comentario,
                 'estado', a.estado, 'motivo_rechazo', a.motivo_rechazo, 'creado_en', a.creado_en)
          from public.rrhh_avisos_ausencia a left join public.rrhh_empleados e on e.legajo = a.legajo
         where a.estado <> 'cancelada' and a.fecha >= v_ini
      ) t), '[]'::jsonb);
end $$;

create or replace function public.rrhh_aut_decidir(p_tipo text, p_id uuid, p_ok boolean, p_motivo text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.rrhh_puede_editar('autorizar') then raise exception 'Sin permiso para autorizar solicitudes.'; end if;
  if not p_ok and (p_motivo is null or btrim(p_motivo) = '') then raise exception 'Para rechazar escribí el motivo.'; end if;
  if p_motivo is not null and length(p_motivo) > 200 then raise exception 'El motivo pasa los 200 caracteres.'; end if;
  if p_tipo = 'vacaciones' then
    update public.rrhh_vac_pedidos
       set estado = case when p_ok then 'aprobado' else 'rechazado' end,
           motivo_rechazo = case when p_ok then null else btrim(p_motivo) end,
           jefe_fecha = public.rrhh_hoy_ar(), decidido_por = auth.uid(), decidido_en = now()
     where id = p_id and origen = 'operario' and estado in ('pedido', 'aprobado_jefe');
  elsif p_tipo = 'ausencia' then
    update public.rrhh_avisos_ausencia
       set estado = case when p_ok then 'autorizada' else 'rechazada' end,
           motivo_rechazo = case when p_ok then null else btrim(p_motivo) end,
           decidido_por = auth.uid(), decidido_en = now()
     where id = p_id and estado = 'pendiente';
  else
    raise exception 'Tipo inválido.';
  end if;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'La solicitud ya fue resuelta, se canceló o no existe.'; end if;
  return case when p_ok then 'Autorizada' else 'Rechazada' end;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.rrhh_op_solicitar_vacaciones(date, numeric, text)', 'public.rrhh_op_avisar_ausencia(date, time, time, text, text)',
    'public.rrhh_op_mis_solicitudes()', 'public.rrhh_op_cancelar(text, uuid)', 'public.rrhh_aut_listar()', 'public.rrhh_aut_decidir(text, uuid, boolean, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;

-- =====================================================================
-- PERMISO DEL SUPERVISOR (después de que el portal tenga la sección «autorizar» en la pantalla Usuarios):
-- en Usuarios del portal → su usuario → RRHH → tildar «Autorizar solicitudes (supervisor)» en Ver y Editar.
-- (Si hay que hacerlo a mano antes, en el SQL Editor, con el correo de él:)
--   insert into perfiles_sector (perfil_id, sector, cargo, permisos)
--   select id, 'rrhh', 'supervisor', '{"ver":["autorizar"],"editar":["autorizar"]}'::jsonb from perfiles where email = '<correo del supervisor>'
--   on conflict (perfil_id, sector) do update set permisos = excluded.permisos;
--   (verificar antes que existe esa restricción única; si el insert falla por eso, avisame.)
-- =====================================================================

-- Verificación (solo lectura): 1 tabla, 1 columna y 8 funciones
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'rrhh_avisos_ausencia') as tabla_1_esperada,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_vac_pedidos' and column_name = 'origen') as columna_1_esperada,
       (select count(*) from pg_proc where proname in ('rrhh_hoy_ar', 'rrhh_vac_ya_cargada', 'rrhh_op_solicitar_vacaciones', 'rrhh_op_avisar_ausencia', 'rrhh_op_mis_solicitudes', 'rrhh_op_cancelar', 'rrhh_aut_listar', 'rrhh_aut_decidir')) as funciones_8_esperadas;
