-- RRHH · 73: valores PROPIOS de cada persona de Neuquén por mes, para el cálculo de «Efectivo Oper NQN».
--   jornal_dia      = jornal efectivo por día de esa persona, solo si NO es el de la escala de Neuquén (ej.: una persona con jornal propio). Vacío = usa la escala.
--   sabado_importe  = importe fijo que cobra por cada sábado trabajado (concepto 55017 «Sábado NQN» de Tango).
-- Los valores NO van en este archivo (el repo es público): se cargan desde la pantalla «Efectivo Oper NQN». Si un mes no tiene fila, la pantalla toma la última anterior de la persona.
-- RLS authenticated con la sección «costos» (Ver = select · Editar = insert/update/delete). Aditivo e idempotente.
-- Orden de deploy: este SQL primero, después el HTML/JS. Reversible: drop table public.rrhh_nqn_persona;
begin;
create table if not exists public.rrhh_nqn_persona (
  periodo         text    not null check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  legajo          integer not null check (legajo > 0),
  jornal_dia      numeric(14,2) check (jornal_dia is null or jornal_dia > 0),
  sabado_importe  numeric(14,2) check (sabado_importe is null or sabado_importe >= 0),
  actualizado_por uuid    default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  primary key (periodo, legajo)
);
alter table public.rrhh_nqn_persona enable row level security;
drop policy if exists rrhh_nqn_persona_sel on public.rrhh_nqn_persona;
drop policy if exists rrhh_nqn_persona_ins on public.rrhh_nqn_persona;
drop policy if exists rrhh_nqn_persona_upd on public.rrhh_nqn_persona;
drop policy if exists rrhh_nqn_persona_del on public.rrhh_nqn_persona;
create policy rrhh_nqn_persona_sel on public.rrhh_nqn_persona for select to authenticated using (public.rrhh_puede_ver('costos'));
create policy rrhh_nqn_persona_ins on public.rrhh_nqn_persona for insert to authenticated with check (public.rrhh_puede_editar('costos'));
create policy rrhh_nqn_persona_upd on public.rrhh_nqn_persona for update to authenticated using (public.rrhh_puede_editar('costos')) with check (public.rrhh_puede_editar('costos'));
create policy rrhh_nqn_persona_del on public.rrhh_nqn_persona for delete to authenticated using (public.rrhh_puede_editar('costos'));
commit;
-- Verificación (esperado: policies 4, filas 0 al inicio)
select (select count(*) from pg_policies where schemaname = 'public' and tablename = 'rrhh_nqn_persona') as policies_4_esperado,
       (select count(*) from public.rrhh_nqn_persona) as filas_0_al_inicio;
