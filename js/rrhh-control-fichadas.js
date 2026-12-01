/* ==========================================================================
   RRHH · control «fichadas de la app vs lo que declara RRHH en Delta»: compara, día por día y persona por persona, el parte que arma la app con las
   novedades que RRHH ya tiene registradas (las importadas con «Importar de Tango»). Lógica pura, sin DOM ni nombres: solo legajos.
   partes: los de RRHHFichadas.armarPartes ya completados por la pantalla (pagado en minutos, marcas, aprob50/aprob100, id)
   novedades: [{ legajo, fecha:'AAAA-MM-DD', cod_novedad, cantidad (horas), origen }]
   Tipos de diferencia (nunca se corrige solo: la persona decide en la pantalla):
     · normal    → HSTRA (horas trabajadas) de RRHH ≠ horas normales del parte
     · extra     → HRSEX1 (extra 50 %) de RRHH ≠ extras de lunes a viernes del parte (aprobadas si ya se decidió; si no, las calculadas). Sábado, domingo y
                   feriado la app las paga en efectivo y no las compara: si RRHH cargó HRSEX1 ese día igual se muestra, contra 0.
     · ausencia  → RRHH declara una ausencia o licencia (enfermedad, ART, vacaciones, injustificada…) y NO le reconoce horas trabajadas ese día (sin HSTRA), pero la app
                   sí tiene horas. Si RRHH reconoce horas trabajadas y justifica el resto del día (p. ej. 3,5 h trabajadas + 4,5 h justificadas), no es una diferencia.
     · sin_parte → RRHH tiene horas ese día y la app no tiene parte (no hay fichadas cargadas, o el día no era laborable para la app)
   Los códigos de RRHH que no son de horas ni de plata (ADELANTO, DESCADEL) se ignoran. Las horas de RRHH se pasan a minutos redondeando.
   Personas que NO fichan (administrativos cuyas extras informa el supervisor y se cargan como novedades): opciones.noFichan = Set de legajos. Sus días «sin parte» no son una
   diferencia (nunca va a haber fichadas): no se listan, se cuentan en resumen.sinParteNoFichan, salvo que opciones.verNoFichan sea true.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHControlFichadas = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const cod = c => String(c == null ? '' : c).trim().toUpperCase();
  const min = h => Math.round((Number.isFinite(Number(h)) ? Number(h) : 0) * 60);
  const IGNORAR = new Set(['ADELANTO', 'DESCADEL']), HORAS = new Set(['HSTRA', 'HRSEX1']);
  const dow = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
  const TIPOS = { normal: 'Horas normales', extra: 'Extras 50 %', ausencia: 'Ausencia en RRHH, con horas en la app', sin_parte: 'Horas en RRHH, sin parte en la app' };

  /** Extras de lunes a viernes (minutos) que la app va a pagar por recibo: las aprobadas si ya hay decisión, si no las calculadas. */
  function extraSemana(p) {
    const fin = dow(p.fecha) === 0 || dow(p.fecha) === 6 || (p.marcas || []).includes('feriado');
    if (fin) return { sem: 0, fin: true };
    const e50 = p.aprob50 != null ? p.aprob50 : ((p.pagado || {})['EXTRA 50%'] || 0), e100 = p.aprob100 != null ? p.aprob100 : ((p.pagado || {})['EXTRA 100%'] || 0);
    return { sem: e50 + e100, fin: false };
  }
  function comparar(partes, novedades, opciones) {
    const tol = (opciones && opciones.tolMin) != null ? opciones.tolMin : 1;
    const nov = new Map();
    for (const n of novedades || []) {
      const c = cod(n.cod_novedad); if (IGNORAR.has(c)) continue;
      const f = String(n.fecha).slice(0, 10), k = Number(n.legajo) + '|' + f;
      let g = nov.get(k); if (!g) nov.set(k, g = { legajo: Number(n.legajo), fecha: f, hs: 0, ex: 0, aus: [], origenes: new Set() });
      if (c === 'HSTRA') g.hs += min(n.cantidad); else if (c === 'HRSEX1') g.ex += min(n.cantidad); else g.aus.push(c);
      if (n.origen) g.origenes.add(String(n.origen));
    }
    const noFichan = (opciones && opciones.noFichan) || new Set(), ver = !!(opciones && opciones.verNoFichan);
    const filas = [], vistos = new Set(), resumen = { normal: 0, extra: 0, ausencia: 0, sin_parte: 0, dias: 0, coinciden: 0, sinParteNoFichan: 0, personasNoFichan: 0 }, quienes = new Set();
    const empuja = (tipo, base, app, rrhh, extra) => { resumen[tipo]++; filas.push({ tipo, legajo: base.legajo, fecha: base.fecha, id: base.legajo + '|' + base.fecha, app, rrhh, dif: rrhh - app, origen: [...(base.origenes || [])].sort().join(' · '), ...extra }); };
    for (const p of partes || []) {
      const k = p.legajo + '|' + p.fecha, g = nov.get(k); vistos.add(k);
      if (!g) continue;                                  // RRHH no registró nada ese día: no hay con qué comparar
      resumen.dias++;
      const normal = (p.pagado || {})['NORMAL 1'] || 0, ex = extraSemana(p), antes = filas.length, base = { legajo: p.legajo, fecha: p.fecha, origenes: g.origenes };
      if (g.hs || normal) if (Math.abs(g.hs - normal) >= tol) empuja('normal', base, normal, g.hs, { codigos: (p.codigos || []).join(','), marcas: (p.marcas || []).join(' · ') });
      if (g.ex || ex.sem) if (Math.abs(g.ex - ex.sem) >= tol) empuja('extra', base, ex.sem, g.ex, { fin: ex.fin, marcas: (p.marcas || []).join(' · ') });
      if (g.aus.length && normal > 0 && !g.hs) empuja('ausencia', base, normal, 0, { codigos: [...new Set(g.aus)].join(','), marcas: (p.marcas || []).join(' · ') });
      if (filas.length === antes) resumen.coinciden++;
    }
    for (const [k, g] of nov) {
      if (vistos.has(k) || !(g.hs || g.ex)) continue;
      if (noFichan.has(g.legajo)) { resumen.sinParteNoFichan++; quienes.add(g.legajo); if (!ver) continue; }
      empuja('sin_parte', g, 0, g.hs + g.ex, { hs: g.hs, ex: g.ex, codigos: g.aus.join(',') });
    }
    resumen.personasNoFichan = quienes.size;
    filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.legajo - b.legajo || a.tipo.localeCompare(b.tipo));
    // Hasta qué día llegan los dos lados (para ver si RRHH ya procesó más de lo que se cargó en la app)
    const maxF = a => a.reduce((m, f) => (f > m ? f : m), '');
    const hasta = { rrhh: maxF([...nov.values()].filter(g => g.hs).map(g => g.fecha)), app: maxF((partes || []).filter(p => ((p.pagado || {})['NORMAL 1'] || 0) > 0 || (p.horas || []).length).map(p => p.fecha)) };
    return { filas, resumen, hasta };
  }
  return { comparar, extraSemana, TIPOS };
});
