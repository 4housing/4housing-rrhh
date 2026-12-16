/* ==========================================================================
   RRHH · fichadas: lectura del .txt de Tango Fichadas, cálculo del parte diario y archivo depurado para Delta.
   Lógica PURA (sin DOM ni red). Probada con datos sintéticos en test/fichadas.test.js.

   Formato del .txt (42 caracteres por línea, sin salto final): ddmmaaaa + HHMM + código de fichador (20, con espacios a la derecha)
   + código de reloj (10, con espacios a la derecha). El código de fichador es el legajo con ceros a la izquierda (0102 = legajo 102).

   Cálculo del parte (verificado contra el «Informe resumen de partes» de Delta de la 1Q de noviembre 2026; lo marcado «hipótesis» tiene pocos casos):
     · Entrada = primera fichada y salida = última. Una sola fichada → el día queda a revisar y no se paga nada.
     · Llegar antes del inicio NO es hora extra: queda como «fuera de horario» (SIN_HORA) y no se paga.
     · Tramo normal: si la entrada está dentro de la tolerancia de inicio y la salida dentro de la tolerancia de fin, se paga el día completo;
       si no, se paga lo trabajado (menos el descanso: la hora desde el inicio de la ventana de descanso), en bloques de la unidad (hipótesis).
     · Tramos extra (después del horario, sábado, domingo): se cuentan los minutos dentro del tramo (si la entrada está dentro de la tolerancia del inicio
       se cuenta desde el inicio) y se redondean al múltiplo de la unidad más cercano (la mitad hacia arriba): con unidad 30, 14 min = 0 y 15 min = 30.
       Con unidad 1 se pagan los minutos exactos, sin mínimo (verificado).
     · Feriados: se calculan con el horario de feriados pero SIEMPRE quedan marcados para revisar (Delta no los trató igual en noviembre).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RRHHFichadas = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const hm = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
  const fmt = min => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
  const solape = (a1, a2, b1, b2) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
  const redondear = (min, unidad) => (unidad > 1 ? Math.floor(min / unidad + 0.5) * unidad : min);
  const diaSemana = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };   // 0 domingo … 6 sábado
  const NOMBRE_DIA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

  /* ------------------------------ archivo .txt ------------------------------ */
  const codigoFichador = legajo => String(legajo).padStart(4, '0');
  const legajoDe = codigo => parseInt(String(codigo).trim(), 10);

  /** Lee el .txt de Tango. Devuelve { fichadas:[{fecha,hora,codigo,legajo,reloj}], errores:[{linea,texto,motivo}] }. */
  function leerTxt(texto) {
    const fichadas = [], errores = [];
    String(texto == null ? '' : texto).replace(/^﻿/, '').split(/\r?\n/).forEach((l, i) => {
      if (!l.trim()) return;
      const m = /^(\d{2})(\d{2})(\d{4})(\d{2})(\d{2})(.{20})(.{0,10})$/.exec(l.padEnd(42, ' '));
      if (!m) { errores.push({ linea: i + 1, texto: l, motivo: 'formato' }); return; }
      const [, dd, mm, yyyy, HH, MM, cod, reloj] = m;
      const fecha = yyyy + '-' + mm + '-' + dd, hora = HH + ':' + MM;
      const d = new Date(+yyyy, +mm - 1, +dd);
      if (d.getMonth() !== +mm - 1 || +HH > 23 || +MM > 59 || !/^\d+$/.test(cod.trim())) { errores.push({ linea: i + 1, texto: l, motivo: 'fecha, hora o fichador inválidos' }); return; }
      fichadas.push({ fecha, hora, codigo: cod.trim(), legajo: legajoDe(cod), reloj: reloj.trim() });
    });
    return { fichadas, errores };
  }
  /** Arma el .txt depurado: ordenado por fecha y hora (Delta corta la lectura si no lo está), sin salto de línea final como el original de Tango. */
  function armarTxt(fichadas) {
    return fichadas.slice().sort((a, b) => (a.fecha + a.hora + a.codigo).localeCompare(b.fecha + b.hora + b.codigo))
      .map(f => f.fecha.slice(8, 10) + f.fecha.slice(5, 7) + f.fecha.slice(0, 4) + f.hora.slice(0, 2) + f.hora.slice(3, 5) + String(f.codigo).padEnd(20, ' ') + String(f.reloj || '').padEnd(10, ' ')).join('\n');
  }

  /* ------------------------------ parte diario ------------------------------ */
  /**
   * op: { fecha:'AAAA-MM-DD', horas:['06:55','16:20'], horario: definición|null, unidad:30|1, feriado:boolean }
   * horario: { dias:{ '1':[{desde,hasta,tolDesde,tolHasta,tipo}], … '6':[…], '0':[…] }, feriados:{…}, descanso:{desde:'12:00',minutos:60}, salidaSugerida?, entradaSugerida? }
   * → { entrada, salida, n, esperadoMin, pagado:{tipo:min}, sinHoraMin, marcas:[…], sugerencias:[{accion,hora,de?,motivo}] }
   */
  function calcularDia(op) {
    const horas = (op.horas || []).slice().sort(), unidad = op.unidad || 30, h = op.horario || null;
    const dow = diaSemana(op.fecha);
    const res = { horas, entrada: horas[0] || null, salida: horas.length > 1 ? horas[horas.length - 1] : null, n: horas.length, esperadoMin: 0, pagado: {}, sinHoraMin: 0, marcas: [], sugerencias: [] };
    if (op.feriado) res.marcas.push('feriado');
    if (!h) { if (horas.length) res.marcas.push('sin_horario'); return res; }
    const tramos = (op.feriado ? (h.feriados && h.feriados[dow]) : h.dias[dow]) || [];     // feriado sin definición en el horario: no hay tramo normal (no se cuenta como día común)
    const normales = tramos.filter(t => /^NORMAL/i.test(t.tipo)), extras = tramos.filter(t => !/^NORMAL/i.test(t.tipo));
    const base = normales[0] || null;
    const desc = h.descanso ? [hm(h.descanso.desde), hm(h.descanso.desde) + (h.descanso.minutos || 60)] : null;
    const descEn = (a, b) => (desc ? solape(a, b, desc[0], desc[1]) : 0);
    if (base && !op.feriado) res.esperadoMin = (hm(base.hasta) - hm(base.desde)) - descEn(hm(base.desde), hm(base.hasta));
    if (base && !op.feriado) res.previsto = base.desde + '–' + base.hasta;   // también en las ausencias: de ahí sale la hora sugerida

    if (!horas.length) { if (res.esperadoMin > 0 && !op.feriado) res.marcas.push('ausente'); return res; }
    if (horas.length === 1) {
      res.marcas.push('fichada_unica');
      const t = hm(horas[0]);
      if (base) {
        if (t < 12 * 60) res.sugerencias.push({ accion: 'agregar', hora: h.salidaSugerida || base.hasta, motivo: 'Falta la salida' });
        else res.sugerencias.push({ accion: 'agregar', hora: h.entradaSugerida || base.desde, motivo: 'Falta la entrada' });
      }
      return res;
    }
    if (horas.length > 2) res.marcas.push('mas_de_dos');
    const e = hm(res.entrada), s = hm(res.salida), pag = res.pagado;
    const sumar = (tipo, min) => { if (min > 0) pag[tipo] = (pag[tipo] || 0) + min; };

    if (!tramos.length) { res.marcas.push(op.feriado ? 'revisar_feriado' : 'dia_sin_horario'); res.sinHoraMin = s - e; return res; }     // feriado trabajado sin definición: queda para revisar, como los demás
    // fuera de horario: antes del primer tramo y después del último (no se paga)
    const ini = Math.min(...tramos.map(t => hm(t.desde))), fin = Math.max(...tramos.map(t => hm(t.hasta)));
    res.sinHoraMin = Math.max(0, ini - e) + Math.max(0, s - fin);

    if (base) {
      const bd = hm(base.desde), bh = hm(base.hasta), tH = base.tolHasta || 0, tolD = base.tolDesde || 0;
      const real = solape(e, s, bd, bh) - (descEn(Math.max(e, bd), Math.min(s, bh)));
      const completo = e <= bd + tolD && s >= bh - tH;
      sumar(base.tipo, completo ? res.esperadoMin || real : redondearAbajo(real, unidad));
      res.previsto = base.desde + '–' + base.hasta;
      if (e > bd + tolD) { res.marcas.push('tarde'); res.tardeMin = e - bd; res.sugerencias.push({ accion: 'reemplazar', de: res.entrada, hora: base.desde, motivo: 'Llegada tarde perdonada' }); }
      if (s < bh - tH) { res.marcas.push('salida_temprana'); res.tempranoMin = bh - s; res.sugerencias.push({ accion: 'reemplazar', de: res.salida, hora: h.salidaSugerida && hm(h.salidaSugerida) > s ? h.salidaSugerida : base.hasta, motivo: 'Salida temprana perdonada' }); }
    }
    // tramos extra y tramos «normal» adicionales: minutos dentro del tramo (con la tolerancia de inicio) redondeados a la unidad
    for (const t of tramos.filter(x => x !== base)) {
      const td = hm(t.desde), th = hm(t.hasta), tolD = t.tolDesde || 0;
      let real = solape(e, s, td, th);
      if (e > td && e <= td + tolD && s > td) real += e - td;                       // entró dentro de la tolerancia del inicio: cuenta desde el inicio
      const min = redondear(real, unidad);                                           // unidad 1: minutos exactos, sin mínimo (verificado con Delta)
      sumar(t.tipo, min);
      if (min > 0 && /^EXTRA/i.test(t.tipo)) res.marcas.push('extra');
    }
    if (op.feriado && (Object.keys(pag).length || horas.length)) res.marcas.push('revisar_feriado');
    if (!op.feriado && !base && Object.keys(pag).length) res.marcas.push('fin_de_semana');
    res.marcas = [...new Set(res.marcas)];
    return res;
  }
  /**
   * Salida que deja exactamente `aprobMin` minutos de extra al 50 % (aprobación parcial): se busca la hora más temprana entre el fin del tramo normal y la salida real
   * con la que el cálculo da esa cantidad (respeta la unidad y las tolerancias del horario). Solo días de semana con al menos dos fichadas.
   * op: lo mismo que calcularDia. → { hora, real, extras } o null si no se puede (sin extras, aprobMin >= lo calculado, o no hay una salida que dé justo eso).
   */
  function salidaParaExtras(op, aprobMin) {
    const horas = (op.horas || []).slice().sort();
    if (horas.length < 2 || op.feriado || [0, 6].includes(diaSemana(op.fecha)) || !op.horario || !(aprobMin > 0)) return null;
    const r = calcularDia(op), prop = r.pagado['EXTRA 50%'] || 0;
    if (!prop || r.pagado['EXTRA 100%'] || aprobMin >= prop) return null;
    const tramos = (op.horario.dias && op.horario.dias[diaSemana(op.fecha)]) || [], base = tramos.find(t => /^NORMAL/i.test(t.tipo));
    if (!base) return null;
    const real = horas[horas.length - 1];
    const ideal = hm(base.hasta) + aprobMin, orden = [];
    if (ideal < hm(real)) orden.push(ideal);                                  // primero la hora «redonda» (fin del horario + lo autorizado)
    for (let m = hm(base.hasta); m < hm(real); m++) orden.push(m);
    for (const m of orden) {
      const c = fmt(m), q = calcularDia({ ...op, horas: [horas[0], c] });
      if ((q.pagado['EXTRA 50%'] || 0) === aprobMin && (q.pagado[base.tipo] || 0) === (r.pagado[base.tipo] || 0)) return { hora: c, real, extras: aprobMin };
    }
    return null;
  }
  /**
   * Horas de un feriado de lunes a viernes que se liquidan por recibo («Horas feriado»): las del horario normal de ese día (tramo normal menos el descanso),
   * trabaje o no. 0 si no es lunes a viernes, si no hay horario o ese día no tiene tramo normal. op: { fecha, horario } → minutos.
   */
  /** ¿Es feriado para este horario? Los feriados de la tabla valen para todos salvo las fechas que el horario declara en `noFeriados` (p. ej. un feriado de CABA/Buenos Aires que no rige en Neuquén). */
  function esFeriado(feriados, horario, fecha) {
    return !!(feriados && feriados.has(fecha)) && !(horario && Array.isArray(horario.noFeriados) && horario.noFeriados.includes(fecha));
  }
  function horasFeriadoMin(op) {
    const dw = diaSemana(op.fecha), h = op.horario;
    if (!h || dw === 0 || dw === 6) return 0;
    const base = ((h.dias && h.dias[dw]) || []).find(t => /^NORMAL/i.test(t.tipo)); if (!base) return 0;
    const desde = hm(base.desde), hasta = hm(base.hasta), desc = h.descanso ? solape(desde, hasta, hm(h.descanso.desde), hm(h.descanso.desde) + (h.descanso.minutos || 60)) : 0;
    return hasta - desde - desc;
  }
  /**
   * Salida para el .txt cuando las extras de un día NO se aprobaron (0 min aprobados): Tango calcula las horas extra desde la salida real, así que la salida
   * que se manda es el FIN del tramo normal. La fichada real queda guardada tal cual; solo cambia lo que se baja en el archivo depurado.
   * Solo días de semana (sábado, domingo y feriado van por otro camino) con al menos dos fichadas. → { hora, real } o null si no hay nada que ajustar.
   * op: { fecha, horas, horario, unidad, feriado } (lo mismo que calcularDia).
   */
  function salidaSinExtras(op) {
    const horas = (op.horas || []).slice().sort();
    if (horas.length < 2 || op.feriado || [0, 6].includes(diaSemana(op.fecha)) || !op.horario) return null;
    const r = calcularDia(op), extras = (r.pagado['EXTRA 50%'] || 0) + (r.pagado['EXTRA 100%'] || 0);
    if (!extras) return null;
    const tramos = (op.horario.dias && op.horario.dias[diaSemana(op.fecha)]) || [], base = tramos.find(t => /^NORMAL/i.test(t.tipo));
    if (!base) return null;
    const real = horas[horas.length - 1], fin = base.hasta;
    if (hm(real) <= hm(fin)) return null;
    const probe = calcularDia({ ...op, horas: [horas[0], fin] }), sin = (probe.pagado['EXTRA 50%'] || 0) + (probe.pagado['EXTRA 100%'] || 0);
    if (sin || (probe.pagado[base.tipo] || 0) !== (r.pagado[base.tipo] || 0)) return null;     // si con esa salida cambiaría lo normal, no se toca: que lo mire una persona
    return { hora: fin, real };
  }
  function redondearAbajo(min, unidad) { return unidad > 1 ? Math.floor(min / unidad) * unidad : min; }

  /**
   * Parte de un conjunto de fichadas: agrupa por legajo y fecha y aplica el horario de cada legajo.
   * entrada: { fichadas:[{legajo,fecha,hora}], legajos: Map(legajo → {horario, unidad, habilitado, alta?, egreso?}), horarios: Map(código → definición), feriados:Set('AAAA-MM-DD'), desde, hasta, ultimaFecha? }
   * Incluye los días sin fichadas de quienes están habilitados y tienen horario (ausentes), pero solo hasta ultimaFecha (la última fecha con fichadas cargadas; si se omite, todo el período).
   */
  function armarPartes(o) {
    const porDia = new Map();
    for (const f of o.fichadas) { const k = f.legajo + '|' + f.fecha; if (!porDia.has(k)) porDia.set(k, []); porDia.get(k).push(f.hora); }
    const fechas = [];
    if (o.desde && o.hasta) for (let d = new Date(o.desde + 'T12:00:00'); d <= new Date(o.hasta + 'T12:00:00'); d.setDate(d.getDate() + 1)) fechas.push(d.toISOString().slice(0, 10));
    else [...new Set(o.fichadas.map(f => f.fecha))].sort().forEach(x => fechas.push(x));
    const out = [];
    for (const [legajo, cfg] of o.legajos) {
      if (cfg.habilitado === false) continue;
      const horario = cfg.horario ? o.horarios.get(cfg.horario) : null;
      for (const fecha of fechas) {
        const horas = porDia.get(legajo + '|' + fecha) || [];
        const feriado = esFeriado(o.feriados, horario, fecha);
        const dow = diaSemana(fecha);
        if (!horas.length && ((cfg.alta && fecha < cfg.alta) || (cfg.egreso && fecha > cfg.egreso))) continue;     // fuera del período en que trabajó (antes del alta o después del egreso): no se espera que ficheé
        if (!horas.length && o.ultimaFecha !== undefined && fecha > o.ultimaFecha) continue;     // todavía no se cargó el txt de ese día: no se puede decir que faltó
        if (!horas.length) {
          const hay = horario && (((feriado && horario.feriados ? horario.feriados[dow] : horario.dias[dow]) || []).some(t => /^NORMAL/i.test(t.tipo)));
          if (!hay || feriado) continue;                                   // sin fichadas y sin obligación de trabajar: no hay parte
        }
        out.push({ legajo, fecha, dia: NOMBRE_DIA[dow], horario: cfg.horario || null, unidad: cfg.unidad || 30, ...calcularDia({ fecha, horas, horario, unidad: cfg.unidad || 30, feriado }), horas: horas.slice().sort() });
      }
    }
    return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.legajo - b.legajo);
  }

  /* ------------------------ qué amerita una decisión ------------------------ */
  // Códigos de novedad que justifican (o ya resuelven) un día sin fichadas.
  const JUSTIFICACION = { HSENF: 'Enfermedad', LICART: 'Licencia por ART', HSJUS: 'Horas justificadas', HSJUSVA: 'Horas justificadas', VACJOR: 'Vacaciones', VACM: 'Vacaciones', HSDESC: 'Descanso compensatorio', VACPED: 'Vacaciones (pedido sin aprobar)', VACAPR: 'Vacaciones (autorizadas, sin novedad todavía)',
    HSINJ: 'Ausencia injustificada (ya cargada)', LICSSDO: 'Licencia sin goce', LICCUIFAM: 'Licencia por cuidado familiar', MATERNIDAD: 'Maternidad', MATRIMONIO: 'Matrimonio', MATRIM: 'Matrimonio',
    NACIMIENTO: 'Nacimiento', PATERNIDAD: 'Paternidad', GREMIAL: 'Licencia gremial', FALLECIM: 'Fallecimiento', EXAMEN: 'Examen', 'MÉDICO': 'Médico', TRAMITE: 'Trámite', SANGRE: 'Donación de sangre', MUDANZA: 'Mudanza', TEMPORAL: 'Temporal', EXCEDENCIA: 'Excedencia' };
  const ACCION = ['ausente', 'fichada_unica', 'mas_de_dos', 'sin_horario', 'dia_sin_horario', 'revisar_feriado', 'salida_temprana', 'tarde'];
  const EXTRAS_ALTAS_MIN = 1800;                                    // más de 30 h de extras en el período = llamativo (se puede cambiar en la pantalla)
  /** 'revisar' = pide una decisión (falta algo, llegó tarde, feriado…) · 'extra' = solo hay horas extra por aprobar · 'ok' = no hace falta mirarlo.
   *  Una ausencia con novedad ese día (enfermedad, ART, vacaciones…) ya está resuelta. */
  const RESOLUCIONES = { completada: 'Completada', justificada: 'Justificada', no_justificada: 'Rechazada' };
  const DE_ANOMALIA = ['fichada_unica', 'tarde', 'salida_temprana', 'ausente'];
  function clasificar(parte, codigos, resolucion) {
    const cod = (codigos || []).find(c => JUSTIFICACION[c]), justificacion = cod ? JUSTIFICACION[cod] : null;
    const resuelta = resolucion === 'justificada' || resolucion === 'no_justificada' || resolucion === 'completada';     // alguien ya decidió sobre fichada única, llegada tarde o salida temprana
    const accion = parte.marcas.some(m => ACCION.includes(m) && !(m === 'ausente' && justificacion) && !(resuelta && DE_ANOMALIA.includes(m)));
    const extra = ['EXTRA 50%', 'EXTRA 100%'].some(k => (parte.pagado[k] || 0) > 0);
    return { clase: accion ? 'revisar' : extra ? 'extra' : 'ok', justificacion };
  }
  /** Resumen del período por persona. Cada parte trae: pagado, marcas, n, clase, justificacion, revisado, aprob50, aprob100. */
  function resumenPersonas(partes, opciones) {
    const lim = opciones && opciones.extrasAltasMin != null ? opciones.extrasAltasMin : EXTRAS_ALTAS_MIN, m = new Map();
    for (const p of partes) {
      let r = m.get(p.legajo);
      if (!r) m.set(p.legajo, r = { legajo: p.legajo, horario: p.horario, dias: 0, normalMin: 0, extra50Min: 0, extra100Min: 0, sem50Min: 0, sem100Min: 0, efectivoMin: 0, aprob50Min: 0, aprob100Min: 0, extraAutorizarMin: 0, extraPorAprobar: 0, porRevisar: 0, ausentesSinAviso: 0, justificados: 0, tardes: 0, fichadasUnicas: 0 });
      if (p.n >= 2) r.dias++;
      r.normalMin += p.pagado['NORMAL 1'] || 0; r.extra50Min += p.pagado['EXTRA 50%'] || 0; r.extra100Min += p.pagado['EXTRA 100%'] || 0;
      const xd = extrasDia(p), dw = diaSemana(p.fecha), fin = dw === 0 || dw === 6 || (p.marcas || []).includes('feriado');     // lunes a viernes (van por recibo) o sábado, domingo y feriado (efectivo)
      r.sem50Min += xd.sem50; r.sem100Min += xd.sem100; r.efectivoMin += xd.efectivo;
      { const xc = extrasDia({ ...p, revisado: false }); r.calcSem50100Min = (r.calcSem50100Min || 0) + xc.sem50 + xc.sem100; }     // lo calculado (para el aviso «extras altas»)
      if (p.revisado) { if (!fin) { r.aprob50Min += p.aprob50 || 0; r.aprob100Min += p.aprob100 || 0; } }
      else { if (!fin) r.extraAutorizarMin += (p.pagado['EXTRA 50%'] || 0) + (p.pagado['EXTRA 100%'] || 0); if (p.clase === 'extra') r.extraPorAprobar++; else if (p.clase === 'revisar') r.porRevisar++; }
      if (p.marcas.includes('ausente')) { if (p.justificacion) r.justificados++; else r.ausentesSinAviso++; }
      if (p.marcas.includes('tarde')) r.tardes++;
      if (p.marcas.includes('fichada_unica')) r.fichadasUnicas++;
    }
    return [...m.values()].map(r => {
      const ll = [];
      if (r.sem50Min + r.sem100Min > lim || (r.calcSem50100Min || 0) > lim) ll.push('Extras altas');
      if (r.ausentesSinAviso) ll.push('Ausente sin aviso');
      if (r.tardes >= 3) ll.push('Llegadas tarde reiteradas');
      if (r.fichadasUnicas) ll.push('Fichadas por completar');
      return { ...r, llamativo: ll };
    }).sort((a, b) => a.legajo - b.legajo);
  }

  /* ------------------------ qué se modificó y qué había antes ------------------------ */
  const horasFmt = min => (min / 60).toFixed(2).replace('.', ',');
  /**
   * Anomalías que se resuelven en la solapa «Resolver anomalías»: ausencia sin justificar, una sola fichada, llegada tarde y salida temprana.
   * → { items:[{tipo, corto, largo}], completar:{hora, motivo}|null }   (completar = hora sugerida para la fichada que falta; solo para fichada única)
   */
  const lapso = min => (min < 60 ? min + ' min' : Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : ''));
  function anomaliasDe(p) {
    const items = [];
    if (p.marcas.includes('ausente') && !p.justificacion) items.push({ tipo: 'ausente', corto: 'Ausente', largo: 'No fichó en todo el día' + (p.esperadoMin ? ' (se esperaban ' + lapso(p.esperadoMin) + ')' : '') });
    if (p.marcas.includes('fichada_unica')) {
      const sug = (p.sugerencias || []).find(x => x.accion === 'agregar'), falta = sug ? sug.motivo.replace(/^Falta la /, '') : (hm(p.horas[0]) < 12 * 60 ? 'salida' : 'entrada');
      items.push({ tipo: 'fichada_unica', corto: 'Falta ' + falta, largo: 'Una sola fichada (' + p.horas[0] + '): falta la ' + falta });
    }
    if (p.marcas.includes('tarde')) items.push({ tipo: 'tarde', corto: 'Tarde ' + lapso(p.tardeMin || 0), largo: 'Entró ' + p.entrada + (p.previsto ? ' (previsto ' + p.previsto.split('–')[0] + ')' : '') + ': llegó tarde ' + lapso(p.tardeMin || 0) });
    if (p.marcas.includes('salida_temprana')) items.push({ tipo: 'salida_temprana', corto: 'Salió antes ' + lapso(p.tempranoMin || 0), largo: 'Salió ' + p.salida + (p.previsto ? ' (previsto ' + p.previsto.split('–')[1] + ')' : '') + ': se fue ' + lapso(p.tempranoMin || 0) + ' antes' });
    const sug = p.marcas.includes('fichada_unica') ? (p.sugerencias || []).find(x => x.accion === 'agregar') : null;
    return { items, completar: sug ? { hora: sug.hora, motivo: sug.motivo } : null };
  }
  const TIPOS_HORA = [['NORMAL 1', 'Normal'], ['EXTRA 50%', 'Extra 50 %'], ['EXTRA 100%', 'Extra 100 %']];
  /**
   * Compara lo que vino de Tango con lo que quedó. op: { fichadasDia:[{hora,origen,anulada,motivo,creado_por,creado_en,anulada_por,anulada_en}], antes:{horas,pagado}, ahora:{horas,pagado},
   * aprobacion:{extra50_aprobada_min,extra100_aprobada_min,revisado_por,revisado_en}|null, quien:uid→nombre, cuando:iso→texto }
   * → { modificado:boolean, lineas:[texto] }  («antes» = solo las fichadas de Tango, tal como llegaron).
   */
  function describirCambios(op) {
    const quien = op.quien || (u => (u ? 'un usuario' : '')), cuando = op.cuando || (x => x || ''), lineas = [];
    const firma = (u, t) => { const q = u ? quien(u) : '', c = t ? cuando(t) : ''; return (q || c) ? ' — ' + [q, c].filter(Boolean).join(', ') : ''; };
    const dia = op.fichadasDia || [], manuales = dia.filter(f => f.origen === 'manual' && !f.anulada), anuladas = dia.filter(f => f.origen === 'tango' && f.anulada);
    for (const f of manuales) lineas.push('+ ' + f.hora + ' agregada por RRHH' + (f.motivo ? ' (' + f.motivo + ')' : '') + firma(f.creado_por, f.creado_en));
    for (const f of anuladas) lineas.push('− ' + f.hora + ' anulada' + (f.motivo ? ' (' + f.motivo + ')' : '') + firma(f.anulada_por, f.anulada_en));
    if (manuales.length || anuladas.length) {
      const antes = (op.antes.horas || []).join(' · ') || 'sin fichadas', ahora = (op.ahora.horas || []).join(' · ') || 'sin fichadas';
      lineas.unshift('Fichadas — antes: ' + antes + ' → ahora: ' + ahora);
      for (const [k, n] of TIPOS_HORA) { const a = op.antes.pagado[k] || 0, b = op.ahora.pagado[k] || 0; if (a !== b) lineas.push(n + ': ' + horasFmt(a) + ' h → ' + horasFmt(b) + ' h'); }
    }
    const rs = op.resolucion;
    if (rs && (rs.resolucion === 'justificada' || rs.resolucion === 'no_justificada')) lineas.push(RESOLUCIONES[rs.resolucion] + (rs.motivo ? ': ' + rs.motivo : '') + (rs.autorizo ? ' · autorizó ' + rs.autorizo : '') + (rs.autorizo_fecha ? ' el ' + rs.autorizo_fecha.split('-').reverse().join('/') : '') + firma(rs.resuelto_por, rs.resuelto_en));
    const ap = op.aprobacion;
    if (ap) for (const [campo, k, n] of [['extra50_aprobada_min', 'EXTRA 50%', 'Extra 50 %'], ['extra100_aprobada_min', 'EXTRA 100%', 'Extra 100 %']]) {
      const calc = op.ahora.pagado[k] || 0;
      if (ap[campo] != null && ap[campo] !== calc) lineas.push(n + ' aprobada: calculada ' + horasFmt(calc) + ' h → aprobada ' + horasFmt(ap[campo]) + ' h' + firma(ap.revisado_por, ap.revisado_en));
    }
    return { modificado: lineas.length > 0, lineas };
  }

  /* ------------------------ calendario visual ------------------------ */
  const horasCal = min => (Math.round(min / 60 * 100) / 100).toString().replace('.', ',');
  /** Duración legible: múltiplos de 30 minutos en horas («1,5 h»); el resto en horas y minutos («17 min», «1 h 8 min»). */
  const duracion = min => (min % 30 === 0 ? horasCal(min) + ' h' : (min >= 60 ? Math.floor(min / 60) + ' h ' + (min % 60) + ' min' : min + ' min'));
  /**
   * Qué se ve en la celda de una persona y un día del calendario. p: parte con { pagado, marcas, n, esperadoMin, justificacion, codigos }.
   * → { texto, clase: 'ok'|'vac'|'vacped'|'avisop'|'avisoa'|'justificada'|'injustificada'|'unica'|'fer'|'vacio', extras:'+1,5 h 50 % · +2 h 100 %', menos:'−1 h' }
   */
  /**
   * Cómo se reparten las extras de un día según cómo se pagan (pedido de administración):
   *  · lunes a viernes sin feriado: extra al 50 % y al 100 % → van por RECIBO de sueldo;
   *  · sábado, domingo o feriado: todas las extras (50 % y 100 %) → se pagan en EFECTIVO, no pasan por el recibo.
   * Si el día ya está revisado con extras autorizadas (aprob50/aprob100), se cuentan esas y no las calculadas.
   * → { sem50, sem100, efectivo } en minutos.
   */
  function extrasDia(p) {
    let e50 = (p.pagado && p.pagado['EXTRA 50%']) || 0, e100 = (p.pagado && p.pagado['EXTRA 100%']) || 0;
    const g = diaSemana(p.fecha);
    if (p.revisado && (p.aprob50 != null || p.aprob100 != null)) { e50 = p.aprob50 || 0; e100 = p.aprob100 || 0; }      // día ya decidido: cuentan las extras AUTORIZADAS, no las calculadas
    return (g === 0 || g === 6 || (p.marcas || []).includes('feriado')) ? { sem50: 0, sem100: 0, efectivo: e50 + e100 } : { sem50: e50, sem100: e100, efectivo: 0 };
  }
  /**
   * Horas de ausentismo de un día, en minutos: lo que se esperaba trabajar y no se trabajó, separado en
   *  · inj: ausencia sin aviso o injustificada y horas de menos sin justificar,
   *  · just: ausencia justificada (enfermedad, ART, horas justificadas…) y horas de menos justificadas,
   *  · vac: vacaciones (no cuentan como ausentismo).
   * No cuenta feriados ni días sin horario, ni una fichada única (todavía sin decidir).
   */
  function ausentismoDia(p) {
    const cero = { inj: 0, just: 0, vac: 0 }, esp = p.esperadoMin || 0;
    if (!esp || (p.marcas || []).includes('feriado')) return cero;
    if (p.marcas.includes('ausente')) { const k = celdaCalendario(p).clase; return k === 'vac' || k === 'vacped' || k === 'desc' ? { ...cero, vac: esp } : k === 'justificada' ? { ...cero, just: esp } : { ...cero, inj: esp }; }
    if (p.n === 1) return cero;
    const falta = Math.max(0, esp - ((p.pagado && p.pagado['NORMAL 1']) || 0));
    return p.resolucion === 'justificada' ? { ...cero, just: falta } : { ...cero, inj: falta };
  }
  function celdaCalendario(p) {
    const cods = p.codigos || [], normal = p.pagado['NORMAL 1'] || 0, e50 = p.pagado['EXTRA 50%'] || 0, e100 = p.pagado['EXTRA 100%'] || 0;
    const extras = [e50 ? '+' + duracion(e50) + ' 50 %' : '', e100 ? '+' + duracion(e100) + ' 100 %' : ''].filter(Boolean).join(' · ');
    if (p.marcas.includes('ausente')) {
      if (cods.some(c => c === 'VACJOR' || c === 'VACM')) return { texto: 'Vac.', clase: 'vac', extras: '', menos: '' };
      if (cods.includes('VACAPR')) return { texto: 'Vac.', clase: 'vac', extras: '', menos: '' };            // autorizada por el supervisor, todavía sin novedad (azul)
      if (cods.includes('VACPED')) return { texto: 'Vac.', clase: 'vacped', extras: '', menos: '' };      // pedido de vacaciones todavía sin novedad generada (naranja)
      if (cods.includes('AVISOA')) return { texto: 'Aviso', clase: 'avisoa', extras: '', menos: '' };       // avisó la ausencia y el supervisor la autorizó: NO la justifica (eso lo decide RRHH)
      if (cods.includes('AVISOP')) return { texto: 'Aviso', clase: 'avisop', extras: '', menos: '' };       // avisó la ausencia, pendiente de autorización
      if (cods.includes('HSDESC')) return { texto: 'Desc.', clase: 'desc', extras: '', menos: '' };            // descanso compensatorio (p. ej. post montaje): la liquidación lo paga, no es ausencia
      if (cods.includes('HSENF')) return { texto: 'Enf.', clase: 'justificada', extras: '', menos: '' };
      if (cods.includes('LICART')) return { texto: 'ART', clase: 'justificada', extras: '', menos: '' };
      if (!cods.includes('HSINJ') && (p.justificacion || p.resolucion === 'justificada')) return { texto: 'Aus J.', clase: 'justificada', extras: '', menos: '' };
      return { texto: 'Aus. Inj.', clase: 'injustificada', extras: '', menos: '' };            // sin novedad (sin aviso) o ya cargada como injustificada
    }
    if (p.n === 1) return { texto: '?', clase: 'unica', extras: '', menos: '' };                  // una sola fichada: falta completar
    if (p.marcas.includes('sin_horario')) return { texto: '·', clase: 'ok', extras: '', menos: '' };
    const feriado = p.marcas.includes('feriado');
    const menos = p.esperadoMin && normal < p.esperadoMin ? '−' + duracion(p.esperadoMin - normal) : '';
    const x = extrasDia(p), marcas = [x.sem50 ? '50' : '', x.sem100 ? '100' : '', x.efectivo ? 'efec' : ''].filter(Boolean);     // la celda muestra solo una marca; el detalle va en el cursor
    const detalle = [x.sem50 ? 'Extra 50 %: ' + duracion(x.sem50) + ' (va por recibo)' : '', x.sem100 ? 'Extra 100 %: ' + duracion(x.sem100) + ' (va por recibo)' : '',
      x.efectivo ? 'Extras de sábado, domingo o feriado: ' + [e50 ? duracion(e50) + ' al 50 %' : '', e100 ? duracion(e100) + ' al 100 %' : ''].filter(Boolean).join(' + ') + ' (efectivo, no va por recibo)' : ''].filter(Boolean);
    return { texto: feriado ? 'Fer.' : normal ? horasCal(normal) : '', clase: feriado ? 'fer' : (normal || extras ? 'ok' : 'vacio'), extras, menos, marcas, detalle };
  }

  return { leerTxt, armarTxt, calcularDia, salidaSinExtras, salidaParaExtras, horasFeriadoMin, esFeriado, armarPartes, clasificar, resumenPersonas, describirCambios, celdaCalendario, extrasDia, ausentismoDia, anomaliasDe, RESOLUCIONES, JUSTIFICACION, EXTRAS_ALTAS_MIN, codigoFichador, legajoDe, hm, fmt, redondear, diaSemana, NOMBRE_DIA };
});
