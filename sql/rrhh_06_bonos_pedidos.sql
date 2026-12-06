-- =====================================================================
-- RRHH · Bonos de Montaje y Postventa · pedidos del supervisor, autorización de RRHH y conformidad de pago.
-- Corré este archivo ENTERO en el SQL Editor de Supabase, DESPUÉS de rrhh_01_tablas.sql y ANTES de publicar el HTML.
--
-- Flujo
--   1. El supervisor (sección «bonos_carga») carga un pedido: tipo (montaje / posventa), proyecto, desde, hasta y, por legajo,
--      los días trabajados (hábiles, sábados, domingos, feriados). NO ve sueldos ni importes. Lo envía a RRHH.
--   2. RRHH (sección «bonos_autoriza») revisa, completa por legajo el departamento, el BRUTO y (en Administración) el SUELDO,
--      y autoriza o rechaza. Al autorizar, la BASE calcula el importe con la fórmula de Tango y genera el N° de conformidad.
--   3. De lo autorizado salen la conformidad de pago y las novedades para importar en Tango (eso lo arma la app).
--
-- Permisos (sin lista guardada en perfiles_sector no se ve nada; dirección ve todo)
--   · bonos_carga    → ver/editar: crea y edita SUS pedidos mientras estén en borrador o rechazados; ve solo los suyos.
--   · bonos_autoriza → ver/editar: ve todos los pedidos con sus importes, autoriza, rechaza y anula.
--   · Los cambios de estado y los importes se escriben SOLO con las funciones de abajo (security definer): nadie puede
--     marcar un pedido como autorizado ni escribir un importe con un UPDATE directo.
--   · RLS solo para authenticated, nunca anon. No se guardan nombres de personas ni C.U.I.L.: el legajo alcanza.
--
-- Es idempotente (se puede volver a correr) y no borra datos.
-- Cómo darle acceso a una persona (ejemplo, reemplazá el correo): ver el bloque comentado al final.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) Parámetros de la fórmula (los de Tango: concepto 55015/55020 ADM y 55025/55029 OPE)
-- ---------------------------------------------------------------------
create table if not exists public.rrhh_bono_parametros (
  clave        text primary key,
  valor        numeric not null,
  descripcion  text,
  actualizado_en timestamptz not null default now()
);
insert into public.rrhh_bono_parametros (clave, valor, descripcion) values
  ('pct_sueldo_adm',  0.2, 'ADM: porcentaje del sueldo y del bruto que entra en el valor base'),
  ('factor_bruto',    0.83,'ADM y OPE: parte del bruto que se paga como bono'),
  ('horas_jornada_ope', 9, 'OPE: horas de la jornada (valor hora × horas × factor)'),
  ('dias_ref_adm',      5, 'ADM: el valor base se divide por estos días'),
  ('coef_sabado',     1.5, 'Coeficiente de un sábado trabajado'),
  ('coef_domingo',      2, 'Coeficiente de un domingo trabajado'),
  ('coef_feriado',      2, 'Coeficiente de un feriado trabajado')
on conflict (clave) do nothing;

-- ---------------------------------------------------------------------
-- 2) Pedidos, líneas, importes (solo RRHH) e historial
-- ---------------------------------------------------------------------
create sequence if not exists public.rrhh_bono_conformidad_seq;

create table if not exists public.rrhh_bono_pedidos (
  id              uuid primary key default gen_random_uuid(),
  tipo            text not null check (tipo in ('montaje','posventa')),
  proyecto        text not null check (length(btrim(proyecto)) > 0),
  desde           date not null,
  hasta           date not null,
  estado          text not null default 'borrador' check (estado in ('borrador','enviado','autorizado','rechazado','anulado')),
  observaciones   text,
  creado_por      uuid not null default auth.uid(),
  creado_en       timestamptz not null default now(),
  enviado_en      timestamptz,
  resuelto_por    uuid,
  resuelto_en     timestamptz,
  motivo          text,                                   -- motivo del rechazo o de la anulación
  conformidad_nro integer unique,                         -- se asigna al autorizar
  check (hasta >= desde)
);
create index if not exists rrhh_bono_pedidos_estado on public.rrhh_bono_pedidos (estado, creado_en desc);
create index if not exists rrhh_bono_pedidos_creador on public.rrhh_bono_pedidos (creado_por);

