-- RRHH · 77: agrega rem2 («Suma de Rem. 2» del F.931) a rrhh_f931.
-- Motivo: «Remuneraciones (Haberes)» de Controles se compara contra Rem. 2 (remuneración sin tope), que en noviembre 2026 coincide con los
-- haberes de la liquidación; Rem. 1 es la imponible con tope y por eso difiere si alguien supera el tope de jubilación.
-- Columna opcional: los meses ya cargados quedan en null y el control sigue comparando contra Rem. 1 como hasta ahora.
-- No contiene importes ni datos personales. Se corre a mano, antes del deploy.
-- Reversible: alter table public.rrhh_f931 drop column if exists rem2;
alter table public.rrhh_f931 add column if not exists rem2 numeric(16,2);

-- Verificación (solo lectura): esperado 1 fila rem2 | numeric
select column_name, data_type from information_schema.columns
 where table_schema = 'public' and table_name = 'rrhh_f931' and column_name = 'rem2';
