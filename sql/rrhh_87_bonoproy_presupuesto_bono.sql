-- =====================================================================
-- RRHH · Bonos de proyecto: presupuesto de bono y porcentaje de ajuste.
--   · rrhh_bonoproy.presupuesto_bono_usd: lo que el PM tiene en el costeo del proyecto para BONOS (sin pasajes ni viáticos), en dólares.
--   · rrhh_bonoproy.ajuste_pct: porcentaje del bono calculado que se paga (0 a 100; 100 = completo). Sirve para entrar en el presupuesto
--     cuando el bono calculado lo supera. La pantalla propone el máximo que entra y RRHH decide.
--   · rrhh_bonoproy.sueldo_adm: si el costo del montaje contempla el sueldo (recibo + coparticipación), el descanso y las cargas de los
--     ADMINISTRATIVOS (true, como hasta ahora) o solo su bono (false: trabajan igual acá o allá). Los operarios se cuentan siempre.
-- No lleva datos. Idempotente (si ya lo corriste antes de este agregado, se puede volver a correr). Correr ENTERO en el SQL Editor de Supabase, ANTES de publicar el HTML.
-- Reversible: alter table public.rrhh_bonoproy drop column presupuesto_bono_usd, drop column ajuste_pct, drop column sueldo_adm;
-- =====================================================================
alter table public.rrhh_bonoproy add column if not exists presupuesto_bono_usd numeric(14,2) check (presupuesto_bono_usd is null or presupuesto_bono_usd >= 0);
alter table public.rrhh_bonoproy add column if not exists ajuste_pct numeric(5,2) not null default 100 check (ajuste_pct >= 0 and ajuste_pct <= 100);
alter table public.rrhh_bonoproy add column if not exists sueldo_adm boolean not null default true;

-- Comprobación (debería devolver 3):
select count(*) as columnas from information_schema.columns where table_schema = 'public' and table_name = 'rrhh_bonoproy' and column_name in ('presupuesto_bono_usd', 'ajuste_pct', 'sueldo_adm');