create table if not exists public.rrhh_bono_pedido_lineas (
  id            bigint generated always as identity primary key,
  pedido_id     uuid not null references public.rrhh_bono_pedidos(id) on delete cascade,
  legajo        integer not null,
  dias_habiles  numeric(5,1) not null default 0 check (dias_habiles >= 0 and dias_habiles = round(dias_habiles * 2) / 2),
  sabados       numeric(5,1) not null default 0 check (sabados >= 0 and sabados = round(sabados * 2) / 2),
  domingos      numeric(5,1) not null default 0 check (domingos >= 0 and domingos = round(domingos * 2) / 2),
  feriados      numeric(5,1) not null default 0 check (feriados >= 0 and feriados = round(feriados * 2) / 2),
  observaciones text,
  unique (pedido_id, legajo),
  check (dias_habiles + sabados + domingos + feriados > 0)
);

-- Importes: solo los ve RRHH (bonos_autoriza). Se escriben únicamente al autorizar.
create table if not exists public.rrhh_bono_pedido_importes (
  linea_id      bigint primary key references public.rrhh_bono_pedido_lineas(id) on delete cascade,
  departamento  text not null check (departamento in ('ADM','OPE')),
  bruto         numeric(14,2) not null check (bruto >= 0),
  sueldo        numeric(14,2),
  valor_base    numeric(14,4) not null,
  importe       numeric(14,2) not null,
  parametros    jsonb not null,                           -- la fórmula usada, para poder auditar el importe después
  calculado_por uuid,
  calculado_en  timestamptz not null default now()
);

create table if not exists public.rrhh_bono_pedido_hist (
  id         bigint generated always as identity primary key,
  pedido_id  uuid not null references public.rrhh_bono_pedidos(id) on delete cascade,
  estado     text not null,
  por        uuid,
  en         timestamptz not null default now(),
  nota       text
);
create index if not exists rrhh_bono_pedido_hist_pedido on public.rrhh_bono_pedido_hist (pedido_id, en);

-- ---------------------------------------------------------------------
-- 3) Funciones auxiliares de permisos (security definer, para que las políticas no se llamen entre sí)
-- ---------------------------------------------------------------------
create or replace function public.rrhh_bono_pedido_visible(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rrhh_bono_pedidos p where p.id = p_id
    and (public.rrhh_puede_ver('bonos_autoriza') or (public.rrhh_puede_ver('bonos_carga') and p.creado_por = auth.uid())));
$$;

create or replace function public.rrhh_bono_pedido_editable(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rrhh_bono_pedidos p where p.id = p_id
    and p.creado_por = auth.uid() and p.estado in ('borrador','rechazado') and public.rrhh_puede_editar('bonos_carga'));
$$;

revoke all on function public.rrhh_bono_pedido_visible(uuid), public.rrhh_bono_pedido_editable(uuid) from public, anon;
grant execute on function public.rrhh_bono_pedido_visible(uuid), public.rrhh_bono_pedido_editable(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4) RLS (solo authenticated)
-- ---------------------------------------------------------------------
alter table public.rrhh_bono_parametros     enable row level security;
alter table public.rrhh_bono_pedidos        enable row level security;
alter table public.rrhh_bono_pedido_lineas  enable row level security;
alter table public.rrhh_bono_pedido_importes enable row level security;
alter table public.rrhh_bono_pedido_hist    enable row level security;

do $$
declare t text;
begin
  foreach t in array array['rrhh_bono_parametros','rrhh_bono_pedidos','rrhh_bono_pedido_lineas','rrhh_bono_pedido_importes','rrhh_bono_pedido_hist'] loop
    execute format('drop policy if exists %I on public.%I', t||'_sel', t);
    execute format('drop policy if exists %I on public.%I', t||'_ins', t);
    execute format('drop policy if exists %I on public.%I', t||'_upd', t);
    execute format('drop policy if exists %I on public.%I', t||'_del', t);
  end loop;
end $$;

-- parámetros: los ve RRHH que autoriza; los edita quien tenga Editar en «config»
create policy rrhh_bono_parametros_sel on public.rrhh_bono_parametros for select to authenticated
  using (public.rrhh_puede_ver('bonos_autoriza') or public.rrhh_puede_ver('config'));
create policy rrhh_bono_parametros_ins on public.rrhh_bono_parametros for insert to authenticated with check (public.rrhh_puede_editar('config'));
create policy rrhh_bono_parametros_upd on public.rrhh_bono_parametros for update to authenticated
  using (public.rrhh_puede_editar('config')) with check (public.rrhh_puede_editar('config'));

-- pedidos: el supervisor ve y toca solo los suyos (borrador o rechazado); RRHH ve todos; los cambios de estado van por funciones
create policy rrhh_bono_pedidos_sel on public.rrhh_bono_pedidos for select to authenticated
  using (public.rrhh_puede_ver('bonos_autoriza') or (public.rrhh_puede_ver('bonos_carga') and creado_por = auth.uid()));
