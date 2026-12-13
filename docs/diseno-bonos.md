# Diseño del módulo de bonos de proyecto (para revisar antes de programar)

Sin datos de personas ni de sueldos. Los ejemplos con números están **inventados**. Lo marcado **[a confirmar]** necesita respuesta antes de programar esa parte.

## 1. Qué resuelve
Antes de mandar gente a un montaje o posventa: calcular **cuánto cuesta hacerlo con personal propio** (bonos en efectivo + sueldos del período + días de descanso + cargas sociales), compararlo con el **presupuesto del proyecto (en dólares)** y con una **cotización tercerizada**, y dejar eso registrado. Después del montaje: evaluar, pagar el bono y generar el asiento.

## 2. Circuito en la app
1. **Armar el bono:** proyecto, tipo (montaje o posventa), empresa, presupuesto en USD, tipo de cambio, si se puede trabajar sábado y domingo en ese proyecto, y la cotización tercerizada si la hay.
2. **Cargar la planificación:** producción manda un **Excel con un modelo fijo** (se les pasa el archivo `Modelo_Planificacion_Montaje.xlsx`): una fila por persona, elegida de una **lista desplegable** («legajo · Apellido, Nombre», así el nombre y el legajo siempre coinciden), con llegada, inicio en obra, fin en obra, salida y, si se sabe, horas extra estimadas. RRHH sube ese archivo y la app lo lee y valida (persona del padrón, fechas válidas y en orden, sin repetidos); los errores se muestran fila por fila. El modelo **no pide** D.N.I., fecha de nacimiento, nacionalidad ni C.U.I.L.
3. **Precálculo:** la app cuenta días de semana, sábados, domingos, feriados y de viaje de cada persona y calcula todo; muestra el costo total en pesos y en dólares, contra presupuesto y contra tercerizado, con la diferencia. Se puede ajustar (cambiar personas o fechas) y se recalcula. Se exporta a Excel.
4. **Aprobado:** queda fijado lo que se manda (se guardan los parámetros usados).
5. **Evaluación al volver:** un informe por persona con los cuatro criterios del documento de lineamientos (planificación 40 %, calidad 40 %, herramientas 10 %, compromiso 10 %); calcula el porcentaje del bono que corresponde. Pesos editables.
6. **Pagos:** hasta cuatro pagos por persona, con saldo, igual que la planilla actual.
7. **Asiento:** a costo de mercadería vendida y al proyecto, con la estructura del módulo de Asientos.

## 3. Cálculo (fórmulas de «Tango B – criterios de bono montaje»)
**Administrativos** (departamentos 01 a 04): base = bruto de recibo × 0,83 + copar.
- Semana de bono = base × **20 %**; diario = semana ÷ 5.
- Sábado = (bruto + copar) ÷ 200 × 8 × 1,5; domingo = (bruto + copar) ÷ 200 × 8 × 2.
- Semana de montaje con domingo libre = semana + 2 sábados; con domingo trabajado = semana + sábado + domingo.

**Operarios** (departamento 05, UOM): mensual neto = (jornal hora + adicional) × 192 × 0,83.
- Semana de bono = mensual ÷ 4 (el 25 %); diario = semana ÷ 5.
- Sábado = jornal hora × 8 × 1,5; domingo = jornal hora × 8 × 2. Misma regla de semana de montaje.

**Bono de una persona** (como en el libro de cálculo actual) = (días de semana ÷ 5) × semana + sábados × valor de sábado + domingos × valor de sábado (si el proyecto marca «fin de semana») + domingos × valor de domingo (solo si se marca «domingo adicional») + feriados × valor de domingo + horas extra × valor hora × 1,5. Los días se cuentan **desde la llegada hasta la salida, ambos incluidos** (así entran los días de viaje). Cada persona puede quedar **«sin bono»** (el libro actual pone cero a algunas personas, por ejemplo coordinación).

**Costo con personal propio** = bonos + sueldos de los días laborables + días de descanso (días de semana ÷ 5, hacia abajo, por el sueldo diario) + cargas sociales (25 % de sueldos más descanso en administrativos y 50 % en operarios; editables). En dólares = pesos ÷ tipo de cambio.

**Valores según el libro** (los que implementa la app): administrativo, neto mensual = bruto × 0,83 + copar y neto diario = ese valor ÷ 22; operario, neto diario = (jornal × 9 + adicional × 8) × 0,83 y neto mensual = neto diario × 22. Semana de bono = neto mensual × 20 % (administrativo) o × 25 % (operario); sábado = neto diario × 1,5; domingo = neto diario × 2; valor hora = neto diario ÷ 8.
**Ejemplo inventado, administrativo:** bruto 1.000.000 y copar 500.000 → neto mensual 1.330.000, semana de bono 266.000, neto diario 60.455, sábado 90.682, domingo 120.910.
**Ejemplo inventado, operario:** jornal 5.000 y adicional 100 → neto diario 38.014, neto mensual 836.308, semana 209.077, sábado 57.021, domingo 76.028.

**Diferencia con «Tango B»:** el archivo de implementación en Tango calcula distinto el sábado (administrativos: (bruto + copar) ÷ 200 × 8 × 1,5, sin el 0,83) y la semana de los operarios ((jornal + adicional) × 192 × 0,83 ÷ 4). La app sigue el **libro**, porque se verificó contra un bono real (punto 7); si querés que siga Tango B, se cambia en un solo lugar.

