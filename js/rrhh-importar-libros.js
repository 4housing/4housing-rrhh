/* ==========================================================================
   RRHH · carga de varios libros de control juntos (LIQUIDACION_MENSUAL_SUELDOS_AAAAMM). Sin DOM ni red.
   Por cada libro: el recibo 4H sale de «Liquidacion Mensual»; la liquidación OC de «Liquidacion Mensual (2)» si existe;
   si no existe (meses anteriores a julio 2026), el efectivo sale de las hojas Admin, Ope y Gcia.
   No lee el padrón (los legajos no se tocan: un libro viejo pisaría datos más nuevos) ni novedades.
   Solo se guardan legajo, concepto, importe, cantidad y valor (lo mismo que la carga de un mes por vez).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rrhh-importador.js'), require('./rrhh-efectivo-hist.js'));
  else root.RRHHImportarLibros = factory(root.RRHHImportador, root.RRHHEfectivoHist);
})(typeof self !== 'undefined' ? self : this, function (R, H) {
  'use strict';

  /**
   * o: { archivo, nombres (hojas del libro), leer(nombreHoja) → matriz, neuquen: Set de legajos }
   * → { archivo, periodo, errores[], advertencias[], res4h, resoc, efectivo }  (con errores no se importa)
   */
  function analizarLibro(o) {
    const out = { archivo: o.archivo, periodo: null, errores: [], advertencias: [], res4h: null, resoc: null, efectivo: null };
    const h = R.hojasDeControl(o.nombres);
    if (!h.cuatroH) { out.errores.push('No encontré la hoja «Liquidacion Mensual»: ¿es el Excel de control del mes?'); return out; }
    const r4 = R.parseResumen(o.leer(h.cuatroH));
    if (r4.errores.length) { out.errores.push('Recibo 4H: ' + r4.errores[0]); return out; }
    out.res4h = r4; out.periodo = r4.periodo;
    out.advertencias.push(...r4.advertencias.map(a => 'Recibo 4H: ' + a));
    if (!out.periodo) { out.errores.push('No pude saber el período del recibo 4H.'); return out; }
    if (h.oc) {
      const ro = R.parseResumen(o.leer(h.oc));
      if (ro.errores.length) { out.errores.push('Liquidación OC: ' + ro.errores[0]); return out; }
      if (ro.periodo !== out.periodo) { out.errores.push('El período de la hoja OC (' + ro.periodo + ') no coincide con el del recibo (' + out.periodo + ').'); return out; }
      out.resoc = ro;
      out.advertencias.push(...ro.advertencias.map(a => 'Liquidación OC: ' + a));
    } else {
      const he = H.hojasDeEfectivo(o.nombres), mats = {};
      for (const k of Object.keys(he)) if (he[k]) mats[k] = o.leer(he[k]);
      const re = H.parseHojas(mats, { neuquen: o.neuquen || new Set() });
      if (re.errores.length) { out.errores.push('Efectivo: ' + re.errores[0]); return out; }
      re.periodo = out.periodo; out.efectivo = re;
      out.advertencias.push(...re.advertencias.map(a => 'Efectivo: ' + a));
    }
    return out;
  }

  /** Ordena por mes y marca como error los meses repetidos (queda el primero). existentes: Set de períodos que ya tienen liquidación cargada. */
  function ordenar(analisis, existentes) {
    const lista = analisis.slice().sort((a, b) => (a.periodo || '9999').localeCompare(b.periodo || '9999') || String(a.archivo).localeCompare(String(b.archivo)));
    const vistos = new Map();
    for (const a of lista) {
      if (!a.periodo || a.errores.length) continue;
      if (vistos.has(a.periodo)) { a.errores.push('El mes ' + a.periodo + ' ya viene en «' + vistos.get(a.periodo) + '»: no se carga dos veces.'); continue; }
      vistos.set(a.periodo, a.archivo);
      a.reemplaza = !!(existentes && existentes.has(a.periodo));
    }
    return lista;
  }

  /** Resumen en una línea de qué se va a cargar de un libro. */
  function resumenLinea(a) {
    if (a.errores.length || !a.res4h) return '';
    const p = ['recibo 4H: ' + a.res4h.filas.length + ' filas'];
    if (a.resoc) p.push('efectivo (OC): ' + a.resoc.filas.length + ' filas');
    else if (a.efectivo) {
      const tot = a.efectivo.filas.reduce((s, f) => s + f.importe, 0);
      p.push('efectivo de las hojas: ' + a.efectivo.filas.length + ' filas, $' + Math.round(tot).toLocaleString('es-AR'));
    }
    return p.join(' · ');
  }

  return { analizarLibro, ordenar, resumenLinea };
});
