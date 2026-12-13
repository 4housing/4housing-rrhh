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

## Escalas salariales (solapa nueva) y reglas dichas por administración (2026-11-30)
- La solapa **Escalas salariales** (grupo «Preparar el mes») concentra el valor de cada categoría **mes a mes**: administrativos (sueldo de recibo, copar, IPC) y UOM (valor hora, adicional, presentismo), el catálogo de Tango con su control y la categoría de cada persona. Bonos de proyecto queda con precálculos y evaluación.
- **Actualizar un mes:** se elige grupo y mes nuevo, se carga el % y se elige si se calcula sobre el mes anterior o sobre un mes base («depende de lo que determine el sindicato»); la app propone los valores (administrativos redondeados a 1.000 por defecto, UOM a 0,01), se pueden corregir y se guardan. El adicional y el presentismo se heredan del mes anterior.
- **IPC trimestral de administrativos:** la regla exacta (qué meses, acumulado simple o compuesto) está en revisión con RRHH; el último aumento aplicado no coincide con ninguna de las dos. Por eso el % se carga a mano y se revisa antes de guardar.
- **Presentismo (UOM):** se liquida solo si la persona no tiene **ninguna falta, sin importar el motivo**. No entra en el costo del bono. Pendiente: si se paga por quincena o por mes, y si se prorratea al ingresar o salir en el mes.
- **Proyectos:** los instructivos de fabricación (auxiliar 03 de Tango, sincronizados en Compras) se leen con `rrhh_proyectos()`; se ofrecen los que empiezan con IF o PL en el precálculo de bonos y en Asientos (bono montaje; sábados, extras y feriados).

## Reglas confirmadas (2026-11-30, segunda tanda)
- **Presentismo (UOM):** se liquida **por quincena**, **no se prorratea** al ingresar y se cobra solo si se trabajó **toda** la quincena sin ninguna falta (cualquiera sea el motivo). Pendiente de construir: calcularlo desde Fichadas.
- **IPC trimestral de administrativos:** la app **propone** el % con el IPC de Compras (acumulado de los 3 meses anteriores al mes que se actualiza: índice del mes anterior ÷ índice de 4 meses antes − 1) y RRHH puede **forzar** otro %. La regla exacta se está revisando con RRHH; la propuesta es un supuesto.
- **Carga inicial:** se arma un archivo `.sql` aparte (fuera del repo, por contener sueldos) con el catálogo de Tango, las escalas de administrativos y UOM, el adicional, el presentismo vigente y la categoría de cada legajo.

## Coparticipación de operarios (entendida con el Excel de base de cálculo de octubre)
- Cada persona cobra **coeficiente de su categoría de coparticipación × base del mes (en pesos)**. El redondeo a miles no es de la copar: Tango lo aplica sobre el **total no remunerativo de cada persona** (concepto «Redondeo»). Las categorías de copar son: Supervisor #1 (Supervisores de Proyecto de Tango), Supervisor #2 (Supervisores de Área), Intermedio #1 (Oficiales), Intermedio #2 (Operarios) y Trainee (Maestranza). Coincide con la tabla COPOPE de Tango.
- **Base del mes** (hoja COPAR): filas por proyecto y concepto (contrato original, acuerdo legal, revisión de contrato, adicionales) con importes en **dólares** repartidos por mes (cuotas), sumados por mes y multiplicados por el tipo de cambio del mes. Los meses marcados «impago» se acumulan para el mes en que se pagan.
- **Verificado con octubre 2026:** lo liquidado a cada persona de cada categoría coincide exacto con coeficiente × base de octubre, y el total de la copar de operarios también.
- **Neuquén** no usa este cálculo: son importes fijos por legajo (tabla COPARNQN de Tango).
- **Pendiente de entender/definir:** de dónde sale cada importe en dólares (qué ventas, con qué criterio de pago/impago), qué tipo de cambio se usa cada mes, y qué es «Coto» (un importe fijo por categoría que aparece hasta mayo).

