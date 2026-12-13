# RRHH · decisiones y pendientes

Estado según la conversación con Planificación y el handoff actualizado.
No incluye importes ni datos personales (el repo es público). El handoff
completo NO se versiona porque contiene valores de control de octubre.

## Decidido
- Prefijo de tablas: `rrhh_`; el módulo vive en RRHH (sector `rrhh`).
- Sábados: se imputan por lo realmente liquidado (opción A), no se cuentan en el divisor.
- Combo Hogar: fuera del costo del operario; solo recupero en la cuenta RRHH.
- El catálogo lleva bandera `prorrateo` (handoff §9.1).

## Abierto (el handoff dice [A DEFINIR]; no se asume)
1. Histórico: ¿hay los 4 informes de meses anteriores o solo el Excel viejo? (define si se carga `rrhh_liquidacion_filas` o solo resumen).
2. Legajos 162 y 170: ¿son operarios?
3. Bono Montaje: ¿a qué proyecto se imputa y de dónde sale el dato?
4. Legajo 110 (mensualizado): regla de horas.
5. 7b: pagos fijos mensuales con horas trabajadas (i) o prorrateados entre todas las pagas (ii).
6. SAC, indemnizaciones, vacaciones no gozadas.
7. Diferencia de contribuciones S.S. contra F.931 y su tolerancia.

## Para verificar en Supabase antes de ejecutar el SQL
- Firma real de `tiene_sector` y `ve_sueldos` (el SQL 02 las supone).
- (Resuelto) `planificacion_persona_id` es uuid, como `planificacion_valor_hora_hist.persona_id`.
- Grupo/agrupador de 1100, 1102, 1500, 1550, 1600 (supuestos Haberes/SUELDO).

## Sábados, extras de fin de semana y fichadas (decisión de administración)
- Los sábados y las extras se pagan por OC y se imputan por lo liquidado (opción A). `js/rrhh-sabados.js` avisa cuando un
  día se pagó y NO figura en la planificación (o al revés) y pide que administración VALIDE; no es un error automático:
  la planificación puede no reflejarlo y **manda la fichada y la autorización del supervisor** para el pago.
- Hoy el control queda en `sin_planificacion` (no se puede comparar hasta tener la lectura de planificación). Octubre:
  23 días de fin de semana pagados en 15 legajos para validar.
- **Etapa futura:** trabajar con fichadas y con la autorización de horas extra (supervisor); la validación pasará a hacerse contra ellas.

## Motor de costo por tipo de hora (js/rrhh-costo-hora.js) — estado
- Reglas en el encabezado del archivo. Verificadas con los 20 operarios de octubre (solo local, sin guardar cifras acá):
  para cada uno, Σ costo por tipo + «sin horas» + sábados/extras OC = su CUESTA; la cantidad del concepto 1100 = horas de
  todos los tipos menos las extras; el mensualizado (110) cierra con la cifra de control del handoff.
- Legajo 148 (octubre): el reparto queda a menos de 0,05% de los valores por hora del handoff (que dice «aproximado»).
  Ninguna combinación de bases los reproduce exacto. Los valores por persona NO se escriben en el repo (es público).
- Quedan «sin regla» (se reparten por horas pagas y se listan): 6000 Sueldo básico y 99999 Redondeo. A definir con administración.
- Los pagos fijos sin horas trabajadas (mes entero de ART/enfermedad, mensualizados) quedan «sin horas»: costo real sin valor hora.
- Guardado en `rrhh_costo_mensual` (js/rrhh-costo-mensual.js + SQL 51): al importar la liquidación y con «Guardar costo del mes»
  en «Costo por empleado». Criterio «hora estándar M.O.D.» (definido el 6/12/2026): costo empresa sin extras, sin coparticipación OC,
  sin sábados ni bonos, con aguinaldo proporcional (1/12 de lo remunerativo sin extras + cargas) en `aguinaldo_prop`, dividido
  por las horas NORMALES (`horas_por_tipo.trabajada`). Las ausencias pagas de todo el mes entran (sin horas). Los pagos fijos
  van solo a las horas normales (antes también a las extras; el total de la trabajada informada no cambia).
- No hay «cerrar período» en la app: el estado queda en `cargado`. Si se agrega, que también llame a `RRHHCostoMensual.guardar`.
- Pendiente: `rrhh_valor_hora` (valor por tipo de hora) y publicar a planificación.
- Pendiente (seguridad): `authenticated` tiene TRUNCATE en las demás tablas `rrhh_*` (TRUNCATE saltea la RLS). El SQL 51 lo
  saca solo de `rrhh_costo_mensual` y `rrhh_valor_hora`.

## Motor de cálculo (js/rrhh-calculo.js) — estado
- Tests sintéticos: `node --test test/calculo.test.js` (no usar `node --test test/`, falla en Node 22).
- Verificado en local contra los informes reales de octubre (sin subir nada): neto, cargas,
  costo, bono montaje y combo reproducen los valores de control del handoff.
- Control de horas §7.1: la referencia "horas de la liquidación" queda como parámetro;
  falta confirmar de dónde sale (en el Excel es la fila "Acreditación de Haberes").
- Octubre vs F.931: la diferencia de contribuciones S.S. sigue sin explicar (se revisa con contadora).

## Importador (etapa 2) — estado
- `sql/04_rrhh_importacion.sql`: funciones transaccionales `rrhh_importar_lote` y `rrhh_importar_padron`.
  Probadas en un Postgres 16 local con `tiene_sector`/`ve_sueldos` SIMULADAS (no las reales): idempotencia,
  atomicidad ante error, período cerrado, RLS, anon sin acceso, padrón conserva tipo_pago/sede.
- `js/rrhh-importador.js` + pantalla en `index.html`. Probado en Chromium con los informes reales de octubre
  y un Supabase simulado (1148 + 127 filas + 47 legajos, sin CUIL/correo en lo enviado).
- NO verificado: URL de SheetJS en cdnjs (la versión 0.18.5 sí existe en npm); las funciones reales en Supabase;
  los archivos de Novedades (no se subieron: el parser sigue los encabezados del handoff §3.2).
- Hallazgo octubre: legajos 1000–1003 aparecen en la liquidación OC y no en el padrón.
- Cada archivo es una transacción propia: si falla el tercero, los dos primeros quedan cargados (reimportar es seguro).

## Verificado en Supabase (consultas del usuario)
- `tiene_sector(s sector_portal)`: `'rrhh'` es un valor válido del tipo. El cuerpo se vio cortado
  ("select public.es_direccion() or exists (select 1 from public.perfiles p join public…").
- `ve_sueldos` NO es una función: es una clave booleana en `perfiles_sector.permisos`
  (ej. `{"ve_sueldos": true}`), hoy solo en filas de planificación. Ninguna política de la base la consulta
  (en planificación se aplica en la app). En RRHH se aplica en la base (`rrhh_ve_sueldos()` en `sql/02`).
- `perfiles`: id, email, nombre, activo, es_direccion, creado_en, actualizado_en.

## Acceso a importes de RRHH (sql/02) — a confirmar
- Estoy suponiendo que dirección ve sueldos sin la bandera (como `tiene_sector` deja pasar a dirección).
  Para exigir la bandera también a dirección: quitar `public.es_direccion() or` en `rrhh_ve_sueldos()`.
- Otras personas: en su fila de `perfiles_sector` con sector `rrhh`, `permisos = {"ve_sueldos": true}`.
- Probado en Postgres local con tablas/enum reproducidos y el cuerpo de `tiene_sector` SUPUESTO:
  dirección y rrhh+bandera importan; rrhh sin bandera o con `false` lee el catálogo pero no importa;
  una bandera de otro sector (planificación) no da acceso; anon no accede.

