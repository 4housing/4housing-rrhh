-- =====================================================================
-- RRHH · paso 38 · «Mi día» para operarios (jornaleros) desde el celular
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS.
--
-- Qué hace
--   · rrhh_operarios_acceso: vincula un usuario de Supabase Auth con UN legajo (el operario entra con legajo + clave,
--     sin cuenta Microsoft). No guarda correo real, teléfono ni C.U.I.L.: el «correo» es interno y se arma como L<legajo>@operarios.interno.
--   · rrhh_mi_legajo(): devuelve el legajo del usuario que está logueado (o null si no está habilitado).
--   · rrhh_mi_dia(desde, hasta): devuelve SOLO lo del legajo logueado (máx. 14 días): en qué proyecto/tarea está asignado,
--     si figura ausente, no disponibilidad (vacaciones, licencias) y feriados. Corre con permisos propios (security definer),
--     igual que rrhh_planificacion_mes, y NO devuelve sueldos, costos, nombres de otras personas ni datos personales.
--   · rrhh_vincular_operario(legajo): la corre una persona de RRHH/dirección después de crear el usuario (ver instructivo abajo).
--
-- Acceso: solo authenticated; anon no tiene acceso. Un operario no tiene fila en «perfiles» ni en perfiles_sector,
-- por lo que no ve nada de las demás secciones (compuertas rrhh_puede_ver/editar, tiene_sector). VERIFICARLO con el usuario de prueba (ver abajo).
-- Reversible: drop function public.rrhh_vincular_operario(integer); drop function public.rrhh_mi_dia(date, date);
--             drop function public.rrhh_mi_legajo(); drop table public.rrhh_operarios_acceso;
-- =====================================================================
begin;

