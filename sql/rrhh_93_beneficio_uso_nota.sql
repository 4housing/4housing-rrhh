-- RRHH · 93: nota opcional en cada uso de un beneficio (por ejemplo, en «Adicionales»: «Capacitación» o «Vacaciones trabajadas»).
-- Sin datos: solo agrega una columna. Aditivo e idempotente. Orden de deploy: este SQL primero, después el HTML/JS.
-- Reversible: alter table public.rrhh_beneficio_uso drop column nota;
begin;
alter table public.rrhh_beneficio_uso add column if not exists nota text check (nota is null or length(nota) <= 200);
commit;

-- Verificación (solo lectura): esperado 1 fila (columna nota, tipo text)
select column_name, data_type from information_schema.columns
 where table_schema = 'public' and table_name = 'rrhh_beneficio_uso' and column_name = 'nota';
