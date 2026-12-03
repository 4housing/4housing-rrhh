-- =====================================================================
-- RRHH · paso 36 · Escalas: al aprobar un mes, un presentismo vacío no pisa el que ya había
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS. Reemplaza rrhh_escala_cerrar() de rrhh_28 (misma firma y mismos permisos).
-- Qué cambia: en el «on conflict» del presentismo se usa coalesce(nuevo, existente). Todo lo demás queda igual. Sin valores de sueldos en este archivo.
-- Reversible: volver a correr la definición de rrhh_escala_cerrar() de sql/rrhh_28_escalas_cierre.sql.
-- =====================================================================
begin;

create or replace function public.rrhh_escala_cerrar(p_grupo text, p_periodo text, p_filas jsonb, p_pct numeric, p_ipc_desde integer, p_ipc_hasta integer, p_redondeo numeric, p_nota text default null)
returns integer language plpgsql security invoker as $$
declare n integer;
begin
  if not public.rrhh_puede_editar('costos') then raise exception 'Sin permiso para cerrar escalas.'; end if;
  if p_grupo not in ('administrativo', 'operario') then raise exception 'Grupo inválido.'; end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then raise exception 'No hay valores para guardar.'; end if;
  if exists (select 1 from public.rrhh_escala_cierre where grupo = p_grupo and periodo = p_periodo) then raise exception 'El mes % ya está cerrado.', p_periodo; end if;
  insert into public.rrhh_escala_categoria (grupo, categoria, periodo, sueldo_recibo, copar, valor_hora, presentismo, ipc, actualizado_en)
  select p_grupo, f->>'categoria', p_periodo, nullif(f->>'sueldo_recibo', '')::numeric, nullif(f->>'copar', '')::numeric, nullif(f->>'valor_hora', '')::numeric, nullif(f->>'presentismo', '')::numeric, p_pct / 100, now()
    from jsonb_array_elements(p_filas) f
  on conflict (grupo, categoria, periodo) do update
     set sueldo_recibo = excluded.sueldo_recibo, copar = excluded.copar, valor_hora = excluded.valor_hora,
         presentismo = coalesce(excluded.presentismo, public.rrhh_escala_categoria.presentismo), ipc = excluded.ipc, actualizado_en = now();
  get diagnostics n = row_count;
  if p_grupo = 'operario' then
    insert into public.rrhh_adicional_hora (categoria, periodo, adicional_hora, actualizado_en)
    select f->>'categoria', p_periodo, (f->>'adicional')::numeric, now() from jsonb_array_elements(p_filas) f where nullif(f->>'adicional', '') is not null
    on conflict (categoria, periodo) do update set adicional_hora = excluded.adicional_hora, actualizado_en = now();
  end if;
  insert into public.rrhh_escala_cierre (grupo, periodo, pct, ipc_desde, ipc_hasta, redondeo, nota) values (p_grupo, p_periodo, p_pct, p_ipc_desde, p_ipc_hasta, p_redondeo, p_nota);
  return n;
end $$;
revoke all on function public.rrhh_escala_cerrar(text, text, jsonb, numeric, integer, integer, numeric, text) from public, anon;
grant execute on function public.rrhh_escala_cerrar(text, text, jsonb, numeric, integer, integer, numeric, text) to authenticated;

commit;

-- Verificación (solo lectura): 1 función
select count(*) as funcion_1_esperada from pg_proc where proname = 'rrhh_escala_cerrar';
