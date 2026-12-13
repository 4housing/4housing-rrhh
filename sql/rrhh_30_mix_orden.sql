-- =====================================================================
-- RRHH · paso 30 · Orden del catálogo de combinaciones (rrhh_categoria_mix.orden)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, ANTES de publicar el HTML. Requiere rrhh_29.
--
-- Qué hace (solo agrega una columna y ordena; no borra datos)
--   · rrhh_categoria_mix.orden: el orden en que se muestra el catálogo por defecto (el de la lista de RRHH: dirección, administrativos,
--     limpieza, oficiales, operario, supervisores, medio oficial y los sueldos especiales). Las combinaciones nuevas van al final.
-- Reversible: alter table public.rrhh_categoria_mix drop column orden;
-- =====================================================================
begin;

alter table public.rrhh_categoria_mix add column if not exists orden integer;

update public.rrhh_categoria_mix m set orden = o.n
  from (values
    ('CEO','NOUSAR',1),('PPT','PPT',2),('INT I','INT I',3),('INT II','INT II',4),('INT III','INT III',5),('AVZ I','AVZ I',6),
    ('COO I','COO I',7),('COO II','COO II',8),('COO V','COO V',9),('LIM','MAES',10),('OFI','INTERMED1',11),('OFM','INTERMED1',12),
    ('OMS','INTERMED1',13),('OEM','INTERMED2',14),('SPROC1','SUPERV2',15),('SPROC2','SUPERV2',16),('SPROC3','SUPERV2',17),
    ('SPROY2','SUPERV1',18),('MOF','MOF',19),('MOF','',20),('','HBMF',21),('','JT',22),('','ST',23)
  ) as o(recibo, efectivo, n)
 where m.recibo = o.recibo and m.efectivo = o.efectivo and m.orden is null;

commit;

-- Verificación (solo lectura): cuántas combinaciones quedaron con orden y cuántas sin (las sin orden van al final)
select count(*) filter (where orden is not null) as con_orden, count(*) filter (where orden is null) as sin_orden from public.rrhh_categoria_mix;