## 4. Datos y tablas (sin sobrecargar)
- **Se reutilizan** `rrhh_bonos` y `rrhh_bonos_persona` (el libro histórico ya cargado): se les suman columnas (estado, presupuesto en USD, tipo de cambio, empresa, parámetros usados, fechas de planificación, días contados, evaluación). El histórico no se toca.
- **Una tabla nueva de pagos** (hasta cuatro por persona) y **una de escalas** (categoría, vigencia, sueldo de recibo, copar, jornal hora y adicional). Las escalas son la base de la solapa «Datos» y sirven también para costos; se cargan de las planillas de sueldos.
- Feriados: ya existen. Departamentos y grupo (operario o administrativo): de los legajos. Tipo de cambio: ver pregunta 6.
- Permisos: sección «costos» (la de bonos hoy). No se guardan D.N.I., C.U.I.L., domicilio ni datos bancarios.

## 5. Pantallas (tablet y computadora)
Lista de bonos (con el histórico) → ficha del bono con solapas: Datos, Personal, Precálculo, Evaluación, Pagos y Asiento. Tablas compactas, persona fija a la izquierda, botones de acción al inicio, selector de personas, códigos elegidos de la lista.

## 6. Preguntas para cerrar antes de programar
*Respondidas por el libro de cálculo (a confirmar solo si cambia algo):* el sueldo diario es el neto (administrativos: (bruto × 0,83 + copar) ÷ 22; operarios: (jornal × 9 + adicional × 8) × 0,83); los días de viaje cuentan como días de semana porque se cuentan desde la llegada hasta la salida; los feriados se valoran como domingo; las horas extra se estiman con el valor hora × 1,5.

1. **Escalas:** ¿las cargo de «Sueldos Adm» y «Sueldos UOM» y quién las actualiza cada vez que hay aumento (paritaria o IPC)? ¿Una vigencia nueva por mes?
6. **Tipo de cambio:** ¿se carga a mano en cada bono, o la app lo toma del dólar blue de Compras → Índices (hace falta una función de solo lectura sobre esa tabla)? **[a confirmar]**
7. **Evaluación:** ¿cada criterio se califica de 0 a 100 %? ¿El bono pagado es el calculado × (40 % planificación + 40 % calidad + 10 % herramientas + 10 % compromiso)? ¿Quién califica cada criterio? **[a confirmar con RRHH]**
8. **Numeración:** ¿los bonos nuevos siguen la numeración del libro (43, 44…)? ¿Un bono por proyecto o uno por semana de montaje?
9. **Asiento:** cuentas de costo de mercadería vendida y proyecto, y contra qué caja o cuenta se paga.
10. **Cotización tercerizada:** ¿en dólares y por proyecto completo? ¿Se compara el total o también por concepto?
11. **Libro o Tango B:** ¿qué fórmulas de sábado y de semana de operarios rigen? (ver la diferencia en el punto 3).
12. **«Sin bono»:** ¿quiénes no cobran bono (por ejemplo coordinación) y cómo se decide?
13. **Fin de semana y domingo adicional:** en el libro hay dos interruptores («trabajan sábado o domingo» y domingo al valor de domingo). ¿Se deciden por proyecto?

## 7. Verificación contra un bono real (hecha el 2026-11-29, en local)
Se cargaron en el motor las escalas y la planificación de un libro de Montaje (14 personas) y de uno de Posventa (3 personas) y se compararon con los números de esos libros:
- **Valores de semana, sábado y domingo:** coinciden en todas las personas.
- **Sueldos, días de descanso y cargas de administrativos y operarios:** coinciden **al peso** con el resumen del libro de Montaje.
- **Bono por persona:** coincide en todas salvo dos del libro de Montaje, a las que el libro les pone cero a mano (de ahí la opción «sin bono»); con esas dos en cero, el total de bonos y el costo total coinciden exactamente. En Posventa coinciden todas.
- **Conteo de días** desde la llegada hasta la salida: coincide con la hoja de planificación del libro.
Los datos reales quedaron solo en local (no están en el repo ni en los tests, que usan valores inventados).

## 8. Evaluación al volver (implementada con supuestos, a confirmar con RRHH)
Solapa «Evaluación» de Bonos de proyecto. Necesita `sql/rrhh_12_bonos_evaluacion.sql`.
- Cada persona recibe una nota de **0 a 100** en los cuatro criterios del documento de lineamientos (planificación 40 %, calidad 40 %, herramientas 10 %, compromiso 10 %). Los pesos se pueden cambiar por proyecto y deben sumar 100.
- **% del bono = promedio ponderado de las notas**; **bono a pagar = bono calculado × %**. Sin las cuatro notas la persona figura «sin evaluar» y su bono no entra en «a pagar».
- Hay un campo de observaciones por persona. Quedan registrados quién y cuándo cargó la nota.
- **Supuestos sin confirmar:** escala 0–100; una nota por persona (no por equipo); se aplica a todo el bono calculado; sin puntaje mínimo; la rúbrica de Aulas («1 día de descuento por casa hasta 4 desvíos», «hasta 8 desvíos insalvables») **no se interpretó**: hoy el evaluador pone la nota a mano. Preguntas EV1–EV7 y TC1–TC2 del Excel de pendientes.