## Reglas de las otras apps (leídas de portal, planificacion-taller y adminfin)
- Visual: paleta oliva, Archivo/Quicksand, sidebar oscuro (#2f3a26) a la izquierda, topbar blanca, cards.
  Copiado de 4housing-adminfin; si allá cambia, cambiar acá. Aplicado a RRHH en este cambio.
- Permisos por sección: cada app publica sus secciones en `SECCIONES` de `portal/admin.html` (ver/editar en
  `perfiles_sector.permisos`) y en la base con funciones `<app>_puede_ver(seccion)` / `_puede_editar(seccion)`
  (ver `sql/2026-10_adminfin_secciones.sql` en adminfin). `SENSIBLE_DEFAULT` oculta por defecto las secciones sensibles.
- RRHH todavía NO está en `SECCIONES` del portal. Hoy RRHH usa la bandera `ve_sueldos` + sector.
  DECISIÓN PENDIENTE: pasar al modelo de secciones del portal.
- Prefijo `rrhh_`: no figura en la lista de prefijos de los CLAUDE.md de portal y planificación (sí está
  `rrhh` en el enum y en `SECTORES` del portal). Conviene que Pablo lo confirme.
- Falta un `CLAUDE.md` en este repo, como tienen los demás.

## Decisiones de administración — 2026-11-09
- **Legajo 170: es operario.** Existe (administración decía que no); está con licencia, por eso no figura en planificación
  (igual que 163 y 164). Los operarios para el costo son 21: los 20 de la hoja de control de octubre + el 170. El 162 no es operario.
- **Concepto 1602 (Premio Variable Voluntario): se carga como costo.** Sin regla de reparto todavía (el motor lo reparte por horas pagas y lo lista).
- Sigue pendiente: 6501 (Adic. Reintegro impuestos; no es de un operario) frena el cierre hasta que administración decida su tratamiento.
- Planificación: `planificacion_valor_hora_hist` guarda el mes como `AAAA-MM` y tiene UNIQUE (persona_id, mes): publicar el valor hora = upsert por persona y mes.

## Pedidos de la usuaria — 2026-11-09 (para seguir)
- **Costo por empleado (hecho, Vista 1 «Mes»):** una fila por persona y mes con 4H, 4H OC, bono, «cuesta» con y sin bono, «cobra en el bolsillo»,
  las columnas del Excel de control y el detalle por concepto; filtros por mes, departamento y búsqueda; exportar a Excel.
- **Vista 2 «Mes a mes»:** personas (o departamentos) × meses con una columna Total que es la SUMA de los meses (no acumulado corrido),
  con selector de medida. Requiere cargar los meses anteriores.
- **Control F.931 en la app:** hoy la app NO pide cargarlo y debe pedirlo. Carga manual de los datos del mes (rem. 1, contribuciones S.S. y O.S.,
  L.R.T., seguro de vida, aportes, empleados; tabla `rrhh_f931`) y tabla de control liquidación vs F.931 con tolerancia configurable.
  El cálculo del control ya existe en `js/rrhh-calculo.js` (`controlF931`).
- **Histórico:** se recrea trabajando con la solapa «Resumen» de los Excel de control de cada mes. Los bonos se liquidaban aparte
  (archivo BONOS 2025-2026: pagos por proyecto, persona y período, con asientos contables); se usará para reconstruir el bono histórico.
- **Imputación (informe C):** mano de obra directa a proyectos según planificación; administración no se imputa a proyectos, va al concepto de gasto general.

## Líneas propias: aguinaldo y bajas (decisión de administración, 2026-11-09)
- Lo liquidado como tipo «Bajas» o «Aguinaldo» (y los conceptos marcados con `linea` en el catálogo, p. ej. la gratificación final por OC)
  cuenta como **costo y como cobro**, se muestra en columnas propias y **no entra al valor hora**.
- Se define por el TIPO DE LIQUIDACIÓN del informe (no hace falta catalogar cada concepto de una baja). El SQL `rrhh_04_lineas_propias.sql`
  agrega la columna `linea` para lo que viene mezclado en otra liquidación.
- Verificado solo en local con los Excel de control de septiembre y octubre: septiembre coincide con la hoja `Project` en todos los operarios y su cierre
  queda sin bloqueos; octubre no cambia.
- Sigue abierto: el SAC (aguinaldo) se provisiona 1/12 por mes o se imputa al pagarse.

## Control del F.931 en la app (2026-11-09)
- Nueva solapa **Controles**: se sube el PDF del F.931 apenas se recibe. Se lee EN EL NAVEGADOR con pdf.js (se carga solo al subir el PDF) y **el archivo
  no se guarda**: se muestran los valores leídos para confirmarlos o corregirlos y se guardan solo esos números en `rrhh_f931`.
- Si el PDF es de otro mes que el elegido, no se carga nada. Si el lector de PDF no carga o falta algún dato, se completa a mano; el extractor nunca inventa valores.
- El control compara contra lo liquidado en el recibo 4H, con tolerancia configurable, y muestra como informativas (no bloquean) los aportes y las contribuciones
  S.S. sin ANSSAL, para hablarlas con el contador.
- Verificado solo en local con el F.931 real de octubre. Pendiente: probar contra la base real y con la URL de pdf.js en cdnjs desde el navegador.
- **SAC (decisión):** por ahora se muestra en el mes en que se paga; después se define si se provisiona.

- **Concepto 6501 (Adic. Reintegro impuestos): se carga como costo** (decisión de administración, 2026-11-09): es de una persona con licencia y se trata
  como una ART (costo sin horas productivas). Sin regla de reparto. Con él, el cierre de octubre ya no queda frenado por conceptos sin catalogar y la línea
  de Remuneraciones del control del F.931 coincide; quedan las diferencias de ART/LRT y de contribuciones S.S. para revisar con el contador.

## Bonos (decisiones de administración, 2026-11)
- Tipos: **Producción** (porcentaje sobre ventas), **Montaje** (adicional por ir a trabajar a un montaje), **Posventa** (adicional por ir a trabajar a un posventa).
  Hasta ahora todo se llamaba «Bono Producción»; **a futuro se discriminan**. Todos se computan contra proyectos.
- Montaje = conceptos 55015, 55016, 55025. Posventa = 55020, 55029 (tratamiento `directo_proyecto`, igual que Montaje).
  Falta saber qué concepto(s) de la liquidación son el Bono Producción: mientras tanto lo no discriminado cae en «Otros (sin discriminar)».
- «Costo por mes» permite incluir o no cada tipo de bono (Montaje / Posventa / Otros).
- **Pedidos de Montaje/Postventa (2026-12):** el supervisor informa (legajo, desde–hasta, proyecto, días hábiles/sábados/domingos/feriados), RRHH completa departamento, BRUTO y SUELDO, autoriza y se genera la conformidad (BM-/BPV-) y el Excel de novedades para Tango. El importe lo calcula la base (`rrhh_bono_calcular`, parámetros en `rrhh_bono_parametros`). Probado en un Postgres local simulado y en Chromium con base simulada; **no probado contra el Supabase real**. A confirmar: de dónde sale BRUTO/SUELDO, fecha de la novedad en Tango (hoy `hasta`), numeración de conformidades.
  Producción también va a cubrir los días trabajados de sábado, domingo y feriado y el bono por resultado (porcentaje de la venta en varios meses): falta definir cómo se completa cada uno.
- Solapa **Bonos** (pendiente): histórico desde BONOS_2025-2026.xlsx y los archivos por proyecto (n° 43, 44…), más lo liquidado.
  A futuro, al importar conceptos de bono la app pregunta a qué proyecto corresponde: se propone uno con el total liquidado (editable),
  un **+** agrega otro proyecto con su importe, y la suma tiene que coincidir con lo liquidado. Requiere tablas nuevas (SQL aparte).
- Etapa siguiente (faltan archivos): ajuste de fichadas (salida sin fichar, aprobar horas extra) y Excel de salida para importar novedades en Tango.

## Asientos contables de los adicionales en efectivo (2026-11) — primera versión
- **Alcance (aclarado por administración):** esta solapa es para el informe de lo que se paga **adicional y en efectivo** (caja en pesos). Es **distinto** de la liquidación
  formal por sueldos (la que se transfiere por banco y se controla contra el F.931, que es lo que ya hace el resto de la app).
- Nueva solapa **Asientos** (`js/rrhh-asientos.js` = lógica pura probada en `test/asientos.test.js`; `js/rrhh-vista-asientos.js` = pantalla). Se sube en el navegador el
  «Resumen de conceptos liquidados», el padrón (solapa LEGAJOS) y, si hay coparticipación de operarios, la planilla COPAR. **No hay SQL ni se guarda nada en la base**;
  solo se recuerda en el navegador (localStorage) la configuración por persona. Del padrón se descartan C.U.I.L., teléfono y correo al leer.
- Genera, para cargar a mano en Tango: asientos, renglones y una solapa **Auxiliares a cargar** (tipo, auxiliar, porcentaje, importe); más «Sin destino» y un control
  contra el total del informe (debe dar diferencia 0). Exporta un Excel con las columnas de las solapas de Tango.
- **Reglas (confirmadas por administración o deducidas y verificadas contra agosto y septiembre; ver la cabecera de `rrhh-asientos.js`):** Adicional Socios; asientos
  individuales por sector; coparticipación del resto con auxiliar Sueldos repartido por el departamento del padrón (el porcentaje se CALCULA, no es fijo); comisión rental
  (múltiplos de $500); diferencia de categoría; Neuquén en un solo asiento al cierre contra Remuneraciones a pagar; Bono Montaje con el proyecto elegido; coparticipación de
  operarios repartida por proyecto según COPAR; adelanto de coparticipación como préstamo en dólares.
- **Verificado solo en local** con los Excel de agosto, septiembre y octubre de administración (no se prueba contra Tango real). Los asientos de agosto y septiembre
  coinciden con los cargados, salvo lo listado abajo.
- **Abierto / a confirmar:**
  - **Sábados, horas extra y feriados por día** (decisión de administración): los **días pagados** salen del archivo de **Novedades registradas** (códigos `SABADO` = días y
    `HRSEX1` = horas extra al 50 %, de fin de semana o feriado; los demás códigos se ignoran) y el **proyecto y la tarea (motivo)** de cada día, del informe «formato DATOS»
    de la app de planificación. «Sábado Taller» (55013) se reparte **en partes iguales por día** (verificado con octubre: el importe por día es parejo dentro de cada persona);
    horas extra / feriado (55014, 55551, 55030) **proporcional a las horas** de cada día `HRSEX1`; el redondeo acompaña a la parte mayor. Todo sale en un asiento (EERR «A) CMV VENTA»,
    Instructivo por proyecto con porcentaje, Sueldos «NO APLICA»); la solapa «Sábados y extras por día» muestra cada línea con su origen para revisar.
  - Lo que no se puede ubicar por día (persona sin novedad, o día que no figura con proyecto en la planificación) va al **proyecto y motivo indicados** en la pantalla y se avisa.
    Sin archivo de novedades se usa lo anterior: sábados planificados con proyecto en partes iguales. Si el informe de planificación trae varios proyectos el mismo día,
    se usa el primero (el resto va solo en la descripción). **Sin verificar:** qué novedad corresponde a «Feriado trabajado» (55030) y a «Horas extras Man.» (55551): octubre no tuvo.
  - **Archivo de novedades de octubre (referencia de códigos):** `SABADO` ↔ Sábado Taller, `HRSEX1` ↔ Horas extras al 50 %, `HABMTJ` ↔ Bono Montaje (días hábiles), `HSNQN` ↔ Neuquén
    (horas por quincena), `BRUTO` ↔ sueldo bruto del recibo. `HABVTA` (día hábil posventa) no tuvo concepto en el informe de efectivo de octubre.
  - **No hace falta correr `rrhh_03_lectura_planificacion.sql`** para esto (el reparto usa el CSV de planificación y el archivo de novedades subidos en el navegador). Sigue siendo
    la forma de leer la planificación directo desde la app a futuro.
  - **Equivalencia de proyectos (confirmada por administración):** «IF» es el **Instructivo de Fabricación**, la clasificación (auxiliar) que usan todas las apps; la planificación la resume
    solo con el número («4417 VICUÑA» = «IF4417 VICUÑA»). Para códigos numéricos se agrega IF automáticamente; se puede corregir por proyecto en la tabla de la pantalla (se recuerda en el navegador).
  - **Varios proyectos el mismo día:** se usa el primero (confirmado por administración).
  - **Personal fuera de la planificación de producción** (administrativos, Neuquén): sus días van al proyecto indicado (octubre: 4417) **sin aviso**. Se deduce de que no figure en el informe de
    planificación, o se marca a mano en la tabla de personas (lo configurado manda). Quien figura en el informe (p. ej. como supervisor) sin proyecto ese día se avisa hasta que se lo marque.
  - **Controles al cruzar los informes** (octubre): varias personas tienen días pagados (novedades) que no figuran con proyecto en la planificación, y hay sábados planificados
    sin pago en el informe de efectivo. La app los avisa; falta que administración y planificación los revisen.
  - Neuquén: el asiento suma todos los conceptos de esas personas; en septiembre difiere de lo cargado porque se registró una rendición final con otro importe.
  - Bono Montaje de operarios: en septiembre lo cargado fue menor que lo liquidado; no se sabe a qué otro asiento fue el resto.
  - Coparticipación de operarios por proyecto: se asume el reparto proporcional a la columna del mes de COPAR (se pueden tildar varios meses). La planilla tiene
    meses «IMPAGOS» acumulados: confirmar cuál es la regla.
  - Códigos de auxiliar «Instructivo de fabricación» (`4)` SUEPRO y `1)` NA) y el código de proyecto (primer término del nombre) están deducidos del export de Tango: verificar.
  - **Identificador** del asiento en el Excel de salida es provisorio (lo asigna Tango); **no se probó importarlo** a Tango. Hoy se usa como guía para cargar a mano.
  - La lista de quién va en asiento individual y su sector vive solo en el navegador de cada persona; si hace falta compartirla, hay que pasarla a una tabla (SQL aparte).
  - **Revisión en dos vistas (pedido de administración):** la pantalla y el Excel de salida tienen **solo dos solapas**: «Detalle» (una fila por línea del informe, como la solapa Totales de Tango, con el asiento
    de destino, subtotales por legajo, total por destino y el control) y «Asiento» (una sola tabla con todo lo necesario para cargarlo: título del asiento con fecha, moneda y cotización; sus renglones y, debajo
    de cada uno, sus auxiliares). El detalle de sábados y extras por día queda como tercera pestaña en pantalla y al pie de «Detalle» en el Excel.
  - **Préstamo con el formato del asiento modelo de Tango** (en dólares): concepto «PRESTAMO <etiqueta> AAAAMM», leyenda «<legajo> - PRESTAMO <etiqueta> AAAAMM Cuota N» y auxiliar tipo 30 «<código> - <legajo> <apellido y nombre>»
    con el importe en dólares. La etiqueta (p. ej. «ABC DEPTO») y la cuota se cargan en la tabla de personas; la cotización es la del dólar blue promedio del último día del mes (la ingresa la persona; la app no la busca).
  - **Fechas del Excel:** se escriben como número de día con formato dd/mm/aaaa. Con un `Date` la librería (SheetJS 0.18.5) en la zona horaria de Argentina grababa 23:59:12 del día anterior y Excel mostraba un día antes.
  - **Cruce con los «Totales» multidimensionales de Tango (octubre, solo local):** los totales de Tango por legajo y concepto difirieron del «Resumen de conceptos liquidados» usado en tres casos: la coparticipación de una persona
    liquidada con otra categoría, un descuento de Hogar que figura solo en Tango y un Monotributo que figura solo en el resumen. Falta definir cuál es la versión vigente. Posible mejora: leer directamente la solapa «Totales»
    (trae el concepto por nombre, no por número).


