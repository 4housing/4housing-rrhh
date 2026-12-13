-- =====================================================================
-- RRHH · paso 28 · Escalas: cierre mensual (aprobar y cerrar → queda como histórico)
-- Proyecto Supabase: wcpkpwxhqdcdljfwzcmy. Correr A MANO y ENTERO en el SQL Editor, DESPUÉS de rrhh_13, rrhh_15, rrhh_16 y rrhh_17, y ANTES de publicar el HTML.
--
-- Qué hace (solo agrega; no borra ni cambia valores)
--   · rrhh_escala_cierre: una fila por grupo (operario / administrativo) y mes cerrado, con el % que se aplicó, la ventana de IPC que cubre (AAAAMM desde y hasta),
--     el redondeo y quién y cuándo aprobó. Sin permiso de borrado ni de modificación: un mes cerrado no se reabre desde la app.
--   · Un disparador impide modificar o borrar los valores de la escala (y el adicional por hora) de un mes cerrado.
--   · rrhh_escala_cerrar(): guarda los valores del mes y lo cierra en UNA sola operación (o se guarda todo o no se guarda nada).
--   · Solo permisos de «costos» de RRHH (ver / editar). RLS solo authenticated, nunca anon. Sin valores de sueldos en este archivo.
-- Reversible: drop function public.rrhh_escala_cerrar(text, text, jsonb, numeric, integer, integer, numeric, text);
--             drop trigger rrhh_escala_categoria_cerrada on public.rrhh_escala_categoria; drop trigger rrhh_adicional_hora_cerrada on public.rrhh_adicional_hora;
--             drop function public.rrhh_escala_mes_cerrado(); drop table public.rrhh_escala_cierre;
-- =====================================================================
begin;

create table if not exists public.rrhh_escala_cierre (
  grupo       text not null check (grupo in ('administrativo', 'operario')),
  periodo     text not null check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  pct         numeric(8,5),
  ipc_desde   integer,
  ipc_hasta   integer,
  redondeo    numeric,
  nota        text,
  cerrado_por uuid default auth.uid(),
  cerrado_en  timestamptz not null default now(),
  primary key (grupo, periodo)
);
alter table public.rrhh_escala_cierre enable row level security;
drop policy if exists rrhh_escala_cierre_sel on public.rrhh_escala_cierre;
drop policy if exists rrhh_escala_cierre_ins on public.rrhh_escala_cierre;
create policy rrhh_escala_cierre_sel on public.rrhh_escala_cierre for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_escala_cierre_ins on public.rrhh_escala_cierre for insert to authenticated with check (public.rrhh_puede_editar('costos'));
revoke all on public.rrhh_escala_cierre from anon;
grant select, insert on public.rrhh_escala_cierre to authenticated;

-- Un mes cerrado no se toca (ni los valores de la escala ni el adicional por hora de operarios)
create or replace function public.rrhh_escala_mes_cerrado()
returns trigger language plpgsql as $$
declare g text; p text; v text;
begin
  foreach v in array array['old', 'new'] loop
    if tg_table_name = 'rrhh_escala_categoria' then
      if v = 'old' and tg_op <> 'INSERT' then g := old.grupo; p := old.periodo; elsif v = 'new' and tg_op <> 'DELETE' then g := new.grupo; p := new.periodo; else continue; end if;
    else
      g := 'operario';
      if v = 'old' and tg_op <> 'INSERT' then p := old.periodo; elsif v = 'new' and tg_op <> 'DELETE' then p := new.periodo; else continue; end if;
    end if;
    if exists (select 1 from public.rrhh_escala_cierre c where c.grupo = g and c.periodo = p) then
      raise exception 'El mes % de la escala de % está cerrado: no se puede modificar.', p, g;
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;
drop trigger if exists rrhh_escala_categoria_cerrada on public.rrhh_escala_categoria;
create trigger rrhh_escala_categoria_cerrada before insert or update or delete on public.rrhh_escala_categoria for each row execute function public.rrhh_escala_mes_cerrado();
drop trigger if exists rrhh_adicional_hora_cerrada on public.rrhh_adicional_hora;
create trigger rrhh_adicional_hora_cerrada before insert or update or delete on public.rrhh_adicional_hora for each row execute function public.rrhh_escala_mes_cerrado();

-- Guardar los valores de un mes y cerrarlo, todo junto. p_filas: [{ categoria, valor_hora, presentismo, adicional, sueldo_recibo, copar }]
create or replace function public.rrhh_escala_cerrar(p_grupo text, p_periodo text, p_filas jsonb, p_pct numeric, p_ipc_desde integer, p_ipc_hasta integer, p_redondeo numeric, p_nota text default null)
returns integer language plpgsql security invoker as $$
declare n integer;
begin
  if not public.rrhh_puede_editar('costos') then raise exception 'Sin permiso para cerrar escalas.'; end if;
  if p_grupo not in ('administrativo', 'operario') then raise exception 'Grupo inválido.'; end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then raise exception 'No hay valores para guardar.'; end if;
  if exists (select 1 from public.rrhh_escala_cierre where grupo = p_grupo and periodo = p_periodo) then raise exception 'El mes % ya está cerrado.', p_periodo; end if;
  insert into public.rrhh_escala_categoria (grupo, categoria, periodo, sueldo_recibo, copar, valor_hora, presentismo, ipc, actualizado_en)
  select p_grupo, f->>'categoria', p_periodo, nullif(f->>'sueldo_recibo', '')::numeric, nullif(f->>'copar', '')::numeric, nullif(f->>'valor_hora', '')::numeric, nullif(f->>'presentismo', '')::numeric, p_pct / 100, now()
    from jsonb_array_elements(p_filas) f
  on conflict (grupo, categoria, periodo) do update
     set sueldo_recibo = excluded.sueldo_recibo, copar = excluded.copar, valor_hora = excluded.valor_hora, presentismo = excluded.presentismo, ipc = excluded.ipc, actualizado_en = now();
  get diagnostics n = row_count;
  if p_grupo = 'operario' then
    insert into public.rrhh_adicional_hora (categoria, periodo, adicional_hora, actualizado_en)
    select f->>'categoria', p_periodo, (f->>'adicional')::numeric, now() from jsonb_array_elements(p_filas) f where nullif(f->>'adicional', '') is not null
    on conflict (categoria, periodo) do update set adicional_hora = excluded.adicional_hora, actualizado_en = now();
  end if;
  insert into public.rrhh_escala_cierre (grupo, periodo, pct, ipc_desde, ipc_hasta, redondeo, nota) values (p_grupo, p_periodo, p_pct, p_ipc_desde, p_ipc_hasta, p_redondeo, p_nota);
  return n;
end $$;
revoke all on function public.rrhh_escala_cerrar(text, text, jsonb, numeric, integer, integer, numeric, text) from public, anon;
grant execute on function public.rrhh_escala_cerrar(text, text, jsonb, numeric, integer, integer, numeric, text) to authenticated;

commit;

-- Verificación (solo lectura): 1 tabla, 1 función y 2 disparadores
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'rrhh_escala_cierre') as tabla_1_esperada,
       (select count(*) from pg_proc where proname = 'rrhh_escala_cerrar') as funcion_1_esperada,
       (select count(*) from pg_trigger where tgname in ('rrhh_escala_categoria_cerrada', 'rrhh_adicional_hora_cerrada')) as disparadores_2_esperados;
