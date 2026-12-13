-- RRHH · 49: borra las tablas del SQL 43 (rrhh_aus_nov y rrhh_aus_liq), reemplazadas por rrhh_aus_datos (SQL 44).
-- DESTRUCTIVO: solo corre si rrhh_aus_datos ya tiene los datos (si está vacía, avisa y no borra nada).
-- Orden: correr DESPUÉS de comprobar en la pantalla Ausentismo que carga lo guardado (ya verificado el 2026-12-06).
do $$
begin
  if (select count(*) from public.rrhh_aus_datos) = 0 then
    raise exception 'rrhh_aus_datos está vacía: no se borra nada. Primero cargá los datos (SQL 44).';
  end if;
  drop table if exists public.rrhh_aus_nov;
  drop table if exists public.rrhh_aus_liq;
end $$;

-- Verificación (solo lectura): esperado solo rrhh_aus_datos (y rrhh_aus_param si existe), ninguna rrhh_aus_nov / rrhh_aus_liq
select table_name from information_schema.tables where table_schema = 'public' and table_name like 'rrhh_aus_%' order by 1;
