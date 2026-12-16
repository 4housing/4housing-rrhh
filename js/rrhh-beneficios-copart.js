/* ==========================================================================
   RRHH · pasa el detalle de los Excel de Copar (Administrativos y Operarios, hoja «Detalle») a los usos de «Beneficios». Lógica pura, sin DOM ni red.
   Cada fila del Detalle: Tipo (col. C) · Período AAAAMM (D) · Legajo (E) · Importe (J) · comentario libre en alguna columna a la derecha.
     4- Hogar   → Combo Hogar (valor del mes + quién lo usa) · 5- Justino → Combo Justino (importe por persona, se descuenta)
     1- Comisión Alq → «Comisión Rental - Alquiler» (55050) · 1- Comisión DTM → «Comisión Rental - Servicios (DTM)» (55051): importe por persona, a favor (suman al efectivo)
     6- Otros   → según el comentario: Cochera · Viáticos (viáticos, combustible, peajes, rendiciones) · SAC · Adicionales con nota
                  («Capacitación» por el curso de inglés, «Vacaciones trabajadas», «Sábado trabajado»).
   Quedan AFUERA, sin cargar: préstamos, compras, adelantos, hurto, errores de pago, tarjeta corporativa y lo que no se entiende (no son costo del sueldo).
   Solo se usa legajo, mes e importe; el nombre de la persona nunca se lee.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHBeneficiosCopart = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const r2 = n => Math.round(n * 100) / 100;
  const sinTil = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const BEN = { hogar: 'Combo Hogar', justino: 'Combo Justino', cochera: 'Cochera', viaticos: 'Viáticos', sac: 'SAC', adicionales: 'Adicionales', comAlq: 'Comisión Rental - Alquiler', comServ: 'Comisión Rental - Servicios (DTM)' };

  /** Comentario de «Otros» → { ben, nota } (ben null = queda afuera; motivo explica por qué). */
  function clasificarOtros(comentario) {
    const c = sinTil(comentario);
    if (!c.trim()) return { ben: null, motivo: 'sin comentario' };
    if (/prestamo|heladera|inyecc|adelant|pidio prest|hurto|error de pago|tarjeta|gasto personal/.test(c)) return { ben: null, motivo: 'recupero, compra, adelanto o ajuste (no es costo)' };
    if (/cochera/.test(c)) return { ben: BEN.cochera };
    if (/\bsac\b|aguinaldo/.test(c)) return { ben: BEN.sac };
    if (/viatic|combustible|peaje|rendicion/.test(c)) return { ben: BEN.viaticos };
    if (/curso/.test(c)) return { ben: BEN.adicionales, nota: 'Capacitación' };
    if (/vacacion/.test(c)) return { ben: BEN.adicionales, nota: 'Vacaciones trabajadas' };
    if (/sabado/.test(c)) return { ben: BEN.adicionales, nota: 'Sábado trabajado' };
    return { ben: null, motivo: 'comentario no reconocido' };
  }

  /** matriz de la hoja «Detalle» (header:1) → filas [{ tipo, periodo:'AAAA-MM', legajo, importe, comentario }]. Ignora lo que no tiene legajo, mes o importe. */
  function leerDetalle(matriz) {
    const out = [];
    for (const r of matriz || []) {
      if (!r || typeof r[3] !== 'number' || typeof r[4] !== 'number' || !Number.isInteger(r[4]) || r[4] <= 0) continue;
      const per = String(Math.trunc(r[3])); if (!/^\d{6}$/.test(per)) continue;
      const imp = typeof r[9] === 'number' && isFinite(r[9]) ? r[9] : 0; if (Math.abs(imp) < 0.005) continue;
      const com = r.slice(10).filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()).join(' · ');
      out.push({ tipo: String(r[2] == null ? '' : r[2]).trim(), periodo: per.slice(0, 4) + '-' + per.slice(4), legajo: r[4], importe: imp, comentario: com });
    }
    return out;
  }

  /**
   * archivos: [{ grupo:'mens'|'ope', filas }] (filas de leerDetalle) · opciones: { desde:'AAAA-MM', hasta:'AAAA-MM' }
   * → { usos:[{ ben, periodo, grupo, legajo, importe|null, nota }], valores:[{ ben, periodo, grupo, valor }], afuera:{ motivo:{ n, importe } }, avisos:[] }
   *   Combo Hogar: valor del mes = el importe más repetido; los que pagan otro importe se avisan (el valor por persona de la app es uno solo por mes).
   *   Individuales (Cochera, Viáticos, Adicionales, Justino): importe por persona, en positivo. SAC: solo se marca a la persona (el importe lo calcula la app).
   */
  function armar(archivos, opciones) {
    const o = Object.assign({ desde: '0000-00', hasta: '9999-99' }, opciones || {});
    const acc = new Map(), afuera = {}, avisos = [], suma = (k, v) => { afuera[k] = afuera[k] || { n: 0, importe: 0 }; afuera[k].n++; afuera[k].importe = r2(afuera[k].importe + v); };
    for (const a of archivos || []) for (const f of a.filas || []) {
      if (f.periodo < o.desde || f.periodo > o.hasta) continue;
      let ben = null, nota = '';
      if (/^4/.test(f.tipo) && /hogar/i.test(f.tipo)) ben = BEN.hogar;
      else if (/^5/.test(f.tipo) && /justino/i.test(f.tipo)) ben = BEN.justino;
      else if (/^1/.test(f.tipo) && /comision/i.test(sinTil(f.tipo)) && /alq/i.test(f.tipo)) ben = BEN.comAlq;                       // = concepto 55050 de Tango
      else if (/^1/.test(f.tipo) && /comision/i.test(sinTil(f.tipo)) && /dtm|serv/i.test(f.tipo)) ben = BEN.comServ;                 // = concepto 55051 de Tango
      else if (/^6/.test(f.tipo) && /otros/i.test(f.tipo)) { const c = clasificarOtros(f.comentario); if (!c.ben) { suma(c.motivo, f.importe); continue; } ben = c.ben; nota = c.nota || ''; }
      else continue;
      const k = [ben, f.periodo, a.grupo, f.legajo].join('|'), e = acc.get(k) || { ben, periodo: f.periodo, grupo: a.grupo, legajo: f.legajo, importe: 0, notas: new Set() };
      e.importe = r2(e.importe + f.importe); if (nota) e.notas.add(nota); acc.set(k, e);
    }
    const usos = [], porMes = new Map();
    for (const e of acc.values()) {
      if (e.ben === BEN.sac) { if (e.importe > 0) usos.push({ ben: e.ben, periodo: e.periodo, grupo: e.grupo, legajo: e.legajo, importe: null, nota: '' }); else suma('SAC en cero o negativo', e.importe); continue; }
      const neg = e.ben === BEN.hogar || e.ben === BEN.justino, imp = r2(neg ? -e.importe : e.importe);   // los descuentos vienen con signo negativo en el Excel
      if (!(imp > 0)) { suma(e.ben + ' en cero o con signo contrario', e.importe); continue; }
      usos.push({ ben: e.ben, periodo: e.periodo, grupo: e.grupo, legajo: e.legajo, importe: e.ben === BEN.hogar ? null : imp, nota: [...e.notas].join(' · ') });
      if (e.ben === BEN.hogar) { const k = e.periodo + '|' + e.grupo, m = porMes.get(k) || new Map(); m.set(imp, (m.get(imp) || 0) + 1); porMes.set(k, m); }
    }
    const valores = [], hogar = new Map();
    for (const [k, m] of porMes) {
      const [periodo, grupo] = k.split('|'), top = [...m.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
      valores.push({ ben: BEN.hogar, periodo, grupo, valor: top }); hogar.set(k, { top, otros: [...m.values()].reduce((s, n) => s + n, 0) - m.get(top) });
    }
    for (const [k, h] of hogar) if (h.otros) avisos.push('Combo Hogar ' + k.split('|')[0] + ' (' + k.split('|')[1] + '): ' + h.otros + ' persona(s) pagan un importe distinto del valor del mes (' + h.top + '); queda el valor del mes.');
    // Todos los beneficios cargados en un mes/grupo dejan «guardado» ese mes (también los individuales, con valor 0)
    const vistos = new Set(valores.map(v => [v.ben, v.periodo, v.grupo].join('|')));
    for (const u of usos) { const k = [u.ben, u.periodo, u.grupo].join('|'); if (!vistos.has(k)) { vistos.add(k); valores.push({ ben: u.ben, periodo: u.periodo, grupo: u.grupo, valor: 0 }); } }
    usos.sort((a, b) => a.periodo.localeCompare(b.periodo) || a.ben.localeCompare(b.ben) || a.legajo - b.legajo);
    return { usos, valores, afuera, avisos };
  }
  return { BEN, clasificarOtros, leerDetalle, armar };
});
