/* ==========================================================================
   RRHH · Vacaciones · «Plan anual»: cuántos días corresponden, cuántos quedan pendientes y cuándo se toman, a partir del export mensual de Vacaciones de Tango.
   · leerTango(matrices) — lee el export (hojas «Vacaciones» y «Tramos») → { anios:[…], tramos:[…], avisos, errores }.
       Solo lee legajo, año de cierre, saldos/días disponibles y los tramos (desde, hasta, días, estado, tipo, período). Nada de sueldos, C.U.I.L., teléfono ni correo.
   · calcular({ empleados, planes, anios, tramos, corte, anio }) — una fila por persona, con la misma lógica de la planilla de control:
       días por ley (según la fecha base) · pendiente al cierre del año anterior · días del año (los reconocidos, o los que dice Tango; si Tango aún no cargó el año, los de la ley) · tomados / planificados con cargo al año · disponible.
   · gantt({ filas, tramos, corte, desde, semanas }) — marcas por semana (1 = ya tomadas, 2 = planificadas).
   Los días «por ley» salen de RRHHVacaciones.diasDelAnio (escala general de la LCT, a validar con el contador y el convenio).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rrhh-vacaciones.js')); else root.RRHHVacPlan = factory(root.RRHHVacaciones);
})(typeof self !== 'undefined' ? self : this, function (V) {
  'use strict';
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const pad = n => String(n).padStart(2, '0');
  const num = v => { if (v == null || v === '') return 0; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

  /** Date (+12 h para no caer en el día anterior), serie de Excel, 'AAAA-MM-DD' o 'd/m/aaaa' → 'AAAA-MM-DD' (o null) */
  function fechaDe(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) { if (isNaN(v)) return null; return new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10); }
    if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10); }
    const s = String(v).trim(); let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s); return m ? m[3] + '-' + pad(m[2]) + '-' + pad(m[1]) : null;
  }

  /* ---------------- lectura del export de Tango ---------------- */
  const COLS_VAC = { anio: 'ano de cierre vacacional', legajo: 'numero de legajo', saldo_ant_conv: 'saldo anterior de dias por convenio', disp_conv: 'dias por convenio disponibles ano actual', adel_conv: 'dias por convenio de adelanto',
    saldo_ant_adic: 'saldo anterior de dias adicionales', disp_adic: 'dias adicionales disponibles ano actual', adel_adic: 'dias adicionales de adelanto' };
  const COLS_TRA = { anio: 'ano de cierre vacacional', legajo: 'numero de legajo', desde: 'desde fecha', hasta: 'hasta fecha', dias: 'dias planificados', estado: 'estado', tipo: 'tipo de vacacion', periodo: 'periodo' };
  const buscar = (mat, cols) => (mat || []).findIndex(r => Array.isArray(r) && Object.values(cols).every(n => r.some(c => norm(c) === n)));
  const esFormato = mats => { const m = mats || []; return m.some(x => buscar(x, COLS_VAC) >= 0) && m.some(x => buscar(x, COLS_TRA) >= 0); };

  function leerTango(mats) {
    const out = { anios: [], tramos: [], avisos: [], errores: [] };
    const mv = (mats || []).find(x => buscar(x, COLS_VAC) >= 0), mt = (mats || []).find(x => buscar(x, COLS_TRA) >= 0);
    if (!mv || !mt) { out.errores.push('No encuentro las hojas «Vacaciones» y «Tramos» del export de Vacaciones de Tango.'); return out; }
    const recorrer = (mat, cols, fn) => {
      const h = buscar(mat, cols), c = mat[h].map(norm), ix = Object.fromEntries(Object.entries(cols).map(([k, n]) => [k, c.indexOf(n)])), iDel = c.indexOf('eliminar');
      for (let i = h + 1; i < mat.length; i++) {
        const r = mat[i]; if (!Array.isArray(r)) continue;
        const legajo = Number(r[ix.legajo]), anio = Number(r[ix.anio]); if (!Number.isInteger(legajo) || legajo <= 0 || !Number.isInteger(anio)) continue;
        if (iDel >= 0 && norm(r[iDel]) === 'si') continue;
        fn(r, ix, legajo, anio, i + 1);
      }
    };
    const vistos = new Set();
    recorrer(mv, COLS_VAC, (r, ix, legajo, anio, fila) => {
      const k = legajo + '|' + anio; if (vistos.has(k)) { out.avisos.push('Vacaciones: legajo ' + legajo + ' año ' + anio + ' repetido (fila ' + fila + '): se usa la primera.'); return; } vistos.add(k);
      const f = { legajo, anio }; for (const c of ['saldo_ant_conv', 'disp_conv', 'adel_conv', 'saldo_ant_adic', 'disp_adic', 'adel_adic']) f[c] = num(r[ix[c]]);
      if (Object.values(f).some(x => Number.isNaN(x))) { out.errores.push('Vacaciones fila ' + fila + ': hay un número que no se entiende.'); return; }
      out.anios.push(f);
    });
    recorrer(mt, COLS_TRA, (r, ix, legajo, anio, fila) => {
      const desde = fechaDe(r[ix.desde]), hasta = fechaDe(r[ix.hasta]), dias = num(r[ix.dias]);
      if (!desde || !hasta || hasta < desde || !(dias >= 0)) { out.errores.push('Tramos fila ' + fila + ' (legajo ' + legajo + '): fechas o días que no se entienden.'); return; }
      out.tramos.push({ legajo, anio, desde, hasta, dias, estado: String(r[ix.estado] || '').trim(), tipo: String(r[ix.tipo] || '').trim(), periodo: String(r[ix.periodo] || '').trim() });
    });
    if (!out.anios.length) out.errores.push('La hoja «Vacaciones» no trae filas con legajo y año de cierre.');
    return out;
  }

  /* ---------------- cálculo ---------------- */
  /** «Apellido, Nom.»: apellido y 3 letras del primer nombre (el nombre completo va en el cursor). */
  function nombreCorto(nombre) {
    const [ap, resto] = String(nombre || '').split(','); const no = String(resto || '').trim().split(' ')[0] || '';
    return ap.trim() + (no ? ', ' + no.slice(0, 3) + '.' : '');
  }
  const suma = (a, f) => a.reduce((s, x) => s + f(x), 0);

  /**
   * empleados: [{ legajo, nombre, fecha_egreso, alta_original, ultima_alta, alta_tango }] · planes: Map o {legajo → { fecha_base, dias_reconocidos, excluido }} ·
   * anios / tramos: lo que salió de leerTango · corte 'AAAA-MM-DD' · anio = año del cierre que se calcula.
   * → [{ legajo, nombre, corto, base, fuente, antiguedad, ley, reconocidos, dias, ok, pendiente, tomados, planificados, disponible, ajuste }] solo de las personas sin egreso y no excluidas.
   */
  function calcular(o) {
    const A = o.anio, planes = o.planes instanceof Map ? o.planes : new Map(Object.entries(o.planes || {}).map(([k, v]) => [Number(k), v]));
    const porLeg = (arr) => { const m = new Map(); for (const x of arr) { if (!m.has(x.legajo)) m.set(x.legajo, []); m.get(x.legajo).push(x); } return m; };
    const an = porLeg(o.anios || []), tr = porLeg(o.tramos || []), out = [];
    for (const e of o.empleados) {
      const pl = planes.get(e.legajo) || {}; if (e.fecha_egreso || pl.excluido) continue;
      const original = e.alta_original || e.ultima_alta || e.alta_tango || null, base = pl.fecha_base || original;
      const fuente = pl.fecha_base ? 'Ajustada' : e.alta_original ? 'Alta original' : 'Tango';
      const d = base ? V.diasDelAnio(base, A) : null, ley = d ? d.dias : 0;
      const rec = pl.dias_reconocidos == null || pl.dias_reconocidos === '' ? null : Number(pl.dias_reconocidos);
      const filas = an.get(e.legajo) || [], previas = filas.filter(x => x.anio <= A - 1), tramos = tr.get(e.legajo) || [], tPrev = tramos.filter(x => x.anio <= A - 1);
      const primera = filas.length ? Math.min(...filas.map(x => x.anio)) : null, ini = primera != null && primera <= A - 1 ? filas.filter(x => x.anio === primera) : [];
      const dispPrev = suma(previas, x => x.disp_conv + x.disp_adic), iniConv = suma(ini, x => x.saldo_ant_conv), iniAdic = suma(ini, x => x.saldo_ant_adic);
      const delAnio = filas.filter(x => x.anio === A);
      // días del año: lo reconocido (si se cargó) o lo que dice Tango; solo si Tango todavía no cargó el año se proyecta con los de la ley
      const tango = delAnio.length ? suma(delAnio, x => x.disp_conv + x.disp_adic) : null, dias = rec != null ? rec : tango != null ? tango : ley;
      // ajuste: saldo anterior de adicionales que Tango trae en el año y que no sale de lo que quedó sin tomar de los años anteriores (p. ej. antigüedad reconocida cargada a mano)
      const adicPrev = suma(previas, x => x.disp_adic) + iniAdic - suma(tPrev.filter(x => norm(x.tipo) === 'adicionales'), x => x.dias);
      const ajuste = delAnio.length ? Math.max(0, suma(delAnio, x => x.saldo_ant_adic) - Math.max(0, adicPrev)) : 0;
      const pendiente = dispPrev + iniConv + iniAdic - suma(tPrev, x => x.dias) + ajuste;
      const delA = tramos.filter(x => x.anio === A), tomados = suma(delA.filter(x => x.hasta <= o.corte), x => x.dias), planificados = suma(delA.filter(x => x.hasta > o.corte), x => x.dias);
      out.push({ legajo: e.legajo, nombre: e.nombre, corto: nombreCorto(e.nombre), base, fuente, antiguedad: d ? d.antiguedad.anios + ' a ' + d.antiguedad.meses + ' m' : '', ley, reconocidos: rec, tango, dias, ok: ley === dias, pendiente, tomados, planificados, disponible: pendiente + dias - tomados - planificados, ajuste });
    }
    return out.sort((a, b) => a.legajo - b.legajo);
  }

  /**
   * Pedidos de vacaciones cargados en la app (rrhh_vac_pedidos) como tramos del Plan, hasta que aparezcan en el export de Tango.
   * Cuentan los pedidos vigentes (pedido, aprobado por el jefe, aprobado) cuyo «hasta» es del año `anio` en adelante, con cargo al año que se calcula.
   * Si Tango ya trae un tramo de ese legajo que se superpone con las fechas del pedido, el pedido se ignora (ya está cargado en Tango).
   * → tramos con origen:'pedido'.
   */
  function tramosDePedidos(pedidos, tramosTango, anio) {
    const vigentes = ['pedido', 'aprobado_jefe', 'aprobado'], out = [];
    for (const q of pedidos || []) {
      if (!vigentes.includes(q.estado) || !q.desde || !q.hasta || q.hasta < anio + '-01-01') continue;
      if ((tramosTango || []).some(t => t.legajo === q.legajo && t.desde <= q.hasta && t.hasta >= q.desde)) continue;
      out.push({ legajo: q.legajo, anio, desde: String(q.desde).slice(0, 10), hasta: String(q.hasta).slice(0, 10), dias: Number(q.dias), estado: 'Pedido', tipo: 'Convenio', periodo: '', origen: 'pedido' });
    }
    return out;
  }

  /* ---------------- Gantt ---------------- */
  const sumarDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  /** lunes de la semana de una fecha ISO */
  function lunes(iso) { const d = new Date(iso + 'T12:00:00Z').getUTCDay(); return sumarDias(iso, -((d + 6) % 7)); }
  /** → { semanas:['AAAA-MM-DD' (lunes)…], filas:[{ legajo, celdas:[0|1|2], detalle:[texto|''] }] } · 1 = semana con días ya tomados (hasta el corte), 2 = con días planificados (después del corte), 3 = con un pedido de la app que todavía no está en Tango */
  function gantt(o) {
    const semanas = Array.from({ length: o.semanas }, (_, i) => sumarDias(o.desde, i * 7)), porLeg = new Map();
    for (const t of o.tramos) { if (!porLeg.has(t.legajo)) porLeg.set(t.legajo, []); porLeg.get(t.legajo).push(t); }
    const filas = o.filas.map(f => {
      const ts = porLeg.get(f.legajo) || [], celdas = [], detalle = [];
      for (const wk of semanas) {
        const fin = sumarDias(wk, 6), tocan = ts.filter(t => t.hasta >= wk && t.desde <= fin);
        celdas.push(tocan.some(t => t.origen === 'pedido') ? 3 : tocan.some(t => t.hasta > o.corte) ? 2 : tocan.length ? 1 : 0);
        detalle.push(tocan.map(t => t.desde.split('-').reverse().slice(0, 2).join('/') + ' al ' + t.hasta.split('-').reverse().slice(0, 2).join('/') + ' (' + t.dias + ' d)').join(' · '));
      }
      return { legajo: f.legajo, celdas, detalle };
    });
    return { semanas, filas };
  }

  /** Mes siguiente/anterior de 'AAAA-MM' (n puede ser negativo). */
  function sumarMeses(ym, n) { const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); }
  /** Período por defecto del Gantt: el mes de «hoy» + los 3 siguientes. */
  const periodoPorDefecto = hoy => ({ desde: hoy.slice(0, 7), hasta: sumarMeses(hoy.slice(0, 7), 3) });
  const MAX_MESES = 36;
  /** Período 'AAAA-MM' a 'AAAA-MM' → { desde: lunes de la 1ª semana, semanas: cantidad, ym1, ym2 }. Si vienen al revés se dan vuelta; tope de 36 meses. */
  function rangoSemanas(ym1, ym2) {
    if (ym1 > ym2) [ym1, ym2] = [ym2, ym1];
    if (sumarMeses(ym1, MAX_MESES - 1) < ym2) ym2 = sumarMeses(ym1, MAX_MESES - 1);
    const ini = lunes(ym1 + '-01'), fin = sumarDias(sumarMeses(ym2, 1) + '-01', -1);
    return { desde: ini, semanas: Math.round((Date.parse(lunes(fin) + 'T12:00:00Z') - Date.parse(ini + 'T12:00:00Z')) / (7 * 86400000)) + 1, ym1, ym2 };
  }
  return { sumarMeses, periodoPorDefecto, rangoSemanas, MAX_MESES, leerTango, esFormato, calcular, gantt, tramosDePedidos, nombreCorto, fechaDe, lunes, sumarDias };
});
