-- =====================================================================
-- RRHH · paso 44 · Ausentismo: guardar los datos en BLOQUES (pocas filas, con muchos renglones adentro) para que abrir la pantalla sea rápido
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO en el SQL Editor, ANTES de publicar el HTML/JS.
--
-- Por qué: el paso 43 guarda un renglón de base por cada novedad (≈ 15.500) y leerlos todos con la compuerta de permiso fila por fila tarda mucho.
--   Acá cada fila es un bloque (hasta ≈ 2.000 renglones en un arreglo json): se leen ≈ 10 filas en vez de ≈ 15.500.
--
-- Qué hace
--   · rrhh_aus_datos: tipo 'nov' = novedades [fecha, legajo, código, cantidad]; tipo 'liq' = liquidados [legajo, mes, concepto, cantidad, importe].
--     Cada carga lleva un lote; al guardar una nueva se reemplaza la anterior (primero se inserta la nueva y después se borra la vieja).
--   · PASA a los bloques lo que ya hay guardado en rrhh_aus_nov y rrhh_aus_liq (si hay datos y todavía no hay bloques), así no hace falta volver a subir los Excel.
--   · NO borra las tablas del paso 43 (quedan sin usar; se pueden borrar después con: drop table public.rrhh_aus_nov; drop table public.rrhh_aus_liq;).
--   · NO guarda los Excel, ni nombres, C.U.I.L., teléfono, correo ni sueldos de base. SON DATOS DE SUELDOS: acceso restringido por permiso, nunca al repo.
--
-- Acceso: solo usuarios autenticados, con la compuerta de la sección «liquidacion» de RRHH (ver / editar). anon no tiene acceso.
--   Ver = select · Editar = insert y delete. No hay update. Requiere el paso 00/01 (funciones rrhh_puede_ver/editar). El paso 43 es opcional.
-- Reversible: drop table public.rrhh_aus_datos;
-- =====================================================================
begin;

create table if not exists public.rrhh_aus_datos (
  id           bigint generated always as identity primary key,
  lote         uuid not null,
  tipo         text not null check (tipo in ('nov', 'liq')),
  cargado_en   timestamptz not null default now(),
  cargado_por  uuid default auth.uid(),
  datos        jsonb not null check (jsonb_typeof(datos) = 'array' and pg_column_size(datos) < 4000000)
);
create index if not exists rrhh_aus_datos_lote_idx on public.rrhh_aus_datos (tipo, lote);

alter table public.rrhh_aus_datos enable row level security;
drop policy if exists rrhh_aus_datos_sel on public.rrhh_aus_datos;
drop policy if exists rrhh_aus_datos_ins on public.rrhh_aus_datos;
drop policy if exists rrhh_aus_datos_del on public.rrhh_aus_datos;
create policy rrhh_aus_datos_sel on public.rrhh_aus_datos for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_aus_datos_ins on public.rrhh_aus_datos for insert to authenticated with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_aus_datos_del on public.rrhh_aus_datos for delete to authenticated using (public.rrhh_puede_editar('liquidacion'));
revoke all on public.rrhh_aus_datos from anon;
grant select, insert, delete on public.rrhh_aus_datos to authenticated;

-- Pasa lo ya guardado (paso 43) a bloques de hasta 2.000 renglones. Solo si existen las tablas viejas con datos y todavía no hay bloques de ese tipo.
do $$
declare hay boolean;
begin
  -- SQL dinámico: así no falla si las tablas del paso 43 no existen
  if to_regclass('public.rrhh_aus_nov') is not null and not exists (select 1 from public.rrhh_aus_datos where tipo = 'nov') then
    execute 'select exists (select 1 from public.rrhh_aus_nov)' into hay;
    if hay then
      execute $q$
        insert into public.rrhh_aus_datos (lote, tipo, cargado_en, datos)
        select (select gen_random_uuid()), 'nov', max(cargado_en), jsonb_agg(jsonb_build_array(fecha, legajo, codigo, cantidad) order by id)
        from (select *, (row_number() over (order by id) - 1) / 2000 as bloque from public.rrhh_aus_nov) t
        group by bloque $q$;
      -- un solo lote para todos los bloques de la migración
      update public.rrhh_aus_datos set lote = (select lote from public.rrhh_aus_datos where tipo = 'nov' order by id limit 1) where tipo = 'nov';
    end if;
  end if;
  if to_regclass('public.rrhh_aus_liq') is not null and not exists (select 1 from public.rrhh_aus_datos where tipo = 'liq') then
    execute 'select exists (select 1 from public.rrhh_aus_liq)' into hay;
    if hay then
      execute $q$
        insert into public.rrhh_aus_datos (lote, tipo, cargado_en, datos)
        select gen_random_uuid(), 'liq', max(cargado_en), jsonb_agg(jsonb_build_array(legajo, ym, concepto, cantidad, importe) order by id)
        from (select *, (row_number() over (order by id) - 1) / 2000 as bloque from public.rrhh_aus_liq) t
        group by bloque $q$;
      update public.rrhh_aus_datos set lote = (select lote from public.rrhh_aus_datos where tipo = 'liq' order by id limit 1) where tipo = 'liq';
    end if;
  end if;
end $$;

commit;

-- Verificación (solo lectura): 1 tabla, RLS activa, 3 políticas, y bloques y renglones por tipo (con tu carga actual: nov ≈ 8 bloques / 15546 renglones, liq = 1 bloque / 859)
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'rrhh_aus_datos') as tabla_1_esperada,
       (select relrowsecurity from pg_class where oid = 'public.rrhh_aus_datos'::regclass) as rls_true_esperado,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'rrhh_aus_datos') as politicas_3_esperadas;
select tipo, count(*) as bloques, sum(jsonb_array_length(datos)) as renglones from public.rrhh_aus_datos group by tipo order by tipo;
