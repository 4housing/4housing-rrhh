/* ==========================================================================
   RRHH · pedidos de Bono de Montaje y Bono de Postventa: lógica pura (sin DOM ni red).
   Flujo: el supervisor carga un pedido (proyecto, desde, hasta y días trabajados por legajo) → RRHH completa departamento, BRUTO y
   (Administración) SUELDO y autoriza → se genera la conformidad de pago y las novedades para importar en Tango.
   El importe se calcula con la fórmula de Tango (conceptos 55015/55020 Administración y 55025/55029 Operarios); la BASE
   (rrhh_bono_calcular, sql/rrhh_06_bonos_pedidos.sql) es la que manda: esta copia sirve para la vista previa y para los tests.
     ADM: valor base = sueldo × pct + bruto × factor × pct ; importe = valor base / días_ref × (hábiles + coef·sáb + coef·dom + coef·fer)
     OPE: valor base = bruto (valor hora) × factor × horas ; importe = valor base × (hábiles + coef·sáb + coef·dom + coef·fer)
   No usa nombres: solo legajos.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RRHHBonosPedidos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PARAMS_DEFECTO = { pct_sueldo_adm: 0.2, factor_bruto: 0.83, horas_jornada_ope: 9, dias_ref_adm: 5, coef_sabado: 1.5, coef_domingo: 2, coef_feriado: 2 };
  const TIPOS = { montaje: 'Montaje', posventa: 'Posventa' };
  const ESTADOS = { borrador: 'Borrador', enviado: 'Enviado a RRHH', autorizado: 'Autorizado', rechazado: 'Rechazado', anulado: 'Anulado' };
  const DIAS = [['dias_habiles', 'Hábiles'], ['sabados', 'Sábados'], ['domingos', 'Domingos'], ['feriados', 'Feriados']];
  // Códigos de novedad de Tango: HAB = día hábil, SAB = sábado, DOM = domingo, FER = feriado; MTJ = montaje, VTA = posventa
  const CODIGOS = {
    montaje: { dias_habiles: 'HABMTJ', sabados: 'SABMTJ', domingos: 'DOMMTJ', feriados: 'FERMTJ' },
    posventa: { dias_habiles: 'HABVTA', sabados: 'SABVTA', domingos: 'DOMVTA', feriados: 'FERVTA' },
  };
  const PREFIJO = { montaje: 'BM', posventa: 'BPV' };

  const n = x => { if (typeof x === 'string' && x.trim() === '') return null; const v = typeof x === 'string' ? Number(x.replace(',', '.')) : x; return typeof v === 'number' && Number.isFinite(v) ? v : null; };
  const centavos = x => Math.round(x * 100 + (x >= 0 ? 1e-7 : -1e-7)) / 100;     // redondeo a 2 decimales (mitad hacia afuera, como la base)
  const esMedio = x => Math.abs(x * 2 - Math.round(x * 2)) < 1e-9;                 // días en múltiplos de 0,5
  const fechaValida = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(s + 'T12:00:00Z')) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;

  /** 'OPERARIOS' / 'ADMINISTRACIÓN' / 'OPE' / 'ADM' → 'OPE' | 'ADM'; cualquier otro valor → null (RRHH lo elige a mano). */
  function departamentoDe(nombre) {
    const t = String(nombre == null ? '' : nombre).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase();
    if (t === 'OPE' || t.startsWith('OPERARIO')) return 'OPE';
    if (t === 'ADM' || t.startsWith('ADMINISTRACION')) return 'ADM';
    return null;
  }

  const P = p => Object.assign({}, PARAMS_DEFECTO, p || {});

  /** Días ponderados de una línea: hábiles + coef sábado × sábados + coef domingo × domingos + coef feriado × feriados. */
  function diasPonderados(l, p) {
    const q = P(p);
    return (n(l.dias_habiles) || 0) + q.coef_sabado * (n(l.sabados) || 0) + q.coef_domingo * (n(l.domingos) || 0) + q.coef_feriado * (n(l.feriados) || 0);
  }

  /** Valor base del día según el departamento (ADM u OPE). */
  function valorBase(depto, bruto, sueldo, p) {
    const q = P(p), b = n(bruto) || 0, s = n(sueldo) || 0;
    if (depto === 'ADM') return s * q.pct_sueldo_adm + b * q.factor_bruto * q.pct_sueldo_adm;
    if (depto === 'OPE') return b * q.factor_bruto * q.horas_jornada_ope;
    throw new Error('Departamento inválido: ' + depto);
  }

  /** Importe de una línea → { valorBase, importe }. */
  function importeLinea(l, depto, bruto, sueldo, p) {
    const q = P(p), vb = valorBase(depto, bruto, sueldo, q), dias = diasPonderados(l, q);
    return { valorBase: vb, importe: centavos(depto === 'ADM' ? vb / q.dias_ref_adm * dias : vb * dias) };
  }

  /** Validación del pedido del supervisor → { errores: [], avisos: [] }. */
  function validarPedido(pedido, lineas) {
    const errores = [], avisos = [], pd = pedido || {};
    if (!TIPOS[pd.tipo]) errores.push('Elegí si es Montaje o Posventa.');
    if (!String(pd.proyecto || '').trim()) errores.push('Falta el proyecto.');
    if (!fechaValida(pd.desde)) errores.push('La fecha «desde» no es válida.');
    if (!fechaValida(pd.hasta)) errores.push('La fecha «hasta» no es válida.');
    if (fechaValida(pd.desde) && fechaValida(pd.hasta) && pd.hasta < pd.desde) errores.push('«Hasta» no puede ser anterior a «desde».');
    const ls = lineas || [];
    if (!ls.length) errores.push('Cargá al menos una persona.');
    const vistos = new Set();
    ls.forEach((l, i) => {
      const nom = 'Fila ' + (i + 1);
      const leg = n(l.legajo);
      if (leg == null || !Number.isInteger(leg) || leg <= 0) { errores.push(nom + ': falta el legajo.'); return; }
      if (vistos.has(leg)) errores.push(nom + ': el legajo ' + leg + ' está repetido.');
      vistos.add(leg);
      let total = 0;
      for (const [k, t] of DIAS) {
        const v = n(l[k] === '' || l[k] == null ? 0 : l[k]);
        if (v == null || v < 0) errores.push(nom + ' (legajo ' + leg + '): ' + t.toLowerCase() + ' tiene que ser un número de 0 en adelante.');
        else if (!esMedio(v)) errores.push(nom + ' (legajo ' + leg + '): ' + t.toLowerCase() + ' va en días enteros o medios días.');
        else total += v;
      }
      if (total <= 0 && !errores.some(e => e.startsWith(nom + ' '))) errores.push(nom + ' (legajo ' + leg + '): no tiene ningún día cargado.');
      if (total > 31) avisos.push(nom + ' (legajo ' + leg + '): ' + total + ' días en un solo pedido; revisalo.');
    });
    if (fechaValida(pd.desde) && fechaValida(pd.hasta) && pd.hasta >= pd.desde) {
      const dias = Math.round((Date.parse(pd.hasta + 'T12:00:00Z') - Date.parse(pd.desde + 'T12:00:00Z')) / 86400000) + 1;
      ls.forEach(l => { const t = DIAS.reduce((s, [k]) => s + (n(l[k]) || 0), 0); if (t > dias) avisos.push('Legajo ' + l.legajo + ': ' + t + ' días cargados en un período de ' + dias + ' días corridos.'); });
    }
    return { errores, avisos };
  }

  /** Validación de lo que completa RRHH al autorizar: datos = { legajo: { departamento, bruto, sueldo } } → errores []. */
  function validarAutorizacion(lineas, datos) {
    const errores = [];
    for (const l of lineas || []) {
      const d = (datos || {})[l.legajo] || {};
      if (d.departamento !== 'ADM' && d.departamento !== 'OPE') { errores.push('Legajo ' + l.legajo + ': elegí el departamento (Administración u Operarios).'); continue; }
      const b = n(d.bruto);
      if (b == null || b < 0) errores.push('Legajo ' + l.legajo + ': falta el BRUTO' + (d.departamento === 'OPE' ? ' (valor hora)' : ' (mensual)') + '.');
      const s = n(d.sueldo);
      if (d.departamento === 'ADM' && (s == null || s < 0)) errores.push('Legajo ' + l.legajo + ': en Administración falta el SUELDO.');
    }
    return errores;
  }

  /** Cálculo del pedido completo con lo que cargó RRHH → { filas: [{ legajo, departamento, bruto, sueldo, valorBase, importe }], total }. */
  function calcularPedido(lineas, datos, p) {
    let total = 0; const filas = [];
    for (const l of lineas || []) {
      const d = (datos || {})[l.legajo] || {};
      if (d.departamento !== 'ADM' && d.departamento !== 'OPE') { filas.push({ legajo: l.legajo, departamento: null, bruto: null, sueldo: null, valorBase: null, importe: null }); continue; }
      const r = importeLinea(l, d.departamento, d.bruto, d.sueldo, p);
      filas.push({ legajo: l.legajo, departamento: d.departamento, bruto: n(d.bruto), sueldo: d.departamento === 'ADM' ? n(d.sueldo) : null, valorBase: r.valorBase, importe: r.importe });
      total += Math.round(r.importe * 100);
    }
    return { filas, total: total / 100 };
  }

  /** Quién puede hacer qué. rol = { carga, autoriza, esDuenio } (carga/autoriza = tiene Editar en la sección). */
  function puedeAccion(estado, accion, rol) {
    const r = rol || {};
    switch (accion) {
      case 'editar': case 'enviar': return !!(r.carga && r.esDuenio && (estado === 'borrador' || estado === 'rechazado'));
      case 'eliminar': return !!(r.carga && r.esDuenio && estado === 'borrador');
      case 'autorizar': case 'rechazar': return !!(r.autoriza && estado === 'enviado');
      case 'anular': return !!(r.autoriza && (estado === 'enviado' || estado === 'autorizado'));
      default: return false;
    }
  }

  /** Número de conformidad legible: BM-0007 (montaje) / BPV-0007 (posventa). */
  const numeroConformidad = (tipo, nro) => (nro == null ? '' : (PREFIJO[tipo] || 'B') + '-' + String(nro).padStart(4, '0'));

  /** Filas del Excel para importar novedades en Tango (Fecha, Número de legajo, Código de novedad, Cantidad, Valor, Observaciones, Eliminar). */
  function novedadesTango(pedido, lineas) {
    const cod = CODIGOS[pedido.tipo]; if (!cod) return [];
    const obs = String(pedido.proyecto || '').trim().slice(0, 60);
    const out = [];
    for (const l of lineas || []) for (const [k] of DIAS) {
      const c = n(l[k]) || 0; if (c <= 0) continue;
      out.push({ Fecha: pedido.hasta, 'Número de legajo': Number(l.legajo), 'Código de novedad': cod[k], Cantidad: c, Valor: 0, Observaciones: obs, Eliminar: 'No' });
    }
    return out.sort((a, b) => a['Número de legajo'] - b['Número de legajo']);
  }

  /** Datos de la conformidad de pago (para mostrar e imprimir). filasImporte = lo calculado/guardado por legajo. */
  function conformidad(pedido, lineas, filasImporte) {
    const imp = new Map((filasImporte || []).map(f => [Number(f.legajo), f]));
    const filas = (lineas || []).map(l => {
      const f = imp.get(Number(l.legajo)) || {};
      return { legajo: l.legajo, dias_habiles: n(l.dias_habiles) || 0, sabados: n(l.sabados) || 0, domingos: n(l.domingos) || 0, feriados: n(l.feriados) || 0,
               departamento: f.departamento || null, importe: f.importe == null ? null : Number(f.importe) };
    }).sort((a, b) => a.legajo - b.legajo);
    const total = Math.round(filas.reduce((s, f) => s + Math.round((f.importe || 0) * 100), 0)) / 100;
    return { numero: numeroConformidad(pedido.tipo, pedido.conformidad_nro), tipo: TIPOS[pedido.tipo] || pedido.tipo, proyecto: pedido.proyecto, desde: pedido.desde, hasta: pedido.hasta,
             personas: filas.length, filas, total, completa: filas.every(f => f.importe != null) };
  }

  return { PARAMS_DEFECTO, TIPOS, ESTADOS, DIAS, CODIGOS, departamentoDe, diasPonderados, valorBase, importeLinea, validarPedido, validarAutorizacion,
           calcularPedido, puedeAccion, numeroConformidad, novedadesTango, conformidad, centavos };
});
