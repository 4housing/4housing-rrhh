/* ==========================================================================
   RRHH · Imputación del COPAR de operarios a proyectos. Lógica pura, sin DOM (se prueba en test/copar-imputacion.test.js).
   · El copar del mes (lo que se paga a los operarios) se reparte entre los proyectos de la proyección de facturación DE ESE MES,
     en proporción a los USD de cada renglón (proyecto + concepto) sobre la base del mes (renglones + ajuste en USD).
   · Cada renglón se asigna a un proyecto de Compras (o «Gasto general»). La elección vale solo para ese mes (rrhh_copar_imputacion).
   · lineasMes(base, mes, ajusteUsd)  → renglones del mes (+ el ajuste como un renglón propio, si no es 0)
   · imputar({ lineas, destinos, copar }) → cada renglón con su % y su copar; totales por proyecto de destino; lo que falta asignar queda «sin clasificar»
   · auto(lineas, lista) / destinos(lineas, lista, manual) → el proyecto de facturación ES el proyecto de destino (por nombre o código); lo elegido a mano para el mes manda
   · sugerir(lineas, { lista, previo }) → destino sugerido (del mes anterior); hoy no se usa en pantalla
   · coparDelMes(o) → total de copar de operarios del mes (mismas reglas que la pantalla «Copar operarios»)
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rrhh-copar-operarios.js')); else root.RRHHCoparImp = factory(root.RRHHCopar);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const AJUSTE = { proyecto: '(Ajuste del mes)', concepto: '(Ajuste en USD)' };
  const key = (p, c) => String(p) + '\u0001' + String(c);

  /** Renglones de la proyección del mes con importe distinto de cero (y el ajuste del mes como renglón aparte). → [{ proyecto, concepto, usd, ajuste, key }] */
  function lineasMes(base, mes, ajusteUsd) {
    const out = (base || []).filter(f => f.mes === mes && Math.abs(num(f.usd)) > 0.004).map(f => ({ proyecto: f.proyecto, concepto: f.concepto, usd: r2(num(f.usd)), ajuste: false, key: key(f.proyecto, f.concepto) }))
      .sort((a, b) => a.proyecto.localeCompare(b.proyecto, 'es') || a.concepto.localeCompare(b.concepto, 'es'));
    if (Math.abs(num(ajusteUsd)) > 0.004) out.push({ ...AJUSTE, usd: r2(num(ajusteUsd)), ajuste: true, key: key(AJUSTE.proyecto, AJUSTE.concepto) });
    return out;
  }

  /**
   * lineas: de lineasMes; destinos: Map(key → { codigo, nombre }) (o objeto plano); copar: importe en $ del mes.
   * → { lineas:[{ ...l, pct, copar, destino|null }], filas:[{ clave, nombre, usd, pct, copar, n }] (por destino, «sin clasificar» al final), sin:{ n, usd, pct, copar }, total:{ usd, copar } }
   * El reparto es proporcional a los USD; los centavos que sobran por redondeo se suman al renglón de mayor importe para que la suma dé exactamente el copar.
   */
  function imputar(o) {
    const lineas = o.lineas || [], dest = o.destinos instanceof Map ? o.destinos : new Map(Object.entries(o.destinos || {})), copar = r2(num(o.copar));
    const totUsd = r2(lineas.reduce((s, l) => s + num(l.usd), 0));
    const L = lineas.map(l => { const pct = totUsd > 0.004 ? num(l.usd) / totUsd : 0; return { ...l, pct, copar: r2(copar * pct), destino: dest.get(l.key) || null }; });
    if (L.length && totUsd > 0.004) { const dif = r2(copar - L.reduce((s, l) => s + l.copar, 0)); if (Math.abs(dif) > 0.004) { let m = L[0]; for (const l of L) if (Math.abs(l.copar) > Math.abs(m.copar)) m = l; m.copar = r2(m.copar + dif); } }
    const m = new Map();
    for (const l of L) {
      const c = l.destino && l.destino.codigo ? String(l.destino.codigo) : '', o2 = m.get(c) || { clave: c, nombre: c ? (l.destino.nombre || c) : 'Sin clasificar', usd: 0, pct: 0, copar: 0, n: 0 };
      o2.usd = r2(o2.usd + num(l.usd)); o2.pct += l.pct; o2.copar = r2(o2.copar + l.copar); o2.n++; m.set(c, o2);
    }
    const filas = [...m.values()].filter(x => x.clave).sort((a, b) => a.clave.localeCompare(b.clave)), s = m.get('') || { n: 0, usd: 0, pct: 0, copar: 0 };
    if (m.has('')) filas.push(s);
    return { lineas: L, filas, sin: { n: s.n, usd: s.usd, pct: s.pct, copar: s.copar }, total: { usd: totUsd, copar: r2(L.reduce((t, l) => t + l.copar, 0)) } };
  }

  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  /**
   * Sugerencia de destino por renglón (no se guarda sola). Orden: 1) el mismo renglón (proyecto + concepto) del mes anterior, 2) el mismo proyecto de facturación del mes anterior,
   * 3) un proyecto habilitado cuyo código aparece como palabra en el nombre del proyecto de facturación (ej.: «IF4417 VICUÑA» → IF4417).
   * lista: [{ codigo, nombre }] (con «Gasto general»); previo: Map(key → destino) del mes anterior. → Map(key → { codigo, nombre, origen })
   */
  function sugerir(lineas, o) {
    const lista = (o && o.lista) || [], previo = (o && o.previo instanceof Map) ? o.previo : new Map(), out = new Map(), porProy = new Map();
    for (const [k, d] of previo) { const p = k.split('\u0001')[0]; if (!porProy.has(p)) porProy.set(p, d); }
    const ok = d => d && d.codigo && lista.some(x => x.codigo === d.codigo);
    for (const l of lineas || []) {
      if (l.ajuste) continue;
      let d = previo.get(l.key), origen = 'mes anterior';
      if (!ok(d)) { d = porProy.get(l.proyecto); origen = 'mes anterior (mismo proyecto)'; }
      if (!ok(d)) {
        const t = ' ' + norm(l.proyecto).replace(/[^a-z0-9]+/g, ' ') + ' ';
        const h = lista.find(x => x.codigo !== 'GG' && t.includes(' ' + norm(x.codigo).replace(/[^a-z0-9]+/g, ' ').trim() + ' '));
        d = h ? { codigo: h.codigo, nombre: h.nombre } : null; origen = 'el código está en el nombre';
      }
      if (ok(d)) out.set(l.key, { codigo: d.codigo, nombre: (lista.find(x => x.codigo === d.codigo) || d).nombre, origen });
    }
    return out;
  }

  /**
   * Destino AUTOMÁTICO de cada renglón: el proyecto de facturación ES el proyecto (mismo nombre de auxiliar que en Compras): se busca el proyecto habilitado
   * con ese nombre y, si no, el que tenga su código como palabra en el nombre (ej.: «IF4417 VICUÑA» → IF4417). El ajuste del mes no tiene proyecto: se asigna a mano.
   * lista: [{ codigo, nombre }] (con «Gasto general») → Map(key → { codigo, nombre })
   */
  function auto(lineas, lista) {
    const L = (lista || []).filter(x => x.codigo !== 'GG'), out = new Map(), n2 = s => norm(s).replace(/[^a-z0-9]+/g, ' ').trim();
    for (const l of lineas || []) {
      if (l.ajuste) continue;
      const t = n2(l.proyecto);
      let h = L.find(x => n2(x.nombre) === t) || L.find(x => n2(x.codigo) === t);
      if (!h) { const tt = ' ' + t + ' '; h = L.find(x => n2(x.codigo) && tt.includes(' ' + n2(x.codigo) + ' ')); }
      if (h) out.set(l.key, { codigo: h.codigo, nombre: h.nombre });
    }
    return out;
  }
  /** Destinos efectivos: los automáticos y, encima, lo que se eligió a mano para ese mes (manual: Map(key → destino)). */
  function destinos(lineas, lista, manual) { const m = auto(lineas, lista); for (const [k, d] of (manual || new Map())) m.set(k, d); return m; }

  /**
   * Copar total de operarios del mes (igual que «Copar operarios › Cálculo del mes»).
   * o: { mes, base, estado, tc, ajusteUsd, coefs:{categoria:coef}, emp:[{ legajo, activo, categoria_efectivo, ... }], descCat: Map(CODIGO → descripción), noAplica: Set(legajo), esNqn(emp)→bool }
   * → { total, baseUsd, tc, liquida }  (total = 0 si el mes no se liquida o falta el tipo de cambio)
   */
  function coparDelMes(o) {
    const cf = new Set(Object.keys(o.coefs || {}).map(C.clave)), sin = o.noAplica || new Set(), personas = [];
    for (const e of o.emp || []) {
      if (e.activo === false || sin.has(Number(e.legajo)) || (o.esNqn && o.esNqn(e))) continue;
      const cod = String(e.categoria_efectivo || '').toUpperCase(), d = cod ? (o.descCat || new Map()).get(cod) : null;
      if (d && cf.has(C.clave(d))) personas.push({ legajo: e.legajo, categoria: d });
    }
    const r = C.calcular({ filas: o.base || [], mes: o.mes, estado: o.estado || 'liquida', tc: o.tc, ajusteUsd: num(o.ajusteUsd), coefs: o.coefs || {}, personas });
    return { total: r.liquida ? r2(r.total) : 0, baseUsd: r.baseUsd, tc: r.tc, liquida: r.liquida };
  }

  return { AJUSTE, key, lineasMes, imputar, sugerir, auto, destinos, coparDelMes };
});