## Fichadas y partes diarios (2026-11) — etapa 1
- **Circuito:** Tango Fichadas exporta el `.txt` (aplicación de consola) → la app lo lee, calcula el parte de cada persona y día, RRHH corrige y aprueba extras → la app genera el `.txt` **depurado** que RRHH importa en Delta (Control de personal → Lectura de fichadas)
  de la empresa **4COMMERCE SRL**. El servicio automático de Tango Fichadas hacia Delta tiene que estar apagado para que no llegue nada sin depurar.
- **Piezas:** `js/rrhh-fichadas.js` (lectura/armado del `.txt` y cálculo del parte, lógica pura, `test/fichadas.test.js`), `js/rrhh-vista-fichadas.js` (solapa **Fichadas**), `sql/rrhh_06_fichadas.sql` (tablas `rrhh_fichadas`, `rrhh_partes_dia`,
  `rrhh_legajo_fichadas`, `rrhh_horarios`, `rrhh_feriados`, con RLS por la sección «liquidación»). **Orden de deploy: primero el SQL, después el HTML/JS.**
- **Datos que NO van al repo:** los horarios, el horario de cada legajo y los feriados se cargan con un SQL aparte (semilla) que se entrega por fuera. El `.txt` y las fichadas no llevan C.U.I.L., teléfono ni correo.
- **Correcciones:** las fichadas de Tango no se tocan; RRHH agrega una (origen «manual», con motivo y usuario) o anula una (queda el rastro). La app propone completar la entrada/salida que falta con el borde del horario y perdonar llegadas tarde
  (es lo que hace RRHH hoy). El archivo depurado sale ordenado por fecha y hora, de 42 caracteres por línea y sin salto final, como el de Tango.
- **Cálculo (verificado contra el «Informe resumen de partes» de Delta, 1ª quincena de noviembre 2026, solo local):** coincide en las **143 jornadas** hábiles y de sábado con 2 o más fichadas (horas normales, extra 50 % y extra 100 %), y detecta los **mismos 30 ausentes**.
  Reglas: llegar antes no es extra; extras redondeadas a 30 minutos (la mitad hacia arriba) o minutos exactos para los legajos con unidad 1; sábado al 50 % hasta las 13:00 y al 100 % después; descanso de 1 h desde las 12:00. Ver la cabecera del archivo.
- **Hipótesis con pocos casos:** el día parcial se paga en bloques de 30 minutos (3 casos). **Feriados:** se calculan con el horario de feriados pero quedan siempre marcados para revisar: en noviembre Delta liquidó el 9 y el 11 como días comunes en los partes, y la
  liquidación pagó 8 h de feriado por día. Falta definir con administración cómo se pagan las horas trabajadas en feriado.
- **Lo que hace RRHH después y todavía no está en la app (etapa 2):** el Excel de **novedades** (formato `Fecha, Número de legajo, Código de novedad, Cantidad, Valor, Observaciones`, sin C.U.I.L.) para lo que no sale de las fichadas (justificaciones, licencias, adelantos)
  y las horas extra aprobadas; y las **vacaciones**: que cada persona vea sus días, los pida, y la app genere las novedades (`VACJOR`, `VACM`). Pendiente definir quién entra a la app, cómo se aprueban y cómo se calculan los días que corresponden.
- **Pendiente de datos:** qué ajusta RRHH a mano en los partes (el sistema puede tomar como extra una entrada a las 06:00 que RRHH corrige); la 2ª quincena de noviembre para una prueba ciega; reglas de Neuquén y jornada parcial con más casos.
- **Revisión por excepción (2026-11):** cada parte se clasifica en «Sin novedades» (no hace falta mirarlo), «Extra por aprobar» (solo tiene horas extra) o «Por revisar» (falta algo o es llamativo: fichada única, más de dos fichadas, llegó tarde, salió temprano,
  ausente sin aviso, feriado, sin horario). La pantalla muestra por defecto solo lo que necesita una decisión. Con las fichadas de la 1ª quincena de noviembre (solo local): de 210 partes, 102 sin novedades, 51 con extras por aprobar y 57 por revisar
  (29 de esos 57 son solo por ser feriado); tras aprobar las extras en bloque y marcar los feriados quedan 28 por decidir.
