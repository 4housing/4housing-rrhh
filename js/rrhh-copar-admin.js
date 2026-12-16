/* ==========================================================================
   RRHH · «$ Copar Admin»: la coparticipación (efectivo) de los administrativos según la ESCALA SALARIAL de su categoría, contra lo que se pagó.
   Lógica pura, sin DOM (se prueba en test/copar-admin.test.js).
   · Calculado = columna «copar» de la escala del grupo «administrativo» (rrhh_escala_categoria) para la categoría de la persona: el valor del mes o el último anterior.
   · Pagado   = concepto 55000 «Coparticipación Adm.» de la liquidación de 4H OC en Tango (rrhh_liquidacion_filas) o, en los meses en que el efectivo no se llevaba en Tango,
                el efectivo histórico del grupo «adm» (rrhh_efectivo_hist). Si no hay ninguna de las dos fuentes para el mes, solo se muestra lo calculado.
   No se lee ningún dato personal más que el legajo, el nombre del padrón y la categoría.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHCoparAdmin = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CONCEPTO_COPAR_ADM = 55000;
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round(n * 100) / 100;
  const TOLERANCIA = 1;   // pesos: por debajo de esto no se marca diferencia

  /** Escala vigente de una categoría administrativa: el valor del mes o el último anterior → fila o null. */
  function vigente(escCat, categoria, periodo) {
    const cat = String(categoria == null ? '' : categoria).trim(); let mejor = null;
    for (const f of escCat || []) if (f.grupo === 'administrativo' && String(f.categoria).trim() === cat && f.periodo <= periodo && (!mejor || f.periodo > mejor.periodo)) mejor = f;
    return mejor;
  }

  /** Suma por legajo de las filas de la liquidación OC del concepto de coparticipación de administrativos. */
  function pagadoDeLiquidacion(filas) {
    const m = new Map();
    for (const f of filas || []) if (Number(f.nro_concepto) === CONCEPTO_COPAR_ADM) m.set(Number(f.legajo), r2((m.get(Number(f.legajo)) || 0) + num(f.importe)));
    return m;
  }
  /** Suma por legajo del efectivo histórico del grupo «adm». */
  function pagadoDeHistorico(filas) {
    const m = new Map();
    for (const f of filas || []) if (f.grupo === 'adm') m.set(Number(f.legajo), r2((m.get(Number(f.legajo)) || 0) + num(f.importe)));
    return m;
  }

  /**
   * o: { periodo:'AAAA-MM', emp:[{ legajo, nombre, activo, categoria }], escCat:[filas de rrhh_escala_categoria],
   *      pagadoOC: Map(legajo → importe) | null (null = no hay liquidación OC de ese mes), pagadoHist: Map | null (null = no hay efectivo histórico de ese mes) }
   * → { fuente: 'tango'|'historico'|null, filas:[{ legajo, nombre, categoria, escalaDesde, copar, pagado, dif, estado }], totales:{ copar, pagado, dif }, avisos:[] }
   *   estado: 'ok' (coincide) · 'dif' (pagó distinto) · 'sinpago' (le corresponde copar y no se pagó) · 'asiento' (socios: se paga por asiento contable, no por Tango: se da por pagado) · 'sinescala' (se pagó y no hay escala administrativa para su categoría) ·
   *           'sinfuente' (no hay pagado de ese mes para comparar).
   */
  function calcular(o) {
    const periodo = o.periodo, fuente = o.pagadoOC ? 'tango' : o.pagadoHist ? 'historico' : null, pagado = o.pagadoOC || o.pagadoHist || new Map();
    const filas = [], vistos = new Set(), avisos = [];
    for (const e of o.emp || []) {
      const legajo = Number(e.legajo), esc = e.categoria ? vigente(o.escCat, e.categoria, periodo) : null, pag = pagado.has(legajo) ? pagado.get(legajo) : null;
      const hay = pag != null && Math.abs(pag) >= 0.005;
      if (!esc && !hay) continue;                                           // ni escala administrativa ni pago: no es de esta pantalla
      const enVig = !!(e.fechaEgreso && String(e.fechaEgreso).slice(0, 7) >= periodo);   // egresó este mes o después: en el mes trabajaba
      if (e.activo === false && !hay && !enVig) continue;                             // egresado sin pago ese mes: no se lista
      if (e.fechaEgreso && String(e.fechaEgreso).slice(0, 7) < periodo && !hay) continue; // con fecha de egreso: se incluye hasta ese mes, después no aparece
      if (e.fechaAlta && String(e.fechaAlta).slice(0, 7) > periodo && !hay) continue;  // todavía no había ingresado en el mes: no se lista (si tiene pago, se lista igual)
      vistos.add(legajo);
      filas.push(armar(legajo, e.nombre, e.categoria || '', esc, pag, fuente, periodo));
    }
    for (const [legajo, imp] of pagado) {                                   // pagó y no está en el padrón
      if (vistos.has(legajo) || Math.abs(imp) < 0.005) continue;
      filas.push(armar(legajo, '', '', null, imp, fuente, periodo));
    }
    filas.sort((a, b) => a.legajo - b.legajo);
    const tot = filas.reduce((t, f) => ({ copar: t.copar + (f.copar || 0), pagado: t.pagado + (f.pagado || 0) }), { copar: 0, pagado: 0 });
    const desfasadas = filas.filter(f => f.escalaDesde && f.escalaDesde !== periodo);
    if (desfasadas.length) avisos.push(desfasadas.length + ' persona(s) con la escala de un mes anterior a ' + periodo + ' (todavía no hay escala de ese mes para su categoría).');
    if (!fuente) avisos.push('No hay pago de ' + periodo + ' para comparar (ni liquidación de 4H OC ni efectivo histórico): solo se muestra lo calculado.');
    return { fuente, filas, totales: { copar: r2(tot.copar), pagado: r2(tot.pagado), dif: r2(tot.copar - tot.pagado) }, avisos };
  }
  function armar(legajo, nombre, categoria, esc, pag, fuente, periodo) {
    const copar = esc ? num(esc.copar) : null, pagado = fuente ? (pag == null ? 0 : pag) : null, dif = fuente && copar != null ? r2(copar - pagado) : null;
    let estado;
    if (!fuente) estado = 'sinfuente';
    else if (!esc) estado = 'sinescala';
    else if (Math.abs(pagado) < 0.005 && /^socios?$/i.test(String(categoria).trim()) && copar > 0) { estado = 'asiento'; return { legajo, nombre: nombre || '', categoria, escalaDesde: esc.periodo, copar, pagado: copar, dif: 0, estado }; }   // socios: el copar se paga por asiento contable, no por Tango → se da por pagado
    else if (Math.abs(pagado) < 0.005) estado = copar > 0 ? 'sinpago' : 'ok';
    else if (fuente === 'historico' && pagado > 0 && copar - pagado > TOLERANCIA) estado = 'prorrata';   // meses sin Tango: lo pagado MENOR que la escala = proporcional por días (o ajuste): lo que RRHH pidió a Tesorería manda, no hay diferencia
    else estado = Math.abs(dif) <= TOLERANCIA ? 'ok' : 'dif';
    if (estado === 'prorrata') return { legajo, nombre: nombre || '', categoria, escalaDesde: esc.periodo, copar: pagado, coparEscala: copar, pagado, dif: 0, estado };
    return { legajo, nombre: nombre || '', categoria, escalaDesde: esc ? esc.periodo : null, copar, pagado, dif, estado };
  }

  const ESTADOS = { ok: 'Coincide', prorrata: 'Proporcional', dif: 'Difiere', sinpago: 'Sin pago', sinescala: 'Sin escala', asiento: 'Pagado (asiento)', sinfuente: 'Sin pago para comparar' };
  return { CONCEPTO_COPAR_ADM, TOLERANCIA, ESTADOS, vigente, pagadoDeLiquidacion, pagadoDeHistorico, calcular };
});
