-- RRHH · 55: ajuste de Beneficios (sin datos de personas).
-- · Cochera y combustible son PAGOS a la persona, se cargan a mano por persona (modo 'individual', sin bonificación).
-- · Solo el Combo Hogar es «mismo valor para todos» y puede estar bonificado.
-- Es idempotente. Correr a mano en Supabase ANTES de publicar el cambio de pantalla.
update public.rrhh_beneficio set modo = 'individual', signo = 1 where lower(btrim(nombre)) = 'cochera';
update public.rrhh_beneficio set modo = 'uniforme',   signo = -1 where lower(btrim(nombre)) = 'combo hogar';

insert into public.rrhh_beneficio (nombre, signo, modo, orden)
select 'Combustible', 1, 'individual', 3
where not exists (select 1 from public.rrhh_beneficio where lower(btrim(nombre)) = 'combustible');

-- verificación
select id, nombre, signo, modo, activo from public.rrhh_beneficio order by orden, id;
