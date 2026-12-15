# SQL de RRHH — cuál es el vigente

Todo se corre **a mano** en el SQL Editor de Supabase (regla 2 de Pablo). Primero el SQL, después el HTML.

## Esquema oficial (el que queda)
Orden: `06_rrhh_reemplazo.sql` → `rrhh_00_sector.sql` (opcional) → `rrhh_01_tablas.sql` → `rrhh_02_catalogo_conceptos.sql`.

| Archivo | Qué hace |
|---|---|
| `06_rrhh_reemplazo.sql` | Borra el esquema provisorio. **Se frena solo** si hay datos cargados o si el oficial ya está instalado. |
| `rrhh_00_sector.sql` | Agrega `'rrhh'` a `sector_portal` si falta (hoy ya existe: no hace nada). |
| `rrhh_01_tablas.sql` | 11 tablas, permisos por sección (`liquidacion`, `costos`, `config`; sin lista guardada no se ve nada), RLS e importación. |
| `rrhh_02_catalogo_conceptos.sql` | Catálogo de 111 conceptos (tratamiento y prorrateo). 15 quedan PENDIENTES (`trata` nula: bloquean el cierre). 1602 y 6501 se cargaron como costo el 2026-11-09. No pisa lo editado a mano. |
| `rrhh_03_lectura_planificacion.sql` | Función de SOLO LECTURA `rrhh_planificacion_mes('AAAA-MM')`: devuelve en un json el detalle diario, la no disponibilidad, los feriados y la supervisión de planificación. Solo para dirección o quien tenga Ver en «costos». No devuelve costos, presupuestos ni nombres. |
| `rrhh_04_lineas_propias.sql` | Aguinaldo y bajas como líneas propias. |
| `rrhh_05_bonos.sql` | Bonos de proyecto (histórico): `rrhh_bonos`, `rrhh_bonos_persona` y `rrhh_importar_bonos()`. Sección «costos». |
| `rrhh_11_bonos_proyecto.sql` | Bonos de proyecto (precálculo): `rrhh_escalas` (las carga RRHH), `rrhh_bonoproy`, `rrhh_bonoproy_persona` y la función de solo lectura `rrhh_tc_blue_promedio(desde, hasta)` (dólar blue de Compras). Sección «costos». Probado en un Postgres temporal con stubs, no contra la base real. |
| `rrhh_12_bonos_evaluacion.sql` | Evaluación de bonos de proyecto: pesos de los 4 criterios y notas por persona (solo agrega columnas). |
| `rrhh_13_escalas_categoria.sql` | Escalas por categoría y mes (`rrhh_escala_categoria`) y `rrhh_empleados.categoria_escala`. Los valores se cargan desde la pantalla, no desde el archivo. |
| `rrhh_14_categorias_tango.sql` | Catálogo de categorías de Tango (`rrhh_categorias_tango`): la escala usa el código de Tango y la app controla el valor de Tango contra la escala vigente. |
| `rrhh_15_adicional_operarios.sql` | Adicional por hora de operarios por categoría y mes (`rrhh_adicional_hora`, tabla AACFA del libro de bonos). Los valores se cargan desde la pantalla. |
| `rrhh_16_proyectos_y_presentismo.sql` | Función de solo lectura `rrhh_proyectos()` (instructivos de fabricación de Compras, auxiliar 03, habilitados) y la columna `presentismo` de la escala por categoría. |
| `rrhh_17_ipc_indice.sql` | Función de solo lectura `rrhh_ipc_indice()`: índice IPC nacional por mes de Compras → Índices, para proponer el aumento trimestral de administrativos. |
| `rrhh_18_copar_operarios.sql` | Copar de operarios: proyección de facturación (`rrhh_copar_base`), estado y tipo de cambio por mes (`rrhh_copar_mes`), coeficientes por categoría (`rrhh_copar_coef`) y la función de solo lectura `rrhh_tc_blue_dia(fecha)`. |
| `rrhh_19_copar_cierre_y_tc_promedio.sql` | Copar de operarios: cierre de mes (un mes cerrado no se modifica, lo hace cumplir RLS), orden y fecha de inicio de los renglones de la proyección, y el tipo de cambio propuesto como dólar blue promedio del día. |
| `rrhh_20_copar_total_contrato.sql` | Copar de operarios: el TOTAL en dólares de cada renglón de la proyección (`rrhh_copar_linea`), para controlarlo contra la suma de sus meses. |
| `rrhh_21_bonos_mes.sql` | Bonos del histórico: en qué mes se contabilizó cada bono (`rrhh_bonos_mes`, según «Resumen bonos»). Solo la tabla; los montos reales se cargan aparte, a mano. |
| `rrhh_22_efectivo_hist.sql` | Efectivo histórico: lo cobrado en efectivo por persona y mes en los meses sin hoja OC (hojas Admin, Ope y Gcia), con `rrhh_importar_efectivo()` que reemplaza el mes. Solo legajo e importe. |
| `rrhh_23_concepto_familia.sql` | «Costo por concepto»: la familia que administración asigna a cada concepto (si no quiere la de por defecto). Sin importes ni datos personales. |
| `rrhh_24_carga_familias.sql` | «Costo por concepto»: carga inicial de la familia de cada concepto, validada por administración (solo números de concepto y nombres de familia). |
| `rrhh_25_motivos.sql` | Catálogo de motivos (`rrhh_motivos`) para resolver anomalías y corregir fichadas; se administra desde el botón «Motivos» de Fichadas. Sin datos personales. Sin correrlo, la pantalla usa una lista de arranque. |
| `rrhh_26_feriado_nqn.sql` | Feriado que no rige en Neuquén: agrega 2026-11-11 a `noFeriados` del horario HOR_NQN (el 11/11 fue feriado de CABA y Buenos Aires). Sin datos personales. |
| `rrhh_27_categorias.sql` | Catálogo unificado de categorías (`rrhh_categorias`: recibo y efectivo, grupo y familia) y dos categorías por persona (`categoria_recibo`, `categoria_efectivo`). Solo códigos y nombres de categorías, sin sueldos ni personas. |
| `rrhh_28_escalas_cierre.sql` | Cierre mensual de escalas: tabla `rrhh_escala_cierre` (quién aprobó qué mes, con qué % de IPC y redondeo), disparadores que impiden modificar un mes cerrado y la función `rrhh_escala_cerrar` (guarda los valores del mes y lo cierra en una sola operación). Correr ANTES de publicar la pantalla nueva de Escalas. |
| `rrhh_29_categoria_mix.sql` | Catálogo de combinaciones posibles «categoría de recibo + categoría de efectivo» (`rrhh_categoria_mix`) con grupo, familia y activo; la persona toma su grupo y familia de su combinación. Solo códigos de categoría, sin sueldos ni personas. Requiere rrhh_27. |
| `rrhh_30_mix_orden.sql` | Columna `orden` en `rrhh_categoria_mix`: el orden por defecto del catálogo de combinaciones (el de la lista de RRHH); las nuevas van al final. Requiere rrhh_29. |
| `rrhh_39_solicitudes_operario.sql` | Solicitudes del operario desde «Mi día»: `rrhh_vac_pedidos.origen`, tabla `rrhh_avisos_ausencia` y funciones `rrhh_op_solicitar_vacaciones`, `rrhh_op_avisar_ausencia`, `rrhh_op_mis_solicitudes`, `rrhh_op_cancelar` (siempre sobre el legajo logueado) y `rrhh_aut_listar` / `rrhh_aut_decidir` para el supervisor (sección nueva de permisos `autorizar`). Se corre a mano, después del 38 y antes de publicar. |
| `rrhh_40_motivos_tango.sql` | Motivos de los avisos de ausencia = conceptos de Tango (`medico`, `enfermedad`, `tramites`; los viejos se siguen aceptando) y marca `tango_cargado_en/por` para la pantalla «Previsiones para Tango». Se corre a mano, después del 39 y antes de publicar. |
| `rrhh_41_ausentismo_param.sql` | «Ausentismo»: tabla `rrhh_ausentismo_param` (clave/valor) con el glosario de novedades, horas por día y umbrales del semáforo. Sin datos de personas. Sin correrlo la pantalla usa los valores sugeridos pero no guarda cambios. |
| `rrhh_42_prestamos_mov.sql` | «Préstamos»: tabla `rrhh_prestamo_mov` con los movimientos ADELANTO/DESCADEL (fecha, legajo, nombre, tipo, importe) para no recargar el Excel cada vez. Son datos de sueldos: RLS `authenticated` con sección «liquidación» (ver = select, editar = insert/delete). Sin correrlo Préstamos funciona como antes (sin guardar). |
| `rrhh_43_ausentismo_datos.sql` | «Ausentismo»: tablas `rrhh_aus_nov` (novedades de los legajos con HSTRA: fecha, legajo, código, cantidad) y `rrhh_aus_liq` (renglones liquidados de esos operarios: legajo, mes, concepto, cantidad, importe) para no volver a subir los Excel. Datos de sueldos: RLS `authenticated` con sección «liquidación» (ver = select, editar = insert/delete). Sin correrlo Ausentismo funciona como antes (sin guardar). |
| `rrhh_44_ausentismo_bloques.sql` | «Ausentismo»: reemplaza el modo de guardar del 43. Tabla `rrhh_aus_datos` con bloques json de hasta 2.000 renglones (tipo `nov` = novedades, `liq` = liquidados) → abrir la pantalla lee ≈ 10 filas en vez de ≈ 15.500. **Pasa a bloques lo ya guardado por el 43** (no hace falta re-subir los Excel) y no borra las tablas del 43. Datos de sueldos: RLS `authenticated` con sección «liquidación» (ver = select, editar = insert/delete). Hay que correrlo antes de publicar esta versión. |
| `rrhh_45_tipo_pago_legajos.sql` | «Legajos»: carga el tipo de pago de 52 y 58 (mensualizado), que estaban en NULL (el 110 no se toca). Después se edita desde Legajos → Editar. |
| `rrhh_47_mensual_desde.sql` | «Legajos»: columna `rrhh_empleados.mensual_desde` (pasó de jornalizado a mensualizado) y la carga del legajo 110 (desde 2026-03-01). Ausentismo lo cuenta solo antes de esa fecha. |
| `rrhh_48_horas_dia.sql` | «Legajos»: columna `rrhh_empleados.horas_dia` (media jornada) y la carga del legajo 102 (5 h). Ausentismo pasa sus días a horas con esas horas. |
| `rrhh_49_borrar_ausentismo_43.sql` | Borra las tablas del 43 (`rrhh_aus_nov`, `rrhh_aus_liq`), ya sin uso. Solo corre si `rrhh_aus_datos` tiene datos. |
| `rrhh_50_catalogo_41015.sql` | Agrega al catálogo el concepto 41015 (gratificación no remunerativa de noviembre 2026) como costo. |
| `rrhh_38_mi_dia.sql` | «Mi día» del operario (celular): `rrhh_operarios_acceso` (usuario ↔ legajo, sin correo real ni teléfono), `rrhh_mi_legajo()`, `rrhh_mi_dia(desde, hasta)` (solo lo del legajo logueado: tarea asignada en Plani, ausencias, feriados; sin sueldos) y `rrhh_vincular_operario(legajo)`. Incluye instructivo para crear el usuario de prueba. Se corre a mano, antes de publicar `mi-dia.html`. |
| `rrhh_37_vac_plan.sql` | Vacaciones · «Plan anual»: `rrhh_vac_plan` (fecha base, días reconocidos, excluido), `rrhh_vac_tango_anios` / `rrhh_vac_tango_tramos` (copia del export mensual de Vacaciones de Tango) y la función `rrhh_vac_tango_reemplazar()` (reemplazo todo-o-nada). Se corre a mano, antes del deploy. |
| `rrhh_36_escala_cerrar_no_pisa.sql` | `rrhh_escala_cerrar()`: al aprobar un mes, un presentismo vacío no pisa el que ya había. Se corre a mano, antes del deploy. |
| `rrhh_35_legajo_historial.sql` | Tabla `rrhh_legajo_historial`: historial de cambios de los legajos (categoría, departamento, nombre, altas, egreso, grupo), solo lectura e inserción. Se corre a mano, antes del deploy. |
| `rrhh_34_escala_nqn_recibo.sql` | Escala NQN: agrega `hora_recibo`, `mejora_hora` y `presentismo_quincena` a `rrhh_escala_nqn` y deja `jornal_efectivo` opcional. Se corre a mano, después del 32 y antes del deploy. |
| `rrhh_33_empleado_grupo.sql` | Agrega `rrhh_empleados.grupo` (operario / operario_nqn / administrativo / direccion): el grupo se asigna a mano por persona en Legajos → Editar y manda sobre el deducido de la categoría. Se corre a mano, antes del deploy. |
| `rrhh_32_escala_nqn.sql` | Tablas de la solapa NQN de Escalas: `rrhh_escala_nqn` (jornal efectivo por mes) y `rrhh_escala_nqn_quincena` (totales por quincena, sin datos por persona). RLS `authenticated` con «costos». Se corre a mano, antes de subir el HTML/JS. |
| `rrhh_31_trainee_unificar.sql` | Unifica la categoría Trainee de administrativos en la escala (TRA de recibo y TRAINEE de efectivo son la misma): mueve las filas de TRAINEE a TRA. Se corre a mano, después de la consulta de control del encabezado. |

