# Relevamiento: circuito formal y pagos en efectivo (notas de la reunión del 2026-11-28)

Documento vivo, sin datos de personas ni de sueldos. **Confirmado** = lo dijo administración como definitivo; **A chequear** = lo dijo como probable y lo tiene que confirmar RRHH.
Sirve de base para el cuestionario que se va a resolver con RRHH.

## 1. Circuito formal (Tango Fichadas → Delta → recibo)
- La gente ficha. RRHH sube en la app los `.txt` a mano (por ahora, hasta automatizar). **Confirmado.**
- La app arma los horarios y RRHH ajusta: quién no fichó, quién fichó dos veces, llegadas tarde o salidas antes, y autoriza las diferencias; define cuántas horas se liquidan y si corresponden las horas extra. **Confirmado.**
- La app genera el `.txt` depurado que RRHH importa en Delta (control de personal / diario de partes). **Confirmado.**
- **A chequear:** cómo ajusta RRHH en Delta para que liquide como se quiere. Hipótesis de administración: si las extras están autorizadas se dejan como están; si no, se fuerza la hora de salida a la que correspondía. Se puede ver en el control de personal tomando un caso con fichada fuera de hora o con extras y mirando cómo salió el parte (si difiere de las fichadas, RRHH lo modificó a mano).
- Después se liquidan los sueldos, se generan las novedades como hasta ahora, y administración pasa a la app los informes de lo liquidado para **validar que coincida** con lo que tiene la app. **Confirmado.**

## 2. Qué se paga por recibo y qué en efectivo
**A chequear** (administración está «casi segura»):
- **Por recibo (Delta):** el feriado normal; las horas extra de días de semana.
- **En efectivo:**
  - los **sábados**;
  - los **feriados** trabajados (se liquida el feriado por recibo y **además** se paga el día en efectivo);
  - las horas extra de sábado y de feriado;
  - **bono de montaje**, **bono de posventa**, **bono de producción**;
  - **coparticipación** (o comisiones: falta confirmar el nombre);
  - los **administrativos**: un adicional **mensual** en efectivo, de **valor fijo**, que se actualiza **cada 3 meses por el IPC acumulado de esos 3 meses** (**confirmado**). Falta ver: qué es exactamente, de dónde sale el IPC y quién lo carga.
- Consecuencia **confirmada**: el `.txt` depurado para Delta **no lleva las fichadas de sábados ni de feriados** (esas se pagan en efectivo y Delta no se entera).

## 3. Lo que se va a hacer directamente en la app (efectivo)
1. Calcular cada concepto en efectivo: sábados, feriados, extras de sábado y feriado, bonos y coparticipación, adicional de administrativos. Administración va a pasar **los conceptos cargados con sus fórmulas** y yo propongo cómo implementarlos.
2. **Proyecto:** lo indica RRHH al aprobar las horas (**confirmado**). Para los bonos, administración informa de qué proyecto se trata; se deja un **registro de los bonos** estimados y calculados.
3. **Bonos de montaje y posventa:**
   - se sube un **Excel modelo de la planilla de producción** (quién va y de qué fecha a qué fecha) y el **instructivo** de cálculo;
   - la app hace un **precálculo contra el presupuesto**: si entra, se manda a la gente; si no, se ajusta;
   - al volver del montaje, un **informe de evaluación por persona** para decidir si hay ajustes;
   - se emite el pago, con **asiento contable** a **costo de mercadería vendida** y al **proyecto** en particular.
   - Cuando se carga la planilla de producción se indica el proyecto; no hay inconveniente. El registro de bonos y la planilla deberían coincidir y la app puede revisarlo (**confirmado** como control, no como una sola cosa).
4. **Histórico:** administración sube lo de Tango para generar el historial; también valores hora (convenio UOM), sueldos históricos y cómo se actualizan, para que la app haga la actualización y genere el Excel para cargar en Tango (a ver después).

