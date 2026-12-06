-- RRHH · 45: carga el «tipo de pago» de los legajos que Ausentismo mostraba mal.
-- Hoy rrhh_empleados.tipo_pago está en NULL; Ausentismo excluye a los «mensualizado».
-- Solo toca los legajos nombrados (no hay criterio automático): 52 y 58 no son jornaleros.
-- El 110 (Komina) NO se toca: fue jornalero hasta feb-2026 y mensualizado desde mar-2026; queda sin definir (Ausentismo lo muestra) hasta decidir cómo tratar el cambio.
-- Idempotente. Después se corrige desde la pantalla Legajos → Editar → «Tipo de pago».
begin;
update public.rrhh_empleados set tipo_pago = 'mensualizado' where legajo in (52, 58);
commit;

-- Verificación (solo lectura): esperado 52 y 58 mensualizado, 110 sin cambios.
select legajo, nombre, tipo_pago from public.rrhh_empleados where legajo in (52, 58, 110) order by legajo;
