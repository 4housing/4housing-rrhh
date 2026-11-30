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
