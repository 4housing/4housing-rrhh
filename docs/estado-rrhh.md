# Estado de RRHH en limpio (2026-11-29)

Resumen único de lo construido, lo decidido y lo que falta. Sin datos de personas ni de sueldos (el repo es público). Los detalles están en `docs/pendientes.md`, `docs/relevamiento-efectivo.md`, `docs/diccionario-fichadas-novedades.md`, `docs/cuestionario-rrhh.md` y `docs/mapa-rrhh.md`.

## 1. Objetivo
Que RRHH trabaje en un solo lugar: leer las fichadas, corregirlas y aprobarlas, generar el archivo limpio para Delta, cargar novedades y vacaciones, calcular lo que se paga en efectivo (sábados, feriados, extras de sábado y feriado, bonos, coparticipación, adicional de administrativos) y **validar lo liquidado** contra lo que registró la app.

## 2. Circuito
- **Formal (Tango Fichadas → Delta → recibo):** RRHH sube el `.txt` → la app calcula el parte de cada día → RRHH corrige, aprueba extras y resuelve anomalías → la app genera el `.txt` depurado (**sin sábados ni feriados**: esos se pagan en efectivo y Delta no se entera) → RRHH lo importa en Delta → se liquida → se pasan los informes y la app valida que coincida.
- **Efectivo (directo en la app):** sábados, feriados trabajados (además del feriado del recibo), extras de sábado y feriado, bonos de montaje, posventa y producción, coparticipación y el adicional mensual de administrativos. Las extras de lunes a viernes van por recibo.

## 3. Qué está construido (pantallas)
| Pantalla | Qué hace | Estado |
|---|---|---|
| Fichadas · Partes por día | Cálculo del parte por persona y día con el horario de cada legajo; panel para corregir; archivo depurado | Publicada |
| Fichadas · Aprobar extras | Aprobar, no aprobar o deshacer las extras, día por día o tildando varios; compacta para tablet | Publicada |
| Fichadas · Resolver anomalías | Fichada única, llegada tarde, salida temprana y **ausencias**: completar, justificar, rechazar o dejar injustificada; planilla para el supervisor. Justificar una ausencia carga la novedad para Delta | Publicada (necesita `rrhh_09`) |
| Fichadas · Calendario | Personas por días; extras con marca, columnas de ausentismo, extra 50 %, 100 % y sábado/domingo/feriado; columna y fila fijas | Publicada |
| Fichadas · Resumen | Por persona y período | Publicada |
| Novedades | Carga de novedades para Delta con el **código elegido de la lista habilitada**; Excel por empresa; marca de exportadas | Publicada (necesita `rrhh_07`) |
| Vacaciones | Saldos por año (se toman primero del más viejo, con acumulado), pedidos con aprobación del jefe y de RRHH, novedades VACJOR/VACM/VACMEN, control de integridad | Publicada (necesita `rrhh_08`) |
| Legajos | Alta original y última alta (editables), departamento, grupo, antigüedad y días del año por la escala de la ley | Publicada (necesita `rrhh_10`, `10b`, `10c`) |
| Selector de personas | Búsqueda por legajo, apellido o nombre en Vacaciones y Novedades | Publicado |
Ya existían: Importar informes, Costo por empleado y por mes, Bonos (libro histórico), Controles (F.931) y Asientos.

## 4. Decidido (confirmado por administración)
- Departamentos de Tango: 01 Admin y Finanzas, 02 Comercial, 03 Técnica, 04 Compras y Logística (**administrativos**) y 05 Operaciones (**operarios**).
- Aprobación de extras **por persona y día**, no global. Una ausencia **injustificada no necesita nada en Delta** (esas horas no se computan); solo se carga novedad cuando se justifica, con el motivo.
- Fichadas: bloque mínimo de vacaciones de **7 días corridos**; los días se cuentan corridos.
- Cargas sociales para comparar montajes: **25 % administrativos** (cobran mitad por recibo y mitad en efectivo) y **50 % operarios**.
- Bono de montaje: **20 % administrativos y 25 % operarios** del sueldo de la categoría por semana; sábado ×1,5 y domingo ×2.
- El presupuesto del proyecto está **en dólares**, se carga a mano al calcular, y el tipo de cambio es el dólar blue promedio de Compras → Índices.
- El IPC trimestral de administrativos se toma de Compras → Índices (administración fija desde qué mes rige).
- Alta original y última alta a la vista de RRHH para que las revise; es la base de las vacaciones.
- Los códigos de novedad se **eligen** de la lista de cada empresa (34 en 4H y 27 en 4H OC).

