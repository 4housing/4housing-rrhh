-- =====================================================================
-- RRHH · paso 16 · Lista de proyectos (instructivos de fabricación de Compras) y presentismo por categoría
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_15_adicional_operarios.sql y ANTES de publicar el HTML.
--
-- Qué hace
--   · rrhh_proyectos(): función de SOLO LECTURA que devuelve en un json los proyectos habilitados: las opciones del auxiliar 03 «Instructivo de
--     fabricación» que Compras sincroniza desde Tango (compras_aux_opciones). Corre con permisos propios (security definer) y responde solo a quien
--     tenga «Ver» en «liquidación» o en «costos» de RRHH. No escribe nada, no devuelve las opciones marcadas como confidenciales.
--     Lee las columnas por nombre desde el json de la fila: si alguna no existe, devuelve la lista vacía en lugar de fallar.
--   · rrhh_escala_categoria.presentismo: importe mensual de presentismo por categoría UOM y mes (solo agrega la columna; los valores se cargan
--     desde la pantalla y no van en este archivo). Se liquida solo si la persona no tiene ninguna falta, sea cual sea el motivo.
-- Reversible: drop function public.rrhh_proyectos(); alter table public.rrhh_escala_categoria drop column presentismo;
-- =====================================================================
begin;

alter table public.rrhh_escala_categoria add column if not exists presentismo numeric(14,2);

create or replace function public.rrhh_proyectos()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.rrhh_puede_ver('liquidacion') or public.rrhh_puede_ver('costos')) then
    raise exception 'Sin permiso para leer los proyectos desde RRHH';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('codigo', x.cod, 'nombre', x.nom) order by x.cod)
      from (select to_jsonb(o)->>'cod' as cod, to_jsonb(o)->>'descripcion' as nom
              from public.compras_aux_opciones o
             where ltrim(coalesce(to_jsonb(o)->>'tipo_cod', ''), '0') = '3'
               and lower(coalesce(to_jsonb(o)->>'habil', '')) = 'si'
               and coalesce(to_jsonb(o)->>'confidencial', 'false') <> 'true'
               and coalesce(to_jsonb(o)->>'cod', '') <> '') x
  ), '[]'::jsonb);
end $$;
revoke all on function public.rrhh_proyectos() from public, anon;
grant execute on function public.rrhh_proyectos() to authenticated;

commit;

-- Verificación (solo lectura): 1 función y 1 columna. Después probá: select public.rrhh_proyectos();
select (select count(*) from pg_proc where proname='rrhh_proyectos') as funcion_1_esperada,
       (select count(*) from information_schema.columns where table_schema='public' and table_name='rrhh_escala_categoria' and column_name='presentismo') as columna_1_esperada;
