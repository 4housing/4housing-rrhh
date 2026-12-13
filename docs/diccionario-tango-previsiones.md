# Previsiones para Tango: diccionario (novedades, justificaciones y modelo JORNALIZA)

Fuente: capturas de Tango Control de personal 25.1 (modelo de integración con Sueldos **JORNALIZA**, dic-2026) y los Excel de «Novedades» y «Conceptos de justificación». Es configuración, no datos de personas.
El Excel completo (34 novedades, 30 justificaciones, el modelo y las dudas) se arma aparte para la reunión con RRHH. **Sin verificar:** la solapa «Generales» de «Horas no trabajadas por concepto» (no se vio) y lo que hace Tango con los conceptos que no están en el modelo.

## Qué cargar en Tango antes de subir el .txt de fichadas
1. Previsiones de **ausencias** (Control de personal → Novedades): concepto + desde/hasta fecha.
2. Previsiones de **anormalidades**: concepto + desde/hasta fecha y desde/hasta hora.
3. **Vacaciones**: cargar los tramos y generar las novedades.
4. Recién ahí subir el .txt. Tango asigna SIN_AVISO a lo que no esté previsto (según el manual de Control de personal).
La pantalla «Previsiones para Tango» de la app lista lo autorizado por el supervisor y deja marcar lo ya cargado.

## Motivos que elige el operario en «Mi día» (= lo que el modelo ya exporta)
| Motivo | Previsión en Tango | Concepto | Novedad a Sueldos | Horario |
|---|---|---|---|---|
| Médico | Anormalidad | MÉDICO | MÉDICO | Sí (desde/hasta hora) |
| Enfermedad | Ausencia | ENFERMEDAD | HSENF | No (día entero) |
| Trámites | **Anormalidad** si lleva horas (lo habitual); Ausencia si es el día entero | TRAMITES | HSJUS (solo como ausencia: por horas no figura en el modelo) | Opcional (por defecto, horas) |

Solo RRHH: LIC_ART → LICART · DESCANSO → HSDESC · SIN_AVISO → HSINJ · VACACIONES → VACJOR.

## Modelo JORNALIZA (lo que se ve)
- Horas normales (trabajadas, lun a vie) → HSTRA · Extras: EXTRA 50% → HRSEX1, EXTRA 100% → HRSEX2 · Horas por tarea: vacío.
- Horas no trabajadas por concepto: ENFERMEDAD→HSENF · VACACIONES→VACJOR · SIN_AVISO→HSINJ · LIC_ART→LICART · TRAMITES→HSJUS · DESCANSO→HSDESC (ausencias) · MÉDICO→MÉDICO (anormalidad).

## Dudas abiertas para RRHH
1. Conceptos que no están en el modelo (DUELO, EXAMEN, LIC_CUIFAM, LIC_GREMIA, LIC_MATRIM, LIC_NACIM, LIC_PATERN, LIC_MUDANZ, DO_SANGRE, TEMPORAL, TRANSPORTE, HSJUS, HSJUSVA, SANCION, COMPENSA, LIC_ENFERM, LIC_VACAC, MATRIMONIO): ¿qué novedad generan?
2. Solapa «Generales» de «Horas no trabajadas por concepto».
3. VACACIONES figura «NO USAR» pero genera VACJOR.
4. Trámites por horas = previsión de anormalidad. En el modelo JORNALIZA, TRAMITES figura solo como ausencia (HSJUS): ¿hay que agregar la fila en Anormalidades para que genere novedad? (suposición: sin esa fila no la genera; verificar en Tango).
5. Familiar (LIC_CUIFAM) y avisos de varios días: hoy «Mi día» no los ofrece.
6. Duplicados «NO USAR» y matrimonio duplicado (MATRIMONIO / LIC_MATRIM).
7. Modelo de mensualizados (no visto).