## Provisorio — reemplazado, NO volver a correr
`01_rrhh_esquema.sql`, `02_rrhh_rls.sql`, `03_rrhh_catalogo_seed.sql`, `04_rrhh_importacion.sql`, `05_rrhh_secciones.sql`.
Corridos en producción los cuatro primeros (el 05 nunca). Quedan en el repo como historia.
Correr `rrhh_01_tablas.sql` **encima** de ese esquema sin pasar por el 06 deja funciones rotas y políticas viejas activas
(quien tiene solo `ve_sueldos: true` seguiría viendo la liquidación).

## Estado en producción (Supabase `wcpkpwxhqdcdljfwzcmy`)
Corridos el 2026-11-08 (y `rrhh_03_lectura_planificacion.sql` el 2026-11-09, verificado con octubre): `06_rrhh_reemplazo.sql`, `rrhh_01_tablas.sql` y `rrhh_02_catalogo_conceptos.sql`
(`rrhh_00_sector.sql` no hizo falta: `'rrhh'` ya existía en `sector_portal`). Octubre 2026 importado desde la pantalla;
verificado contra el F.931: 4 lotes, 47 legajos y remuneraciones (Haberes 4H) idénticas a la declaración jurada.
| `rrhh_73_nqn_persona.sql` | Valores propios por persona y mes de Neuquén para «Efectivo Oper NQN»: jornal propio (si no es el de la escala) e importe fijo por sábado. Sin datos en el archivo (se cargan desde la pantalla). RLS `authenticated` con «costos». Se corre a mano, antes del deploy. |
| `rrhh_74_nqn_gratificacion.sql` | Agrega `gratificacion` a `rrhh_nqn_persona`: la gratificación por liquidación final de Neuquén, cargada a mano por persona y mes. Sin datos en el archivo. Se corre a mano, antes del deploy. |
| `rrhh_75_catalogo_50000_no_remunerativo.sql` | Pasa 50000 (vacaciones no gozadas) y 50010 (SAC s/vacaciones no gozadas) de «Haberes» a «No Remunerativo», como vienen en Tango: corrige «Remuneraciones» en Controles. No cambia el tratamiento. Sin importes ni datos personales. Se corre a mano, antes del deploy. |
| `rrhh_76_catalogo_91000.sql` | Carga el concepto 91000 (Devolución Imp. Ganancias) en el catálogo con tratamiento «excluir» (no es un gasto: se retuvo y se compensó contra lo pagado a AFIP/SUSS). Sin importes ni datos personales. Se corre a mano, antes del deploy. |
| `rrhh_77_f931_rem2.sql` | Agrega `rem2` («Suma de Rem. 2») a `rrhh_f931`: Controles compara Remuneraciones contra Rem. 2 (sin tope) cuando está cargada. Columna opcional; los meses anteriores siguen comparando contra Rem. 1. Sin importes ni datos personales. Se corre a mano, antes del deploy. |
| `rrhh_78_catalogo_55017_55031.sql` | Catálogo: 55017 «Sábado NQN» (COPAR) y 55031 «Feriado trabajado 1/2 J» (SUELDO) en 4H_OC, tratamiento costo. Sin esto «Costo por empleado» los marca sin catalogar y frena el cierre. |
| `rrhh_79_conciliacion_efectivo.sql` | Tabla `rrhh_conciliacion_efectivo` (mes, grupo, personas, total app, total Tango): cada solapa de efectivo guarda su total al calcular y «Controles › Conciliación del mes» lo compara. Sin importes por persona. |
| `rrhh_80_bonos_pedidos.sql` | Flujo de pedidos de Bono de Montaje/Postventa: el supervisor informa, RRHH autoriza y se genera la conformidad. 5 tablas (`rrhh_bono_parametros`, `…_pedidos`, `…_pedido_lineas`, `…_pedido_importes`, `…_pedido_hist`) y funciones `rrhh_bono_enviar/autorizar/rechazar/anular/calcular`. Secciones nuevas `bonos_carga` (supervisor) y `bonos_autoriza` (RRHH); el SQL trae al final un ejemplo para otorgarlas. Correr después de `rrhh_01_tablas.sql` (hoy es el último: 80); idempotente. **Correrlo antes de subir el HTML.** |
| `rrhh_81_efectivo_app.sql` | Tabla `rrhh_efectivo_app` (mes, legajo, grupo, costo, cuenta RRHH, bono, adelantos, total): desde diciembre 2026 el efectivo lo emiten las solapas de efectivo y se guarda por persona; «Costo por empleado», «Guardar costo del mes» y la Conciliación lo leen de ahí. Sin datos cargados (solo esquema). **Correrlo antes de subir el HTML.** |
| `rrhh_82_beneficio_grupo.sql` | `rrhh_beneficio_mes` pasa a ser por grupo (`mens`/`ope`): cada grupo guarda y confirma sus propios beneficios del mes. Copia lo existente a los dos grupos. Sin importes por persona. **Correrlo antes de subir el HTML.** |
| `rrhh_83_beneficio_descuento_dias.sql` | Beneficio «Descuento por días no trabajados» (individual, signo −1): resta de lo que cobra la persona y cuenta como costo, no como adelanto. Sin importes. **Correrlo antes de subir el HTML.** |