### Actualización por IPC de los administrativos (detalle, **confirmado** por administración)
- El IPC mensual se carga en la app de **Compras**, solapa **Índices**.
- Antes la actualización era mensual (con mucha inflación); ahora es **trimestral**. Administración fija **a partir de qué mes** rige el esquema trimestral, y desde ahí la app suma los últimos 3 meses y repite cada 3.
- **A chequear:** si «acumulado» es la **suma simple** de los 3 meses o el **compuesto** ((1+a)(1+b)(1+c)−1; con 3 % tres meses seguidos: 9,27 % compuesto contra 9 % suma simple). Cómo redondean. Si se aplica sobre el último valor actualizado.
- **A verificar (técnico):** la app de RRHH no puede leer hoy la tabla de Compras (cada sector ve lo suyo). La forma segura es una función de solo lectura que devuelva solo los índices, como se hizo con la planificación. No se sabe todavía cómo guarda Compras esa solapa.

## 4. Lo que ya existe y no hay que rehacer
Libro de bonos (histórico por bono, proyecto y persona), módulo de Asientos, motor de costo por tipo de hora, importador de informes de Delta, control del F.931, Fichadas y aprobación de extras, Novedades para Delta (lo formal) y Vacaciones (3a).

## 5. Pendiente
Cuestionario ordenado para resolver con RRHH (se arma cuando administración termine de contar todo el sistema). Las preguntas abiertas hasta ahora están en `docs/diccionario-fichadas-novedades.md` (1 a 35) y se integran ahí.

## 6. Lo que mostró el archivo «Circuito de sueldos» (2026-11-28)
- **Empleados:** fuera de convenio (mensualizados, se ajustan mensualmente por IPC) y convenio UOM (jornalizados, cobran por quincena según fichadas; se ajustan por convenio UOM).
- **Circuito en Tango** (según el archivo): carga de novedades de vacaciones en Sueldos → los empleados fichan → exportar fichadas → en **Control de personal**: se carga la **Previsión de ausencias** (ej. licencia por enfermedad) y la **Previsión de anormalidades** (ej. llegada tarde por trámite personal), se hace la **lectura de fichadas**, se **generan los partes**, se analizan y revisan los partes y se generan de nuevo → **generación de novedades a Sueldos** (origen: partes diarios).
- **Consecuencia para «Resolver anomalías»:** la justificación de una llegada tarde se carga en Delta como **Previsión de anormalidades** *antes* de leer las fichadas, no como novedad HSJUS (la hipótesis anterior). Falta ver el formato de esa carga para que la app lo deje listo.
- **Vacaciones:** se cargan en el legajo para evitar luego cargar la anormalidad. Hay una nota «App del celu» (la idea del acceso desde el teléfono).
- **Otros archivos del circuito** (nombres que figuran): 02 Sueldos Adm 2025-2026 (IPC mes a mes), 03 Sueldos UOM 2025, 04 Copart Administrativos V02 (comisiones alquileres y ventas, hogar, descuentos varios).

## 7. Feriados 9 y 11 de noviembre: pagos en efectivo (informe «Liquidación de conceptos individuales»)
- Hay un pago por persona (tipo «no remunerativo») para 14 legajos. **No varía con la hora de salida**: personas con salidas muy distintas cobraron el mismo monto, y varios legajos comparten exactamente el mismo importe. Parece un monto fijo por persona (o por categoría) por los dos días, no por horas. A confirmar con RRHH (preguntas 1 y 35).
- Las horas extra de lunes a viernes sí salen por recibo (concepto 3000 «Hs extras 50 %»).

## 8. Fecha de ingreso (vacaciones)
El informe «Resumen de conceptos liquidados» de Delta ya trae **fecha de ingreso, fecha de egreso, motivo de egreso y antigüedad actual (años)** por legajo. La app hoy no las guarda (y no debe guardar el C.U.I.L., que viene en el mismo archivo). Sirve como fuente para vacaciones.