- **Ausencias ya justificadas:** si se sube el archivo de **Novedades registradas** (opcional, no se guarda), una ausencia con una novedad ese día (enfermedad, ART, horas justificadas, vacaciones, licencias…) deja de marcarse. En noviembre, 29 de las 30 ausencias
  tenían una novedad. Los códigos reconocidos están en `JUSTIFICACION` de `js/rrhh-fichadas.js`.
- **Resumen del período** por persona: días con fichadas, horas normales y extra, extras aprobadas, días por aprobar o revisar, ausentes con y sin aviso, llegadas tarde y fichadas únicas; marca como llamativo (fila amarilla) las extras por encima de un límite
  configurable (30 h por defecto, se recuerda en el navegador), ausencias sin aviso, 3 o más llegadas tarde y fichadas por completar.
- **En bloque:** «Aprobar en bloque las extras sin otras anormalidades» (o las de una persona) aprueba las extras calculadas de los días que no tienen otra anormalidad; «Marcar como revisados los feriados trabajados» solo los marca como vistos (no aprueba horas).
  «Pendiente» en la versión anterior = el día todavía no fue marcado como revisado por RRHH.
- **Marca «Modificado» (pedido de administración):** todo cambio hecho a mano se ve en la tabla con una marca amarilla «Modificado»; al acercar el cursor aparece un recuadro con lo que había antes (las fichadas tal como llegaron de Tango y las horas que daban),
  lo que cambió (fichadas agregadas o anuladas con su motivo) y, si RRHH aprobó una extra distinta de la calculada, la diferencia; con quién lo hizo y cuándo. El mismo detalle se ve completo en el panel del día. El botón **Registro de cambios (Excel)** baja todos
  los cambios del período. Lógica en `describirCambios` (`js/rrhh-fichadas.js`, probada). El nombre de quien modificó sale de la tabla `perfiles` del portal si el usuario puede leerla; si no, figura «RRHH» (queda guardado el usuario en la base).
- **Tabla estándar: títulos en dos líneas.** `RRHHTabla` acepta un salto de línea en `titulo` («Extra\n50 % (h)»): la columna se ancha por la línea más larga y el filtro y el Excel usan el título en una línea. Las tablas que no lo usan no cambian. En Fichadas, además, el día va
  junto a la fecha y el texto «TOTAL» del pie va en la columna Persona (antes ensanchaba la primera columna): la tabla de partes pasó de unos 1.820 a unos 1.620 px de ancho.
- **Solapa Calendario (pedido de administración):** grilla personas × días como el Excel de RRHH. Verde = horas normales del día; naranja = «Aus. J.» / «Enf.» / «ART» (ausencia con novedad); rojo = «Aus. Inj.» (sin novedad); azul = «Vac.» (solo si se subió el archivo de novedades con VACJOR/VACM); gris = «Fer.»; amarillo «?» = fichada única. Las extras van debajo en azul chico («+1,5 h 50 %») y las horas de menos en rojo chico («−1 h»); múltiplos de 30 min en horas decimales, el resto en minutos. Borde amarillo = día que todavía necesita una decisión; esquina marcada = día modificado. Clic en una celda abre el panel del día; el cursor muestra el detalle. Exporta a Excel. Lógica en `celdaCalendario` (`js/rrhh-fichadas.js`, probada).

## Novedades para Delta (2026-11) — etapa 2, primera versión
- **Qué hace:** pantalla **Novedades** (sección «liquidación»): RRHH carga renglones en el formato de importación de Delta (`Fecha, Número de legajo, Código de novedad, Cantidad, Valor, Observaciones`, sin C.U.I.L.) y baja el Excel de **lo pendiente**; al confirmar que se bajó bien, quedan marcados como exportados (no se pueden borrar, para no importarlos dos veces). También se carga desde el panel de un día en Fichadas («Cargar novedad de este día», con la cantidad sugerida = horas del horario). Una ausencia con novedad cargada en la app deja de marcarse en Fichadas, igual que con el archivo de Delta.
- **Piezas:** `sql/rrhh_07_novedades.sql` (tabla `rrhh_novedades_carga`, con empresa 4H / 4H_OC; **no** es `rrhh_novedades`, la de las novedades importadas de Delta, que ya existía; RLS `authenticated` con compuerta `liquidacion`; correr a mano ANTES de publicar), `js/rrhh-novedades.js` (lógica pura, `test/novedades.test.js`), `js/rrhh-vista-novedades.js` (pantalla, tabla estándar).
- **Afuera de esta versión (decisión de administración):** las **horas extra aprobadas** no generan novedad: se supone que Delta las calcula desde las fichadas depuradas (en el histórico solo hay HRSEX1, unas 1.000 filas contra 12.700 de HSTRA, y ningún código de extra al 100 %). Falta que RRHH confirme que Delta paga las extras solo con lo que calcula de las fichadas. La aprobación de extras sigue siendo **por persona y día** (`rrhh_partes_dia`).
- **Sin verificar:** nombre de la hoja y de las columnas que acepta la importación de Delta (se usó el de «Novedades registradas»: hoja «Novedades»); unidad de la cantidad por código (el catálogo `CODIGOS` supone horas, salvo ADELANTO y DESCADEL que llevan importe); descripción de ADELANTO, DESCADEL, HSDESC (quedaron vacías). No se probó contra la base real ni importando en Delta.
- **Pendiente (etapa 3):** vacaciones: saldo por persona, pedidos, aprobación y generación de VACJOR/VACM; falta definir quién entra a la app, el flujo de aprobación y el cálculo de días que corresponden.

## Vacaciones (2026-11) — etapa 3a
- **Qué hace:** pantalla **Vacaciones** (sección «liquidación»), solo para RRHH por ahora. **Saldos**: los días que le corresponden a cada legajo y año los escribe RRHH (la app no calcula nada). **Pedidos**: RRHH los carga con desde, hasta, **días (los escribe RRHH)**, código (VACJOR / VACM) y cantidad por día; circuito pedido → aprobado por el jefe (se registra el nombre y la fecha) → aprobado por RRHH, o rechazado (con motivo) / cancelado.
- **Novedades:** un pedido aprobado tiene el botón «Generar novedades»: propone las fechas (lunes a viernes sin feriados cargados; **es una sugerencia, no la regla de Tango**), RRHH las corrige y se crea una novedad por día en Novedades (origen «Vacaciones»), pendiente de exportar. No se puede generar dos veces.
- **Control de integridad** (solapa «Saldos y control»): saldo negativo, sin saldo cargado, pedido aprobado sin novedades generadas y novedades que no coinciden con los días del pedido. Sirve para comparar después con lo que tenga Tango.
- **Piezas:** `sql/rrhh_08_vacaciones.sql` (tablas `rrhh_vac_saldos` y `rrhh_vac_pedidos`; agrega a `rrhh_novedades` el origen `vacaciones` y la columna `vac_pedido`; correr a mano DESPUÉS de `rrhh_07`, ANTES de publicar), `js/rrhh-vacaciones.js` (lógica pura, `test/vacaciones.test.js`), `js/rrhh-vista-vacaciones.js` (pantalla).
- **Pendiente:** 3b (empleados y jefes con usuario propio: requiere cambios en el portal, vincular usuario con legajo sin guardar correos y reglas de acceso por fila); que la app siga la regla de días de Tango (hoy la define RRHH); ver preguntas 18 y 21 a 25 de `docs/diccionario-fichadas-novedades.md`. No probado con la base real.

## Corrección (2026-11-27): nombre de tabla y empresas
- `rrhh_07_novedades.sql` creaba `rrhh_novedades`, que **ya existía** (novedades importadas de Delta por período y empresa): el `create table if not exists` no la creó y la pantalla mostró esos renglones (573 de octubre) como «pendientes». La tabla nueva se llama ahora `rrhh_novedades_carga`. Lección: antes de crear una tabla, buscar el nombre en `sql/` (`grep -rn`).
- Novedades, saldos y pedidos de vacaciones llevan **empresa** (4H / 4H_OC): el Excel de Delta sale por empresa. Filtro por empresa y por mes (por defecto el mes actual).

## Aprobación de extras rediseñada (2026-11-28)
- **Pedido de administración:** aprobar las extras día por día o semana por semana, persona por persona, pudiendo aprobar un día y otro no. La aprobación en bloque de toda la quincena no se entendía y su botón en el Resumen salía cortado.
- **Ahora:** solapa **Aprobar extras** en Fichadas: una fila por día con extras (semana lun–dom, persona, extras calculadas y aprobadas, otras alertas). **Aprobar / No aprobar / Deshacer** por fila; casilla para tildar varios («Tildar los visibles» respeta los filtros por persona, semana o fecha; «sin otras alertas» excluye ausencias, fichada única, tarde, salida temprana y feriados) y «Aprobar los tildados». Aprobación parcial (1 h de 2): panel del día, como antes. Se sacó el botón de bloque y la columna «Aprobar sus extras» del Resumen.
- **Causa del botón cortado:** el autoajuste de la tabla estándar medía el texto de la columna de botones (vacío) y la achicaba. `RRHHTabla` acepta ahora `anchoMin` por columna (aditivo). Además, los botones de Novedades y Vacaciones usaban la clase `.minib` (la del botón «Salir» del menú oscuro, casi invisible sobre blanco): pasaron a `.btn-mini`, nueva en `index.html`.
- **Ajuste por tablet (2026-11-28):** la tabla de Aprobar extras se compactó para entrar sin desplazar en ≈ 820 px: persona fija a la izquierda como «Apellido, Car.» (completo en el cursor), botones en la segunda columna, día corto, extras calculadas y una sola columna «Aprob. 50/100», ⚠ para otras alertas, y la semana pasó a un filtro de la barra. `RRHHTabla` suma `compacta` (menos relleno) y `fijo` (ancho fijo, sin autoajuste). Regla agregada a `CLAUDE.md`. **Pendiente:** «Partes por día» (≈ 1.500 px), Resumen, Novedades y Vacaciones todavía no están compactadas.

