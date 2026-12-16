/* ==========================================================================
   RRHH · «Liquidación efectivo mensualizados»: lo que se paga en efectivo a los mensualizados en el mes. Lógica pura, sin DOM (se prueba en test/efectivo-mens.test.js).
   Por persona y mes:  copar (escala salarial administrativa) + extras, sábados y feriados − beneficios (Combo Hogar) + beneficios a favor (cochera, combustible) + adelantos (hoy ninguno)
                       → subtotal → se redondea HACIA ARRIBA al millar siguiente (así lo hacía Tango con el concepto «Redondeo») → a pagar.
   Valor de las extras (se derivó de liquidaciones reales de Tango de octubre; ver docs/pendientes.md). BASE = BRUTO del recibo (sueldo_recibo de la escala ÷ 0,83) + copar de la escala (verificado con noviembre: coincide al centavo en las 15 personas con extras):
       hora extra 50%  = base × 0,0075 por hora   (= 1,5 × base ÷ 200)
       sábado          = base × 0,06   por día    (= 1,5 jornales de 8 hs a base ÷ 200)
       feriado         = base × 0,08   por día    (= 2 jornales)
   Presentismo y antigüedad NO entran en la base (no corren para mensualizados). Domingo y medio jornal de feriado (operarios) quedan para después.
   Solo se usa el legajo, el nombre del padrón, la categoría y los importes: nada más de la persona.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHEfectivoMens = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const NETO = 0.83;                                                         // el sueldo de recibo de la escala es neto: el bruto es sueldo ÷ 0,83
  const FACTOR = { extra50oc: 0.0075, sabado: 0.06, feriado: 0.08 };     // × base; la hora extra por hora, sábado y feriado por día
  const ETQ = { extra50oc: 'hs extra', sabado: 'sáb', feriado: 'fer', vacaciones: 'vac' };
  const TIPOS_EF = ['extra50oc', 'sabado', 'feriado', 'vacaciones'];   // los conceptos de efectivo que se cargan en «Horas extra y feriados»
  const VAC_DIAS = 25;                                                   // vacaciones trabajadas: bruto de recibo ÷ 25 por día (como «Vacaciones Liquidadas M» de Tango; verificado con 1 caso, verificalo con RRHH)
  // Conceptos que Tango liquida en efectivo y esta pantalla no calcula: se toman TAL CUAL LO LIQUIDÓ Tango cuando hay liquidación del mes («lo liquidado es lo que se pagó»).
  // 55051 «Comisión Rental - Servicios» es también la comisión DTM (decisión de administración). Las vacaciones se toman de Tango solo si la persona no tiene vacaciones cargadas en las novedades (evita contarlas dos veces).
  const OTROS_TANGO = { 55050: 'Comisión Rental - Alquiler', 55051: 'Comisión Rental - Servicios (DTM)', 55055: 'Comisión - Ventas', 55200: 'Vacaciones liquidadas', 90001: 'Dirección (efectivo histórico, hoja Gcia)', 90002: 'Efectivo histórico sin escala (ej. comisión)', 90003: 'Liquidación final en efectivo (histórico)' };
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

  /** Categoría de un legajo en un mes: la última entrada con desde ≤ periodo; antes de la primera, la primera; sin entradas, la actual. lista = [{desde:'AAAA-MM', categoria}] (cualquier orden). */
  function categoriaEn(actual, lista, periodo) {
    const l = (lista || []).filter(x => x && x.categoria && x.desde).slice().sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0));
    if (!l.length) return actual;
    let c = l[0].categoria; for (const x of l) if (x.desde <= periodo) c = x.categoria;
    return c;
  }
  /** Ajusta el padrón al mes: categoría vigente en ese mes (catMes: Map(legajo → lista)) y, si la persona está dentro de su vigencia por fechas (alta ≤ fin de mes y egreso ≥ inicio), ya no se descarta por «activo = false».
   *  vig: Map(legajo → {alta, egreso}) | null. Devuelve copias; no toca el original. */
  function empDelMes(emp, catMes, vig, periodo) {
    const ini = periodo + '-01', fin = periodo + '-31';
    return (emp || []).map(e => {
      const l = Number(e.legajo), v = vig && vig.get(l), cat = categoriaEn(e.categoria, catMes && catMes.get(l), periodo);
      const dentro = !!(v && v.egreso && String(v.egreso).slice(0, 10) >= ini && !(v.alta && String(v.alta).slice(0, 10) > fin));
      return Object.assign({}, e, { categoria: cat, activo: dentro ? true : e.activo });
    });
  }
  /** Meses sin liquidación de Tango: efectivo histórico (hojas Gcia → grupo 'dir', Admin → 'adm') de quien NO tiene escala administrativa ese mes → Map(legajo → {90001|90002|90003: importe}); 90003 = pago de la hoja Gcia a quien se fue ese mes (egresoMes: Set de legajos) = liquidación final.
   *  Quien sí tiene escala ya se calcula con la escala (no se suma dos veces). h: [{legajo,grupo,importe}] · catDe: Map(legajo → categoría del mes). */
  function otrosDeHistorico(h, catDe, escCat, periodo, egresoMes) {
    const m = new Map();
    for (const f of h || []) {
      const l = Number(f.legajo), imp = num(f.importe); if (!imp || (f.grupo !== 'dir' && f.grupo !== 'adm')) continue;
      if (vigente(escCat, catDe && catDe.get(l), periodo)) continue;
      const k = f.grupo === 'dir' ? (egresoMes && egresoMes.has(l) ? 90003 : 90001) : 90002, d = m.get(l) || {}; d[k] = r2((d[k] || 0) + imp); m.set(l, d);
    }
    return m;
  }
  /** Meses sin Tango: lo que se PAGÓ de copar (hoja Admin del efectivo histórico, grupo 'adm') por legajo → Map(legajo → importe). En calcular({coparPagado}) se usa solo cuando es MENOR que la escala
   *  (proporcional por días de ingreso o egreso, ajustes a la baja): el copar del mes pasa a ser lo pagado. Si es mayor (aguinaldo) no se toca: el SAC lo agrega el beneficio. */
  function coparPagadoDeHistorico(h) {
    const m = new Map();
    for (const f of h || []) if (f.grupo === 'adm') m.set(Number(f.legajo), r2((m.get(Number(f.legajo)) || 0) + num(f.importe)));
    return m;
  }
  /** Escala vigente (administrativa) de la categoría: el valor del mes o el último anterior → fila o null. */
  function vigente(escCat, categoria, periodo) {
    const cat = String(categoria == null ? '' : categoria).trim(); let mejor = null;
    if (!cat) return null;
    for (const f of escCat || []) if (f.grupo === 'administrativo' && String(f.categoria).trim() === cat && f.periodo <= periodo && (!mejor || f.periodo > mejor.periodo)) mejor = f;
    return mejor;
  }
  /** Copar del mes de cada persona según su categoría (escala administrativa vigente) → Map(legajo → copar). Sin escala: no figura (0). */
  function coparMes(emp, escCat, periodo) {
    const m = new Map();
    for (const e of emp || []) { const f = vigente(escCat, e.categoria, periodo); if (f) m.set(Number(e.legajo), num(f.copar)); }
    return m;
  }
  /** Redondeo hacia arriba al millar siguiente. Un subtotal que ya es múltiplo de mil no cambia. */
  const redondear = x => { const v = r2(x); return v <= 0 ? v : Math.ceil(v / 1000 - 1e-9) * 1000; };
  /** Importe de una extra: base × factor × cantidad (horas o días), a centavos. */
  const importeExtra = (tipo, base, cantidad, bruto) => (tipo === 'vacaciones' ? (num(bruto) > 0 ? r2(num(bruto) / VAC_DIAS * num(cantidad)) : 0) : (FACTOR[tipo] && base > 0 ? r2(base * FACTOR[tipo] * num(cantidad)) : 0));

  /**
   * o: { periodo:'AAAA-MM', otros: Map(legajo → {nroConcepto: importe}) | null (comisiones y vacaciones tal cual las liquidó Tango; ver otrosDeTango), emp:[{legajo,nombre,activo,categoria}], escCat:[...], extras:[{legajo,fecha,tipo,cantidad,estado}],
   *      benef: Map(legajo → importe con signo, total de beneficios) | null, benefDet: Map(legajo → {idBeneficio: importe con signo}) | null (el detalle por beneficio, solo para mostrarlo), bonos: Map(legajo → bono de proyecto del mes) | null (lo calcula la solapa «Bonos de proyecto»), adelantos: Map(legajo → importe con signo) | null, tango: Map(legajo → total efectivo liquidado en Tango) | null }
   * → { filas:[{ legajo,nombre,categoria,escalaDesde,sueldo,copar,base,cant:{extra50oc,sabado,feriado},extras,benef,ben:{idBeneficio:importe},adelantos,subtotal,redondeo,total,tango,dif,estado }], totales, avisos }
   *   estado: 'ok' · 'dif' (distinto de Tango) · 'sinescala' (hay movimientos y no hay escala para su categoría) · 'sintango' (no hay liquidación de Tango del mes para comparar)
   */
  function calcular(o) {
    const periodo = o.periodo, avisos = [], filas = [], vistos = new Set();
    const ext = new Map();
    for (const x of o.extras || []) {
      if (!TIPOS_EF.includes(x.tipo) || x.estado === 'anulada' || x.estado === 'pendiente' || String(x.fecha || '').slice(0, 7) !== periodo) continue;
      const l = Number(x.legajo), c = ext.get(l) || { extra50oc: 0, sabado: 0, feriado: 0, vacaciones: 0 }; c[x.tipo] = r2(c[x.tipo] + num(x.cantidad)); ext.set(l, c);
    }
    const otr = o.otros || new Map(), bon = o.bonos || new Map(), ben = o.benef || new Map(), ade = o.adelantos || new Map(), tan = o.tango || null;
    const mov = l => ext.has(l) || Math.abs(num(ben.get(l))) > 0.004 || Math.abs(num(bon.get(l))) > 0.004 || Math.abs(num(ade.get(l))) > 0.004 || Math.abs(num(sumaOtros(otr.get(l)))) > 0.004 || (tan && Math.abs(num(tan.get(l))) > 0.004);
    const nombres = new Map(); for (const e of o.emp || []) nombres.set(Number(e.legajo), e);
    const legajos = new Set(); let sinEscalaConExtras = 0;
    for (const e of o.emp || []) { const l = Number(e.legajo), esc = vigente(o.escCat, e.categoria, periodo); if (esc || mov(l)) legajos.add(l); }
    for (const l of [...ext.keys(), ...otr.keys(), ...ben.keys(), ...bon.keys(), ...ade.keys(), ...(tan ? tan.keys() : [])]) if (mov(l)) legajos.add(Number(l));
    for (const l of [...legajos].sort((a, b) => a - b)) {
      const e = nombres.get(l) || { nombre: '', categoria: '', activo: true };
      const esc = vigente(o.escCat, e.categoria, periodo), sueldo = esc ? num(esc.sueldo_recibo) : 0, socio = /^socios?$/i.test(String(e.categoria || '').trim()), coparEsc = esc ? num(esc.copar) : 0, pagH = o.coparPagado ? o.coparPagado.get(l) : null, copar = (esc && pagH != null && pagH < coparEsc - 0.5) ? r2(pagH) : coparEsc, bruto = r2(sueldo / NETO), base = r2(bruto + coparEsc);
      if (e.activo === false && !mov(l)) continue;
      const cant = ext.get(l) || { extra50oc: 0, sabado: 0, feriado: 0, vacaciones: 0 };
      const extras = r2(TIPOS_EF.reduce((s, t) => s + importeExtra(t, base, cant[t], bruto), 0));
      const od = {}; for (const [k, v] of Object.entries(otr.get(l) || {})) if (!(Number(k) === 55200 && cant.vacaciones > 0) && Math.abs(num(v)) > 0.004) od[k] = r2(num(v));
      const otros = r2(Object.values(od).reduce((a, b) => a + b, 0));
      const benef = r2(num(ben.get(l))), bono = r2(num(bon.get(l))), adelantos = r2(num(ade.get(l))), subtotal = r2(copar + extras + otros + benef + bono + adelantos), total = redondear(subtotal), redondeo = r2(total - subtotal);
      const tango = tan ? (tan.has(l) ? r2(num(tan.get(l))) : 0) : null, dif = tango == null ? null : r2(total - tango);
      const tieneExtras = cant.extra50oc + cant.sabado + cant.feriado + cant.vacaciones > 0;
      let estado;
      if (!esc) { estado = 'sinescala'; if (tieneExtras) sinEscalaConExtras++; }
      else if (tango == null) estado = 'sintango'; else estado = Math.abs(dif) <= 0.5 ? 'ok' : (socio && dif > 0.5 ? 'asiento' : 'dif');   // socios: lo que no liquidó Tango se paga por asiento contable → diferencia explicada
      filas.push({ legajo: l, nombre: e.nombre || '', categoria: e.categoria || '', escalaDesde: esc ? esc.periodo : null, sueldo, copar, coparEscala: coparEsc, bruto, base, cant, extras, otros, otrosDet: od, benef, bono, ben: (o.benefDet && o.benefDet.get(l)) || {}, adelantos, subtotal, redondeo, total, tango, dif, estado });
    }
    const t = filas.reduce((s, f) => ({ copar: s.copar + f.copar, extras: s.extras + f.extras, otros: s.otros + f.otros, benef: s.benef + f.benef, bono: s.bono + f.bono, adelantos: s.adelantos + f.adelantos, redondeo: s.redondeo + f.redondeo, total: s.total + f.total, tango: s.tango + (f.tango || 0) }), { copar: 0, extras: 0, otros: 0, benef: 0, bono: 0, adelantos: 0, redondeo: 0, total: 0, tango: 0 });
    const desf = filas.filter(f => f.escalaDesde && f.escalaDesde !== periodo).length;
    if (desf) avisos.push(desf + ' persona(s) con la escala de un mes anterior a ' + periodo + ' (todavía no hay escala de ese mes para su categoría).');
    if (sinEscalaConExtras) avisos.push(sinEscalaConExtras + ' persona(s) con extras y sin escala salarial: sus extras figuran en $ 0 hasta que tengan categoría de escala.');
    if (!tan) avisos.push('No hay liquidación de Tango de ' + periodo + ' para comparar: solo se muestra lo calculado acá.');
    const totales = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, r2(v)]));
    totales.asiento = r2(filas.filter(f => f.estado === 'asiento').reduce((a, f) => a + f.dif, 0));   // lo pagado por asiento (socios), para no contarlo como diferencia contra Tango
    return { filas, totales, avisos };
  }
  function sumaOtros(m) { return m ? Object.values(m).reduce((a, b) => a + num(b), 0) : 0; }
  /** De las filas de la liquidación de Tango (4H_OC) → Map(legajo → { nroConcepto: importe }) solo con los conceptos de OTROS_TANGO. */
  function otrosDeTango(filas) {
    const m = new Map();
    for (const f of filas || []) { const n = Number(f.nro_concepto); if (!OTROS_TANGO[n]) continue; const l = Number(f.legajo), c = m.get(l) || {}; c[n] = r2((c[n] || 0) + num(f.importe)); m.set(l, c); }
    return m;
  }
  /** Texto corto de las cantidades de una persona (ej. «1,5 hs extra · 2 sáb»). */
  const detalleCant = c => TIPOS_EF.filter(t => c[t] > 0).map(t => String(c[t]).replace('.', ',') + ' ' + ETQ[t]).join(' · ');
  return { OTROS_TANGO, otrosDeTango, NETO, VAC_DIAS, TIPOS_EF, FACTOR, vigente, categoriaEn, empDelMes, otrosDeHistorico, coparPagadoDeHistorico, coparMes, redondear, importeExtra, calcular, detalleCant };
});