## 9. Cómo se calculan los bonos de montaje y posventa (planillas «Bonos Montaje» y «Bonos Posventa», 2026-11-28)
Estructura del libro (sin importes ni datos de personas; lo que sigue es lo que se **leyó** de las fórmulas, a confirmar con administración):
- **Planificación → Plantilla:** Planificación informa quién va, con fecha de llegada, inicio y fin en obra y salida. La Plantilla arma un calendario por persona y cuenta **días de semana, sábados, domingos, feriados y horas extra** en el período.
- **Valores** (se actualiza mes a mes por Gerencia, según presupuesto): por **categoría** define el valor del bono. *Semana* = un porcentaje del sueldo de la categoría: **20 % para administrativos y 25 % para operarios** (**confirmado** por administración; no depende del tipo de bono); *Sábado* = valor hora × 8 × 1,5; *Domingo* = valor hora × 8 × 2.
- **Nómina / Fichas de legajos / Sueldos** (los actualiza RRHH mes a mes: altas y cambios de categoría): vinculan a cada persona con su categoría y por lo tanto con los valores anteriores.
- **Bonos** (el cálculo): por persona, **bono = (días de semana ÷ 5) × valor semana + sábados × valor sábado + domingos × valor domingo (solo si se confirma que trabajan sábado o domingo) + feriados × valor día + horas extra × valor hora × 1,5**. Además calcula el bono diario proporcional, el sueldo diario, el sueldo de los días laborables y un cociente bono/sueldo, y días de descanso.
- **Resumen al pie:** sueldos administrativos y operarios, días de descanso, **cargas sociales** (administrativos y operarios), **bonos en efectivo** y **gastos de montaje**, para llegar al **costo total del proyecto** y compararlo con el presupuesto.
- **Pagos:** por persona, el bono del proyecto menos los pagos 1 a 4 = saldo.
- **Privacidad:** la hoja de planificación y las fichas traen D.N.I., fecha de nacimiento, vencimiento del D.N.I., nacionalidad y la nómina el C.U.I.L. **La app no debe guardar nada de eso**: solo legajo, categoría, fechas y días.
- **Respuestas de administración (2026-11-28):**
  - **Presupuesto:** no está en el libro y **varía por proyecto** (depende del tipo de proyecto y de lo que se pueda poner). La planificación propone, se calcula el costo y se revisa si entra. **Decisión:** al cargar el cálculo de bonos se ingresa el valor del presupuesto de ese proyecto.
  - **Ida y vuelta:** son los días de viaje (por ejemplo a Montevideo, Uruguay): la gente sale un día, empieza a trabajar al siguiente, y lo mismo a la vuelta. **Se pagan.**
  - **Sobre qué se calcula:** operarios sobre el sueldo neto; administrativos sobre el neto más la coparticipación. **A revisar:** no está definido si se mantiene así.
  - **Sábado y domingo:** depende del **proyecto** (por ejemplo, en un pozo petrolero no se puede trabajar sábado, domingo ni fuera de horario, y entonces tampoco hay horas extra). De eso depende el valor que se paga, porque pagar un sábado como trabajado cuando no se trabajó tiene otro valor. La app tiene que preguntar, por proyecto, qué días y horarios se pueden trabajar.
  - **Evaluación al volver del montaje:** se define con RRHH (cómo se evalúa a cada persona y cómo cambia el porcentaje del bono). Se puede dejar algo armado y modificable.
- **Pendiente de verificar:** qué incluye «gastos de montaje» (aparece en la hoja Bonos, al pie, fila 118 del libro de Montaje): administración lo va a mirar.

