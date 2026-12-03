/* ==========================================================================
   RRHH · escala de los jornalizados de Neuquén (NQN). Lógica pura, sin DOM.
   Se liquida por quincena: el jornal EFECTIVO sube con la paritaria UOM; el RECIBO sale de la liquidación de Tango.
   · leer(matResumen, matHoja1) — lee la hoja «Resumen Quincenal» (y, si está, «Hoja1» con la base) →
       { meses:[{ periodo, jornal_efectivo }], quincenas:[{ periodo, quincena, dias, jornal_base, neto_recibo, neto_efectivo, personas }],
         base:{ recibo, efectivo, dias } | null, avisos, errores }
     Del detalle por empleado solo se CUENTAN las personas por quincena: no se lee ni nombre, ni legajo, ni importes individuales.
   · leerLiquidacion(matRecibo, matOC, hoy) — lee las hojas de liquidación de Tango («NQN An 4H» = recibo y «NQN An OC» = efectivo): por mes, el valor hora del recibo
       (concepto 1000), la mejora por hora (1600), el presentismo por quincena (1550) y el jornal de efectivo (55011 «Copar. Neuquén»). Solo lee período, concepto, importe y valor:
       NO lee nombre, legajo ni C.U.I.L. → { meses:[{ periodo, hora_recibo, mejora_hora, presentismo_quincena, jornal_efectivo }], avisos }
   · unir(resumen, liquidacion) — junta las dos lecturas por mes (el jornal del resumen manda; el de la liquidación completa los meses que faltan).
   · reciboQuincena(mes, dias) — recibo de una quincena: horas × (hora × 1,125 + mejora) + presentismo (bruto) y el neto estimado (− 19 %).
   · derivar(jornal, dias) — valor hora (jornal / 8), hora extra al 50 % y lo que sale una quincena de 10 / 11 / 12 días.
   · variaciones(filas) — % de cada mes contra el anterior.
   · comparar(leido, estado) — qué cambiaría contra lo que ya tiene la app: [{ tabla, clave, campo, antes, despues, estado }] (nuevo · cambia · igual).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHNqn = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const num = x => { if (x === '' || x == null) return null; const n = typeof x === 'number' ? x : Number(String(x).replace(/[^\d,.\-]/g, '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const r2 = x => Math.round(x * 100) / 100;
  const DIAS_BASE = 11, HS_DIA = 8;
  // Observado en las liquidaciones de Tango (enero–noviembre 2026): «Descanso Art-20 CCT» y «Horas Desc. Adicional» valen 6,25 % de la hora cada uno; la mejora «a cuenta de futuros aumentos»
  // (por hora) queda fuera de esa base; las retenciones son 11 % jubilación + 3 % Ley 19.032 + 3 % obra social + 2 % sindicato sobre el total de haberes remunerativos.
  const DESCANSO = 0.0625, RETENCION = 0.19;

  const mesDe = v => { const m = /^(\d{4})-(\d{2})$/.exec(String(v == null ? '' : v).trim()); return m && +m[2] >= 1 && +m[2] <= 12 ? v.trim() : null; };
  const quinDe = v => { const m = /^(\d{4}-\d{2})\s*([12])\s*Q$/i.exec(String(v == null ? '' : v).trim()); return m && mesDe(m[1]) ? { periodo: m[1], quincena: +m[2] } : null; };

  function leer(mat, matHoja1, hoy) {
    const out = { meses: [], quincenas: [], base: null, avisos: [], errores: [] };
    if (!mat) { out.errores.push('No encuentro la hoja «Resumen Quincenal».'); return out; }
    const hq = mat.findIndex(r => (r || []).some(c => norm(c) === 'quincena') && (r || []).some(c => norm(c).startsWith('jornal base')));
    if (hq < 0) { out.errores.push('«Resumen Quincenal»: no encuentro la tabla «Quincena · Jornal Base».'); return out; }
    const t = (mat[hq] || []).map(norm), ix = k => t.findIndex(c => c.startsWith(k));
    const iQ = ix('quincena'), iD = ix('dias'), iJ = ix('jornal base'), iR = ix('neto recibo'), iE = ix('neto efectivo');
    const porQ = new Map();
    for (let i = hq + 1; i < mat.length; i++) {
      const r = mat[i] || [], q = quinDe(r[iQ]); if (!q) { if (out.quincenas.length) break; else continue; }
      const f = { periodo: q.periodo, quincena: q.quincena, dias: num(r[iD]), jornal_base: num(r[iJ]), neto_recibo: num(r[iR]), neto_efectivo: num(r[iE]), personas: 0 };
      out.quincenas.push(f); porQ.set(q.periodo + '|' + q.quincena, f);
    }
    const hm = mat.findIndex((r, i) => i > hq && (r || []).some(c => norm(c) === 'mes') && (r || []).some(c => norm(c).startsWith('jornal base')));
    if (hm >= 0) {
      const tm = (mat[hm] || []).map(norm), iM = tm.indexOf('mes'), iJm = tm.findIndex(c => c.startsWith('jornal base'));
      for (let i = hm + 1; i < mat.length; i++) { const r = mat[i] || [], p = mesDe(r[iM]), j = num(r[iJm]); if (!p) { if (out.meses.length) break; else continue; } if (j != null && j > 0) out.meses.push({ periodo: p, jornal_efectivo: r2(j) }); }
    } else {                                   // sin tabla mensual: el valor del último quincena de cada mes
      const ult = new Map(); for (const q of out.quincenas) if (q.jornal_base > 0) ult.set(q.periodo, q.jornal_base);
      for (const [p, j] of ult) out.meses.push({ periodo: p, jornal_efectivo: r2(j) });
      out.avisos.push('No encontré la tabla «Por mes»: tomé el jornal de la última quincena de cada mes.');
    }
    const hd = mat.findIndex(r => (r || []).some(c => norm(c).startsWith('detalle por empleado')));       // solo se cuentan filas por quincena
    if (hd >= 0) for (let i = hd + 1; i < mat.length; i++) { const q = quinDe((mat[i] || [])[iQ]); if (q && porQ.has(q.periodo + '|' + q.quincena)) porQ.get(q.periodo + '|' + q.quincena).personas++; }
    if (hoy) { out.meses = out.meses.filter(m => m.periodo <= hoy); out.quincenas = out.quincenas.filter(q => q.periodo <= hoy); }
    if (matHoja1) {
      const f = (txt) => { const r = matHoja1.find(x => (x || []).some(c => norm(c) === txt)); return r ? num(r.find(c => typeof c === 'number')) : null; };
      const rec = f('recibo'), efe = f('efectivo'); if (rec != null && efe != null) out.base = { recibo: rec, efectivo: efe, dias: DIAS_BASE };
    } else out.avisos.push('No encontré «Hoja1» con la base (recibo / efectivo de 11 días): la escala se carga sin el recibo de referencia.');
    if (!out.meses.length) out.errores.push('No encontré jornales por mes.');
    out.meses.sort((a, b) => a.periodo < b.periodo ? -1 : 1);
    return out;
  }


  const perDe = v => {            // Date (UTC), serie de Excel o 'AAAA-MM…' → 'AAAA-MM'
    if (v instanceof Date) return isNaN(v) ? null : v.getUTCFullYear() + '-' + String(v.getUTCMonth() + 1).padStart(2, '0');
    if (typeof v === 'number' && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
    return mesDe(String(v == null ? '' : v).slice(0, 7));
  };
  function conceptos(mat, avisos, nombre) {          // → Map periodo → Map nro → { valor: máx, importe: máx }
    const out = new Map(); if (!mat) return out;
    const h = mat.findIndex(r => (r || []).some(c => norm(c) === 'periodo liquidado') && (r || []).some(c => norm(c) === 'nro. de concepto'));
    if (h < 0) { avisos.push('«' + nombre + '»: no encuentro las columnas «Período liquidado» y «Nro. de concepto».'); return out; }
    const t = mat[h].map(norm), iP = t.indexOf('periodo liquidado'), iN = t.indexOf('nro. de concepto'), iI = t.indexOf('importe liquidado'), iV = t.indexOf('valor liquidado');
    for (let i = h + 1; i < mat.length; i++) {
      const r = mat[i] || [], p = perDe(r[iP]), n = num(r[iN]); if (!p || n == null) continue;
      const m = out.get(p) || new Map(); out.set(p, m);
      const c = m.get(n) || { valor: null, importe: null }; m.set(n, c);
      const v = num(r[iV]), im = num(r[iI]); if (v != null && (c.valor == null || v > c.valor)) c.valor = v; if (im != null && (c.importe == null || Math.abs(im) > c.importe)) c.importe = Math.abs(im);
    }
    return out;
  }
  function leerLiquidacion(matRecibo, matOC, hoy) {
    const avisos = [], R = conceptos(matRecibo, avisos, 'NQN An 4H'), O = conceptos(matOC, avisos, 'NQN An OC'), por = new Map();
    const get = p => { if (!por.has(p)) por.set(p, { periodo: p }); return por.get(p); };
    for (const [p, m] of R) {
      const x = get(p), c = n => (m.get(n) || {});
      const hora = c(1000).valor != null ? c(1000).valor : c(1010).valor;
      if (hora != null) x.hora_recibo = r2(hora);
      if (c(1600).valor != null) x.mejora_hora = r2(c(1600).valor);
      if (c(1550).importe != null) x.presentismo_quincena = r2(c(1550).importe);
      if (hora && c(1100).valor != null && Math.abs(c(1100).valor / hora - DESCANSO) > 0.0005) avisos.push(p.replace('-', '') + ': el «Descanso Art-20» ya no es el 6,25 % de la hora (' + (c(1100).valor / hora * 100).toFixed(2) + ' %): revisar la fórmula.');
    }
    for (const [p, m] of O) { const c = m.get(55011); if (c && c.valor != null) get(p).jornal_efectivo = r2(c.valor); }
    let meses = [...por.values()].filter(m => m.hora_recibo != null || m.mejora_hora != null || m.presentismo_quincena != null || m.jornal_efectivo != null).sort((a, b) => a.periodo < b.periodo ? -1 : 1);
    if (hoy) meses = meses.filter(m => m.periodo <= hoy);
    if (!meses.length) avisos.push('No encontré valores de liquidación (hojas «NQN An 4H» / «NQN An OC»).');
    return { meses, avisos };
  }
  function unir(res, liq) {
    const out = { meses: [], quincenas: res ? res.quincenas : [], base: res ? res.base : null, avisos: [].concat(res ? res.avisos : [], liq ? liq.avisos : []), errores: res ? res.errores : [] };
    const por = new Map(); for (const m of (liq ? liq.meses : [])) por.set(m.periodo, Object.assign({}, m)); for (const m of (res ? res.meses : [])) por.set(m.periodo, Object.assign(por.get(m.periodo) || {}, m));
    out.meses = [...por.values()].sort((a, b) => a.periodo < b.periodo ? -1 : 1);
    if (!out.meses.length && !out.errores.length) out.errores.push('No encontré jornales ni valores de liquidación por mes.');
    return out;
  }
  function reciboQuincena(m, dias) {
    if (!m || m.hora_recibo == null) return { horas: null, bruto: null, neto: null };
    const horas = (dias || DIAS_BASE) * HS_DIA, bruto = horas * (m.hora_recibo * (1 + 2 * DESCANSO) + (m.mejora_hora || 0)) + (m.presentismo_quincena || 0);
    return { horas, bruto, neto: bruto * (1 - RETENCION) };
  }

  function derivar(jornal, dias) {
    if (jornal == null) return {};
    const j = Number(jornal); if (!Number.isFinite(j)) return {};
    const vh = j / HS_DIA, d = dias || DIAS_BASE;
    return { valor_hora: vh, hora_extra_50: vh * 1.5, quincena: j * d, q10: j * 10, q11: j * 11, q12: j * 12 };
  }

  /** filas ordenadas por periodo: agrega pct = valor / valor anterior − 1 (null en la primera) */
  function variaciones(filas, campo) {
    const o = [...filas].sort((a, b) => a.periodo < b.periodo ? -1 : 1); let ant = null;
    return o.map(f => { const v = Number(f[campo]), pct = ant && Number.isFinite(v) ? v / ant - 1 : null; if (Number.isFinite(v)) ant = v; return Object.assign({}, f, { pct }); });
  }

  function comparar(leido, estado) {
    const e = estado || {}, filas = [];
    const hay = (a, d, dec) => a == null ? 'nuevo' : Math.abs(Number(a) - d) < Math.pow(10, -dec) / 2 ? 'igual' : 'cambia';
    const add = (tabla, clave, campo, a, d, dec) => { if (d == null) return; filas.push({ tabla, clave, campo, antes: a == null ? null : Number(a), despues: d, estado: hay(a, d, dec) }); };
    const pm = new Map((e.meses || []).map(x => [x.periodo, x])), pq = new Map((e.quincenas || []).map(x => [x.periodo + '|' + x.quincena, x]));
    const pe = (leido.meses.find(m => m.jornal_efectivo != null) || {}).periodo;   // la base de partida (recibo / efectivo de 11 días) va en el primer mes con jornal de efectivo
    leido.meses.forEach(m => {
      const x = pm.get(m.periodo);
      add('mes', m.periodo, 'jornal_efectivo', x && x.jornal_efectivo, m.jornal_efectivo, 2);
      add('mes', m.periodo, 'hora_recibo', x && x.hora_recibo, m.hora_recibo, 2); add('mes', m.periodo, 'mejora_hora', x && x.mejora_hora, m.mejora_hora, 2); add('mes', m.periodo, 'presentismo_quincena', x && x.presentismo_quincena, m.presentismo_quincena, 2);
      if (m.periodo === pe && leido.base) { add('mes', m.periodo, 'recibo_quincenal_ref', x && x.recibo_quincenal_ref, leido.base.recibo, 2); add('mes', m.periodo, 'efectivo_quincenal_ref', x && x.efectivo_quincenal_ref, leido.base.efectivo, 2); }
    });
    for (const q of leido.quincenas) {
      const k = q.periodo + ' ' + q.quincena + 'Q', x = pq.get(q.periodo + '|' + q.quincena);
      add('quincena', k, 'dias', x && x.dias, q.dias, 0); add('quincena', k, 'jornal_base', x && x.jornal_base, q.jornal_base, 2);
      add('quincena', k, 'neto_recibo', x && x.neto_recibo, q.neto_recibo, 0); add('quincena', k, 'neto_efectivo', x && x.neto_efectivo, q.neto_efectivo, 0);
      add('quincena', k, 'personas', x && x.personas, q.personas, 0);
    }
    return filas;
  }
  return { leer, leerLiquidacion, unir, reciboQuincena, derivar, variaciones, comparar, DIAS_BASE, HS_DIA, DESCANSO, RETENCION };
});
