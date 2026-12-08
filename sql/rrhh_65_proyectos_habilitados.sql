-- RRHH · 65: «Proyectos habilitados» = el diccionario de proyectos que se pueden elegir al cargar y clasificar las extras (así no aparecen los proyectos viejos de Compras).
-- · rrhh_proyecto_habilitado (codigo, nombre): la fila existe = el proyecto está habilitado. Se tilda en Bonos de proyecto › Proyectos habilitados (la lista completa sale de Compras: rrhh_proyectos()).
-- · Lee la lista quien tiene Ver en «Autorizar solicitudes», «Liquidación» o «Costos» (los supervisores que cargan extras no necesitan acceso a Costos); la modifica quien tiene «Costos» Editar. RLS authenticated, nunca anon.
-- · rrhh_extra_cargar y rrhh_extra_proyecto ahora RECHAZAN un proyecto que no esté habilitado (salvo «GG» = gasto general). Sin proyecto sigue permitido (queda sin clasificar).
-- Sin datos personales ni de sueldos. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS (necesita rrhh_64 corrido antes).
-- Reversible: restaurar rrhh_extra_cargar y rrhh_extra_proyecto de rrhh_64 y drop table public.rrhh_proyecto_habilitado.
begin;

create table if not exists public.rrhh_proyecto_habilitado (
  codigo        text primary key check (length(btrim(codigo)) between 1 and 40),
  nombre        text not null check (length(btrim(nombre)) between 1 and 120),
  habilitado_en timestamptz not null default now(),
  habilitado_por uuid default auth.uid()
);
alter table public.rrhh_proyecto_habilitado enable row level security;
drop policy if exists rrhh_proyecto_habilitado_sel on public.rrhh_proyecto_habilitado;
drop policy if exists rrhh_proyecto_habilitado_ins on public.rrhh_proyecto_habilitado;
drop policy if exists rrhh_proyecto_habilitado_upd on public.rrhh_proyecto_habilitado;
drop policy if exists rrhh_proyecto_habilitado_del on public.rrhh_proyecto_habilitado;
create policy rrhh_proyecto_habilitado_sel on public.rrhh_proyecto_habilitado for select to authenticated
  using (public.rrhh_puede_ver('autorizar') or public.rrhh_puede_ver('liquidacion') or public.rrhh_puede_ver('costos'));
create policy rrhh_proyecto_habilitado_ins on public.rrhh_proyecto_habilitado for insert to authenticated with check (public.rrhh_puede_editar('costos'));
create policy rrhh_proyecto_habilitado_upd on public.rrhh_proyecto_habilitado for update to authenticated using (public.rrhh_puede_editar('costos')) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_proyecto_habilitado_del on public.rrhh_proyecto_habilitado for delete to authenticated using (public.rrhh_puede_editar('costos'));
revoke all on public.rrhh_proyecto_habilitado from anon;
grant select, insert, update, delete on public.rrhh_proyecto_habilitado to authenticated;

-- Cargar: el proyecto, si viene, tiene que estar habilitado (o ser GG)
create or replace function public.rrhh_extra_cargar(p_legajo integer, p_fecha date, p_tipo text, p_cantidad numeric, p_comentario text default null, p_proyecto text default null, p_proyecto_nombre text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_proy text := nullif(btrim(p_proyecto), '');
begin
  if not public.rrhh_puede_editar('autorizar') then raise exception 'Sin permiso para cargar extras.'; end if;
  if p_tipo not in ('extra50', 'extra50oc', 'sabado', 'feriado', 'vacaciones') then raise exception 'Tipo inválido.'; end if;
  if p_fecha is null then raise exception 'Falta la fecha.'; end if;
  if p_cantidad is null or p_cantidad <= 0 or p_cantidad > 24 then raise exception 'La cantidad tiene que ser mayor que 0 y hasta 24.'; end if;
  if p_comentario is not null and length(p_comentario) > 200 then raise exception 'El comentario pasa los 200 caracteres.'; end if;
  if v_proy is not null and length(v_proy) > 40 then raise exception 'El código de proyecto no es válido.'; end if;
  if p_proyecto_nombre is not null and length(p_proyecto_nombre) > 120 then raise exception 'El nombre del proyecto es demasiado largo.'; end if;
  if v_proy is not null and v_proy <> 'GG' and not exists (select 1 from public.rrhh_proyecto_habilitado h where h.codigo = v_proy) then raise exception 'El proyecto % no está habilitado.', v_proy; end if;
  if not exists (select 1 from public.rrhh_empleados e where e.legajo = p_legajo) then raise exception 'El legajo % no existe en Legajos.', p_legajo; end if;
  if exists (select 1 from public.rrhh_extras x where x.legajo = p_legajo and x.fecha = p_fecha and x.tipo = p_tipo and x.estado <> 'anulada') then
    raise exception 'Ya hay una carga del legajo % para ese día y tipo. Anulala primero si hay que corregirla.', p_legajo;
  end if;
  insert into public.rrhh_extras (legajo, fecha, tipo, cantidad, comentario, estado, proyecto, proyecto_nombre)
  values (p_legajo, p_fecha, p_tipo, p_cantidad, nullif(btrim(p_comentario), ''), 'pendiente', v_proy, nullif(btrim(p_proyecto_nombre), '')) returning id into v_id;
  return v_id;
end $$;

-- Clasificar: igual, el proyecto nuevo tiene que estar habilitado (o ser GG); vacío = quitar
create or replace function public.rrhh_extra_proyecto(p_ids uuid[], p_proyecto text, p_nombre text default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer; v_proy text := nullif(btrim(p_proyecto), '');
begin
  if not (public.rrhh_puede_editar('autorizar') or public.rrhh_puede_editar('costos')) then raise exception 'Sin permiso para clasificar extras por proyecto.'; end if;
  if v_proy is not null and length(v_proy) > 40 then raise exception 'El código de proyecto no es válido.'; end if;
  if p_nombre is not null and length(p_nombre) > 120 then raise exception 'El nombre del proyecto es demasiado largo.'; end if;
  if v_proy is not null and v_proy <> 'GG' and not exists (select 1 from public.rrhh_proyecto_habilitado h where h.codigo = v_proy) then raise exception 'El proyecto % no está habilitado.', v_proy; end if;
  update public.rrhh_extras set proyecto = v_proy, proyecto_nombre = case when v_proy is null then null else nullif(btrim(p_nombre), '') end
   where id = any(p_ids) and estado <> 'anulada';
  get diagnostics n = row_count;
  return n;
end $$;

commit;

-- Verificación (solo lectura): tabla con RLS y 4 políticas, anon sin acceso
select c.relname, c.relrowsecurity as rls, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as politicas,
       has_table_privilege('anon', c.oid, 'select') as anon_select
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = 'rrhh_proyecto_habilitado';