## 10. Qué se compara con el presupuesto y la evaluación del bono (2026-11-28)
**Para qué sirve el cálculo** (explicado por administración): comparar lo que **cuesta hacer el montaje con mano de obra propia** contra el presupuesto, y contra hacerlo **tercerizado**. Por eso al bono en efectivo hay que sumarle lo que cuesta por recibo de sueldo.
- **Componentes del costo con mano de obra propia** (verificado con la suma del resumen del libro de Montaje, que da exactamente el total): bonos en efectivo + sueldos de administrativos + sueldos de operarios (de los días laborables del montaje) + **días de descanso** (por cada semana de montaje hay un día de descanso pagado y no trabajado: el libro lo calcula como días de semana ÷ 5, redondeado hacia abajo, por el sueldo diario) + **cargas sociales** de administrativos y de operarios.
- **«Gastos de montaje»** no es un gasto aparte: es el **total anterior pasado a dólares** con un tipo de cambio cargado a mano (en el libro, 1.400). Resuelta la duda anterior.
- **Cargas sociales** (observado, a confirmar): en ese libro equivalen al 25 % de (sueldos + descanso) en administrativos y al 50 % en operarios.
- **Salidas que necesita la app:** total en pesos y en dólares, desglosado por esos conceptos, comparado con el presupuesto del proyecto (valor que se carga a mano al calcular) y con una cotización tercerizada (a cargar).
- **Evaluación del bono de montaje (documento «Criterios de composición del bono de montaje», versión 3):** cuatro criterios con su peso: **cumplimiento de planificación 40 %**, **calidad 40 %**, **cuidado de herramientas y recursos 10 %**, **compromiso profesional, trabajo colaborativo y cuidado del entorno 10 %**. Elementos validantes: cronograma cumplido e informe diario del responsable (planificación); supervisión técnica y número de observaciones del cliente al final de obra (calidad); check list de entrega y recepción de herramientas, EPP y vehículos (herramientas); evaluación del responsable de proyecto y supervisor, observaciones del cierre de obra y del cliente o RRHH (compromiso). Rúbrica interna solo para el «caso Aulas»: planificación, 1 día de descuento por casa hasta 4 desvíos que impacten el tiempo final (atrasos no justificados); calidad, hasta 8 desvíos insalvables en el margen de tiempo de montaje. **Falta definir** cómo se convierte cada criterio en un porcentaje (la escala) y cómo afecta al bono; administración lo va a ver con RRHH y la app deja el esquema armado y modificable.

## 11. Tipo de cambio, presupuesto y cargas sociales del cálculo de montaje (respuestas de administración, 2026-11-28)
- **Tipo de cambio:** se toma de la app de **Compras → Índices**: el **dólar blue promedio** que se usa hoy. (Mismo tema técnico que el IPC: la app de RRHH no puede leer hoy esa tabla; hace falta una función de solo lectura que devuelva solo los índices, o cargarlo a mano mientras tanto.)
- **Presupuesto:** en **dólares**; por eso el costo se dolariza para compararlo.
- **Cargas sociales** (explicación de por qué 25 % y 50 %): los administrativos cobran la mitad por recibo y la mitad en efectivo, y las cargas son el 50 % del recibo, es decir el **25 % del total** (de ahí el 25 %). Los operarios cobran casi todo por recibo, así que se les estima el **50 %**. Son parámetros: se cargan editables.
- **Administrativo u operario:** sale de los legajos. **Operarios** = operarios y operarios de limpieza. **Administrativos** = administración, ventas, compras y técnica. **A verificar:** en el informe de conceptos de la 1ª quincena (solo UOM) el campo «Departamento» trae «GERENCIA OPERACIONES» y «GERENCIA ADMIN Y FINANZAS», y el convenio es «UOMRA» o «FUERA DE CONVENIO»; no se ve esa clasificación en esos campos. Hace falta el padrón completo (ambas empresas) para ver los valores reales y armar la correspondencia **departamento → operario / administrativo**. Propuesta para no crear tablas: guardar esa correspondencia como entradas de tipo «regla» en la tabla `rrhh_diccionario` (hoy sin uso), editable desde la app.

