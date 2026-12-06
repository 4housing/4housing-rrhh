-- RRHH · 45: carga el «tipo de pago» de los legajos que Ausentismo mostraba mal.
-- Hoy rrhh_empleados.tipo_pago está en NULL; Ausentismo excluye a los «mensualizado».
-- Solo toca los legajos nombrados (no hay criterio automático): 52 y 58 no son jornaleros; 110 sí (hasta que pase a mensualizado).
-- Idempotente. Después se corrige desde la pantalla Legajos → Editar → «Tipo de pago».
begin;
update public.rrhh_empleados set tipo_pago = 'mensualizado' where legajo in (52, 58);
update public.rrhh_empleados set tipo_pago = 'jornalizado'  where legajo = 110;
commit;

-- Verificación (solo lectura): esperado 52 y 58 mensualizado, 110 jornalizado.
select legajo, nombre, tipo_pago from public.rrhh_empleados where legajo in (52, 58, 110) order by legajo;