## Resolver anomalías (2026-11-28) — etapa 1
- **Pedido de administración:** además de aprobar extras, poder resolver las anomalías de fichadas (fichada única, llegada tarde, salida temprana u horarios raros) con justificación, y que el supervisor las autorice.
- **Qué hace:** solapa **Resolver anomalías** en Fichadas (misma tabla compacta y fija que Aprobar extras). Una fila por día con anomalía: «Falta salida» / «Falta entrada» / «Tarde 1 h 40 min» / «Salió antes 30 min» (horario previsto en el cursor). Se completan **Motivo** y **Autorizó** (supervisor) una vez y se usan los botones de la fila o se tildan varios: **Completar** (agrega la fichada que falta con la hora sugerida del horario, queda como «Modificado» con motivo y usuario; solo para fichada única), **Justificar** (exige motivo y quién autorizó) y **Rechazar** (se vio y no se justifica); **Deshacer** la vuelve a pendiente. Justificar y Rechazar sacan la anomalía de «por revisar».
- **Planilla para el supervisor** (Excel): las anomalías pendientes a la vista, con columnas «¿Autoriza?», «Motivo» y «Supervisor (nombre y firma)». Filtrando por persona se arma una planilla por supervisor. **Etapa 2 (después):** que el supervisor entre con Microsoft y autorice solo a su equipo; usará la misma tabla de equipos (jefe → empleados) que vacaciones.
- **Sin tablas nuevas:** `sql/rrhh_09_anomalias.sql` agrega columnas a `rrhh_partes_dia` (resolución, motivo, autorizó, fecha, quién y cuándo). Correr a mano ANTES de publicar.
- **Pendiente de confirmar con RRHH:** cómo se refleja una llegada tarde autorizada en Delta (hipótesis: novedad de horas justificadas, HSJUS); hoy la app registra la decisión pero no genera esa novedad. Si la tolerancia o el criterio de «horario raro» cambian, se ajusta en `calcularDia`. Los días de sábado y feriado con una sola fichada también aparecen (se pagan en efectivo y no van a Delta).

## Calendario: extras con marca y tres columnas (2026-11-28)
- **Pedido de administración:** en el calendario las extras no se leían; una marca con el detalle en el cursor, y al final tres columnas para controlar contra el recibo.
- **Ahora:** cada día muestra solo las horas y una marca ● (azul = extra al 50 %, violeta = extra al 100 %, naranja = extra de sábado, domingo o feriado); el cursor dice cuántas y cómo se pagan. Al final: **Extra 50 %** y **Extra 100 %** (lunes a viernes, **van por recibo**) y **Sáb/Dom/Fer.** (**efectivo**, no pasa por el recibo), con una fila TOTAL. Nombres como «Apellido, Car.»; entra casi sin desplazar en una tablet. Lógica en `extrasDia` (`js/rrhh-fichadas.js`, probada).
- **Regla usada** (confirmada por administración como probable): extras de lunes a viernes por recibo; sábado, domingo y feriado en efectivo.


## Legajos: altas, antigüedad y días de vacaciones (2026-11-29)
- **Pantalla Legajos** (sección «liquidación»): una fila por legajo del padrón con grupo (operario o administrativo, según el departamento de Tango: 05 Operaciones = operario; 01 a 04 = administrativo), departamento, **alta original** (la más antigua, con la antigüedad reconocida), **última alta**, **antigüedad al 31/12** del año elegido, **días del año** que corresponden y egreso. Marca en amarillo lo que falta o no coincide con el ingreso que informa Tango (⚠). RRHH ajusta las altas con **Editar** (queda quién y cuándo). Tabla compacta (entra en una tablet) con exportación a Excel.
- **Cálculo** (`antiguedad`, `diasDelAnio`, `ESCALA_LEY` en `js/rrhh-vacaciones.js`, probado): antigüedad entre la alta original y el 31/12; escala de la ley: hasta 5 años 14 días, más de 5 y hasta 10 → 21, más de 10 y hasta 20 → 28, más de 20 → 35; el año de ingreso es proporcional (1 día por cada 20 corridos trabajados). **La escala está a validar con el contador y el convenio**; se cambia en un solo lugar.
- **Vacaciones acumuladas por año** (criterio de administración): los días de cada año se cargan aparte y se toman **primero del año más viejo** hasta dejarlo en cero, después del siguiente. `resumen` reparte las vacaciones aprobadas del año más viejo al más nuevo y muestra por año lo que corresponde, lo tomado, lo que resta y el **acumulado** de la persona (el año que figura en el pedido ya no cuenta).
- **SQL:** `sql/rrhh_10_legajos.sql` agrega seis columnas a `rrhh_empleados` (sin tablas nuevas; no guarda D.N.I., C.U.I.L., domicilio, contacto ni datos bancarios). La carga inicial de fechas (88 legajos, solo fechas) se entrega por fuera del repo.
- **Permisos:** editar las altas pide «Editar» en la sección de configuración (la de `rrhh_empleados`); para que lo haga la persona de RRHH, dirección debe darle ese permiso en el portal.
- **Pendiente:** que RRHH revise las altas; validar la escala; confirmar si la proporción del año de ingreso cuenta días corridos o hábiles; qué son los legajos 1000 a 1003 del padrón de efectivo.
- **Selector de personas (2026-11-29):** en Vacaciones (pedido y saldo) y Novedades el legajo ya no se escribe a mano: un selector (`js/rrhh-combo.js`) muestra las opciones del padrón y filtra por legajo, apellido o nombre (sin importar tildes); hay que elegir una (si no, avisa). Los egresados salen al final y marcados. Se corrigió además un error: al fallar una validación en Vacaciones, el mensaje de error se pisaba con «Pedido cargado».
- **Legajos 1000 a 1003** (padrón de efectivo; departamentos según administración: 1000 Admin y Finanzas, 1001 y 1002 Comercial, 1003 Técnica): se dan de alta en `rrhh_empleados` con un SQL por fuera del repo (tiene nombres). Pueden pertenecer a la empresa de órdenes de compra (4H OC): al cargarles vacaciones o novedades se elige la empresa.


## Calendario: más ancho en la computadora, filas y columnas fijas, ausentismo y novedades importadas (2026-11-29)
- **Diseño:** en la computadora el calendario usa todo el ancho y los nombres van completos; en la tablet se desplaza, pero la **columna de personas y la fila de días quedan fijas**. Colores más suaves (ausencia injustificada rosa con texto rojo oscuro, justificada ámbar, vacaciones celeste).
- **Columnas del final:** Normal, **Ausentismo** (horas esperadas y no trabajadas: ausencias sin aviso y justificadas más horas de menos; no cuenta vacaciones, feriados ni fichadas únicas; el cursor separa lo injustificado de lo justificado), Extra 50 %, Extra 100 % y Sáb/Dom/Fer. Lógica en `ausentismoDia` (`js/rrhh-fichadas.js`, probada).
- **Justificaciones automáticas:** Fichadas ahora lee también las novedades que ya están en Delta (las del informe «Novedades registradas» importado en la tabla `rrhh_novedades`), sin subir el archivo: una ausencia con enfermedad, ART, vacaciones, etc. en ese día deja de figurar como injustificada.
- **Pendiente:** resolver las ausencias desde «Resolver anomalías» (justificar cargando una novedad, con motivo y quién autorizó); hoy se hace desde el panel del día («Cargar novedad de este día»).
- **Ausencias en «Resolver anomalías» (2026-11-29):** las ausencias sin justificar aparecen en la misma tabla (tipo «Ausencias»). **Justificar** (código de la novedad, horas por día —por defecto las del horario—, motivo, quién autorizó y empresa) **carga la novedad para Delta** en Novedades y la ausencia pasa a justificada en el calendario. **Injustificada** no carga nada: esas horas no se computan y Delta no necesita ninguna novedad (regla de administración). Para «Rechazar» e «Injustificada» el motivo es opcional. Probado con Supabase simulado.
- **Códigos de novedad (2026-11-29):** al cargar una novedad, un pedido de vacaciones o una justificación de ausencia, el código **se elige de una lista** (los habilitados hoy en cada empresa, tomados de los informes de «Novedades registradas»: **34 en 4H** y **27 en 4H OC**), no se escribe. El selector sigue a la empresa elegida. En vacaciones solo ofrece los de esa empresa (4H: VACJOR y VACM; 4H OC: VACJOR y **VACMEN**). Para justificar ausencias solo ofrece los que la app reconoce como justificación (sin HSINJ ni vacaciones). Lista en `js/rrhh-codigos-novedad.js`: cuando aparezca un código nuevo en Delta se agrega ahí (basta con pasar el informe actualizado). Se sumaron PATERNIDAD y GREMIAL como justificaciones.
- **Códigos de 4H OC** (efectivo; solo en esa empresa): ANTICIPO, BRUTO, COCHERA, COMBOH, DIAHAB, DOMMTJ, DOMVTA, FERIADO, FERMTJ, FERVTA, HABMTJ, HABVTA, HSNQN, SABADO, SABMTJ, SABVTA, VACMEN. Los terminados en MTJ y VTA parecen ser los de **montaje** y de **venta o posventa** con la apertura hábil, sábado, domingo y feriado: son los que usaban para cargar los bonos como novedades y serán la referencia del módulo de bonos.
- **Fichadas** muestra ahora cuántas novedades de Delta hay importadas para el período (si es cero, avisa que hay que importarlas para que las licencias justifiquen las ausencias).
- **Pendiente:** descripciones de la mayoría de los códigos (solo trae las del informe: HSTRA, HRSEX1, HSENF, LICART, DESCADEL, HSINJ, HSJUS); decidir si SUSP, HSDESC y HSFER justifican una ausencia.