## 12. Planilla actual de vacaciones («Vacaciones 2025-2026», 2026-11-28)
Lo que se **leyó** de la planilla que usa hoy RRHH (sin nombres ni datos de personas). Es la base para el historial y el saldo del módulo de vacaciones.
- **Estructura:** una fila por legajo con los **días que corresponden por año** (columnas 2023, 2024, 2025), el total, hasta **dos solicitudes** (inicio, fin, cantidad de días pedidos) con el saldo después de cada una, una columna «adicional de 7 días por arreglo o antigüedad sin registrar» y observaciones. Hay una nota «actualizar SICOSS». 37 personas.
- **Días por año (valores observados):** 7, 14, 21 y 28 (múltiplos de 7); también valores sueltos en ingresos parciales (4, 11).
- **Reglas que figuran en las observaciones de RRHH:**
  - Ingreso en el año: **proporcional, 1 día de licencia por cada 20 días trabajados**.
  - **Adicional de días por arreglo o antigüedad** (por ejemplo 7 días); puede tomarse fraccionado con autorización.
  - **Excepciones de fraccionamiento** autorizadas (por ejemplo tomar 4 de 7 días y el resto después).
  - **Vacaciones liquidadas y trabajadas** (se pagan sin tomarlas), de años anteriores o del año.
  - **Descuento de días de vacaciones por faltas injustificadas** (excepción).
  - El saldo **se acumula entre años** (se toman primero los más viejos).
- **Cómo se cuentan los días:** casi siempre **corridos** entre inicio y fin, ambos incluidos (por ejemplo, del 26/1 al 1/2 son 7 días). Hay unos pocos períodos donde los días pedidos no coinciden con las fechas (a revisar).
- **Consecuencias para el módulo:** además de «tomadas» hacen falta movimientos de **«liquidadas»** y de **«descuento por faltas»**; el saldo por año ya cabe en `rrhh_vac_saldos` (más una columna de adicional); el historial 2023-2026 se puede **cargar de esta planilla con un archivo SQL entregado fuera del repo** (tiene nombres y datos de personas). Falta saber la **empresa** de cada legajo.

## 13. Vacaciones: respuestas y reglas a verificar (2026-11-28)
- **Empresa:** todos los legajos de la planilla de vacaciones son de **4H**.
- **Fraccionamiento:** el mínimo debería ser un **bloque de 7 días corridos** (hay excepciones autorizadas, que figuran en las observaciones de RRHH).
- **«Adicional sin liquidar»** (hoja «Resumen sin info»): administración averigua qué es.
- **Lo demás** (liquidadas, descuentos por faltas, SICOSS, solicitudes 2026): se piensa y se define más adelante.
- **Días por antigüedad (a verificar con el contador y el convenio):** según el conocimiento general de la Ley de Contrato de Trabajo (art. 150), 14 días corridos hasta 5 años de antigüedad, 21 entre más de 5 y 10, 28 entre más de 10 y 20, y 35 con más de 20; la antigüedad se cuenta al 31 de diciembre del año; quien no trabajó la mitad de los días hábiles del año tiene 1 día por cada 20 trabajados (lo que RRHH ya aplica en los ingresos del año). **No se cargó como regla**: la escala la define y valida RRHH o el contador, y debe quedar como tabla editable (por si el convenio la mejora).
- **Contraste con la planilla** (15 legajos que están en la planilla y en el informe de conceptos): hasta 5 años figuran 14 días; con unos 6,8 años, 21 y 28; con 11 años, 28. Es consistente con esa escala, **pero** algunas filas (5,4 y 6,7 años con 0 o 7 días) parecen mostrar el **saldo que queda** y no lo que corresponde. Además, un legajo con **ingreso en 2026 figura con 14 días de 2025**: es el tipo de caso de **reingreso con antigüedad reconocida** que RRHH ajusta a mano (Tango no lo toma).
- **Datos que necesita la app por legajo:** departamento, fecha de ingreso (del informe de conceptos, que ya la trae) y, **cargada por RRHH, la fecha de antigüedad reconocida** para los reingresos (casi todos en operarios; falta la lista exacta). Se resuelve con dos columnas nuevas en `rrhh_empleados` (fecha de ingreso y antigüedad reconocida), sin tablas nuevas.

