/* ==========================================================================
   RRHH · «Bonos Extra»: bonos excepcionales por proyecto, pagados por hitos. Lógica pura, sin DOM (se prueba en test/bono-extra.test.js).
   · Un bono tiene hitos { nro, descripcion, referencia, periodo 'AAAA-MM', porcentaje 0..1 } y personas { legajo, base }.
   · Bono de una persona en un hito = base × porcentaje (a centavos), salvo que haya un ajuste { bono_id, nro, legajo, importe } (importe a mano; 0 = no cobra ese hito).
   · La proyección reparte esos pagos por mes y persona; el mapa del mes alimenta la columna «Bono proyecto» de la Liquidación de efectivo mensualizados.
   Solo se usa legajo e importes (sin datos personales).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHBonoExtra = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

  /** base × porcentaje, a centavos. */
  const importeHito = (base, pct) => r2(num(base) * num(pct));

  /**
   * o: { bonos:[{id,nombre,activo}], hitos:[{bono_id,nro,descripcion,referencia,periodo,porcentaje}], personas:[{bono_id,legajo,base}], ajustes:[{bono_id,nro,legajo,importe}] }
   * → [{ bono_id, bono, nro, descripcion, referencia, periodo, legajo, base, porcentaje, auto, importe, ajustado }] ordenado por bono, hito y legajo
   */
  function pagos(o) {
    const aj = new Map((o.ajustes || []).map(a => [a.bono_id + '|' + a.nro + '|' + a.legajo, num(a.importe)]));
    const out = [];
    for (const b of (o.bonos || []).filter(x => x.activo !== false)) {
      const hs = (o.hitos || []).filter(h => Number(h.bono_id) === Number(b.id)).sort((x, y) => num(x.nro) - num(y.nro));
      const ps = (o.personas || []).filter(p => Number(p.bono_id) === Number(b.id)).sort((x, y) => num(x.legajo) - num(y.legajo));
      for (const h of hs) for (const p of ps) {
        const auto = importeHito(p.base, h.porcentaje), k = b.id + '|' + h.nro + '|' + p.legajo, ajustado = aj.has(k);
        out.push({ bono_id: Number(b.id), bono: b.nombre, nro: Number(h.nro), descripcion: h.descripcion || '', referencia: h.referencia || '', periodo: h.periodo, legajo: Number(p.legajo), base: num(p.base), porcentaje: num(h.porcentaje), auto, importe: ajustado ? r2(aj.get(k)) : auto, ajustado });
      }
    }
    return out;
  }

  /** Lo que cae en un mes: Map(legajo → importe) (suma de todos los bonos extra de ese mes). */
  function mapaMes(pg, periodo) {
    const m = new Map();
    for (const p of pg) if (p.periodo === periodo && p.importe) m.set(p.legajo, r2((m.get(p.legajo) || 0) + p.importe));
    return m;
  }

  /**
   * Proyección por persona y mes. nombres: Map(legajo → nombre) (opcional).
   * → { meses:['AAAA-MM',…], bonos:[{id,nombre}], filas:[{ legajo, nombre, porMes:{mes:importe}, porBonoMes:{bonoId:{mes:importe}}, total }], totales:{ porMes:{mes:n}, porBonoMes:{bonoId:{mes:n}}, total } }
   */
  function proyeccion(pg, nombres) {
    const meses = [...new Set(pg.map(p => p.periodo))].sort(), bonos = [], vistos = new Set();
    for (const p of pg) if (!vistos.has(p.bono_id)) { vistos.add(p.bono_id); bonos.push({ id: p.bono_id, nombre: p.bono }); }
    const f = new Map(), tM = {}, tB = {};
    for (const b of bonos) tB[b.id] = {};
    for (const p of pg) {
      const o = f.get(p.legajo) || { legajo: p.legajo, nombre: (nombres && nombres.get(p.legajo)) || '', porMes: {}, porBonoMes: {}, total: 0 };
      o.porMes[p.periodo] = r2((o.porMes[p.periodo] || 0) + p.importe);
      (o.porBonoMes[p.bono_id] = o.porBonoMes[p.bono_id] || {})[p.periodo] = r2(((o.porBonoMes[p.bono_id] || {})[p.periodo] || 0) + p.importe);
      o.total = r2(o.total + p.importe); f.set(p.legajo, o);
      tM[p.periodo] = r2((tM[p.periodo] || 0) + p.importe); tB[p.bono_id][p.periodo] = r2((tB[p.bono_id][p.periodo] || 0) + p.importe);
    }
    const filas = [...f.values()].sort((a, b) => a.legajo - b.legajo);
    return { meses, bonos, filas, totales: { porMes: tM, porBonoMes: tB, total: r2(filas.reduce((s, x) => s + x.total, 0)) } };
  }

  /** Porcentaje que se escribe en pantalla («30», «12,5») → fracción 0..1 (o null si no se entiende). */
  function aFraccion(t) {
    const x = String(t == null ? '' : t).trim().replace('%', '').replace(',', '.'); if (x === '') return null;
    const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 10000 : null;
  }
  return { importeHito, pagos, mapaMes, proyeccion, aFraccion };
});
