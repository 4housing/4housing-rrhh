/* ==========================================================================
   RRHH · vacaciones (etapa 3a). Lógica pura: validar saldos y pedidos, circuito de estados, fechas sugeridas, novedades de un pedido y control de integridad.
   Los días de cada pedido los escribe RRHH (la app no calcula cuántos corresponden ni cuántos son). La app solo SUGIERE las fechas al generar las novedades
   (lunes a viernes sin feriados cargados) y RRHH las confirma; el control avisa si no coinciden con los días escritos.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHVacaciones = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ESTADOS = { pedido: 'Pedido', aprobado_jefe: 'Aprobado por el jefe', aprobado: 'Aprobado', rechazado: 'Rechazado', cancelado: 'Cancelado' };
  /** A qué estados se puede pasar desde cada uno. Un pedido aprobado con novedades ya generadas no se cancela desde acá (hay que borrar primero las novedades pendientes). */
  const TRANSICIONES = { pedido: ['aprobado_jefe', 'rechazado', 'cancelado'], aprobado_jefe: ['aprobado', 'rechazado', 'cancelado'], aprobado: ['cancelado'], rechazado: [], cancelado: [] };
  const puedePasar = (p, a) => (TRANSICIONES[p.estado] || []).includes(a) && !(p.estado === 'aprobado' && a === 'cancelado' && p.novedades_generadas_en);
  const num = x => (x === '' || x == null ? NaN : typeof x === 'number' ? x : Number(String(x).trim().replace(',', '.')));
  const fechaOk = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T12:00:00')) && new Date(s + 'T12:00:00').toISOString().slice(0, 10) === s;
  const medio = n => Math.abs(n * 2 - Math.round(n * 2)) < 1e-9;       // múltiplos de 0,5

  function normalizarSaldo(s) { return { empresa: String(s.empresa || '').trim(), legajo: Number(s.legajo), anio: Number(s.anio), dias: num(s.dias), nota: s.nota == null ? null : (String(s.nota).trim() || null) }; }
  function validarSaldo(s) {
    const e = [];
    if (s.empresa !== '4H' && s.empresa !== '4H_OC') e.push('Elegí la empresa.');
    if (!Number.isInteger(s.legajo) || s.legajo <= 0) e.push('El legajo tiene que ser un número.');
    if (!Number.isInteger(s.anio) || s.anio < 2000 || s.anio > 2100) e.push('El año no es válido.');
    if (!(s.dias >= 0) || s.dias > 366) e.push('Los días tienen que estar entre 0 y 366.'); else if (!medio(s.dias)) e.push('Los días se cargan de a medio día (0,5).');
    if (s.nota && s.nota.length > 200) e.push('La nota pasa los 200 caracteres.');
    return e;
  }
  function normalizarPedido(p) {
    const desde = String(p.desde || '').trim();
    return { empresa: String(p.empresa || '').trim(), legajo: Number(p.legajo), anio: p.anio === '' || p.anio == null ? Number(desde.slice(0, 4)) : Number(p.anio), desde, hasta: String(p.hasta || '').trim(), dias: num(p.dias),
      codigo: String(p.codigo || '').trim().toUpperCase(), cantidad: num(p.dias), observaciones: p.observaciones == null ? null : (String(p.observaciones).trim() || null) };
  }
  function validarPedido(p) {
    const e = [];
    if (p.empresa !== '4H' && p.empresa !== '4H_OC') e.push('Elegí la empresa.');
    if (!Number.isInteger(p.legajo) || p.legajo <= 0) e.push('El legajo tiene que ser un número.');
    if (!fechaOk(p.desde) || !fechaOk(p.hasta)) e.push('Las fechas no son válidas.'); else if (p.hasta < p.desde) e.push('«Hasta» no puede ser anterior a «Desde».');
    if (!Number.isInteger(p.anio) || p.anio < 2000 || p.anio > 2100) e.push('El año del saldo no es válido.');
    if (!(p.dias > 0) || p.dias > 366) e.push('Escribí cuántos días son (más de 0).'); else if (!medio(p.dias)) e.push('Los días se cargan de a medio día (0,5).');
    if (!p.codigo) e.push('Falta el código (VACJOR o VACM).'); else if (p.codigo.length > 30) e.push('El código es demasiado largo.');
    if (p.observaciones && p.observaciones.length > 200) e.push('Las observaciones pasan los 200 caracteres.');
    return e;
  }
  /** Fechas ISO entre dos fechas, ambas incluidas (sin pasar por la zona horaria local). */
  function rango(desde, hasta) {
    const out = [], a = desde.split('-').map(Number), b = hasta.split('-').map(Number);
    for (let t = Date.UTC(a[0], a[1] - 1, a[2]), fin = Date.UTC(b[0], b[1] - 1, b[2]); t <= fin; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
    return out;
  }
  const diaSemana = iso => new Date(iso + 'T12:00:00Z').getUTCDay();          // 0 domingo … 6 sábado
  /** SUGERENCIA de fechas: lunes a viernes que no estén en los feriados cargados. La confirma RRHH: no es la regla de Tango. */
  function sugerirFechas(desde, hasta, feriados) {
    const fer = feriados instanceof Set ? feriados : new Set(feriados || []);
    return rango(desde, hasta).filter(f => { const d = diaSemana(f); return d >= 1 && d <= 5 && !fer.has(f); });
  }
  const sumarDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  /** Último día de unas vacaciones: los días son corridos (incluyen sábados, domingos y feriados): desde + días − 1. */
  const hastaDe = (desde, dias) => (fechaOk(desde || '') && Number(dias) > 0 ? sumarDias(desde, Math.ceil(Number(dias)) - 1) : null);
  /** Primer día hábil (lunes a viernes, sin feriados cargados) posterior a «hasta»: cuándo se reincorpora. */
  function reincorporacion(hasta, feriados) {
    if (!fechaOk(hasta || '')) return null;
    const fer = feriados instanceof Set ? feriados : new Set(feriados || []);
    let f = sumarDias(hasta, 1);
    for (let i = 0; i < 40 && (diaSemana(f) === 0 || diaSemana(f) === 6 || fer.has(f)); i++) f = sumarDias(f, 1);
    return f;
  }
  /** Novedad para Delta: UNA sola por pedido, con la fecha de inicio y la cantidad de DÍAS CORRIDOS (VACJOR 6 desde el 13/10 = del 13 al 18), como Delta las informa. Devuelve { novedades, errores }. */
  /**
   * Vacaciones que ya están cargadas por otra vía y se superponen con [desde, hasta]: tramos del export de Tango ({desde, hasta}) y novedades de vacaciones
   * (Delta o app: {fecha, cantidad} = fecha de inicio + días corridos). → [{ fuente, desde, hasta }] ordenado por fecha.
   */
  function solapes(desde, hasta, fuentes) {
    const f = fuentes || {}, rangos = [];
    (f.tramos || []).forEach(t => rangos.push({ fuente: 'Tango', desde: t.desde, hasta: t.hasta }));
    (f.novedades || []).forEach(n => { const h = hastaDe(n.fecha, Math.max(1, Number(n.cantidad) || 1)); if (h) rangos.push({ fuente: n.fuente || 'Novedades', desde: n.fecha, hasta: h }); });
    return rangos.filter(r => r.desde <= hasta && r.hasta >= desde).sort((a, b) => (a.desde < b.desde ? -1 : 1));
  }
  /**
   * Novedades de vacaciones a partir de los tramos del plan (export de Tango): una por tramo, con la fecha de inicio y los DÍAS CORRIDOS (hasta − desde + 1).
   * Solo los tramos que EMPIEZAN dentro de [desde, hasta] (el mes elegido). VACM para mensualizados y VACJOR para el resto.
   * Se omiten los que ya tienen una novedad de vacaciones que se superpone (`existentes`: [{ fecha, cantidad, legajo }]).
   * tramos: [{ legajo, desde, hasta }] · empleados: [{ legajo, tipo_pago }] → { nuevas:[novedad], omitidas:[{ legajo, desde, hasta, motivo }] }
   */
  function novedadesDeTramos(tramos, empleados, existentes, desde, hasta, empresa) {
    const tipo = new Map((empleados || []).map(e => [e.legajo, e.tipo_pago])), nuevas = [], omitidas = [];
    const ordenados = (tramos || []).filter(t => t && fechaOk(t.desde || '') && fechaOk(t.hasta || '') && t.desde >= desde && t.desde <= hasta).slice().sort((a, b) => a.legajo - b.legajo || (a.desde < b.desde ? -1 : 1));
    for (const t of ordenados) {
      const dias = Math.round((Date.parse(t.hasta + 'T12:00:00Z') - Date.parse(t.desde + 'T12:00:00Z')) / 86400000) + 1;
      if (!(dias > 0)) continue;
      const ya = solapes(t.desde, t.hasta, { novedades: (existentes || []).filter(n => n.legajo === t.legajo) });
      if (ya.length) { omitidas.push({ legajo: t.legajo, desde: t.desde, hasta: t.hasta, motivo: 'ya hay una novedad de vacaciones (' + ya[0].fuente + ' ' + ya[0].desde + ' al ' + ya[0].hasta + ')' }); continue; }
      if (nuevas.some(n => n.legajo === t.legajo && n.fecha === t.desde)) continue;
      nuevas.push({ empresa: empresa || '4H', fecha: t.desde, legajo: t.legajo, codigo: tipo.get(t.legajo) === 'mensualizado' ? 'VACM' : 'VACJOR', cantidad: dias, valor: 0, observaciones: 'Vacaciones (plan anual)', origen: 'vacaciones' });
    }
    return { nuevas, omitidas };
  }
  function novedadesDePedido(ped) {
    const errores = [];
    if (ped.estado !== 'aprobado') errores.push('El pedido tiene que estar aprobado.');
    if (ped.novedades_generadas_en) errores.push('Las novedades de este pedido ya se generaron.');
    if (!(Number(ped.dias) > 0)) errores.push('El pedido no tiene días.');
    return { errores, novedades: errores.length ? [] : [{ empresa: ped.empresa, fecha: ped.desde, legajo: ped.legajo, codigo: ped.codigo, cantidad: Number(ped.dias), valor: 0, observaciones: 'Vacaciones' + (ped.observaciones ? ' · ' + ped.observaciones : ''), origen: 'vacaciones', vac_pedido: ped.id }] };
  }
  /**
   * Saldo por persona y año, con el criterio de administración: los días de cada año se cargan **aparte** y las vacaciones se toman **primero del año más viejo**
   * (no se acumulan indefinidamente: hasta que un año queda en cero se descuenta de ese; recién después se pasa al siguiente). Entonces:
   *  · las tomadas (pedidos aprobados, por fecha de inicio) se reparten del año más viejo al más nuevo, sin importar el año que figura en el pedido;
   *  · restante = días de ese año − tomadas que le tocan · acumulado = lo que le queda a la persona sumando todos los años;
   *  · conPendientes = restante descontando también los pedidos sin decidir (siguiendo el mismo orden).
   *  control = avisos: sin saldo cargado, saldo negativo, aprobado sin novedades generadas, novedades que no coinciden con los días del pedido.
   */
  function resumen(saldos, pedidos, novedades) {
    const personas = new Map(), kp = (e, l) => e + '|' + l;
    const get = (e, l) => { const x = kp(e, l); if (!personas.has(x)) personas.set(x, { empresa: e, legajo: l, saldos: [], pedidos: [] }); return personas.get(x); };
    for (const x of saldos) get(x.empresa, x.legajo).saldos.push({ anio: x.anio, dias: Number(x.dias), nota: x.nota || null });
    for (const x of pedidos) get(x.empresa, x.legajo).pedidos.push(x);
    const nPorPedido = new Map();
    for (const n of novedades || []) if (n.vac_pedido) nPorPedido.set(n.vac_pedido, (nPorPedido.get(n.vac_pedido) || 0) + Number(n.cantidad || 0));   // días que informan las novedades del pedido
    const fechaTxt = f => f.split('-').reverse().join('/'), out = [];
    for (const per of personas.values()) {
      const anios = per.saldos.slice().sort((a, b) => a.anio - b.anio).map(x => ({ ...x, aprobados: 0, pendientes: 0 })), control = [];
      const tomar = (lista, campo, dias) => {            // reparte `dias` del año más viejo al más nuevo; el exceso queda en el último año (saldo negativo)
        let resto = dias;
        for (let i = 0; i < lista.length && resto > 0; i++) {
          const libre = Math.max(0, lista[i].dias - lista[i].aprobados - lista[i].pendientes), t = i === lista.length - 1 ? resto : Math.min(libre, resto);
          lista[i][campo] += t; resto -= t;
        }
      };
      const ord = per.pedidos.slice().sort((a, b) => a.desde.localeCompare(b.desde));
      for (const p of ord.filter(x => x.estado === 'aprobado')) {
        if (anios.length) tomar(anios, 'aprobados', Number(p.dias));
        if (!p.novedades_generadas_en) control.push('Aprobado sin novedades generadas (' + fechaTxt(p.desde) + ')');
        else { const n = nPorPedido.get(p.id) || 0; if (n !== Number(p.dias)) control.push('Las novedades informan ' + String(n).replace('.', ',') + ' días y el pedido del ' + fechaTxt(p.desde) + ' dice ' + String(Number(p.dias)).replace('.', ',')); }
      }
      for (const p of ord.filter(x => x.estado === 'pedido' || x.estado === 'aprobado_jefe')) if (anios.length) tomar(anios, 'pendientes', Number(p.dias));
      const total = anios.reduce((n, x) => n + x.dias, 0), apr = anios.reduce((n, x) => n + x.aprobados, 0), pen = anios.reduce((n, x) => n + x.pendientes, 0);
      const acumulado = anios.length ? total - apr : null;
      if (!anios.length) control.unshift('Sin saldo cargado'); else if (acumulado < 0) control.unshift('Saldo negativo');
      if (!anios.length) {                                // pedidos sin saldo cargado: una fila para que se vean
        const x = per.pedidos[0], aprob = per.pedidos.filter(q => q.estado === 'aprobado').reduce((n, q) => n + Number(q.dias), 0), pend = per.pedidos.filter(q => q.estado === 'pedido' || q.estado === 'aprobado_jefe').reduce((n, q) => n + Number(q.dias), 0);
        out.push({ empresa: per.empresa, legajo: per.legajo, anio: x ? x.anio : null, dias: null, nota: null, aprobados: aprob, pendientes: pend, restante: null, conPendientes: null, acumulado: null, control });
        continue;
      }
      anios.forEach((x, i) => out.push({ empresa: per.empresa, legajo: per.legajo, anio: x.anio, dias: x.dias, nota: x.nota, aprobados: x.aprobados, pendientes: x.pendientes, restante: x.dias - x.aprobados,
        conPendientes: x.dias - x.aprobados - x.pendientes, acumulado, acumuladoConPendientes: total - apr - pen, control: i === 0 ? control : [] }));
    }
    return out.sort((a, b) => (b.anio || 0) - (a.anio || 0) || a.empresa.localeCompare(b.empresa) || a.legajo - b.legajo);
  }

  /* ---------------- antigüedad y días que corresponden (escala a validar con el contador) ---------------- */
  /** Días corridos por antigüedad al 31/12 del año: hasta 5 años 14, más de 5 y hasta 10 → 21, más de 10 y hasta 20 → 28, más de 20 → 35.
   *  Es la escala general de la Ley de Contrato de Trabajo (art. 150) tal como la conocemos: **a validar con el contador y el convenio**; si cambia, se cambia acá. */
  const ESCALA_LEY = [{ hasta: 5, dias: 14 }, { hasta: 10, dias: 21 }, { hasta: 20, dias: 28 }, { hasta: Infinity, dias: 35 }];
  const partes = iso => iso.split('-').map(Number);
  /** Antigüedad entre dos fechas ISO → { anios, meses, dias, texto, totalDias } (null si falta una fecha o la segunda es anterior). */
  function antiguedad(desde, hasta) {
    if (!fechaOk(desde || '') || !fechaOk(hasta || '') || hasta < desde) return null;
    let [y1, m1, d1] = partes(desde); const [y2, m2, d2] = partes(hasta);
    let anios = y2 - y1, meses = m2 - m1, dias = d2 - d1;
    let mp = m2, ap = y2;                                // mes anterior al de «hasta», del que se toman los días prestados
    while (dias < 0) { mp--; if (mp < 1) { mp = 12; ap--; } meses--; dias += new Date(Date.UTC(ap, mp, 0)).getUTCDate(); }
    while (meses < 0) { anios--; meses += 12; }
    const totalDias = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
    return { anios, meses, dias, totalDias, texto: anios + ' a ' + meses + ' m ' + dias + ' d' };
  }
  const masQue = (a, n) => a.anios > n || (a.anios === n && (a.meses > 0 || a.dias > 0));
  const diasPorAntiguedad = a => (ESCALA_LEY.find(t => !masQue(a, t.hasta)) || ESCALA_LEY[ESCALA_LEY.length - 1]).dias;
  /**
   * Días que corresponden en un año para quien ingresó en `alta` (la alta original, con la antigüedad reconocida).
   * Si el año de ingreso es ese mismo año: si trabajó al menos la mitad del año corresponde la escala completa; si trabajó menos, proporcional, 1 día por cada 20 días
   * corridos trabajados hasta el 31/12 (arts. 150 y 151 de la LCT tal como los entendemos; la mitad del año se mide en días corridos, no hábiles: a validar con el contador).
   * → { dias, antiguedad, proporcional } o null si todavía no había ingresado.
   */
  function diasDelAnio(alta, anio) {
    const fin = anio + '-12-31', a = antiguedad(alta, fin);
    if (!a) return null;
    const trabajados = a.totalDias + 1, delAnio = Math.round((Date.UTC(anio, 11, 31) - Date.UTC(anio, 0, 1)) / 86400000) + 1;
    if (partes(alta)[0] === anio && trabajados * 2 < delAnio) return { dias: Math.floor(trabajados / 20), antiguedad: a, proporcional: true };
    return { dias: diasPorAntiguedad(a), antiguedad: a, proporcional: false };
  }
  /** Operario o administrativo según el departamento de Tango (01 Admin y Finanzas, 02 Comercial, 03 Técnica, 04 Compras y Logística = administrativos; 05 Operaciones = operarios). */
  function grupoDe(departamento) {
    const d = String(departamento || '').toUpperCase();
    return !d ? null : /OPERACIONES/.test(d) ? 'operario' : 'administrativo';
  }
  return { ESTADOS, TRANSICIONES, puedePasar, normalizarSaldo, validarSaldo, normalizarPedido, validarPedido, rango, sugerirFechas, hastaDe, reincorporacion, solapes, novedadesDeTramos, novedadesDePedido, resumen, antiguedad, diasPorAntiguedad, diasDelAnio, ESCALA_LEY, grupoDe };
});