## 14. Padrones de legajos (formal y efectivo) — lo que se leyó (2026-11-28)
Los dos archivos de legajos traen **datos muy sensibles** (D.N.I., C.U.I.L., domicilio, correo, teléfonos y cuentas bancarias). Solo se leyeron columnas de configuración y fechas; **nada de eso se guarda ni va al repo**. Recomendación: para estos usos, exportar solo las columnas necesarias.
- **Padrón formal (recibo de sueldo):** 88 legajos, 47 habilitados para sueldos y 41 con fecha de egreso (ex empleados). **Ningún legajo de 1000 en adelante.** Departamentos por código (01 a 05; el 05 es el más grande y coincide con operarios de UOM). **Hace falta la lista de qué significa cada código** para separar operarios de administrativos.
- **Padrón de efectivo (órdenes de compra):** 90 legajos, **4 con número 1000 o más** (1000 a 1003, personas hoy no dadas de alta). Usa códigos de departamento «ADM» y «OPE» además de los numéricos. Está incompleto, según administración.
- **Jefe:** el padrón formal tiene el **número de legajo del jefe** cargado en 37 de los 88 legajos. Es una fuente posible para la tabla de equipos (aprobación de anomalías y de vacaciones) en vez de armarla a mano. A confirmar con RRHH.
- **Configuración de horas extra por legajo** (coincide con lo que usa la app): unidad de pago de horas normales y extras de **30 minutos** y fracción de **15** en 61 legajos, y **1 y 1** en 16 legajos. Descuentos «por tramos, descuenta una unidad de pago» (la llegada tarde o la salida temprana descuentan una unidad de 30 minutos por tramo: **pista** para la regla del día parcial). «No computa horas extras si no cumple horario normal»: No en todos. «Autorizado a trabajar horas extras»: Sí en todos los operarios de 4H salvo uno.
- **Vacaciones en Tango:** los campos «días adicionales» y «administra vigencia de adicionales para vacaciones» están sin uso (0 y No en todos); los adicionales por arreglo o antigüedad los maneja RRHH a mano, fuera de Tango.
- **Escala por antigüedad contra la planilla de vacaciones** (36 de las 37 personas están en el padrón formal; antigüedad al 31/12/2025 con la fecha de ingreso): la escala de 14 / 21 / 28 / 35 coincide con los días de 2025 en **27 de 36** casos. Los 9 que no coinciden: ingresos de 2025 con **7 días** (proporcional, un día cada 20 trabajados), una persona con 2,4 años y 7 días (sin explicar), personas con 5,4 años y **0 o 7** (parece saldo que queda, no lo que corresponde) y una con 6,8 años y **28** (21 más 7 adicionales por arreglo). Son los casos que RRHH ajusta a mano.
- **Comparación de horas extra de lunes a viernes (1.ª quincena de noviembre):** todos los legajos de 4H operarios están autorizados a horas extra. Ninguna regla simple de redondeo (más cercano, piso a 30 min, con corrimientos de 5, 10 o 15 min) coincide con lo que registró Delta en más de 45 de 54 días (83 %): el resto parece ajuste manual de RRHH en los partes. En los 3 legajos con unidad 1, Delta no registró extras en los 9 días en que la app calcula minutos sueltos.

