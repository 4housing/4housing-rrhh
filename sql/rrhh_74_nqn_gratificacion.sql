-- RRHH · 74: gratificación por liquidación final de Neuquén (concepto 55500 de Tango), cargada a mano por persona y mes en «Efectivo Oper NQN».
-- Agrega una columna a rrhh_nqn_persona (SQL 73). El importe NO va en este archivo (el repo es público): se escribe en la pantalla. Aditivo e idempotente.
-- Orden de deploy: este SQL primero, después el HTML/JS. Reversible: alter table public.rrhh_nqn_persona drop column gratificacion;
begin;
alter table public.rrhh_nqn_persona add column if not exists gratificacion numeric(14,2) check (gratificacion is null or gratificacion >= 0);
commit;
-- Verificación (esperado: 1)
select count(*) as columna_1_esperado from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_nqn_persona' and column_name = 'gratificacion';