create policy rrhh_bono_pedidos_ins on public.rrhh_bono_pedidos for insert to authenticated
  with check (public.rrhh_puede_editar('bonos_carga') and creado_por = auth.uid() and estado = 'borrador');
create policy rrhh_bono_pedidos_upd on public.rrhh_bono_pedidos for update to authenticated
  using (public.rrhh_puede_editar('bonos_carga') and creado_por = auth.uid() and estado in ('borrador','rechazado'))
  with check (public.rrhh_puede_editar('bonos_carga') and creado_por = auth.uid() and estado in ('borrador','rechazado'));
create policy rrhh_bono_pedidos_del on public.rrhh_bono_pedidos for delete to authenticated
  using (public.rrhh_puede_editar('bonos_carga') and creado_por = auth.uid() and estado = 'borrador');

-- líneas: las ve quien ve el pedido; las edita el dueño mientras el pedido es editable
create policy rrhh_bono_pedido_lineas_sel on public.rrhh_bono_pedido_lineas for select to authenticated using (public.rrhh_bono_pedido_visible(pedido_id));
create policy rrhh_bono_pedido_lineas_ins on public.rrhh_bono_pedido_lineas for insert to authenticated with check (public.rrhh_bono_pedido_editable(pedido_id));
create policy rrhh_bono_pedido_lineas_upd on public.rrhh_bono_pedido_lineas for update to authenticated
  using (public.rrhh_bono_pedido_editable(pedido_id)) with check (public.rrhh_bono_pedido_editable(pedido_id));
create policy rrhh_bono_pedido_lineas_del on public.rrhh_bono_pedido_lineas for delete to authenticated using (public.rrhh_bono_pedido_editable(pedido_id));

-- importes e historial: solo lectura (los escriben las funciones). Los importes, solo RRHH.
create policy rrhh_bono_pedido_importes_sel on public.rrhh_bono_pedido_importes for select to authenticated using (public.rrhh_puede_ver('bonos_autoriza'));
create policy rrhh_bono_pedido_hist_sel on public.rrhh_bono_pedido_hist for select to authenticated using (public.rrhh_bono_pedido_visible(pedido_id));

revoke all on public.rrhh_bono_parametros, public.rrhh_bono_pedidos, public.rrhh_bono_pedido_lineas, public.rrhh_bono_pedido_importes, public.rrhh_bono_pedido_hist from anon;
revoke insert, update, delete on public.rrhh_bono_pedido_importes, public.rrhh_bono_pedido_hist from authenticated;
grant select on public.rrhh_bono_pedido_importes, public.rrhh_bono_pedido_hist to authenticated;
grant select, insert, update on public.rrhh_bono_parametros to authenticated;
grant select, insert, update, delete on public.rrhh_bono_pedidos, public.rrhh_bono_pedido_lineas to authenticated;

-- ---------------------------------------------------------------------
-- 5) Fórmula de Tango (única fuente de verdad del cálculo)
--    ADM: valor base = sueldo × pct + bruto × factor × pct ; importe = valor base / días_ref × (hábiles + coef·sáb + coef·dom + coef·fer)
--    OPE: valor base = bruto (valor hora) × factor × horas ; importe = valor base × (hábiles + coef·sáb + coef·dom + coef·fer)
-- ---------------------------------------------------------------------
create or replace function public.rrhh_bono_calcular(
  p_depto text, p_bruto numeric, p_sueldo numeric, p_habiles numeric, p_sabados numeric, p_domingos numeric, p_feriados numeric)
returns table (valor_base numeric, importe numeric, parametros jsonb)
language plpgsql stable security definer set search_path = public as $$
declare
  p jsonb; dias numeric; vb numeric;
begin
  select jsonb_object_agg(clave, valor) into p from public.rrhh_bono_parametros;
  if p_depto not in ('ADM','OPE') then raise exception 'Departamento inválido: %', p_depto; end if;
  dias := p_habiles + (p->>'coef_sabado')::numeric * p_sabados + (p->>'coef_domingo')::numeric * p_domingos + (p->>'coef_feriado')::numeric * p_feriados;
  if p_depto = 'ADM' then
    vb := coalesce(p_sueldo, 0) * (p->>'pct_sueldo_adm')::numeric + p_bruto * (p->>'factor_bruto')::numeric * (p->>'pct_sueldo_adm')::numeric;
    return query select vb, round(vb / (p->>'dias_ref_adm')::numeric * dias, 2), p;
  else
    vb := p_bruto * (p->>'factor_bruto')::numeric * (p->>'horas_jornada_ope')::numeric;
    return query select vb, round(vb * dias, 2), p;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 6) Cambios de estado (los únicos que pueden hacerlo)