## Préstamos (adelantos según novedades) — solapa nueva
- Sube el Excel «Novedades registradas» de Delta y calcula en pantalla (no guarda nada, no hay SQL). Usa solo ADELANTO y DESCADEL, todas las fechas; lo posterior a «Hoy es» es la proyección.
- **Sin verificar:** que el mes de la novedad coincida con el recibo en que se descuenta; que haya un adelanto anterior al archivo cuando aparece «De más». Probado con un Excel sintético en navegador; no con el archivo real.
- Fuera de alcance a propósito: la conciliación contable (la hace administración por otro lado).


## Ausentismo (operarios jornalizados) — solapa nueva
- Sube el Excel «Novedades registradas» de Delta y calcula en pantalla (el archivo no se guarda). **Mide horas, no pesos.** % = horas de ausencia ÷ (horas trabajadas + horas de ausencia); trabajadas = HSTRA.
- Tres pestañas: **Resumen por mes**, **Por persona** (con ficha: mes a mes y novedad por novedad) y **Glosario y semáforo** (grupo y unidad de cada novedad, horas por día, umbrales). Tilde «Incluir vacaciones y descanso». Período desde/hasta (por defecto desde 04/2025).
- Grupos: pagada por la empresa · pagada con reintegro de la ART · no pagada · vacaciones y descanso (opcional en el %) · no es ausencia. Maternidad va como «pagada por la empresa» (por lo que indicó administración: la parte en efectivo la paga la empresa).
- **SQL 41** (`rrhh_ausentismo_param`): solo guarda los parámetros. Sin correrlo funciona con los valores sugeridos pero no guarda.
- **Umbrales sugeridos** (editables): sin vacaciones/descanso, verde ≤ 6 %, amarillo ≤ 10 %; con ellas, verde ≤ 10 %, amarillo ≤ 18 %. Salen del historial de operarios (abr-2025 a oct-2026, calculado con este mismo método) y del corte que se ve en Tango (≈ 10 % pasa a rojo). **No hay un estándar externo verificado.**
- **Suposiciones a verificar con RRHH:** el mes de una novedad en horas es el de su fecha; las licencias en días (EXAMEN, FALLECIM, MATRIM, MATERNIDAD, etc.) se tratan como corridos desde la fecha y cuentan solo lunes a viernes (para vacaciones se comprobó contra los tramos de Tango: días corridos y fecha de inicio); los feriados dentro de una licencia no se descuentan; clasificación de GREMIAL, PATERNIDAD, TRANSPORTE (pagadas), SUSP (no pagada) y HSFER (no es ausencia) puesta por mí (marcadas con ⚠ en el glosario).
- Quién es operario: quien tiene HSTRA en el archivo. Los mensualizados (sin HSTRA) quedan afuera de esta primera versión.
- El mes en curso sale marcado «parcial»: el archivo llega hasta donde se cerró la quincena.
- Pendiente: mensualizados; validar contra el reporte «Detalle de porcentaje de ausentismo» de Tango (hace falta el período de ese reporte); evaluar leer las novedades de la tabla `rrhh_novedades` en vez del Excel.
- **Apertura, feriados y costo (segundo Excel opcional «Resumen de conceptos liquidados»):** pestaña **Apertura y costo** (todos los operarios o una persona): horas trabajadas, vacaciones, descanso compensatorio, feriados, enfermedad, ART, justificadas, licencias varias (cada licencia abierta), injustificadas y sin goce, con horas, % de las horas teóricas, horas liquidadas, costo y % del costo. Tilde «Incluir feriados» (por defecto ENCENDIDO: costo hundido, se pidió que cuenten siempre; umbrales «con» si se incluye vacaciones/descanso o feriados).
- **Los feriados salen solo de lo liquidado** (las novedades no los traen). **Costo = liquidación en blanco: NO incluye el efectivo**, por lo tanto es parcial. Las vacaciones y licencias en días se liquidan 7 días por semana (8 hs por día corrido; en UOM esos fines de semana hacen de plus vacacional), mientras que para el % cuentan solo lunes a viernes: por eso «Horas» y «Hs liquidadas» difieren.
- Los conceptos 1100 y 1102 (descanso, hora de almuerzo) **no son ausencia** y no se mapean. El glosario de conceptos (nº de concepto → novedad) y el motivo (rubro) de cada novedad son editables y se guardan en el mismo JSON (sin cambios de SQL).
- **Sin resolver, a revisar con RRHH:** unidad de las licencias en días: MATRIM parece días hábiles × 8 (10 días → 80 hs liquidadas; el módulo cuenta 56) y FALLECIM no cierra (cantidades cargadas vs. 32 hs liquidadas); NACIMIENTO, LICCUIFAM, MÉDICO y TRÁMITE en horas coinciden con lo liquidado. Verificado con datos reales solo en agregado (HSTRA ≈ liquidado 1000; enfermedad, ART y descanso coinciden).
- **Cambio de definición del % (pedido de administración):** % = horas pagadas que no se trabajaron ÷ horas pagadas. Horas pagadas = HSTRA + lo pagado sin trabajar que esté tildado (vacaciones y descanso, feriados, **licencia ART**; enfermedad, justificadas y licencias varias siempre). Cada tilde suma o resta arriba y abajo. Las **injustificadas y otras no pagadas quedan fuera del %** (columna aparte). Tilde «Incluir licencia ART» (por defecto sí): **a confirmar con RRHH** si la ART reintegra o paga directo; mientras tanto se puede sumar o restar sin tocar código. Los umbrales actuales fueron pensados con la fórmula anterior: revisarlos con la distribución real.
- Filtros: solo jornalizados según el padrón (`tipo_pago`, se excluye a los mensualizados) y legajos activos por defecto (selector «Solo activos / Todos»); sin padrón cargado no se filtra. Pendiente: comparar el costo liquidado de ART contra lo que reintegra la ART (el reintegro no está en ningún archivo; cargarlo a mano por mes) y ver si cubre también las cargas sociales.
- **Préstamos: carga guardada (SQL 42, `rrhh_prestamo_mov`).** Al abrir la solapa se cargan solos los movimientos de ADELANTO y DESCADEL guardados; al subir un Excel nuevo aparece «Guardar esta carga» (solo con permiso de Editar en Liquidación) y reemplaza la anterior (se inserta la nueva y recién después se borra la vieja; si falla, no queda una carga a medias). Se guardan solo fecha, legajo, nombre, tipo e importe; no el Excel ni otras novedades. Sin correr el SQL 42, Préstamos funciona como antes y avisa que no puede guardar.
- **Los filtros y la vista se recuerdan al cambiar de solapa (no al refrescar):** las tablas estándar ya lo hacían (por id, en memoria); ahora también Ausentismo (archivos cargados, período, tildes, legajos, pestaña), Préstamos (datos en pantalla, «hoy es», vista) y el Gantt de Vacaciones (filtros, período, Tabla/Gantt). Es solo memoria de la página: al refrescar se pierde.
- **Ausentismo: datos guardados (SQL 43, `rrhh_aus_nov` y `rrhh_aus_liq`).** Al abrir la solapa se cargan solos las novedades y los liquidados guardados; al subir un Excel aparece «Guardar lo cargado» (solo con permiso de Editar en Liquidación) y reemplaza lo anterior (se inserta lo nuevo y recién después se borra lo viejo). Se guardan solo los legajos con HSTRA y, de los liquidados, los conceptos del catálogo o del glosario; no los Excel, ni nombres, ni C.U.I.L. Limitación: si más adelante se agrega al glosario un concepto liquidado que no estaba, hay que volver a subir el Excel de liquidados para que entre.
- **Ausentismo: cortes con feriados y vacaciones en 18 % / 24 %** (antes 10 / 18); sin ellos siguen 6 / 10. Los usa quien no tenga parámetros guardados: quien ya guardó los suyos los conserva y los cambia en «Glosario y semáforo». Son una decisión de administración, no un estándar externo.
- **Licencia larga:** columna «Lic. larga» en «Por persona»: racha de 30 días corridos o más (parámetro editable) de enfermedad, ART o maternidad en el período; días separados por hasta 4 días corridos (fin de semana o feriado) se unen. Solo marca: esas horas siguen contando en el %. En tablet se oculta «% últimos 3 meses» para que entre sin scroll.
- **Validación contra el tablero de Control de personal de Tango (jornaleros, 01/04/2025 al 30/11/2026): NO se pudo reconciliar.** Tango trabaja desde fichadas y las horas normales reales no coinciden con las horas trabajadas (HSTRA) de las novedades; su «Ausentismo» % no se pudo identificar como horas ni como días. Para validar hace falta comparar legajo por legajo (exportar la solapa «Legajos» del tablero).
- **Ausentismo: el guardado pasó a bloques (SQL 44, `rrhh_aus_datos`).** El modo del SQL 43 (una fila por novedad, ≈ 15.500) hacía lenta la lectura al abrir la pantalla (la compuerta de permiso se evalúa fila por fila; causa supuesta, no medida en la base real). Ahora cada bloque lleva hasta 2.000 renglones en un arreglo json y se leen ≈ 10 filas. El SQL 44 migra lo ya guardado. Las tablas `rrhh_aus_nov` y `rrhh_aus_liq` del 43 quedan sin uso y se pueden borrar.

