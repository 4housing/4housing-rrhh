-- RRHH · unificar la categoría Trainee de administrativos en la escala salarial
-- Tango usa un código en recibo (TRA) y otro en efectivo (TRAINEE) para la misma categoría; en administrativos se respeta la categoría en las dos liquidaciones,
-- así que la escala tiene que estar con UN solo código: el de recibo (TRA). Solo mueve datos de rrhh_escala_categoria y rrhh_empleados.categoria_escala (códigos de categoría, sin datos personales).
-- Se corre a mano en Supabase DESPUÉS de mirar el resultado de la consulta de control (más abajo). Si había mes cerrado con TRAINEE, el trigger lo va a frenar: avisar antes de forzar nada.
-- Reversible: no hay vuelta automática; los valores de TRAINEE y TRA eran los mismos en los meses que coinciden (verificar con la consulta de control).
--
-- Consulta de control (correrla primero, no modifica nada): meses en que existen las dos filas y si los valores difieren.
--   select t.periodo, t.sueldo_recibo as sueldo_trainee, r.sueldo_recibo as sueldo_tra, t.copar as copar_trainee, r.copar as copar_tra
--   from public.rrhh_escala_categoria t join public.rrhh_escala_categoria r on r.grupo = t.grupo and r.periodo = t.periodo and r.categoria = 'TRA'
--   where t.grupo = 'administrativo' and t.categoria = 'TRAINEE' order by t.periodo;

begin;

-- 1) Meses en que ya existe TRA: gana la fila TRA (la cargada desde el Excel de RRHH); se descarta la de TRAINEE.
delete from public.rrhh_escala_categoria t
 where t.grupo = 'administrativo' and t.categoria = 'TRAINEE'
   and exists (select 1 from public.rrhh_escala_categoria r where r.grupo = t.grupo and r.categoria = 'TRA' and r.periodo = t.periodo);

-- 2) Los meses que solo tenían TRAINEE pasan a TRA.
update public.rrhh_escala_categoria set categoria = 'TRA' where grupo = 'administrativo' and categoria = 'TRAINEE';

-- 3) Personas cuya categoría de escala quedó como TRAINEE.
update public.rrhh_empleados set categoria_escala = 'TRA' where categoria_escala = 'TRAINEE';

commit;

-- Verificación: debe devolver 0 filas.
--   select * from public.rrhh_escala_categoria where grupo = 'administrativo' and categoria = 'TRAINEE';
