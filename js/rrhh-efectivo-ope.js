/* ==========================================================================
   RRHH · «Liquidación efectivo operarios» (jornaleros): lo que se paga en efectivo en el mes. Lógica pura, sin DOM (se prueba en test/efectivo-ope.test.js).
   Por persona y mes:  copar de operarios (de «Coparticipación») + sábados + domingos y feriados + horas extra 50 % + beneficios + bono de proyecto + adelantos de copar
                       → subtotal → se redondea HACIA ARRIBA al millar siguiente (como en mensualizados; a verificar contra Tango) → a pagar.
   Valor hora = BRUTO de la escala de operarios (rrhh_escala_categoria, grupo 'operario', valor_hora) vigente en el mes (el del mes o el último anterior).
   Fórmulas (se dedujeron de liquidaciones de Tango de octubre y noviembre; verificalas con administración):
       sábado                    = valor hora × 9 × 1,5   por día    (concepto 55013)
       domingo y feriado         = valor hora × 9 × 2     por día    (55030; el domingo se trata como feriado)
       feriado de medio jornal   = valor hora × 5 × 2     por día    (55031; solo quien tiene la marca «medio jornal»)
       hora extra 50 %           = valor hora × 1,5       por hora   (55014)
     El importe es el valor exacto × cantidad, redondeado a centavos al final (así lo hace Tango).
   Sábados, domingos y feriados se cuentan en DÍAS (un día entero por cada uno trabajado); las horas extra son una novedad aparte, en horas.
   Montaje y postventa todavía no se valorizan (sin fórmula definida). Solo se usa legajo, nombre del padrón, categoría e importes.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHEfectivoOpe = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const JORNAL_H = 9, MEDIO_H = 5, SAB_MULT = 1.5, FER_MULT = 2, HE_MULT = 1.5;
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const redondear = (x, u) => { u = u > 0 ? u : 1000; return (Math.ceil(r2(x) / u - 1e-9) * u) || 0; };

  /** Valor hora vigente (grupo operario) de la categoría en el período: fila o null. */
  function vigente(esc, categoria, periodo) {
    const cat = String(categoria == null ? '' : categoria).trim(); let mejor = null;
    if (!cat) return null;
    for (const f of esc || []) if (f.grupo === 'operario' && String(f.categoria).trim() === cat && f.periodo <= periodo && f.valor_hora != null && (!mejor || f.periodo > mejor.periodo)) mejor = f;
    return mejor;
  }
  /** Importes de una persona. cant = { sabado, feriado, horas } (días, días y horas). */
  function importes(valorHora, cant, medioJornal) {
    const vh = num(valorHora);
    return { sabado: r2(vh * JORNAL_H * SAB_MULT * num(cant.sabado)), feriado: r2(vh * (medioJornal ? MEDIO_H : JORNAL_H) * FER_MULT * num(cant.feriado)), extra: r2(vh * HE_MULT * num(cant.horas)) };
  }
  /**
   * o: { periodo, emp:[{ legajo, nombre, categoria, activo }], esc (escala de operarios), copar: Map(legajo→importe), dias: Map(legajo→{ sabado, feriado }), horas: Map(legajo→horas),
   *      medio: Set(legajo), benef: Map, benefDet: Map, bonos: Map, adelantos: Map, tango: Map | null }
   * → { filas:[{ legajo, nombre, categoria, valorHora, escalaDesde, copar, cant:{sabado,feriado,horas}, sabado, feriado, extra, benef, ben, bono, adelantos, subtotal, redondeo, total, tango, dif, estado }], totales, avisos }
   */
  function calcular(o) {
    const periodo = o.periodo, avisos = [], filas = [];
    const cop = o.copar || new Map(), dias = o.dias || new Map(), hor = o.horas || new Map(), medio = o.medio || new Set(), ben = o.benef || new Map(), bon = o.bonos || new Map(), ade = o.adelantos || new Map(), tan = o.tango || null;
    const cantDe = l => ({ sabado: num((dias.get(l) || {}).sabado), feriado: num((dias.get(l) || {}).feriado), horas: num(hor.get(l)) });
    const hayCant = c => c.sabado + c.feriado + c.horas > 0;
    const mov = l => num(cop.get(l)) > 0.004 || hayCant(cantDe(l)) || Math.abs(num(ben.get(l))) > 0.004 || Math.abs(num(bon.get(l))) > 0.004 || Math.abs(num(ade.get(l))) > 0.004 || (tan && Math.abs(num(tan.get(l))) > 0.004);
    const nombres = new Map(); for (const e of o.emp || []) nombres.set(Number(e.legajo), e);
    const legajos = new Set(); let sinEscalaConMov = 0;
    for (const e of o.emp || []) { const l = Number(e.legajo); if (vigente(o.esc, e.categoria, periodo) || mov(l)) legajos.add(l); }
    for (const m of [cop, dias, hor, ben, bon, ade, ...(tan ? [tan] : [])]) for (const l of m.keys()) if (mov(Number(l)) && nombres.has(Number(l))) legajos.add(Number(l));
    for (const l of [...legajos].sort((a, b) => a - b)) {
      const e = nombres.get(l) || { nombre: '', categoria: '', activo: true };
      if (e.activo === false && !mov(l)) continue;
      const esc = vigente(o.esc, e.categoria, periodo), vh = esc ? num(esc.valor_hora) : 0, cant = cantDe(l), im = importes(vh, cant, medio.has(l));
      const copar = r2(num(cop.get(l))), benef = r2(num(ben.get(l))), bono = r2(num(bon.get(l))), adelantos = r2(num(ade.get(l)));
      const subtotal = r2(copar + im.sabado + im.feriado + im.extra + benef + bono + adelantos), total = redondear(subtotal), redondeo = r2(total - subtotal);
      const tango = tan ? (tan.has(l) ? r2(num(tan.get(l))) : 0) : null, dif = tango == null ? null : r2(total - tango);
      let estado;
      if (!esc) { estado = 'sinescala'; if (hayCant(cant)) sinEscalaConMov++; } else if (tango == null) estado = 'sintango'; else estado = Math.abs(dif) <= 0.5 ? 'ok' : 'dif';
      filas.push({ legajo: l, nombre: e.nombre || '', categoria: e.categoria || '', valorHora: vh, escalaDesde: esc ? esc.periodo : null, copar, cant, sabado: im.sabado, feriado: im.feriado, extra: im.extra, benef, ben: (o.benefDet && o.benefDet.get(l)) || {}, bono, adelantos, subtotal, redondeo, total, tango, dif, estado, medio: medio.has(l) });
    }
    const t = filas.reduce((s, f) => ({ copar: s.copar + f.copar, sabado: s.sabado + f.sabado, feriado: s.feriado + f.feriado, extra: s.extra + f.extra, benef: s.benef + f.benef, bono: s.bono + f.bono, adelantos: s.adelantos + f.adelantos, redondeo: s.redondeo + f.redondeo, total: s.total + f.total, tango: s.tango + (f.tango || 0) }),
      { copar: 0, sabado: 0, feriado: 0, extra: 0, benef: 0, bono: 0, adelantos: 0, redondeo: 0, total: 0, tango: 0 });
    const desf = filas.filter(f => f.escalaDesde && f.escalaDesde !== periodo).length;
    if (desf) avisos.push(desf + ' persona(s) con el valor hora de un mes anterior a ' + periodo + ' (todavía no hay escala de ese mes para su categoría).');
    if (sinEscalaConMov) avisos.push(sinEscalaConMov + ' persona(s) con sábados, feriados u horas extra y sin valor hora (sin categoría de escala de operarios): esos importes figuran en $ 0.');
    if (!tan) avisos.push('No hay liquidación de Tango de ' + periodo + ' para comparar: solo se muestra lo calculado acá.');
    return { filas, totales: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, r2(v)])), avisos };
  }
  return { JORNAL_H, MEDIO_H, SAB_MULT, FER_MULT, HE_MULT, vigente, importes, redondear, calcular };
});
