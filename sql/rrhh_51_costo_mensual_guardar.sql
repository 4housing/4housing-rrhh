-- RRHH · 51: guardar el costo del mes por legajo (rrhh_costo_mensual) con la HORA ESTÁNDAR M.O.D. (definida el 6/12/2026).
-- Lo escribe la app (js/rrhh-costo-mensual.js) al importar la liquidación o con «Guardar costo del mes» en «Costo por empleado».
-- Correr ANTES de publicar el JS. Sin datos: solo estructura, función y permisos. Se puede correr dos veces.
--
-- Costo hora M.O.D. del período = Σ(costo_4h + aguinaldo_prop) / Σ (horas_por_tipo->>'trabajada')
--   costo_4h       costo empresa de los tipos de hora SIN extras, solo empresa 4H: trabajada normal, vacaciones, feriado,
--                  ausencias pagas, pagos fijos, con cargas. NO incluye extras, coparticipación OC, sábados ni bonos.
--   aguinaldo_prop 1/12 de lo remunerativo sin extras + sus cargas.
--   horas_por_tipo 'trabajada' = horas NORMALES; las extras van aparte en 'extra50' (no van al divisor).
-- Control: costo_4h + costo_extras + sin_horas + bono_costo = cuesta (costo corriente, sin aguinaldo ni bajas liquidados).

alter table public.rrhh_costo_mensual add column if not exists aguinaldo_prop numeric(14,2);
alter table public.rrhh_costo_mensual add column if not exists costo_extras   numeric(14,2);
alter table public.rrhh_costo_mensual add column if not exists sin_horas      numeric(14,2);

comment on column public.rrhh_costo_mensual.costo_4h is 'Hora estándar M.O.D.: costo empresa de los tipos de hora sin extras (solo 4H, con cargas y pagos fijos). Sin coparticipación OC, sábados ni bonos.';
comment on column public.rrhh_costo_mensual.aguinaldo_prop is '1/12 de lo remunerativo sin extras + sus cargas. Se suma a costo_4h para el costo hora.';
comment on column public.rrhh_costo_mensual.costo_extras is 'Pago de horas extra + su parte de cargas. Fuera de la hora estándar (el recargo va por proyecto).';
comment on column public.rrhh_costo_mensual.sin_horas is 'Costo 4H sin horas donde repartirse (sueldo de mensualizados, pagos fijos sin horas trabajadas).';
comment on column public.rrhh_costo_mensual.bono_costo is 'Liquidación OC que es costo (coparticipación, sábados, extras OC). Fuera de la hora estándar.';
comment on column public.rrhh_costo_mensual.bono_directo is 'Bonos de proyecto (Bono Montaje y similares): directo a proyecto.';
comment on column public.rrhh_costo_mensual.horas_por_tipo is 'Horas por tipo. trabajada = horas normales (divisor del costo hora); extra50 = horas extra, aparte.';