-- ---------------------------------------------------------------------
-- El supervisor envía su pedido a RRHH (borrador o rechazado → enviado)
create or replace function public.rrhh_bono_enviar(p_pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v public.rrhh_bono_pedidos;
begin
  select * into v from public.rrhh_bono_pedidos where id = p_pedido for update;
  if not found then raise exception 'No existe el pedido'; end if;
  if not (public.rrhh_puede_editar('bonos_carga') and v.creado_por = auth.uid()) then raise exception 'Sin permiso para enviar este pedido'; end if;
  if v.estado not in ('borrador','rechazado') then raise exception 'El pedido ya fue enviado (estado: %)', v.estado; end if;
  if not exists (select 1 from public.rrhh_bono_pedido_lineas where pedido_id = p_pedido) then raise exception 'El pedido no tiene personas cargadas'; end if;
  update public.rrhh_bono_pedidos set estado = 'enviado', enviado_en = now(), motivo = null, resuelto_por = null, resuelto_en = null where id = p_pedido;
  insert into public.rrhh_bono_pedido_hist (pedido_id, estado, por) values (p_pedido, 'enviado', auth.uid());
end $$;

-- RRHH autoriza: p_datos = [{"legajo": 7, "departamento": "OPE", "bruto": 1000, "sueldo": null}, ...] (una por línea del pedido)
-- Calcula los importes con la fórmula, los guarda y devuelve el N° de conformidad.
create or replace function public.rrhh_bono_autorizar(p_pedido uuid, p_datos jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v public.rrhh_bono_pedidos; l record; d jsonb; c record; nro integer; n_lineas integer; n_datos integer;
begin
  if not public.rrhh_puede_editar('bonos_autoriza') then raise exception 'Sin permiso para autorizar'; end if;
  select * into v from public.rrhh_bono_pedidos where id = p_pedido for update;
  if not found then raise exception 'No existe el pedido'; end if;
  if v.estado <> 'enviado' then raise exception 'Solo se puede autorizar un pedido enviado (estado: %)', v.estado; end if;
  if jsonb_typeof(p_datos) <> 'array' then raise exception 'Los datos tienen que venir como lista'; end if;
  select count(*) into n_lineas from public.rrhh_bono_pedido_lineas where pedido_id = p_pedido;
  n_datos := jsonb_array_length(p_datos);
  if n_lineas = 0 or n_datos <> n_lineas then raise exception 'Faltan datos: el pedido tiene % persona(s) y llegaron %', n_lineas, n_datos; end if;
  delete from public.rrhh_bono_pedido_importes where linea_id in (select id from public.rrhh_bono_pedido_lineas where pedido_id = p_pedido);
  for l in select * from public.rrhh_bono_pedido_lineas where pedido_id = p_pedido loop
    d := null;
    select value into d from jsonb_array_elements(p_datos) where (value->>'legajo')::integer = l.legajo limit 1;
    if d is null then raise exception 'Falta el legajo % en los datos', l.legajo; end if;
    if coalesce(d->>'departamento','') not in ('ADM','OPE') then raise exception 'Legajo %: el departamento tiene que ser ADM u OPE', l.legajo; end if;
    if (d->>'bruto') is null or (d->>'bruto')::numeric < 0 then raise exception 'Legajo %: falta el BRUTO', l.legajo; end if;
    if d->>'departamento' = 'ADM' and ((d->>'sueldo') is null or (d->>'sueldo')::numeric < 0) then raise exception 'Legajo %: en Administración falta el SUELDO', l.legajo; end if;
    select * into c from public.rrhh_bono_calcular(d->>'departamento', (d->>'bruto')::numeric, nullif(d->>'sueldo','')::numeric,
                                                    l.dias_habiles, l.sabados, l.domingos, l.feriados);
    insert into public.rrhh_bono_pedido_importes (linea_id, departamento, bruto, sueldo, valor_base, importe, parametros, calculado_por)
      values (l.id, d->>'departamento', (d->>'bruto')::numeric, nullif(d->>'sueldo','')::numeric, c.valor_base, c.importe, c.parametros, auth.uid());
  end loop;
  nro := nextval('public.rrhh_bono_conformidad_seq');
  update public.rrhh_bono_pedidos set estado = 'autorizado', resuelto_por = auth.uid(), resuelto_en = now(), conformidad_nro = nro, motivo = null where id = p_pedido;
  insert into public.rrhh_bono_pedido_hist (pedido_id, estado, por, nota) values (p_pedido, 'autorizado', auth.uid(), 'Conformidad ' || nro);
  return nro;
end $$;

-- RRHH rechaza un pedido enviado (vuelve al supervisor para que lo corrija y lo reenvíe)
create or replace function public.rrhh_bono_rechazar(p_pedido uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v public.rrhh_bono_pedidos;
begin
  if not public.rrhh_puede_editar('bonos_autoriza') then raise exception 'Sin permiso para rechazar'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Escribí el motivo del rechazo'; end if;
  select * into v from public.rrhh_bono_pedidos where id = p_pedido for update;
  if not found then raise exception 'No existe el pedido'; end if;
  if v.estado <> 'enviado' then raise exception 'Solo se puede rechazar un pedido enviado (estado: %)', v.estado; end if;
  update public.rrhh_bono_pedidos set estado = 'rechazado', resuelto_por = auth.uid(), resuelto_en = now(), motivo = btrim(p_motivo) where id = p_pedido;
  insert into public.rrhh_bono_pedido_hist (pedido_id, estado, por, nota) values (p_pedido, 'rechazado', auth.uid(), btrim(p_motivo));
end $$;

-- RRHH anula un pedido enviado o autorizado (por ejemplo, si ya no corresponde pagarlo). Los importes quedan guardados.
create or replace function public.rrhh_bono_anular(p_pedido uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v public.rrhh_bono_pedidos;
begin
  if not public.rrhh_puede_editar('bonos_autoriza') then raise exception 'Sin permiso para anular'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Escribí el motivo de la anulación'; end if;
  select * into v from public.rrhh_bono_pedidos where id = p_pedido for update;
  if not found then raise exception 'No existe el pedido'; end if;
  if v.estado not in ('enviado','autorizado') then raise exception 'Solo se puede anular un pedido enviado o autorizado (estado: %)', v.estado; end if;
  update public.rrhh_bono_pedidos set estado = 'anulado', resuelto_por = auth.uid(), resuelto_en = now(), motivo = btrim(p_motivo) where id = p_pedido;
  insert into public.rrhh_bono_pedido_hist (pedido_id, estado, por, nota) values (p_pedido, 'anulado', auth.uid(), btrim(p_motivo));
end $$;

revoke all on function public.rrhh_bono_calcular(text, numeric, numeric, numeric, numeric, numeric, numeric),
  public.rrhh_bono_enviar(uuid), public.rrhh_bono_autorizar(uuid, jsonb), public.rrhh_bono_rechazar(uuid, text), public.rrhh_bono_anular(uuid, text) from public, anon;
grant execute on function public.rrhh_bono_calcular(text, numeric, numeric, numeric, numeric, numeric, numeric),
  public.rrhh_bono_enviar(uuid), public.rrhh_bono_autorizar(uuid, jsonb), public.rrhh_bono_rechazar(uuid, text), public.rrhh_bono_anular(uuid, text) to authenticated;

commit;

-- Comprobación (debería devolver 5 tablas, 5 funciones y 7 parámetros):
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name in
          ('rrhh_bono_parametros','rrhh_bono_pedidos','rrhh_bono_pedido_lineas','rrhh_bono_pedido_importes','rrhh_bono_pedido_hist')) as tablas,
       (select count(*) from pg_proc where proname in ('rrhh_bono_calcular','rrhh_bono_enviar','rrhh_bono_autorizar','rrhh_bono_rechazar','rrhh_bono_anular')) as funciones,
       (select count(*) from public.rrhh_bono_parametros) as parametros;

-- ---------------------------------------------------------------------
-- Cómo habilitar a una persona (NO se ejecuta solo; reemplazá el correo y corré el bloque que corresponda).
--   Supervisor (carga sus pedidos):
--     update public.perfiles_sector set permisos = jsonb_set(jsonb_set(coalesce(permisos,'{}'::jsonb), '{ver}',
--       coalesce(permisos->'ver','[]'::jsonb) || '["bonos_carga"]'::jsonb), '{editar}', coalesce(permisos->'editar','[]'::jsonb) || '["bonos_carga"]'::jsonb)
--      where sector = 'rrhh' and perfil_id = (select id from public.perfiles where email = 'supervisor@ejemplo.com');
--   RRHH (autoriza): lo mismo con "bonos_autoriza".
-- ---------------------------------------------------------------------