## 15. Departamentos, saldos de Tango y altas (2026-11-28)
- **Departamentos de Tango** (confirmado por administración con la captura): **01** Gerencia Admin y Finanzas, **02** Gerencia Comercial, **03** Gerencia Técnica, **04** Gerencia Compras y Logística, **05** Gerencia Operaciones. **Administrativos = 01 a 04; operarios = 05.** A confirmar: en Operaciones hay **13 personas mensualizadas (fuera de convenio)** además de los 90 jornalizados de UOM; según el departamento serían operarios (cargas del 50 %), a confirmar con administración.
- **Saldos de vacaciones de Tango** (informe «Saldos de vacaciones», cierre 2025 y 2026): por legajo, días disponibles, planificados, sin planificar, de adelanto, adicionales, antigüedad actual y **antigüedad total**. Contra la planilla de RRHH (36 de 36 legajos en ambos): el «sin planificar» de Tango coincide con el saldo que queda en la planilla en **23 de 36**, y el «disponible» de Tango coincide con el total de la planilla en solo **9 de 36**. Tango muestra con frecuencia más días disponibles (a **verificar**: probablemente porque RRHH liquida y trabaja días de vacaciones o ajusta saldos fuera de Tango y no los registra allá). Este informe es el que la app puede usar como **control de integridad** contra su propio saldo.
- **Tramos (ejemplo de un legajo con 7 tramos):** Tango guarda cada tramo con fecha de ingreso, fecha de egreso, permanencia, si **afecta la antigüedad** y el motivo (por ejemplo «baja temporal por acuerdo»). La **antigüedad total** de Tango difiere de la actual en 17 legajos: o sea que **Tango sí suma los tramos anteriores cuando están cargados**.
- **Nómina de personal de RRHH** (planilla propia, 43 legajos con fechas): tiene «vinculación inicial» (alta original, en 19 casos distinta de la última) y «vinculación reciente» (última alta). La «vinculación reciente» coincide con la fecha de ingreso de Tango en **41 de 43**. De los 19 con alta original distinta, **11** también tienen antigüedad total distinta en Tango, **8** solo en la nómina de RRHH y **1** solo en Tango. Es decir, hay legajos cuyos tramos anteriores **no están cargados en Tango** y RRHH los tiene solo en su nómina.
- **Decisión de administración:** en la app, mostrar a RRHH **«alta original» y «última alta»** por legajo (tomadas de la nómina de RRHH), con departamento, para que las revise y las ajuste si hace falta; esa es la **base de cálculo de la antigüedad y de las vacaciones**, la misma que usa RRHH.
- **Privacidad:** la nómina de personal trae D.N.I., C.U.I.L., domicilio, contacto y fecha de nacimiento; el informe de saldos trae documento. **Nada de eso se guarda ni va al repo.**

## 16. Listados de novedades, criterio de bono de Tango y planillas de sueldos (2026-11-29)
- **Listados de novedades** (4H y 4H OC): traen código, descripción, clase (Vacaciones, Licencias, Anormalidades, Otras novedades) y unidad (HS, DIAS, $). Ya están en `js/rrhh-codigos-novedad.js`. En 4H, MATRIMONIO figura «NO USAR» (se usa MATRIM). Los mismos códigos pueden significar otra cosa en cada empresa (TRANSPORTE son inconvenientes de transporte en 4H y viáticos en 4H OC). **Duda:** VACJOR y VACM figuran en «DIAS» pero en el histórico llevan cantidad 8 y 7 por cada día de vacaciones (¿horas de la jornada?): hay que confirmar qué cantidad cargar.
- **Criterio de bono de Tango** («Tango B – Implementación criterios de bono montaje»): fórmulas por categoría para fuera de convenio y para UOM (resumidas en `docs/estado-rrhh.md`, punto 6). Confirma los parámetros 20 % y 25 %, sábado ×1,5 y domingo ×2, y la base «neto + copar» para administrativos. El convenio UOM (art. 69) respalda el pago del tiempo de viaje.
- **Sueldos de administrativos:** una hoja por categoría y período con IPC, sueldo de recibo, copar, total neto, diferencias entre categorías y control; hoja de SAC; hojas con la evolución mensual (base abril 2025, aumento por IPC, redondeo) de las cuatro personas que cobran solo en efectivo. **Sueldos UOM:** liquidación por quincena (conceptos, desde noviembre 2024), texto del convenio, gratificaciones no remunerativas de 2025 y planilla de ascensos de categoría. Se usarán en la solapa «Datos»; falta el análisis detallado.