-- Guarda el período completo en una transacción: upsert por (periodo, legajo, criterio) y borra los legajos que ya no están.
create or replace function public.rrhh_guardar_costo_mensual(p_periodo text, p_filas jsonb)
returns integer
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  if not public.rrhh_puede_editar('liquidacion') then raise exception 'Sin permiso para guardar el costo del mes'; end if;
  if p_periodo !~ '^\d{4}-\d{2}$' then raise exception 'Período inválido: %', p_periodo; end if;
  if jsonb_typeof(p_filas) <> 'array' then raise exception 'Las filas tienen que venir como lista'; end if;
  if not exists (select 1 from public.rrhh_periodos where periodo = p_periodo) then raise exception 'El período % no existe', p_periodo; end if;
  if exists (select 1 from public.rrhh_periodos where periodo = p_periodo and estado = 'cerrado') then
    raise exception 'El período % está cerrado: no se recalcula', p_periodo; end if;
  if exists (select 1 from jsonb_array_elements(p_filas) x where coalesce(x->>'criterio_costo', 'v2') <> 'v2') then
    raise exception 'Solo se guarda el criterio v2'; end if;

  delete from public.rrhh_costo_mensual c
   where c.periodo = p_periodo and c.criterio_costo = 'v2'
     and not exists (select 1 from jsonb_array_elements(p_filas) x where (x->>'legajo')::integer = c.legajo);

  insert into public.rrhh_costo_mensual as c (periodo, legajo, criterio_costo, horas_por_tipo, horas_pagas, haberes, no_rem, contribuciones,
         bono_costo, bono_directo, cuenta_rrhh, neto_acreditado, cargas, costo_4h, cuesta, cobra, aguinaldo_prop, costo_extras, sin_horas, calculado_en)
  select p_periodo, (x->>'legajo')::integer, 'v2', coalesce(x->'horas_por_tipo', '{}'::jsonb),
         (x->>'horas_pagas')::numeric, (x->>'haberes')::numeric, (x->>'no_rem')::numeric, (x->>'contribuciones')::numeric,
         (x->>'bono_costo')::numeric, (x->>'bono_directo')::numeric, (x->>'cuenta_rrhh')::numeric, (x->>'neto_acreditado')::numeric,
         (x->>'cargas')::numeric, (x->>'costo_4h')::numeric, (x->>'cuesta')::numeric, (x->>'cobra')::numeric,
         (x->>'aguinaldo_prop')::numeric, (x->>'costo_extras')::numeric, (x->>'sin_horas')::numeric, now()
    from jsonb_array_elements(p_filas) x
  on conflict (periodo, legajo, criterio_costo) do update set
         horas_por_tipo = excluded.horas_por_tipo, horas_pagas = excluded.horas_pagas, haberes = excluded.haberes,
         no_rem = excluded.no_rem, contribuciones = excluded.contribuciones, bono_costo = excluded.bono_costo,
         bono_directo = excluded.bono_directo, cuenta_rrhh = excluded.cuenta_rrhh, neto_acreditado = excluded.neto_acreditado,
         cargas = excluded.cargas, costo_4h = excluded.costo_4h, cuesta = excluded.cuesta, cobra = excluded.cobra,
         aguinaldo_prop = excluded.aguinaldo_prop, costo_extras = excluded.costo_extras, sin_horas = excluded.sin_horas,
         calculado_en = excluded.calculado_en;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.rrhh_guardar_costo_mensual(text, jsonb) from public, anon;
grant execute on function public.rrhh_guardar_costo_mensual(text, jsonb) to authenticated;

-- RLS: ya está desde rrhh_01 (solo authenticated: ver = «costos», editar = «liquidacion»; anon sin acceso). Se reafirma acá
-- y se saca TRUNCATE/TRIGGER/REFERENCES, que Supabase da por defecto a authenticated y que TRUNCATE saltea la RLS.
alter table public.rrhh_costo_mensual enable row level security;
alter table public.rrhh_valor_hora enable row level security;
revoke all on public.rrhh_costo_mensual, public.rrhh_valor_hora from anon;
revoke truncate, trigger, references on public.rrhh_costo_mensual, public.rrhh_valor_hora from authenticated;

-- Verificación (solo lectura). Esperado: 3 columnas nuevas; la función sin EXECUTE para anon; authenticated sin TRUNCATE.
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'rrhh_costo_mensual' and column_name in ('aguinaldo_prop', 'costo_extras', 'sin_horas');
select has_function_privilege('anon', 'public.rrhh_guardar_costo_mensual(text, jsonb)', 'execute') as anon_ejecuta,
       has_function_privilege('authenticated', 'public.rrhh_guardar_costo_mensual(text, jsonb)', 'execute') as auth_ejecuta,
       has_table_privilege('authenticated', 'public.rrhh_costo_mensual', 'truncate') as auth_truncate,
       has_table_privilege('anon', 'public.rrhh_costo_mensual', 'select') as anon_select;
