# Ordenamiento de solapas (2026-11-30)

Objetivo nuevo: la app decide qué se liquida (fichadas, novedades, vacaciones, bonos) y lo liquidado/registrado en Tango sirve para **controlar**. Cada archivo se carga en **un solo lugar**.

Menú: **Preparar el mes** (Legajos, Fichadas, Vacaciones, Novedades, Bonos de proyecto) · **Controlar** (Importar de Tango, Controles) · **Costos** (Costo por empleado, Costo por mes, Bonos (histórico), Asientos).

Aplicado: Importar de Tango es el único lugar de los informes de Tango; Novedades solo muestra lo registrado en Tango (solo lectura); Fichadas ya no pide el Excel de novedades (lee de la base); Bonos queda como histórico (el botón de importar el libro sigue disponible); Controles suma «Novedades: app vs Tango» (lo exportado por la app contra lo registrado en Tango; «solo en Tango» no es un error).

Pendiente: Asientos (hoy pide 5 archivos; cambia de propósito cuando el libro diario viva en la app de EERR); control de horas extra aprobadas contra lo liquidado (falta definir qué conceptos corresponden); fusionar Costo por empleado y Costo por mes (a decidir).

## Qué se liquida y de dónde sale cada cosa (dicho por administración, 2026-11-30)
- **Administrativos · recibo:** sueldo mensual (puede haber licencias); se actualiza trimestralmente por IPC (compuesto, redondeo al más cercano).
- **Administrativos · efectivo:** coparticipación administrativa (sueldo mensual también actualizado por IPC trimestral) y, si corresponde, sábados, domingos y feriados, que se cargan como «Bono Producción» y se imputan al proyecto en el que se trabajó.
- **Operarios · recibo:** valor hora UOM (por paritaria) × horas trabajadas; incluye horas extra de días laborables y las licencias que correspondan.
- **Operarios · efectivo:** coparticipación como **porcentaje de las ventas** (hoy se carga a mano desde la planilla base de copar; a futuro debe alimentarse de las ventas) y, además, feriados, sábados, domingos, bonos de montaje y de posventa (feriados/sábados/domingos pueden ir como Bono Producción, siempre por un proyecto).

## Escalas por categoría (sql/rrhh_13_escalas_categoria.sql)
Tabla `rrhh_escala_categoria` (grupo, categoría, mes): administrativos con sueldo de recibo, copar e IPC; UOM con valor por hora. Se carga desde Bonos de proyecto → Categorías leyendo los Excel de sueldos (los valores no van al repo). Cada persona tiene una categoría de escala (`rrhh_empleados.categoria_escala`); una escala individual tiene prioridad. Los meses futuros se ignoran y las filas sospechosas no se cargan salvo que se marque.
Pendiente: el adicional por hora de operarios (hoy 0 en la escala por categoría), la categoría fina de los operarios (Tango tiene categorías más gruesas que la escala UOM), copar de operarios como % de ventas.

## Categoría única: la de Tango (sql/rrhh_14_categorias_tango.sql)
La escala por categoría usa el **código de Tango** (administrativos: TRAINEE, PPT, INT I… COO V; UOM: OP, OPC, MOF, OPE, OEM, OFI, OFM, OMS, SPROC1…, SPROY1…, LIM). La pantalla Bonos de proyecto → Categorías: (1) carga el catálogo de Tango desde el Excel «Traducción de categorías» (hojas 4Commerce y 4Commerce Órdenes de compra), (2) traduce los Excel de sueldos a esos códigos y (3) muestra «Valor en Tango contra la escala vigente» (4H: bruto = sueldo de recibo ÷ 0,83; 4H OC: copar o valor hora).
Verificado con los Excel de octubre/noviembre 2026 (en local, sin guardar): los administrativos coinciden en ambas empresas; en 4H OC las 14 categorías UOM tienen el valor de septiembre (Tango atrasado, ≈4 %), y la categoría OPC de 4H OC tiene el valor de OP de septiembre.

## Adicional por hora de operarios (sql/rrhh_15_adicional_operarios.sql)
En el libro de bonos el sueldo diario bruto de un operario es **valor hora × 9 + adicional × 8**, y el adicional sale de la tabla **AACFA** por categoría de Tango (en el libro hay un solo mes cargado, 2025-07, con 15 categorías). Se carga en Bonos de proyecto → Categorías (paso 4) leyendo la hoja AACFA o a mano, y vale desde el mes cargado hasta que haya uno más nuevo. Sin adicional cargado, el precálculo lo toma como 0 y avisa.
En Tango es la tabla auxiliar **ACFA-PRES, «A cuenta F.Aum y Presentismo»**: la columna ACTA es este adicional por hora (a cuenta de futuros aumentos, según la descripción de la tabla) y la columna PRES es un importe mensual de presentismo por categoría. Los valores de ACTA que muestra Tango coinciden con los del libro de julio 2025. Los importes no se documentan acá (el repo es público): están en Tango y en la base. Pendiente: quién actualiza ACTA y si el presentismo (PRES) debe sumarse al costo del personal propio (hoy el libro no lo usa en el bono).

## Dato para la coparticipación de operarios
Las «Tablas auxiliares» de Tango tienen COPOPE (coparticipación operarios): un **porcentaje por categoría gruesa de Tango** (SUPERV1, SUPERV2, INTERMED1…), que se aplica sobre las ventas; COPARNQN (importes fijos por legajo en Neuquén) y ADICIONAL (importe fijo por legajo). Es la base para construir la copar de operarios; no está construido.
