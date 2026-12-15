/* ==========================================================================
   RRHH · «Costo por concepto»: lo liquidado agrupado por FAMILIAS de concepto (sueldos trabajados, licencias pagadas, SAC…), mes a mes. Sin DOM.
   Cada línea liquidada (rrhh_liquidacion_filas) cae en UNA familia según el catálogo de conceptos; la asignación se puede cambiar concepto por concepto
   (overrides: Map 'empresa|nro' → familia, tabla rrhh_concepto_familia). Como la familia se decide al leer, cambiarla reclasifica todos los meses ya cargados.
   Reglas por defecto (de las banderas del catálogo, no del nombre):
     línea aguinaldo → «SAC» · línea bajas → «Bajas e indemnizaciones»
     trata 'excluir' (adelantos, descuentos) → «Adelantos y descuentos (no son costo)», que la pantalla trae destildada · 'retencion' → no aparece · sin catalogar o sin tratamiento definido → «Sin clasificar»
     trata 'directo_proyecto' → «Bonos de proyecto» · 'cuenta_rrhh' → «Beneficios (cuenta RRHH)»
     trata 'costo': 4H OC → «Efectivo (coparticipación y otros)» · grupo Contribuciones → «Contribuciones patronales»
                    tipo de hora vacaciones → «Vacaciones» · enfermedad, ART o justificada → «Licencias pagadas» · el resto → «Sueldos trabajados»
   Lo que no sale bien por defecto (licencias sin tipo de hora, ajustes retroactivos, gratificaciones…) se asigna concepto por concepto (sql/rrhh_24_carga_familias.sql).
   Meses sin liquidación OC en Tango: el efectivo sale de las hojas Admin, Ope y Gcia (sin detalle por concepto) y se muestra como una sola línea.
   Meses cuya liquidación no trae ningún bono de proyecto: se suman los bonos del histórico (por el mes contable). Si trae bonos, se suman solo los del histórico pagados fuera de Tango.
   Sumas en centavos enteros. Control: la suma de las familias de costo = «cuesta total» del informe de costo por empleado (ver test).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rrhh-calculo.js'));
  else root.RRHHCostoConcepto = factory(root.RRHHCalculo);
})(typeof self !== 'undefined' ? self : this, function (Calc) {
  'use strict';
  const cent = x => Math.round((Number(x) || 0) * 100);
  const F = { TRAB: 'Sueldos trabajados', LIC: 'Licencias pagadas', VAC: 'Vacaciones', AJU: 'Ajustes retroactivos', GRAT: 'Gratificaciones y compensaciones', SAC: 'SAC', BAJAS: 'Bajas e indemnizaciones', CONTRIB: 'Contribuciones patronales',
              BONOS: 'Bonos de proyecto', EFVO: 'Efectivo (coparticipación y otros)', BENEF: 'Beneficios (cuenta RRHH)', ADEL: 'Adelantos y descuentos (no son costo)', SIN: 'Sin clasificar' };
  const FAMILIAS = [F.TRAB, F.LIC, F.VAC, F.AJU, F.GRAT, F.SAC, F.BAJAS, F.CONTRIB, F.BONOS, F.EFVO, F.BENEF, F.ADEL, F.SIN];
  const LICENCIAS = ['enfermedad', 'art', 'justificada'];
  const claveDe = (empresa, nro) => empresa + '|' + nro;

  /** Familia de una línea liquidada (o null si no es costo). */
  function familiaDe(fila, c, overrides) {
    const k = claveDe(fila.empresa, fila.nro_concepto);
    if (c && fila.empresa === '4H' && c.grupo_sistema === 'Retenciones') return null;    // lo que se le descuenta a la persona no es costo (ni siquiera en un aguinaldo o una baja)
    if (c && c.trata === 'excluir') return F.ADEL;                                             // adelantos y descuentos (p. ej. 55041, 91000 Devolución Ganancias): no son costo, pero están en el Costo Excel; viene destildada como los beneficios
    if (c && c.trata === 'retencion') return null;
    const porTipo = Calc.lineaDeFila(fila, null);                                          // liquidación de tipo Aguinaldo o Bajas: manda sobre el concepto
    if (porTipo === 'aguinaldo') return F.SAC;
    if (porTipo === 'bajas') return F.BAJAS;
    if (overrides && overrides.has(k)) return overrides.get(k);
    if (!c) return F.SIN;
    const linea = Calc.lineaDeFila(fila, c);
    if (linea === 'aguinaldo') return F.SAC;
    if (linea === 'bajas') return F.BAJAS;
    const trata = c.trata;
    if (!trata) return F.SIN;
    if (trata === 'retencion') return null;
    if (trata === 'directo_proyecto') return F.BONOS;
    if (trata === 'cuenta_rrhh') return F.BENEF;
    if (trata !== 'costo') return F.SIN;
    if (fila.empresa === '4H_OC') return F.EFVO;
    if (c.grupo_sistema === 'Contribuciones') return F.CONTRIB;
    if (c.tipo_hora === 'vacaciones') return F.VAC;
    if (LICENCIAS.includes(c.tipo_hora)) return F.LIC;
    return F.TRAB;
  }

  /**
   * filasPorMes: { 'AAAA-MM': [{ legajo, empresa, tipo_liquidacion, nro_concepto, importe }] } · catalogo: rrhh_conceptos · overrides: Map 'empresa|nro' → familia
   * extras (opcional): { efectivo: Map(mes → Map(legajo → centavos)), bonos: Map(mes → Map(legajo → centavos)), bonosFuera: ídem, solo los pagados fuera de Tango }  (efectivo histórico y bonos del histórico)
   * → { meses, familias, datos: [{ mes, legajo, familia, clave, empresa, nro, descripcion, centavos }] (ya agrupado), avisos }
   */
  /** Concepto de Tango (OC) con que se liquida cada cosa del histórico, para mostrarla en su renglón y no como una línea genérica. */
  const BONO_TANGO = { montaje: { administrativo: '55015', operario: '55025' }, posventa: { administrativo: '55020', operario: '55029' }, produccion: { administrativo: '55021', operario: '55026' } };   // producción: códigos propios (sql/rrhh_90), Tango no los tiene
  const EFVO_TANGO = { adm: '55000', ope: '55010', nqn: '55011', dir: '55303' };      // grupos de rrhh_efectivo_hist → coparticipación adm. / ope. / Neuquén / adicional socios
  const grupoBono = g => (/^operario/.test(String(g || '')) ? 'operario' : g === 'administrativo' || g === 'direccion' ? 'administrativo' : null);
  /** Concepto de un bono del histórico: el que se cargó a mano en la persona; si no, el que corresponde al tipo de bono y al grupo de la persona; null = no se puede deducir. */
  function conceptoBono(concepto, tipo, grupo) { if (concepto != null && String(concepto).trim() !== '') return String(concepto).trim(); const g = grupoBono(grupo); return (g && BONO_TANGO[tipo] && BONO_TANGO[tipo][g]) || null; }
  const conceptoEfectivo = grupo => EFVO_TANGO[grupo] || null;

  function construir(filasPorMes, catalogo, overrides, extras) {
    const cat = new Map((catalogo || []).map(c => [claveDe(c.empresa, c.nro_concepto), c]));
    const acc = new Map(), meses = Object.keys(filasPorMes || {}).sort(), avisos = { sinClasificar: new Map(), bonosHistorico: [], efectivoHistorico: [] };
    const sumar = (mes, legajo, familia, clave, empresa, nro, descripcion, c) => {
      if (!c) return;
      const k = mes + '|' + legajo + '|' + clave + '|' + familia;
      const x = acc.get(k); if (x) x.centavos += c; else acc.set(k, { mes, legajo: Number(legajo), familia, clave, empresa, nro, descripcion, centavos: c });
    };
    for (const mes of meses) {
      let hayBonoLiquidado = false;
      for (const f of filasPorMes[mes] || []) {
        const c = cat.get(claveDe(f.empresa, f.nro_concepto)), fam = familiaDe(f, c, overrides);
        if (c && c.trata === 'directo_proyecto') hayBonoLiquidado = true;
        if (!fam) continue;
        const desc = c ? c.descripcion : (f.descripcion || '(sin catalogar)');
        if (fam === F.SIN) avisos.sinClasificar.set(claveDe(f.empresa, f.nro_concepto), desc);
        sumar(mes, f.legajo, fam, claveDe(f.empresa, f.nro_concepto), f.empresa, String(f.nro_concepto), desc, cent(f.importe));
      }
      const efD = extras && extras.efectivoDet && extras.efectivoDet.get(mes);      // con detalle por grupo: cada grupo va al renglón de su concepto de Tango
      if (efD) { let t = 0; for (const x of efD) { const nro = conceptoEfectivo(x.grupo), c = nro && cat.get(claveDe('4H_OC', nro));
        if (c) sumar(mes, x.legajo, F.EFVO, claveDe('4H_OC', nro), '4H_OC', nro, c.descripcion, x.centavos); else sumar(mes, x.legajo, F.EFVO, 'hist|efectivo', '4H_OC', '—', 'Efectivo sin detalle (hojas Admin, Ope y Gcia)', x.centavos); t += x.centavos; }
        if (t) avisos.efectivoHistorico.push({ mes, monto: t / 100 }); }
      const ef = !efD && extras && extras.efectivo && extras.efectivo.get(mes);
      if (ef) { let t = 0; for (const [l, c] of ef) { sumar(mes, l, F.EFVO, 'hist|efectivo', '4H_OC', '—', 'Efectivo sin detalle (hojas Admin, Ope y Gcia)', c); t += c; } if (t) avisos.efectivoHistorico.push({ mes, monto: t / 100 }); }
      const boD = extras && extras.bonosDet && extras.bonosDet.get(mes);            // con detalle: cada bono va al renglón de su concepto de Tango
      if (boD) { let t = 0; for (const x of boD) { if (hayBonoLiquidado && !x.fuera) continue; const nro = conceptoBono(x.concepto, x.tipo, x.grupo), c = nro && cat.get(claveDe('4H_OC', nro));
        if (c) sumar(mes, x.legajo, F.BONOS, claveDe('4H_OC', nro), '4H_OC', nro, c.descripcion, x.centavos); else { sumar(mes, x.legajo, F.BONOS, 'hist|bonos', '—', '—', 'Bonos del histórico sin concepto de Tango', x.centavos); avisos.bonosSinConcepto = (avisos.bonosSinConcepto || 0) + x.centavos / 100; } t += x.centavos; }
        if (t) avisos.bonosHistorico.push({ mes, monto: t / 100 }); }
      const bo = !boD && extras && (hayBonoLiquidado ? extras.bonosFuera && extras.bonosFuera.get(mes) : extras.bonos && extras.bonos.get(mes));   // con bonos en la liquidación: solo los pagados fuera de Tango
      if (bo) { let t = 0; for (const [l, c] of bo) { sumar(mes, l, F.BONOS, 'hist|bonos', '—', '—', 'Bonos del histórico (mes contable)', c); t += c; } if (t) avisos.bonosHistorico.push({ mes, monto: t / 100 }); }
    }
    const datos = [...acc.values()];
    const usadas = new Set(datos.map(d => d.familia)), extra = [...usadas].filter(f => !FAMILIAS.includes(f)).sort();
    return { meses, familias: FAMILIAS.filter(f => usadas.has(f)).concat(extra), datos, avisos };
  }

  /** Suma `datos` por una clave (familia, concepto o persona), con un valor por mes. familiasOk: Set de familias a incluir (o null = todas). */
  function agrupar(res, por, familiasOk) {
    const m = new Map();
    for (const d of res.datos) {
      if (familiasOk && !familiasOk.has(d.familia)) continue;
      const k = por === 'familia' ? d.familia : por === 'concepto' ? d.clave + '|' + d.familia : String(d.legajo);
      let x = m.get(k);
      if (!x) m.set(k, x = { clave: k, claveConcepto: d.clave, familia: d.familia, empresa: d.empresa, nro: d.nro, descripcion: d.descripcion, legajo: d.legajo, c: {}, fams: {}, total: 0 });
      x.c[d.mes] = (x.c[d.mes] || 0) + d.centavos; x.fams[d.familia] = (x.fams[d.familia] || 0) + d.centavos; x.total += d.centavos;
    }
    const aPesos = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / 100]));
    return [...m.values()].map(x => ({ ...x, meses: aPesos(x.c), famsPesos: aPesos(x.fams), total: x.total / 100 }));
  }
  return { construir, agrupar, familiaDe, FAMILIAS, F, BONO_TANGO, EFVO_TANGO, conceptoBono, conceptoEfectivo };
});
