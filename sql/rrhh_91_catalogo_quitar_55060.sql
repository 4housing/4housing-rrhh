-- RRHH · 91: saca del catálogo el concepto 55060 «Adicional Formica» del efectivo (4H_OC).
-- Era un duplicado de la primera carga del catálogo (sql/rrhh_02): Tango liquida el Adicional Formica solo como 55304 y el 55060 nunca se liquidó
-- (administración lo verificó: 0 filas en rrhh_liquidacion_filas). También saca su fila de familia (sql/rrhh_24), si existe.
-- Por seguridad no borra nada si apareciera alguna liquidación con ese concepto. Sin importes ni datos personales. Se corre a mano en el SQL Editor de Supabase.
-- Ojo: volver a correr sql/rrhh_02 o sql/rrhh_24 lo crearía de nuevo.
-- Reversible: insert into public.rrhh_conceptos (nro_concepto, empresa, descripcion, grupo_sistema, agrupador, trata, es_hora, tipo_hora, prorrateo)
--             values ('55060','4H_OC','Adicional Formica','No Remunerativo','COPAR','costo',false,null,null);
do $$
begin
  if exists (select 1 from public.rrhh_liquidacion_filas where empresa = '4H_OC' and nro_concepto::text = '55060') then
    raise exception 'El 55060 tiene liquidaciones cargadas: no se borra.';
  end if;
  if to_regclass('public.rrhh_concepto_familia') is not null then
    delete from public.rrhh_concepto_familia where empresa = '4H_OC' and nro_concepto::text = '55060';
  end if;
  delete from public.rrhh_conceptos where empresa = '4H_OC' and nro_concepto::text = '55060';
end $$;

-- Verificación (solo lectura): esperado 0.
select count(*) as quedan from public.rrhh_conceptos where empresa = '4H_OC' and nro_concepto::text = '55060';
