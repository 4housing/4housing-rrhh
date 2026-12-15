-- RRHH · 84: justificación de diferencias en Controles (F.931 y Conciliación del mes).
-- Una diferencia que se revisó y es correcta se marca «justificada» con una nota; queda guardada (quién y cuándo) y deja de figurar como pendiente.
-- Una fila por (mes, control): control = 'f931:<concepto>' o 'conc:<clave>'. Sin importes ni datos personales (solo la nota escrita).
-- RLS authenticated con la sección «liquidacion» (Ver = select · Editar = insert/update/delete). Aditivo e idempotente.
-- Orden de deploy: este SQL primero, después el HTML/JS. Reversible: drop table public.rrhh_control_justificacion;
begin;
create table if not exists public.rrhh_control_justificacion (
  periodo   text not null check (periodo ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  control   text not null check (length(btrim(control)) between 1 and 200),
  nota      text not null check (length(btrim(nota)) between 1 and 600),
  por       uuid default auth.uid(),
  en        timestamptz not null default now(),
  primary key (periodo, control)
);
alter table public.rrhh_control_justificacion enable row level security;
revoke all on public.rrhh_control_justificacion from anon;
grant select, insert, update, delete on public.rrhh_control_justificacion to authenticated;
drop policy if exists rrhh_ctl_just_sel on public.rrhh_control_justificacion;
drop policy if exists rrhh_ctl_just_ins on public.rrhh_control_justificacion;
drop policy if exists rrhh_ctl_just_upd on public.rrhh_control_justificacion;
drop policy if exists rrhh_ctl_just_del on public.rrhh_control_justificacion;
create policy rrhh_ctl_just_sel on public.rrhh_control_justificacion for select to authenticated using (public.rrhh_puede_ver('liquidacion'));
create policy rrhh_ctl_just_ins on public.rrhh_control_justificacion for insert to authenticated with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_ctl_just_upd on public.rrhh_control_justificacion for update to authenticated using (public.rrhh_puede_editar('liquidacion')) with check (public.rrhh_puede_editar('liquidacion'));
create policy rrhh_ctl_just_del on public.rrhh_control_justificacion for delete to authenticated using (public.rrhh_puede_editar('liquidacion'));
commit;
-- Verificación (solo lectura): esperado tabla_1 | politicas_4
select (select count(*) from information_schema.tables where table_schema='public' and table_name='rrhh_control_justificacion') as tabla_1_esperada,
       (select count(*) from pg_policies where tablename='rrhh_control_justificacion') as politicas_4_esperadas;