create table if not exists public.rrhh_operarios_acceso (
  legajo     integer primary key check (legajo > 0),
  user_id    uuid not null unique references auth.users (id) on delete cascade,
  activo     boolean not null default true,
  creado_en  timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

alter table public.rrhh_operarios_acceso enable row level security;
drop policy if exists rrhh_operarios_acceso_sel on public.rrhh_operarios_acceso;
drop policy if exists rrhh_operarios_acceso_ins on public.rrhh_operarios_acceso;
drop policy if exists rrhh_operarios_acceso_upd on public.rrhh_operarios_acceso;
drop policy if exists rrhh_operarios_acceso_del on public.rrhh_operarios_acceso;
create policy rrhh_operarios_acceso_sel on public.rrhh_operarios_acceso for select to authenticated using (user_id = auth.uid() or public.rrhh_puede_ver('config'));
create policy rrhh_operarios_acceso_ins on public.rrhh_operarios_acceso for insert to authenticated with check (public.rrhh_puede_editar('config'));
create policy rrhh_operarios_acceso_upd on public.rrhh_operarios_acceso for update to authenticated using (public.rrhh_puede_editar('config')) with check (public.rrhh_puede_editar('config'));
create policy rrhh_operarios_acceso_del on public.rrhh_operarios_acceso for delete to authenticated using (public.rrhh_puede_editar('config'));
revoke all on public.rrhh_operarios_acceso from anon;
grant select, insert, update, delete on public.rrhh_operarios_acceso to authenticated;

-- Legajo del usuario logueado (solo si su acceso está activo)
create or replace function public.rrhh_mi_legajo()
returns integer
language sql stable security definer set search_path = public as $$
  select a.legajo from public.rrhh_operarios_acceso a where a.user_id = auth.uid() and a.activo
$$;
revoke all on function public.rrhh_mi_legajo() from public, anon;
grant execute on function public.rrhh_mi_legajo() to authenticated;

-- Lo de MI día: solo el legajo del usuario logueado
create or replace function public.rrhh_mi_dia(p_desde date, p_hasta date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_leg integer := public.rrhh_mi_legajo();
begin
  if v_leg is null then
    raise exception 'Tu usuario no está habilitado. Avisá a RRHH.';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 13 then
    raise exception 'Rango de fechas inválido (máximo 14 días)';
  end if;

  return jsonb_build_object(
    'legajo', v_leg,
    'detalle', coalesce((
      select jsonb_agg(jsonb_build_object(
               'fecha', d.fecha, 'sede', d.sede,
               'proyecto_codigo', py.codigo, 'proyecto_nombre', py.nombre,
               'estacion', d.estacion_real, 'subtarea', d.subtarea_real,
               'horas', coalesce(d.horas_normales, d.horas_plan), 'ausente', d.ausente, 'es_extra', d.es_extra)
             order by d.fecha, py.nombre)
        from public.planificacion_detalle_diario d
        join public.planificacion_personal pr on pr.id = d.persona_real
        left join public.planificacion_proyectos py on py.id = d.proyecto_id
       where d.fecha between p_desde and p_hasta
         and ltrim(nullif(trim(pr.legajo), ''), '0') = v_leg::text), '[]'::jsonb),
    'no_disponibilidad', coalesce((
      select jsonb_agg(jsonb_build_object('tipo', n.tipo, 'desde', n.desde, 'hasta', n.hasta) order by n.desde)
        from public.planificacion_no_disponibilidad n
        join public.planificacion_personal p on p.id = n.persona_id
       where ltrim(nullif(trim(p.legajo), ''), '0') = v_leg::text
         and n.desde <= p_hasta and coalesce(n.hasta, n.desde) >= p_desde), '[]'::jsonb),
    'feriados', coalesce((
      select jsonb_agg(jsonb_build_object('fecha', f.fecha, 'nombre', f.nombre, 'se_trabaja', f.se_trabaja) order by f.fecha)
        from public.planificacion_feriados f
       where f.fecha between p_desde and p_hasta), '[]'::jsonb)
  );
end $$;
revoke all on function public.rrhh_mi_dia(date, date) from public, anon;
grant execute on function public.rrhh_mi_dia(date, date) to authenticated;

-- Vincular un usuario ya creado (Authentication → Users) con su legajo. El correo del usuario tiene que ser L<legajo>@operarios.interno
create or replace function public.rrhh_vincular_operario(p_legajo integer)
returns text
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid;
  v_mail text := 'l' || p_legajo || '@operarios.interno';
begin
  if not public.rrhh_puede_editar('config') then
    raise exception 'Sin permiso para habilitar operarios';
  end if;
  if not exists (select 1 from public.rrhh_empleados e where e.legajo = p_legajo) then
    raise exception 'El legajo % no existe en Legajos', p_legajo;
  end if;
  select u.id into v_uid from auth.users u where lower(u.email) = v_mail;
  if v_uid is null then
    raise exception 'No hay un usuario con el correo % (crealo primero en Authentication → Users)', v_mail;
  end if;
  insert into public.rrhh_operarios_acceso (legajo, user_id, activo) values (p_legajo, v_uid, true)
  on conflict (legajo) do update set user_id = excluded.user_id, activo = true;
  return 'Legajo ' || p_legajo || ' habilitado';
end $$;
revoke all on function public.rrhh_vincular_operario(integer) from public, anon;
grant execute on function public.rrhh_vincular_operario(integer) to authenticated;

commit;

-- =====================================================================
-- INSTRUCTIVO (primero con UN legajo de prueba)
-- 1) Supabase → Authentication → Users → Add user → «Create new user»:
--      Email:    l<legajo>@operarios.interno        (todo en minúscula, p. ej. l901@operarios.interno)
--      Password: la clave personal que se le da al operario
--      Marcar «Auto Confirm User». (Si el panel rechaza ese dominio por inválido, avisame y se cambia.)
-- 2) Correr (con un usuario de dirección):   select public.rrhh_vincular_operario(901);
-- 3) Entrar a la página «Mi día» con legajo y clave, y confirmar que ve su plan.
-- 4) VERIFICAR que ese usuario NO ve nada más: logueado como operario, la página no debe poder leer legajos ni sueldos
--    (la propia pantalla hace esa prueba y avisa si algo se ve). Además, que no exista en «perfiles» (select * from perfiles where email like '%operarios.interno').
-- =====================================================================

-- Verificación (solo lectura): 1 tabla y 3 funciones
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'rrhh_operarios_acceso') as tabla_1_esperada,
       (select count(*) from pg_proc where proname in ('rrhh_mi_legajo', 'rrhh_mi_dia', 'rrhh_vincular_operario')) as funciones_3_esperadas;