### Ausentismo: criterio de referencia y tipo de pago (diciembre 2026)
- **Tango NO es la vara.** El tablero de Control de personal de Tango toma solo lo que pasa por Control de personal (partes y fichadas) y no ve lo que RRHH carga desde Sueldos (vacaciones, descansos, licencias justificadas, feriados liquidados): lo cuenta como ausencia sin justificar. Por eso no se busca igualar su número: se define aquí cómo llegar al resultado que se quiere ver, con lo que de verdad se liquidó.
- **Pendiente con RRHH:** que no carguen nada más por Sueldos y que todo pase por Control de personal (para eso es esta app: datos prolijos). Anotado como duda 19 y 20 del Excel «Dudas para RRHH».
- **Pendiente con RRHH (duda 21):** en el «Detalle de licencias» de Tango (planilla de edición masiva) unos tramos tienen la fecha de novedad distinta del «desde» (hasta 19 días antes, uno 29 después) y hay vacaciones y maternidad cargadas directo como novedad, sin licencia. Ausentismo reparte los días desde la fecha de la novedad, así que esos casos pueden caer en otro mes. Falta confirmar el proceso (¿solo Licencias y novedad generada, o también a mano?) con un caso de prueba. Hipótesis de la app, no verificada: la licencia es el origen y la novedad se genera (A generar → Transferido). Los casos concretos están en el Excel «Dudas para RRHH», no en el repo.
- **Licencias y Control de personal (manual de Tango, Astor 19.01; la versión instalada es más nueva, verificar):** (1) Sueldos · Planificación de vacaciones: «Fecha de Novedad: se recomienda que esté contenida en ese tramo»; el tramo genera la novedad solo en estado «Definitivo». (2) Sueldos · Detalle de licencias es opcional; estado «A generar» = lo toma «Generación automática de novedades», que lo deja en «Transferido»; las licencias también pueden generarse desde Planificación de vacaciones. (3) **Detalle de licencias → Control de personal: sí**, si el código de novedad (Novedades de licencias) tiene marcado «Control de personal» en «Módulos que afecta», tiene concepto de justificación y el parámetro «Considera licencias como previsión de ausencias» de Control de personal está en Sí; los partes quedan «Ausente por licencia» y la licencia tiene prioridad sobre la previsión de ausencia del mismo día. (4) **Previsión de ausencias → Detalle de licencias: no está documentado** (la previsión tiene menor prioridad y no crea la licencia). (5) Recomendación del manual: si Control de personal toma las licencias de Sueldos, generar las novedades por licencia en Sueldos, no desde Control de personal, porque ahí pueden salir menos días (solo los días con horario). (6) En los datos de la empresa, vacaciones y maternidad están en Detalle de licencias (en días) y la ART entra como horas diarias; ninguna ART figura como licencia. Pendiente: confirmar la configuración real (parámetro y módulos que afecta) y probar un caso. Anotado como duda 22 del Excel «Dudas para RRHH» (propuesta de la app: ART en Previsión de ausencias, vacaciones y maternidad en Licencias).
- **Horas trabajadas vs Tango (un legajo de control):** las horas de jornal (HSTRA) quedan ≈ 5 % por encima de las «horas normales reales» de Tango. Las horas extra NO están en HSTRA: se cargan aparte (códigos HRSEX1/HRSEX2, hoy fuera del cálculo). Una primera lectura que sumaba extras a las normales «cerraba» por casualidad y fue descartada. Causa de la diferencia del 5 %: sin determinar (¿horas en fichadas no computadas, feriados, ajustes por Sueldos?).
- **Definición del %** (la nuestra): horas pagadas no trabajadas ÷ horas pagadas, con tildes para vacaciones/descansos, feriados y licencia ART. No se busca reproducir el % de Tango (su fórmula no está confirmada).
- **Tipo de pago en el padrón** (`rrhh_empleados.tipo_pago`): se carga desde el export «Condición» de Tango (el archivo con nombres no va al repo) y se edita en Legajos → Editar. Ausentismo excluye a los mensualizados.
- **`mensual_desde`** (SQL 47): quien pasó de jornalizado a mensualizado se cuenta solo antes de esa fecha (el SQL 47 carga el único caso conocido, desde 2026-03-01).
- **`horas_dia`** (SQL 48): horas por día propias de un legajo (media jornada); Ausentismo las usa para pasar días a horas. El SQL 48 carga el único caso conocido (5 h). No cambia las novedades que ya vienen en horas.
- Padrón: se eliminaron legajos de prueba del padrón por pedido de RRHH; los legajos 1000 al 1003 son mensualizados.
- **Ausentismo: tilde «Incluir injustificadas y no pagadas»** (pedido: ver el ausentismo total, con o sin costo, y el que sí cuesta). Apagado (por defecto, no cambia los números ni los cortes 18/24 y 6/10): solo cuentan las ausencias pagadas. Encendido: horas injustificadas y no pagadas (licencia sin goce, excedencia, suspensión) suman arriba y abajo del %. Va también como parámetro «por defecto» en Glosario. Con el tilde encendido los cortes del semáforo quedan chicos: a definir si hace falta un juego de cortes aparte.
- **Ausentismo: criterio del semáforo (definido en diciembre 2026).** Los cortes son una **meta** (no un estándar externo ni un percentil): con vacaciones, descanso y feriados contados, verde ≤ 18 % y amarillo ≤ 24 %; sin ellos, verde ≤ 6 % y amarillo ≤ 10 %. Cada juego vale solo para su definición del %. Quien tuvo **licencia larga** (30 días corridos seguidos o más de enfermedad, ART o maternidad) va en **gris** y no suma en verde/amarillo/rojo; su % se muestra igual. No se recalcula su semáforo sin esas horas (no se implementó). Con el tilde de injustificadas se usan los mismos cortes: revisar con unos meses de datos. Revisión de metas: una vez por trimestre. La nota con este criterio está en «Glosario y semáforo».
- **Ausentismo, Apertura y costo: costo de las horas trabajadas (pedido de administración).** «Horas trabajadas» suma en pesos todos los haberes liquidados de los operarios que no son ausencia (horas, extras, antigüedad, presentismo, compensatorios, a cuenta de aumentos y demás); el costo de las ausencias es el de sus conceptos de hora. Se muestra «% s/ lo trabajado» por motivo y, abajo, el total de haberes, las **cargas sociales aparte** (contribuciones) y lo **sin tratamiento** (SAC, indemnizaciones, vacaciones no gozadas: no incluido). La clasificación sale del catálogo `rrhh_conceptos` (trata / grupo). Hay que volver a subir y guardar el «Resumen de conceptos liquidados» (ahora se guardan todos los conceptos de los operarios). Pendiente: comparar el total con la nómina real de jornaleros (no se verificó contra un total oficial).
- **Ausentismo lee la base (etapa 1, decidido en diciembre 2026):** novedades (`rrhh_novedades`) y liquidado (`rrhh_liquidacion_filas`) de la empresa **4H** de los meses que tienen lote (`rrhh_lotes`) se leen solos y **mandan sobre el Excel** en esos meses; el Excel (guardado o subido) pone el resto (el histórico aún no importado). 4H OC no entra. Solo entra lo que ya está en Delta (no las cargas pendientes). Una línea arriba dice de qué fuente sale cada mes. Del liquidado se traen solo los operarios (HSTRA o jornalizado en el padrón); el mes es el del lote (la base no guarda el «período liquidado» de cada renglón). Octubre 2026 coincidió renglón por renglón entre Excel y base; noviembre tenía el Excel más completo (faltaban unos días en la base): reimportar el mes en «Importar de Tango». Etapa 2: a medida que se importe el histórico, sacar los dos botones de Excel y el «Guardar lo cargado». Riesgo a vigilar: con muchos meses en la base la lectura puede volverse lenta (como pasó con las 15.500 filas del paso 43); si pasa, guardar bloques derivados. Etapa 3 (más adelante): que la app emita 4H OC, efectivo y asientos con el formato de Tango para compararlos.
- **Ausentismo, Apertura: totales de nómina (SAC, indemnizaciones, adelantos y TOTAL del mes).** Al pie: haberes (trabajadas + ausencias), cargas sociales, SAC (conceptos cuya descripción empieza con «SAC»), indemnizaciones (agrupador INDEMNIZACION), adelantos de sueldo en neto (trata «excluir»: adelanto menos su descuento; se compensan en el tiempo), otros sin tratamiento (vacaciones no gozadas, gratificaciones, conceptos no catalogados) y TOTAL del mes = todo menos las retenciones al empleado (lo que se compara con lo gastado). Para eso la lectura de la liquidación ahora acepta también los tipos Aguinaldo, Contribuciones (las cargas hasta feb-2026 vienen con ese tipo) y Extraordinaria (rem. y no rem.); «Mensual» sigue afuera. Solo cuentan los operarios jornalizados de la pantalla: con «Solo activos» quedan fuera los egresados, y un legajo dado de baja del padrón o sin horas de jornal no entra; para conciliar con la nómina usar «Todos». Controlado contra el resumen de noviembre 2026 (convenio UOMRA): la diferencia con la nómina completa fue exactamente la de un legajo que no está en el padrón. Falta cargar al catálogo el concepto 41015 (SQL 50).

