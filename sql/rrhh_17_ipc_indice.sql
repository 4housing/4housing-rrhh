-- =====================================================================
-- RRHH · paso 17 · IPC (INDEC) desde Compras → Índices, para proponer el aumento trimestral de administrativos
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_16_proyectos_y_presentismo.sql y ANTES de publicar el HTML.
--
-- Qué hace
--   · rrhh_ipc_indice(): función de SOLO LECTURA que devuelve en un json el índice IPC nacional por mes ([{ "periodo": "AAAA-MM", "nacional": 1234.5 }, …])
--     de compras_idx_ipc (los índices que Compras carga). Corre con permisos propios (security definer) y responde solo a quien tenga «Ver» en «costos»
--     de RRHH. No escribe nada. Lee las columnas por nombre desde el json de la fila: si no existen, devuelve la lista vacía en lugar de fallar.
--   · La app calcula con estos índices el IPC acumulado de los 3 meses anteriores (índice del mes anterior ÷ índice de 4 meses antes − 1, que ya es compuesto).
--     RRHH puede forzar otro %.
-- Reversible: drop function public.rrhh_ipc_indice();
-- =====================================================================
begin;

create or replace function public.rrhh_ipc_indice()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.rrhh_puede_ver('costos') then
    raise exception 'Sin permiso para leer el IPC desde RRHH';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('periodo', substr(x.per, 1, 4) || '-' || substr(x.per, 5, 2), 'nacional', x.nac) order by x.per)
      from (select regexp_replace(coalesce(to_jsonb(i)->>'periodo', ''), '[^0-9]', '', 'g') as per, nullif(to_jsonb(i)->>'nacional', '')::numeric as nac
              from public.compras_idx_ipc i) x
     where length(x.per) >= 6 and x.nac is not null and x.per >= '202001'
  ), '[]'::jsonb);
end $$;
revoke all on function public.rrhh_ipc_indice() from public, anon;
grant execute on function public.rrhh_ipc_indice() to authenticated;

commit;

-- Verificación (solo lectura): 1 función. Después probá: select public.rrhh_ipc_indice();
select count(*) as funcion_1_esperada from pg_proc where proname='rrhh_ipc_indice';