## 5. Con evidencia, a validar
- **Escala de vacaciones por antigüedad** (14 / 21 / 28 / 35 días): coincide con la planilla de RRHH en 27 de 36 legajos; el resto son ingresos del año (proporcional), saldos y adicionales por arreglo. A validar con el contador y el convenio.
- **Extras de lunes a viernes**: la app calcula 4,9 h más que lo liquidado en la 1.ª quincena de noviembre (3 legajos con diferencia, 4 con minutos sueltos). Ninguna regla simple de redondeo coincide con más del 83 % de los días; el resto parece ajuste manual de RRHH.
- **Feriados 9 y 11 en efectivo**: un monto por persona, que no varía con la hora de salida.
- **Saldos de Tango contra la planilla de RRHH**: el «sin planificar» coincide en 23 de 36; «disponible» solo en 9 de 36 (RRHH ajusta por fuera de Tango).
- **Tango sí suma los tramos anteriores** en la antigüedad total cuando están cargados; la nómina de RRHH tiene altas originales que Tango no tiene en 8 legajos.

## 6. Cómo se calcula el bono (fórmulas reales del archivo «Tango B – Implementación criterios de bono montaje»)
- **Administrativos (fuera de convenio):** divisor horario mensual 200, jornada 8 h, 22 días hábiles. Día hábil = bruto × 0,83 ÷ 22 + copar ÷ 22. Sábado (8 h al 50 %) y domingo (8 h al 100 %) sobre (bruto + copar) ÷ 200. **Semana de bono = (bruto × 0,83 + copar) × 20 %**; proporcional diario = semana ÷ 5. Semana de montaje con domingo libre = semana + 2 sábados; con domingo trabajado = semana + sábado + domingo.
- **Operarios (UOM, jornalizados):** divisor 192 (8 h × 24 días). Mensual neto = (jornal hora + adicional) × 192 × 0,83; semana = mensual ÷ 4; proporcional diario = semana ÷ 5; sábado = hora × 8 × 1,5; domingo = hora × 8 × 2. Misma regla de semana de montaje.
- **Convenio UOM, art. 69 (tareas fuera del lugar habitual):** el tiempo de viaje se paga al salario sin recargo; pasados los 6 días hábiles el domingo cuenta como jornada simple; gastos de traslado, alojamiento y alimentación a cargo de la empresa. Respalda que los días de viaje (ida y vuelta) se pagan.
- **Códigos de 4H OC para cargar el bono como novedades:** HABMTJ, SABMTJ, DOMMTJ, FERMTJ (montaje) y HABVTA, SABVTA, DOMVTA, FERVTA (posventa), en **días**, más SABADO y FERIADO.

## 7. Qué faltaba y qué trajo cada archivo (últimos)
Listados de novedades de cada empresa (códigos con descripción, clase y unidad), sueldos de administrativos (por categoría y período, con IPC; SAC; hojas de las personas con efectivo), sueldos UOM (liquidaciones por quincena, convenio, gratificación, ascensos) y el criterio de bono de Tango. Las planillas de sueldos se usarán para la solapa «Datos» (escalas, histórico y actualización); todavía no se analizaron en detalle.

## 8. Pendientes de administración
1. Correr en Supabase, en este orden: `rrhh_07`, `rrhh_08`, `rrhh_09`, `rrhh_10_legajos`, `rrhh_10b_carga_altas` y `rrhh_10c_legajos_1000` (los últimos dos se entregaron por fuera del repo).
2. Verificar en «Importar informes» que las novedades de noviembre de 4H y de 4H OC estén importadas (si no, volver a subirlas; la importación reemplaza el lote y no duplica).
3. Ver con RRHH el cuestionario (`docs/cuestionario-rrhh.md`): especialmente cómo ajustan las extras en Delta, cómo se pagan los feriados, la cantidad que lleva cada día de vacaciones, los reingresos con antigüedad reconocida y quién es jefe de quién.
4. Dar el permiso de «Editar» en configuración a la persona de RRHH para que ajuste las altas.

## 9. Próximos pasos propuestos
1. **Bonos de proyecto** (cálculo y comparación de costos con las fórmulas del punto 6, presupuesto en dólares, cotización tercerizada, evaluación, pagos y asiento).
2. **Datos**: escalas y sueldos (UOM, administrativos), IPC, cambios de categoría y su análisis.
3. **Validación de lo liquidado** (parte de Delta contra la app, y la liquidación contra las horas) y lectura de recibos.
4. **Vacaciones 3b**: acceso de empleados y jefes con cuenta Microsoft (usar el legajo del jefe de Tango).
