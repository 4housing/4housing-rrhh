/* ==========================================================================
   RRHH · bono de proyecto (montaje o posventa): días de cada persona, valor del bono y costo total de mandar gente con personal propio. Lógica pura, sin DOM ni base.
   El BONO se calcula con las fórmulas de Tango (conceptos 55015/55020 y 55025/55029; ver valores()); el COSTO (sueldo de los días, descanso y cargas) sigue el libro de cálculo
   (hojas Valores, Sueldos y Bonos). PARAMS.formula = 'libro' vuelve al cálculo anterior del bono; los parámetros (porcentajes, 0,83, 22 días, 9 horas, recargos, cargas) se pueden cambiar
   y se guardan con cada bono. Probado con datos inventados (test/bono-proyecto.test.js) y, en local, contra un bono real ya hecho.
   Las escalas (sueldo de recibo y copar de administrativos; jornal por hora y adicional de operarios) vienen de la solapa Datos / las planillas de sueldos.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHBonoProyecto = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** Parámetros por defecto (los del libro actual). pctSemana: 20 % administrativos y 25 % operarios. ccss: 25 % y 50 % (ver el criterio de cargas). */
  const PARAMS = { neto: 0.83, diasMes: 22, horasDiaOperario: 9, horasJornada: 8, pctSemana: { administrativo: 0.20, operario: 0.25 }, recargoSabado: 1.5, recargoDomingo: 2, recargoExtra: 1.5,
    ccss: { administrativo: 0.25, operario: 0.5 }, diasSemanaBono: 5, formula: 'tango' };
  const up = x => Math.ceil(x - 1e-9);                       // ROUNDUP(x, 0) de Excel para positivos (con tolerancia de redondeo de coma flotante)
  const N = x => (Number.isFinite(Number(x)) ? Number(x) : 0);

  /**
   * Valores de una categoría. esc: administrativo { bruto, copar } · operario { jornal, adicional }.
   * → { netoDiario, netoMensual, semana, sabado, domingo, valorHora }
   *   administrativo: neto diario = (bruto × 0,83 + copar) ÷ 22 · neto mensual = redondeo hacia arriba de (bruto × 0,83 + copar)
   *   operario: neto diario = (jornal × 9 + adicional × 8) × 0,83 · neto mensual = neto diario × 22
   *   semana de bono = neto mensual × 20 % (administrativo) o 25 % (operario) · sábado = neto diario × 1,5 · domingo = neto diario × 2 (hacia arriba) · valor hora = neto diario ÷ 8
   */
  function valores(grupo, esc, P) {
    P = P || PARAMS; const op = grupo === 'operario';
    const netoMensual = op ? ((N(esc.jornal) * P.horasDiaOperario + N(esc.adicional) * (P.horasDiaOperario - 1)) * P.neto) * P.diasMes : up(N(esc.bruto) * P.neto + N(esc.copar));
    const netoDiario = op ? (N(esc.jornal) * P.horasDiaOperario + N(esc.adicional) * (P.horasDiaOperario - 1)) * P.neto : (N(esc.bruto) * P.neto + N(esc.copar)) / P.diasMes;
    if (P.formula !== 'libro') {
      /* Fórmulas de Tango (conceptos 55015/55020 administrativos y 55025/55029 operarios), sin redondeos intermedios:
           administrativo: VALOR = 20 % de (efectivo + bruto × 0,83) por semana → día de bono = VALOR ÷ 5
           operario:       VALOR = jornal por hora × 9 × 0,83 por día (sin adicional)
         día hábil × 1 · sábado × 1,5 · domingo y feriado × 2. El neto diario (para el costo del sueldo de esos días) no cambia. */
      const dia = op ? N(esc.jornal) * P.horasDiaOperario * P.neto : (N(esc.bruto) * P.neto + N(esc.copar)) * P.pctSemana.administrativo / P.diasSemanaBono;
      return { netoDiario, netoMensual, diaBono: dia, semana: dia * P.diasSemanaBono, sabado: dia * P.recargoSabado, domingo: dia * P.recargoDomingo, valorHora: netoDiario / P.horasJornada };
    }
    return { netoDiario, netoMensual, semana: up(netoMensual * P.pctSemana[op ? 'operario' : 'administrativo']), sabado: up(netoDiario * P.recargoSabado), domingo: up(netoDiario * P.recargoDomingo), valorHora: netoDiario / P.horasJornada };
  }

  const iso = t => new Date(t).toISOString().slice(0, 10), utc = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  /**
   * Días de una persona entre la llegada y la salida (ambas incluidas, así se cuentan también los días de viaje): de semana (lunes a viernes), sábados y domingos.
   * feriados: fechas que caen de lunes a viernes dentro del período (se valoran además, como en el libro).
   */
  function contarDias(llegada, salida, feriados) {
    const out = { total: 0, semana: 0, sabados: 0, domingos: 0, feriados: 0 };
    if (!llegada || !salida || salida < llegada) return out;
    const fer = feriados instanceof Set ? feriados : new Set(feriados || []);
    for (let t = utc(llegada); t <= utc(salida); t += 86400000) {
      const f = iso(t), g = new Date(t).getUTCDay(); out.total++;
      if (g === 6) out.sabados++; else if (g === 0) out.domingos++; else { out.semana++; if (fer.has(f)) out.feriados++; }
    }
    return out;
  }

  /**
   * Bono de una persona. dias: { semana, sabados, domingos, feriados, horasExtra } · v: valores() · flags: { finDeSemana (domingos al valor de sábado), domingoAdicional (domingos también al valor de domingo) }
   * = (días de semana ÷ 5) × semana + sábados × sábado + domingos × sábado (si finDeSemana) + domingos × domingo (si domingoAdicional) + feriados × domingo + horas extra × valor hora × 1,5
   */
  function bonoPersona(dias, v, flags, P) {
    P = P || PARAMS; flags = flags || {};
    const semana = (N(dias.semana) / P.diasSemanaBono) * v.semana, sabados = N(dias.sabados) * v.sabado + (flags.finDeSemana ? N(dias.domingos) * v.sabado : 0),
      domingos = flags.domingoAdicional ? N(dias.domingos) * v.domingo : 0, feriados = N(dias.feriados) * v.domingo, extras = N(dias.horasExtra) * v.valorHora * P.recargoExtra;
    return { semana, sabados, domingos, feriados, extras, total: semana + sabados + domingos + feriados + extras };
  }

  /**
   * Costo de una persona con personal propio: bono + sueldo de los días laborables (neto diario hacia arriba × días de semana) + días de descanso (un día por cada 5 de semana, hacia abajo)
   * + cargas sociales (porcentaje del sueldo y del descanso). → { bono, sueldo, descanso, ccss, total } · o.sinSueldo = true: solo el bono (no se cuenta sueldo, descanso ni cargas)
   */
  function costoPersona(grupo, dias, v, bono, P, o) {
    P = P || PARAMS;
    if (o && o.sinSueldo) return { bono: bono.total, sueldo: 0, descanso: 0, ccss: 0, total: bono.total };      // p. ej. administrativos, si se decide que su sueldo no es un costo adicional del montaje (trabajan igual, acá o allá)
    const dia = up(v.netoDiario), sueldo = N(dias.semana) * dia, descanso = Math.floor(N(dias.semana) / P.diasSemanaBono) * dia, ccss = (sueldo + descanso) * P.ccss[grupo === 'operario' ? 'operario' : 'administrativo'];
    return { bono: bono.total, sueldo, descanso, ccss, total: bono.total + sueldo + descanso + ccss };
  }

  /** Suma de varias personas por grupo y total; en dólares con el tipo de cambio; y la comparación contra el presupuesto y la cotización tercerizada (también en dólares). */
  function resumen(filas, o) {
    o = o || {}; const z = () => ({ bono: 0, sueldo: 0, descanso: 0, ccss: 0, total: 0 }), por = { administrativo: z(), operario: z() }, tot = z();
    for (const f of filas) { const g = f.grupo === 'operario' ? 'operario' : 'administrativo'; for (const k of Object.keys(tot)) { por[g][k] += f.costo[k]; tot[k] += f.costo[k]; } }
    const usd = o.tipoCambio > 0 ? tot.total / o.tipoCambio : null, cmp = (valor, base) => (valor == null || !(base > 0) ? null : { diferencia: base - valor, porcentaje: (base - valor) / base });
    return { porGrupo: por, total: tot, totalUsd: usd, contraPresupuesto: cmp(usd, o.presupuestoUsd), contraTercerizado: cmp(usd, o.tercerizadoUsd) };
  }
  /**
   * Evaluación al volver (supuesto a confirmar con RRHH): cada criterio con una nota de 0 a 100 y pesos que suman 100 (40 / 40 / 10 / 10 por defecto).
   * notas: { plan, calidad, herramientas, compromiso } (null = sin evaluar) · pesos: igual · → porcentaje del bono (0 a 1) o null si falta alguna nota.
   */
  const PESOS_EVAL = { plan: 40, calidad: 40, herramientas: 10, compromiso: 10 };
  function evaluar(notas, pesos) {
    pesos = pesos || PESOS_EVAL; const ks = Object.keys(PESOS_EVAL), tot = ks.reduce((s, k) => s + N(pesos[k]), 0);
    if (!notas || !(tot > 0) || ks.some(k => notas[k] == null || notas[k] === '' || !Number.isFinite(Number(notas[k])) || notas[k] < 0 || notas[k] > 100)) return null;
    return ks.reduce((s, k) => s + N(pesos[k]) * Number(notas[k]), 0) / tot / 100;
  }
  /**
   * Presupuesto de BONO (lo que el PM tiene en el costeo para bonos) contra el bono calculado, y el ajuste que haría falta para entrar.
   * bonoCalculado: suma de los bonos SIN ajustar, en pesos · presupuestoBonoUsd · tipoCambio · ajustePct: porcentaje aplicado hoy (0 a 100; 100 = sin ajuste)
   * → null si falta el presupuesto o el tipo de cambio; si no { presupuestoPesos, bonoCalculado, bonoAjustado, diferencia (presupuesto − bono ajustado, en pesos), diferenciaUsd, entra,
   *     pctMaximo: el mayor porcentaje (0 a 100, hacia abajo con un decimal) con el que el bono entra en el presupuesto; 100 si ya entra completo }
   */
  function ajustePresupuesto(bonoCalculado, presupuestoBonoUsd, tipoCambio, ajustePct) {
    const pre = Number(presupuestoBonoUsd), tc = Number(tipoCambio), calc = N(bonoCalculado);
    if (presupuestoBonoUsd == null || presupuestoBonoUsd === '' || !(pre >= 0) || !(tc > 0)) return null;
    const pct = ajustePct == null || !Number.isFinite(Number(ajustePct)) ? 100 : Math.min(100, Math.max(0, Number(ajustePct)));
    const presupuestoPesos = pre * tc, bonoAjustado = calc * pct / 100, dif = presupuestoPesos - bonoAjustado;
    const pctMaximo = calc > 0 ? Math.min(100, Math.floor(presupuestoPesos / calc * 1000 + 1e-9) / 10) : 100;
    return { presupuestoPesos, bonoCalculado: calc, bonoAjustado, diferencia: dif, diferenciaUsd: dif / tc, entra: dif >= -0.005, pctMaximo };
  }
  /* ---- aprobación y cierre ----
     Estados del precálculo: 'precalculo' (se arma y se evalúa) → 'aprobado' (se van al montaje; la planificación queda fija) → 'cerrado' (al volver, con los días reales confirmados). */
  const ESTADOS = { precalculo: 'Precálculo', aprobado: 'Aprobado', cerrado: 'Cerrado' };
  /** ¿Se puede aprobar? ajuste: salida de ajustePresupuesto (o null si no hay presupuesto de bono cargado) · nota: texto. Fuera de presupuesto exige una nota. → { error } | { ok:true, fueraDePresupuesto } */
  function validarAprobacion(ajuste, nota, personas) {
    if (!(personas > 0)) return { error: 'No hay personas cargadas: no hay nada para aprobar.' };
    const fuera = !!(ajuste && !ajuste.entra);
    if (fuera && !String(nota || '').trim()) return { error: 'El bono supera el presupuesto de bono: para aprobarlo igual hay que escribir una nota con el motivo (o aplicar el ajuste de porcentaje).' };
    return { ok: true, fueraDePresupuesto: fuera };
  }
  /** Fechas con las que se calcula una persona: las reales (cierre) si están completas y se piden; si no, las previstas. p: fila de rrhh_bonoproy_persona. */
  function fechasDe(p, usarReal) {
    const real = !!(usarReal && p.real_llegada && p.real_salida);
    return real ? { llegada: String(p.real_llegada).slice(0, 10), salida: String(p.real_salida).slice(0, 10), horasExtra: N(p.real_horas_extra), real: true }
                : { llegada: String(p.llegada).slice(0, 10), salida: String(p.salida).slice(0, 10), horasExtra: N(p.horas_extra), real: false };
  }
  /** Legajos a los que todavía les falta confirmar las fechas reales (sin eso no se puede cerrar). */
  function pendientesCierre(personas) { return (personas || []).filter(p => !p.real_llegada || !p.real_salida).map(p => p.legajo); }
  /** Valida las fechas reales de una persona ('AAAA-MM-DD'). → { error } | { real_llegada, real_salida, real_horas_extra } */
  function validarReal(x) {
    const iso = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null), a = iso(x && x.llegada), b = iso(x && x.salida);
    if (!a || !b) return { error: 'Faltan la fecha real de viaje o la de regreso.' };
    if (b < a) return { error: 'El regreso real es anterior al viaje real.' };
    const he = x.horasExtra == null || String(x.horasExtra).trim() === '' ? 0 : Number(String(x.horasExtra).replace(',', '.'));
    if (!(he >= 0)) return { error: 'Las horas extra reales no son un número.' };
    return { real_llegada: a, real_salida: b, real_horas_extra: he };
  }
  /** Conceptos de Tango con que se liquida el bono, por tipo y grupo (Tango tiene además el 55016 para administrativos de montaje; se usa siempre el 55015). */
  const CONCEPTOS_TANGO = { montaje: { administrativo: [55015], operario: [55025] }, posventa: { administrativo: [55020], operario: [55029] }, produccion: { administrativo: [55021], operario: [55026] } };
  /**
   * Arma la emisión de un montaje cerrado hacia el histórico de bonos (rrhh_bonos + rrhh_bonos_persona).
   * x: { numBono, nombre, proyecto, tipo ('montaje'|'posventa'), mes ('AAAA-MM' = mes en que se PAGA), conceptoAdm, fuera (pagado fuera de Tango),
   *      filas: [{ legajo, grupo, importe }] }  → { error } | { bono, personas }
   */
  function armarEmision(x) {
    const c = CONCEPTOS_TANGO[x && x.tipo]; if (!c) return { error: 'Elegí si el bono es de montaje, de postventa o de producción.' };
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(x.mes || ''))) return { error: 'Falta el mes en que se paga el bono.' };
    const cAdm = Number(x.conceptoAdm); if (!c.administrativo.includes(cAdm)) return { error: 'El concepto de administrativos no corresponde a ese tipo de bono.' };
    if (!(Number(x.numBono) > 0)) return { error: 'No pude determinar el número de bono.' };
    const r2 = v => Math.round(N(v) * 100) / 100;
    const personas = (x.filas || []).map(f => ({ num_bono: Number(x.numBono), legajo: Number(f.legajo), importe: r2(f.importe), concepto: f.grupo === 'operario' ? c.operario[0] : cAdm })).filter(p => p.importe > 0);
    if (!personas.length) return { error: 'Nadie tiene bono a cobrar: no hay nada para emitir.' };
    const nombre = String(x.nombre || '').trim();
    return { personas, bono: { num_bono: Number(x.numBono), nombre, proyecto: String(x.proyecto || '').trim() || nombre, tipo: x.tipo, etiqueta_periodo: x.mes.replace('-', ''), periodo_desde: x.mes, periodo_hasta: x.mes,
      monto: r2(personas.reduce((s, p) => s + p.importe, 0)), origen: 'app', pagado_fuera_tango: !!x.fuera } };
  }
  return { CONCEPTOS_TANGO, armarEmision, PARAMS, PESOS_EVAL, ESTADOS, valores, contarDias, bonoPersona, costoPersona, resumen, evaluar, ajustePresupuesto, validarAprobacion, fechasDe, pendientesCierre, validarReal };
});
