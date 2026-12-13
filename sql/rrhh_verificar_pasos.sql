-- =====================================================================
-- RRHH · ¿qué pasos de SQL ya están corridos? SOLO LECTURA: no cambia nada. Se puede correr las veces que haga falta en el SQL Editor de Supabase.
-- Devuelve una fila por paso con «OK» o «FALTA». Los que digan FALTA se corren en orden (rrhh_07, 08, 09, 10, 10b, 10c).
-- =====================================================================
with chequeos(paso, que, ok, detalle) as (
  select '06', 'Fichadas: horarios, fichadas y partes',
    to_regclass('public.rrhh_horarios') is not null and to_regclass('public.rrhh_fichadas') is not null and to_regclass('public.rrhh_partes_dia') is not null,
    'tablas rrhh_horarios, rrhh_fichadas y rrhh_partes_dia'
  union all
  select '07', 'Novedades para exportar a Delta',
    to_regclass('public.rrhh_novedades_carga') is not null
      and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_novedades_carga' and column_name in ('empresa', 'exportado_en')) = 2,
    'tabla rrhh_novedades_carga con empresa y fecha de exportación (la tabla rrhh_novedades, sin «_carga», es la de las novedades importadas: no es esta)'
  union all
  select '08', 'Vacaciones: saldos y pedidos',
    to_regclass('public.rrhh_vac_saldos') is not null and to_regclass('public.rrhh_vac_pedidos') is not null
      and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_novedades_carga' and column_name = 'vac_pedido') = 1,
    'tablas rrhh_vac_saldos y rrhh_vac_pedidos, y la columna vac_pedido en las novedades'
  union all
  select '09', 'Anomalías: resolución en los partes',
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_partes_dia'
       and column_name in ('resolucion', 'motivo', 'autorizo', 'autorizo_fecha', 'resuelto_por', 'resuelto_en')) = 6,
    '6 columnas nuevas en rrhh_partes_dia'
  union all
  select '10', 'Legajos: altas y antigüedad',
    (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_empleados'
       and column_name in ('alta_original', 'ultima_alta', 'alta_tango', 'fecha_egreso', 'alta_ajustada_por', 'alta_ajustada_en')) = 6,
    '6 columnas nuevas en rrhh_empleados'
  union all
  select '10b', 'Carga inicial de altas (88 legajos)',
    (select count(*) from public.rrhh_empleados e where to_jsonb(e) ->> 'ultima_alta' is not null) > 0,
    (select count(*) from public.rrhh_empleados e where to_jsonb(e) ->> 'ultima_alta' is not null) || ' legajos con la última alta cargada (la carga trae 88 y solo actualiza los que ya están en el padrón)'
  union all
  select '10c', 'Legajos 1000 a 1003',
    (select count(*) from public.rrhh_empleados where legajo between 1000 and 1003) = 4,
    (select count(*) from public.rrhh_empleados where legajo between 1000 and 1003) || ' de 4 legajos dados de alta'
)
select paso, que, case when ok then 'OK' else '❌ FALTA' end as estado, detalle from chequeos order by paso;