## $ Copar Admin y lo que sigue en efectivo (diciembre 2026)
- **«$ Copar Admin» (nueva pantalla, sección Costos, sin SQL):** por persona y mes, el copar de la escala salarial (grupo administrativo, columna «copar», valor del mes o el último anterior) contra lo pagado: concepto 55000 «Coparticipación Adm.» de la liquidación de 4H OC en Tango; en los meses sin liquidación OC, el efectivo histórico (grupo adm). Diferencia de hasta $ 1 = redondeo. **Verificado solo con datos inventados**, no contra la base real. Supuestos a confirmar: que la categoría de escala de cada administrativo es la de su ficha (categoría de escala o, si no, la de recibo) y que 55000 es todo el copar de administrativos (los de asiento individual también lo cobran por ese concepto).
- **Copar de operarios:** la pantalla «Copar operarios» ya compara el calculado contra lo liquidado en Tango; falta revisar con los datos de cada mes si coincide.
- **Pedido de administración, por hacer (un pull request cada uno, decisiones tomadas):** (1) **Beneficios** (hecho, `sql/rrhh_52_beneficios.sql` + solapa «Beneficios»): dos modos: «mismo valor para todos» (Combo Hogar, se descuenta; valor del mes, casilla «usa» y «bonificado» = lo usa sin pagarlo) e «importe por persona» (cochera, a favor; el importe depende de la zona donde vive, se sugiere el último de esa persona y se edita). Se pueden agregar otros beneficios con su signo y modo. Un mes sin guardar propone lo del último guardado. El impacto por persona es informativo: todavía NO se resta solo del copar/bonos de ninguna otra pantalla ni se compara con el concepto 55035 liquidado. (2) **Préstamos en efectivo**: otra solapa en Préstamos, distinta de la actual (adelantos por recibo); se sube el mayor de Tango (préstamos en pesos y en dólares) y las cuotas, el interés (en pesos, con %) y la cotización promedio (en dólares, blue) se registran en la app. (3) **Extras, sábados y feriados de mensualizados que no fichan**: definir cómo se cargan las novedades. Pendiente de cerrar antes de codear: cómo impacta el descuento de préstamos y beneficios en el efectivo de cada persona.


- **Préstamos en efectivo (decisiones de la conversación):** el mayor de Tango trae un renglón en pesos y otro en dólares por asiento, con su cotización (pesos ÷ dólares = cotización en los 133 pares del informe de prueba). Para lo pasado se toma la cotización de Tango; para lo nuevo, dólar blue promedio. Los deudores pueden ser terceros (p. ej. un proveedor al que se le prestaron dólares), no solo empleados: se identifican por el código y nombre de Tango. Hoy quedan 3 tipos: adelantos por recibo (solapa Préstamos actual), efectivo en pesos y efectivo en dólares.

- **Préstamos en efectivo (hecho: `sql/rrhh_53_prestamos_efectivo.sql` + solapas «Préstamos en pesos» y «Préstamos en dólares» dentro de «Préstamos»):** se sube el Excel «Detalle por auxiliar» de Tango (todas las hojas con las columnas del informe; pesos y dólares), se calcula el saldo por deudor sumando debe − haber (la columna «Saldo auxiliar» de Tango es por renglón, no acumulada) y se puede guardar (cada carga reemplaza a la anterior). Préstamo en dólares = cuenta con «USD»; el saldo en pesos se valúa con el dólar blue promedio del día (editable). Empleado = legajo o nombre en el padrón; el resto, tercero. **Falta:** registrar cuotas e intereses en la app, y que el descuento impacte en el efectivo de la persona (pendiente de definir con administración).

- **Extras, sábados y feriados de mensualizados que no fichan (hecho: `sql/rrhh_54_extras_mensualizados.sql` + solapa «Extras mensualizados»):** no los pide el empleado: los carga y autoriza a la vez el supervisor (permiso «Autorizar solicitudes» con Editar; dirección también) y RRHH los exporta en el formato de la plantilla «Novedades registradas» de Delta (una hoja por empresa) y los marca como pasados (permiso «Liquidación» con Editar). Códigos (los de las novedades reales de estos legajos): extra 50% → HRSEX1 (4H o 4H OC), sábado → SABADO (4H OC), feriado → FERIADO (4H OC). Sin topes de horas (solo cantidad > 0 y hasta 24); un mismo legajo, día y tipo no se carga dos veces. Todo por funciones de la base (`rrhh_extra_*`), la tabla no se toca directo. **Falta:** control de lo autorizado contra lo liquidado en las novedades registradas, el importe estimado (hay que definir cómo se paga la hora extra a un mensualizado), domingos y variantes montaje/posventa si hacen falta, y «Mi día» para administrativos con su propio correo (solo para licencias; las extras siguen cargándolas los supervisores).

- **Menú de Préstamos:** una sola entrada del menú con tres solapas adentro (`js/rrhh-vista-prestamos-hub.js`): Adelantos por recibo de sueldo (la pantalla de siempre, sin cambios), Préstamos en pesos y Préstamos en dólares (la carga del Excel de Tango se comparte entre las dos). Pedido de administración: no sumar más entradas al menú.

- **Efectivo mensualizados (una sola entrada del menú):** solapas Coparticipación (Copar Admin de siempre), Horas extra y feriados (la carga del supervisor), Beneficios y Liquidación (`js/rrhh-efectivo-mens.js`, `js/rrhh-vista-efectivo-mens.js`; reemplaza las entradas sueltas «$ Copar Admin», «Extras mensualizados» y «Beneficios»). Solo para ver por pantalla: sin informe formal.
  - Liquidación = copar de la escala + extras/sábados/feriados + beneficios, redondeado hacia arriba al millar. Base = sueldo del recibo + copar de la escala (sin presentismo ni antigüedad); hora extra 50% = base × 0,0075 por hora, sábado = base × 0,06 por día, feriado = base × 0,08 por día. Fórmulas derivadas de liquidaciones de Tango de octubre (tres personas, al centavo); la pantalla las compara con lo que Tango liquidó cuando ese mes está importado. Si algún mes difiere, revisar acá antes de pagar.
  - Las extras de efectivo (extra 50% efectivo, sábado, feriado) ya NO van a Delta: solo la «Extra 50% (recibo)». Adelantos: el cálculo ya los admite (hoy ninguno).
  - Falta: legajos 1000 a 1003 (pagos fijos propios, sin escala administrativa: figuran «Sin escala» y la columna Tango muestra la diferencia), domingo, medio jornal de feriado (operarios), operarios (copar por ventas proyectadas, jornales), propuesta de IPC para la actualización trimestral de la escala (diciembre), y la carga de novedades por recibo.
- **Mensualizados solo en efectivo (legajos 1000 a 1003):** viven en Escalas salariales (administrativos) con una «categoría» por persona (LEG1000…) y solo la columna Copar (sueldo de recibo vacío; SQL 56 relaja el check). Se actualizan con el IPC trimestral como el resto. OSDE y Monotributo son beneficios a favor de la persona (importe por persona, a mano). Los montos reales se cargan por fuera del repo.
- **Beneficios en sub-solapas:** Resumen (persona × beneficio, con totales) + una solapa por beneficio (Combo Hogar, Cochera, Viáticos - Transporte Público, OSDE, Monotributo, Adicionales). El valor del Combo Hogar y la historia por mes se ven arriba de cada solapa. SQL 57 renombra Combustible → Viáticos y Adicional Formica → Adicionales. El histórico (mayo a septiembre) se cargó desde la liquidación de Tango, por fuera del repo.

## Liquidación efectivo mensualizados — base de las extras (corregida)
- La base de sábados, feriados y horas extra es el **bruto de recibo (sueldo de la escala ÷ 0,83) + copar**, no el sueldo de recibo + copar. Verificado con noviembre contra lo liquidado por RRHH: coincide al centavo en todas las personas con extras y el total del mes cierra.
- El adelanto de coparticipación se maneja como un beneficio que resta (SQL 58). Queda previsto el campo `bonos` (bono de proyecto) en `RRHHEfectivoMens.calcular`: falta conectarlo con la solapa «Bonos de proyecto».
