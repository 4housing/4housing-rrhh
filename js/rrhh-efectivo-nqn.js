/* ==========================================================================
   RRHH · «Efectivo Oper NQN»: efectivo de los jornalizados de Neuquén. Lógica pura, sin DOM (test/efectivo-nqn.test.js).
   Regla (deducida de la liquidación de noviembre 2026 de 4H_OC y verificada a mano contra lo liquidado a 4 personas; sigue marcada «a verificar»):
     · Días      = novedades HSNQN (4H_OC) del mes × jornal por día                       → concepto 55011 «Copar. Neuquén»
     · Jornal    = el propio de la persona (rrhh_nqn_persona.jornal_dia) si lo tiene; si no, el de la escala de Neuquén del mes (Escalas › Escala Neuquén)
     · Hora extra 50 % = horas HRSEX1 × (jornal ÷ 8, redondeado a centavos) × 1,5         → concepto 55014
     · Sábado    = días SABADO × importe fijo por sábado de la persona (rrhh_nqn_persona.sabado_importe) → concepto 55017 «Sábado NQN» (hipótesis: se multiplica por la cantidad de sábados)
     · A pagar   = suma, redondeada HACIA ARRIBA al millar siguiente (el «Redondeo» 99999 de Tango).
   La «Gratificación por Liq. Final» (concepto 55500) NO se calcula (regla pendiente de definir con RRHH): se carga a mano por persona y mes (rrhh_nqn_persona.gratificacion) y suma en «A pagar». Otros conceptos que liquide Tango se muestran como «Otros Tango».
   armar({ personas:[{ legajo, nombre }], jornal:número|null (escala), filas:[{ legajo, nro_concepto, importe, cantidad, valor }] (4H_OC del mes), nov:[{ legajo, cod_novedad, cantidad }], fijos: Map(legajo → { jornal_dia, sabado_importe, gratificacion }) })
     → { filas:[{ legajo, nombre, jornal, dias, horas, sabados, cDias, cHe, cSab, cGrat, sub, aPagar, t55011, t55014, t55017, tGrat, tOtros, tOtrosDet, tRedondeo, tTotal, dif, estado }], hayLiquidacion }
   estado: 'ok' (días, horas extra y sábados coinciden con Tango ±1 $) · 'dif' · 'sinliq' (Tango no liquidó efectivo a la persona) · 'sinescala' (no hay jornal) · 'faltasab' (hay sábados y no se cargó el importe por sábado)
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHEfectivoNqn = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const TOL_CONCEPTO = 100;   // pesos por concepto (hipótesis mía: sale del redondeo por quincena; verificada con noviembre 2026: diferencias de $ 24,67 y $ 83,70)
  const up = s => String(s == null ? '' : s).trim().toUpperCase();
  const arribaMil = n => (n > 0 ? Math.ceil(r2(n) / 1000 - 1e-9) * 1000 : 0);
  function armar(o) {
    const esc = o.jornal == null ? null : num(o.jornal), fijos = o.fijos instanceof Map ? o.fijos : new Map(), por = new Map(), nov = new Map();
    for (const f of o.filas || []) { const n = Number(f.nro_concepto); if (n < 55000) continue; const l = Number(f.legajo); if (!por.has(l)) por.set(l, []); por.get(l).push(f); }
    const desde = Number(o.desdeDia) || 0;      // si Tango trae solo la 2ª quincena, se calcula solo lo de esos días (novedades con fecha desde el día 16)
    for (const n of o.nov || []) { if (desde && Number(String(n.fecha || '').slice(8, 10)) < desde) continue; const k = Number(n.legajo) + '|' + up(n.cod_novedad); nov.set(k, r2((nov.get(k) || 0) + num(n.cantidad))); }
    const filas = (o.personas || []).map(p => {
      const lg = Number(p.legajo), fs = por.get(lg) || [], fj = fijos.get(lg) || {}, jornal = fj.jornal_dia != null ? num(fj.jornal_dia) : esc;
      const dias = nov.get(lg + '|HSNQN') || 0, horas = nov.get(lg + '|HRSEX1') || 0, sabados = nov.get(lg + '|SABADO') || 0, sabImp = fj.sabado_importe == null ? null : num(fj.sabado_importe), cGrat = fj.gratificacion == null ? 0 : r2(num(fj.gratificacion));
      const hora = jornal == null ? null : r2(jornal / 8);
      const cDias = jornal == null ? 0 : r2(dias * jornal), cHe = hora == null ? 0 : r2(hora * 1.5 * horas), cSab = sabados > 0 && sabImp != null ? r2(sabados * sabImp) : 0;
      const sub = r2(cDias + cHe + cSab + cGrat), aPagar = arribaMil(sub);
      const suma = nro => r2(fs.filter(f => Number(f.nro_concepto) === nro).reduce((s, f) => s + num(f.importe), 0));
      const t55011 = suma(55011), t55014 = suma(55014), t55017 = suma(55017), tGrat = suma(55500), tRedondeo = suma(99999);
      const otras = fs.filter(f => ![55011, 55014, 55017, 55500, 99999].includes(Number(f.nro_concepto))), m = new Map();
      otras.forEach(f => m.set(Number(f.nro_concepto), r2((m.get(Number(f.nro_concepto)) || 0) + num(f.importe))));
      const tOtros = r2(otras.reduce((s, f) => s + num(f.importe), 0)), tTotal = r2(t55011 + t55014 + t55017 + tGrat + tOtros + tRedondeo);
      // Tango liquida cada quincena por separado y redondea cada una: queda una diferencia de centavos (hasta unos pocos pesos) entre días × jornal y el 55011 sumado. Se tolera hasta TOL_CONCEPTO por concepto; lo que importa es el total a pagar.
      const ok = Math.abs(cDias - t55011) <= TOL_CONCEPTO && Math.abs(cHe - t55014) <= TOL_CONCEPTO && Math.abs(cSab - t55017) <= TOL_CONCEPTO && Math.abs(cGrat - tGrat) <= TOL_CONCEPTO;
      const estado = !fs.length ? 'sinliq' : jornal == null ? 'sinescala' : sabados > 0 && sabImp == null ? 'faltasab' : ok ? 'ok' : 'dif';
      return { legajo: lg, nombre: p.nombre || '', jornal, dias, horas, sabados, cDias, cHe, cSab, cGrat, sub, aPagar, t55011, t55014, t55017, tGrat, tOtros, tOtrosDet: [...m].map(([k, v]) => k + ': ' + v).join(' · '), tRedondeo, tTotal, dif: fs.length ? r2(aPagar - tTotal) : null, estado };
    }).sort((a, b) => a.legajo - b.legajo);
    return { filas, hayLiquidacion: filas.some(f => f.estado !== 'sinliq') };
  }
  const normTipo = t => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  /** ¿La liquidación de Tango trae la 2ª quincena pero no la 1ª? (filas con tipo_liquidacion) → true = hay que comparar solo la 2ª quincena. */
  function soloSegundaQuincena(filas) {
    const t = new Set((filas || []).map(f => normTipo(f.tipo_liquidacion)));
    return [...t].some(x => /segunda quincena/.test(x)) && ![...t].some(x => /primera quincena/.test(x));
  }
  /** Con Tango sin «Primera Quincena» puede pasar que la 2ª quincena traiga solo la 2ª mitad (comparar desde el día 16) o el mes entero (la 1ª se cargó adentro).
   *  Por persona se queda con el cálculo que más se acerca a lo liquidado. rEntero = armar sin corte, rMitad = armar con desdeDia 16 (o null). → { filas, hayLiquidacion, usaMitad } */
  function elegir(rEntero, rMitad) {
    if (!rMitad) return { filas: rEntero.filas, hayLiquidacion: rEntero.hayLiquidacion, usaMitad: false };
    let usaMitad = false;
    const filas = rEntero.filas.map(f => {
      const m = rMitad.filas.find(x => x.legajo === f.legajo);
      if (m && f.dif != null && m.dif != null && Math.abs(m.dif) + 0.5 < Math.abs(f.dif)) { usaMitad = true; return m; }
      return f;
    });
    return { filas, hayLiquidacion: rEntero.hayLiquidacion, usaMitad };
  }
  return { armar, arribaMil, soloSegundaQuincena, elegir };
});