## Copar de operarios en la app (sql/rrhh_18_copar_operarios.sql, solapa «Copar operarios»)
- **Base:** es la **proyección de facturación de cada proyecto** (en dólares, por mes); a futuro saldrá de ventas. Se carga desde el Excel de base de cálculo (hoja COPAR) y se puede reemplazar.
- **Tipo de cambio:** el de cierre. La app **propone el dólar blue promedio del día** (promedio entre comprador y vendedor, como lo muestra Compras → Dólar Blue) de la fecha de liquidación, o del último día anterior con dato, y RRHH puede ajustarlo. Octubre 2026 se cargó con un valor que administración considera incorrecto y se deja así.
- **Estados del mes:** «se liquida» o «impago»; un mes impago no liquida y los dólares se pasan a mano al mes en que se paguen (ajuste en USD).
- **Coeficientes** por categoría de Tango, editables. En Tango (tabla COPOPE) se guardan multiplicados por 10.000.
- **Control:** compara lo calculado contra «Coparticipación Ope.» liquidado e importado de Tango. Verificado con octubre 2026 en local: la base y el importe de cada persona coinciden con lo liquidado.
- **«Coto»** era parte de lo que se pagaba como sueldo en efectivo y ya no se paga.
- **Cierre de mes:** una vez cerrado, el mes **no se puede modificar** (ni el tipo de cambio ni el ajuste ni la proyección de ese mes); lo futuro sí. Lo hace cumplir la base (sql/rrhh_19_copar_cierre_y_tc_promedio.sql) y no se reabre desde la app.
- **Proyección «tal cual»:** la pestaña muestra los renglones y los meses como el Excel (proyecto, concepto, fecha de inicio, total y una columna por mes), con los importes de los meses abiertos editables, y debajo los totales por mes con el tipo de cambio y la base de cálculo. Importar un archivo solo reemplaza los meses abiertos.
- **Meses impagos:** julio a septiembre 2026 no se pagaron y se acumularon en octubre.

## Presentismo: reglas confirmadas por RRHH (2026-11-30)
- Se descuenta por **cualquier tipo de ausencia** o llegada tarde, sea cual sea el motivo.
- **No se descuenta por vacaciones**: ahí se mantiene.
- Una llegada tarde **justificada y avalada** por supervisor, RRHH o gerencia se reconoce (se paga la hora) pero **el presentismo igual se pierde**.
- Coincide con las opciones por defecto de `js/rrhh-presentismo.js` (vacaciones no cuentan como falta; las llegadas tarde y salidas antes de hora sí). Se liquida por quincena, sin prorrateo, y el importe de la categoría es por quincena (verificado con la 1ª quincena de noviembre 2026: lo cobraron quienes tenían la quincena completa).
- Pendiente: la pantalla de presentismo.

## Copar de operarios: proyección con pie, control y formato USD (2026-11-30)
- Bajo la matriz, tres filas alineadas con cada mes, como el Excel: **sumatoria mensual en USD**, **T.C.** (editable en los meses abiertos) y **total en $ (base de cálculo de copar)**, más una fila de estado.
- **Control por renglón:** el TOTAL del contrato (columna TOTAL del Excel, editable) contra la suma de sus meses: «✓ coincide», «Faltan USD x» o «Se pasa USD x». Sirve, por ejemplo, para detectar un monto acumulado en un mes que todavía figura en los meses anteriores.
- **Carga de un mes:** monto («230.000,00», «USD 230.000,00») o **porcentaje del TOTAL** del renglón («25%»).
- **Formato:** USD siempre con 2 decimales (`USD 275.238,33`, negativos `-USD 32.000,00`); pesos con 2 decimales.
- Necesita `sql/rrhh_20_copar_total_contrato.sql`.
- La tabla estándar (`js/rrhh-tabla.js`) acepta ahora un pie de varias filas.

## Novedades registradas en Tango: formatos y cómo entran (2026-11-30)
- **Dónde se suben:** Importar de Tango → «Novedades registradas · 4H» (recibo de sueldo, 4Commerce) y «· 4H OC» (efectivo, órdenes de compra). Se elige primero el **período**; el archivo se lee solo para ese mes.
- **Formatos que acepta:** el informe «Novedades registradas» (Fecha, Legajo, Cód. novedad, Novedad, Cantidad, Expresión, Valor, Origen) y la **planilla de edición masiva** de Tango (Fecha, Número de legajo, Código de novedad, Cantidad, Valor, Observaciones, Eliminar), que puede traer años de historia: se descartan las filas «Eliminar = Sí» y las de otros meses.
- **Para qué sirven en Fichadas:** un día sin fichadas con una novedad de enfermedad, ART, horas justificadas, licencia o vacaciones queda justificado; HSINJ figura como ausencia injustificada ya cargada.
- **Verificado en local con la 1ª quincena de noviembre 2026:** las horas registradas (HSTRA) coinciden con las «Horas jornalizados» liquidadas en 17 de 20 operarios; en los 3 restantes (Neuquén) la diferencia es de 8 h y corresponde a un feriado que no aplica allá. Los códigos de justificadas, enfermedad y ART coinciden con los conceptos liquidados.
