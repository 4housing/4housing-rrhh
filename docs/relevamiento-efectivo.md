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
