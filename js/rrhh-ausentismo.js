/* ==========================================================================
   RRHH · Ausentismo de operarios jornalizados. Lógica pura, sin pantalla ni base.
   Entrada: las filas del Excel «Novedades registradas» de Delta (Fecha, Número de legajo, Código de novedad, Cantidad).
   Mide HORAS (no pesos): % de ausentismo = horas de ausencia ÷ (horas trabajadas + horas de ausencia).
     · Trabajadas = novedad HSTRA (la «horas trabajadas» del modelo JORNALIZA). Las extras no entran.
     · Cada novedad de ausencia se clasifica en un GRUPO (se edita en el glosario de la pantalla):
         empresa = pagada y a cargo de la empresa · art = pagada, la reintegra la ART · sinpago = no pagada
         programada = vacaciones y descanso compensatorio (se pueden incluir o no en el %) · no = no es ausencia.
     · Unidad de cada novedad: HS (horas, van al mes de su fecha) · DIAS_CORRIDOS (desde la fecha, cuenta lunes a viernes × horas por día) · DIAS_HABILES.
   Suposiciones (verificar con RRHH): el mes de una novedad en HS es el de su fecha; las licencias en días se tratan como corridos desde la fecha
   (para vacaciones se comprobó contra los tramos de Tango: los días son corridos y la fecha es la del inicio); los feriados dentro de una licencia no se descuentan.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHAusentismo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const GRUPOS = { empresa: 'Pagada por la empresa', art: 'Pagada, la reintegra la ART', sinpago: 'No pagada', programada: 'Vacaciones y descanso', no: 'No es ausencia' };
  const UNIDADES = { HS: 'Horas', DIAS_CORRIDOS: 'Días corridos', DIAS_HABILES: 'Días hábiles' };
  /** Novedades de Delta (catálogo «Novedades_4», dic-2026): código → [descripción, unidad, grupo, ¿suposición mía?] */
  const CATALOGO = {
    LICART: ['Licencia por ART', 'HS', 'art', 0], HSENF: ['Hs enfermedad', 'HS', 'empresa', 0], HSJUS: ['Hs justificadas', 'HS', 'empresa', 0], HSJUSVA: ['Hs justificadas por vac. adicionales', 'HS', 'empresa', 0],
    'MÉDICO': ['Turno médico', 'HS', 'empresa', 0], TRAMITE: ['Licencia por trámite autorizado', 'HS', 'empresa', 0], LICCUIFAM: ['Licencia por cuidado familiar', 'HS', 'empresa', 0],
    EXAMEN: ['Licencia por examen', 'DIAS_CORRIDOS', 'empresa', 0], FALLECIM: ['Licencia por fallecimiento de familiar', 'DIAS_CORRIDOS', 'empresa', 0], MATRIM: ['Licencia por matrimonio', 'DIAS_CORRIDOS', 'empresa', 0],
    MATRIMONIO: ['Licencia por matrimonio (no usar)', 'HS', 'empresa', 0], NACIMIENTO: ['Licencia por nacimiento', 'HS', 'empresa', 0], MUDANZA: ['Licencia por mudanza', 'DIAS_CORRIDOS', 'empresa', 0],
    SANGRE: ['Donación de sangre', 'HS', 'empresa', 0], TEMPORAL: ['Inconvenientes por temporal', 'HS', 'empresa', 0],
    MATERNIDAD: ['Licencia por maternidad', 'DIAS_CORRIDOS', 'empresa', 1],
    GREMIAL: ['Licencia gremial', 'HS', 'empresa', 1], PATERNIDAD: ['Licencia por paternidad', 'HS', 'empresa', 1], TRANSPORTE: ['Inconvenientes de transporte', 'HS', 'empresa', 1],
    HSINJ: ['Hs injustificadas', 'HS', 'sinpago', 0], LICSSDO: ['Licencia sin goce de sueldo', 'DIAS_CORRIDOS', 'sinpago', 0], EXCEDENCIA: ['Licencia por maternidad (excedencia)', 'DIAS_CORRIDOS', 'sinpago', 0],
    SUSP: ['Días de suspensión', 'DIAS_CORRIDOS', 'sinpago', 1],
    VACJOR: ['Vacaciones jornalizados', 'DIAS_CORRIDOS', 'programada', 0], VACM: ['Vacaciones mensualizados', 'DIAS_CORRIDOS', 'programada', 0], HSDESC: ['Descanso compensatorio', 'HS', 'programada', 0],
    HSTRA: ['Horas trabajadas (denominador)', 'HS', 'no', 0], HRSEX1: ['Horas extra 50%', 'HS', 'no', 0], HRSEX2: ['Horas extra 100%', 'HS', 'no', 0], HSFER: ['Hs feriado', 'HS', 'no', 1],
    AJTE: ['Ajuste quincena anterior ($)', 'HS', 'no', 0], ADELANTO: ['Adelanto ($)', 'HS', 'no', 0], DESCADEL: ['Descuento de adelantos ($)', 'HS', 'no', 0], 'CUOTA-A': ['Cuota alimentaria ($)', 'HS', 'no', 0] };
  const COD_TRAB = 'HSTRA';

  /** Valores sugeridos. Umbrales: verde si % ≤ verde · amarillo si % ≤ amarillo · rojo si más. Dos juegos, según se incluyan o no vacaciones y descanso.
   *  Salen de TU historial de operarios (abr-2025 a oct-2026) y del corte que se ve en Tango (≈10 % pasa a rojo); no son un estándar externo. */
  function porDefecto() {
    const novedades = {}; Object.keys(CATALOGO).forEach(k => { novedades[k] = { grupo: CATALOGO[k][2], unidad: CATALOGO[k][1] }; });
    return { horasDia: 8, incluirProgramadas: true, umbrales: { sin: { verde: 6, amarillo: 10 }, con: { verde: 10, amarillo: 18 } }, novedades };
  }
  const nro = (v, d) => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : d; };
  /** Mezcla lo guardado con lo sugerido y descarta lo inválido (lo guardado nunca rompe la pantalla). */
  function normalizar(guardado) {
    const cfg = porDefecto(), g = guardado && typeof guardado === 'object' ? guardado : {};
    cfg.horasDia = nro(g.horasDia, cfg.horasDia) || cfg.horasDia;
    if (typeof g.incluirProgramadas === 'boolean') cfg.incluirProgramadas = g.incluirProgramadas;
    for (const k of ['sin', 'con']) {
      const u = g.umbrales && g.umbrales[k]; if (!u) continue;
      const v = nro(u.verde, cfg.umbrales[k].verde), a = nro(u.amarillo, cfg.umbrales[k].amarillo);
      cfg.umbrales[k] = { verde: Math.min(v, a), amarillo: Math.max(v, a) };
    }
    for (const [cod, x] of Object.entries(g.novedades || {})) {
      if (!x || !GRUPOS[x.grupo] || !UNIDADES[x.unidad]) continue;
      cfg.novedades[String(cod).toUpperCase()] = { grupo: x.grupo, unidad: x.unidad };
    }
    cfg.novedades[COD_TRAB] = { grupo: 'no', unidad: 'HS' };
    return cfg;
  }

  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  const num = x => { if (typeof x === 'number') return x; const t = String(x == null ? '' : x).trim(); return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); };
  function aIso(v) {
    if (v instanceof Date) return isNaN(v) ? null : new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10);
    if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);
    const s = String(v == null ? '' : v).trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s); if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return null;
  }
  /** Filas del Excel (objetos por encabezado) → { movs:[{fecha, legajo, codigo, cantidad}], errores, ignoradas }. Los renglones de $ se leen igual: el glosario los pone en «No es ausencia». */
  function leer(filas) {
    const out = { movs: [], errores: [], ignoradas: 0 };
    (filas || []).forEach((f, i) => {
      const g = {}; Object.keys(f).forEach(k => { g[norm(k)] = f[k]; });
      const cod = String(g['codigo de novedad'] == null ? '' : g['codigo de novedad']).trim().toUpperCase();
      if (!cod) { out.ignoradas++; return; }
      const fecha = aIso(g['fecha']), legajo = Number(g['numero de legajo']), cantidad = g['cantidad'] == null || g['cantidad'] === '' ? 0 : num(g['cantidad']);
      if (!fecha) { out.errores.push('Fila ' + (i + 2) + ': fecha no válida'); return; }
      if (!Number.isInteger(legajo) || legajo <= 0) { out.errores.push('Fila ' + (i + 2) + ': legajo no válido'); return; }
      if (!Number.isFinite(cantidad) || cantidad < 0) { out.errores.push('Fila ' + (i + 2) + ': cantidad no válida'); return; }
      out.movs.push({ fecha, legajo, codigo: cod, cantidad });
    });
    return out;
  }

  const sumarDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const esLaborable = iso => { const d = new Date(iso + 'T12:00:00Z').getUTCDay(); return d >= 1 && d <= 5; };
  /** Una novedad → [{ ym:'AAAA-MM', fecha, horas }] según su unidad. */
  function repartir(mov, unidad, horasDia) {
    const q = mov.cantidad; if (!(q > 0)) return [];
    if (unidad === 'HS') return [{ ym: mov.fecha.slice(0, 7), fecha: mov.fecha, horas: q }];
    const out = [], n = Math.round(q);
    if (unidad === 'DIAS_CORRIDOS') { for (let i = 0; i < n; i++) { const f = sumarDias(mov.fecha, i); if (esLaborable(f)) out.push({ ym: f.slice(0, 7), fecha: f, horas: horasDia }); } return out; }
    let f = mov.fecha, hechos = 0;                        // DIAS_HABILES: n días de lunes a viernes desde la fecha
    for (let guard = 0; hechos < n && guard < 4000; guard++, f = sumarDias(f, 1)) if (esLaborable(f)) { out.push({ ym: f.slice(0, 7), fecha: f, horas: horasDia }); hechos++; }
    return out;
  }

  /** Movimientos → { personas: Map(legajo → { meses: { ym: { trab, empresa, art, sinpago, programada } } }), meses:[ym…], sinClasificar:{codigo: n}, ultimaFecha, parcial }.
   *  opts.esOperario(legajo, tuvoHSTRA) decide quién entra (por defecto: quien tiene HSTRA). */
  function calcular(movs, cfg0, opts) {
    const cfg = normalizar(cfg0), o = opts || {}, personas = new Map(), sinClasificar = {}, tuvo = new Set(), meses = new Set();
    for (const m of movs) if (m.codigo === COD_TRAB) tuvo.add(m.legajo);
    let ultimaFecha = '';
    for (const m of movs) {
      if (m.fecha > ultimaFecha && m.codigo === COD_TRAB) ultimaFecha = m.fecha;
      if (!(o.esOperario ? o.esOperario(m.legajo, tuvo.has(m.legajo)) : tuvo.has(m.legajo))) continue;
      const def = cfg.novedades[m.codigo];
      if (!def) { sinClasificar[m.codigo] = (sinClasificar[m.codigo] || 0) + 1; continue; }
      const campo = m.codigo === COD_TRAB ? 'trab' : def.grupo === 'no' ? null : def.grupo;
      if (!campo) continue;
      if (!personas.has(m.legajo)) personas.set(m.legajo, { legajo: m.legajo, meses: {} });
      const p = personas.get(m.legajo);
      for (const r of repartir(m, m.codigo === COD_TRAB ? 'HS' : def.unidad, cfg.horasDia)) {
        const x = p.meses[r.ym] || (p.meses[r.ym] = { trab: 0, empresa: 0, art: 0, sinpago: 0, programada: 0 });
        x[campo] += r.horas; meses.add(r.ym);
      }
    }
    const finMes = ultimaFecha ? sumarDias(sumarMeses(ultimaFecha.slice(0, 7), 1) + '-01', -1) : '';
    return { personas, meses: [...meses].sort(), sinClasificar, ultimaFecha, mesParcial: ultimaFecha && ultimaFecha < finMes ? ultimaFecha.slice(0, 7) : null };
  }
  function sumarMeses(ym, n) { const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); }

  const VACIO = () => ({ trab: 0, empresa: 0, art: 0, sinpago: 0, programada: 0 });
  const r1 = x => Math.round(x * 10) / 10;
  /** Suma los meses [desde, hasta] de una persona → { trab, empresa, art, sinpago, programada, aus, pct } según se incluyan o no vacaciones y descanso. */
  function totales(p, desde, hasta, incluirProg) {
    const t = VACIO();
    for (const [ym, x] of Object.entries(p.meses)) if (ym >= desde && ym <= hasta) for (const k of Object.keys(t)) t[k] += x[k];
    return completar(t, incluirProg);
  }
  function completar(t, incluirProg) {
    const aus = t.empresa + t.art + t.sinpago + (incluirProg ? t.programada : 0), den = t.trab + aus;
    return { ...t, trab: r1(t.trab), empresa: r1(t.empresa), art: r1(t.art), sinpago: r1(t.sinpago), programada: r1(t.programada), aus: r1(aus), pct: den > 0 ? aus / den * 100 : null };
  }
  /** Una fila por mes con el total de todos los operarios. */
  function porMes(calc, desde, hasta, incluirProg) {
    const out = [];
    for (const ym of calc.meses.filter(m => m >= desde && m <= hasta)) {
      const t = VACIO(); let n = 0;
      for (const p of calc.personas.values()) { const x = p.meses[ym]; if (!x) continue; n++; for (const k of Object.keys(t)) t[k] += x[k]; }
      out.push({ ym, personas: n, parcial: calc.mesParcial === ym, ...completar(t, incluirProg) });
    }
    return out;
  }
  /** Una fila por persona: total del período y % de los últimos 3 meses del período. */
  function porPersona(calc, desde, hasta, incluirProg) {
    const d3 = sumarMeses(hasta, -2) > desde ? sumarMeses(hasta, -2) : desde;
    return [...calc.personas.values()].map(p => ({ legajo: p.legajo, ...totales(p, desde, hasta, incluirProg), pct3: totales(p, d3, hasta, incluirProg).pct }))
      .filter(f => f.trab + f.empresa + f.art + f.sinpago + f.programada > 0).sort((a, b) => a.legajo - b.legajo);
  }
  /** Una persona, mes a mes. */
  function mesesDe(calc, legajo, desde, hasta, incluirProg) {
    const p = calc.personas.get(legajo); if (!p) return [];
    return calc.meses.filter(m => m >= desde && m <= hasta).map(ym => ({ ym, ...completar({ ...VACIO(), ...(p.meses[ym] || {}) }, incluirProg) }));
  }
  /** Las novedades de una persona con su grupo y las horas que cuentan (para la ficha). */
  function detalle(movs, legajo, cfg0, desde, hasta) {
    const cfg = normalizar(cfg0), out = [];
    for (const m of movs) {
      if (m.legajo !== legajo || m.codigo === COD_TRAB) continue;
      const def = cfg.novedades[m.codigo]; if (!def || def.grupo === 'no') continue;
      const rep = repartir(m, def.unidad, cfg.horasDia).filter(r => r.ym >= desde && r.ym <= hasta); if (!rep.length) continue;
      out.push({ fecha: m.fecha, codigo: m.codigo, grupo: def.grupo, cantidad: m.cantidad, unidad: def.unidad, horas: rep.reduce((a, r) => a + r.horas, 0) });
    }
    return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
  }
  /** 'verde' | 'amarillo' | 'rojo' | 'sin' (sin datos). */
  function semaforo(pct, cfg0, incluirProg) {
    if (pct == null || !Number.isFinite(pct)) return 'sin';
    const u = normalizar(cfg0).umbrales[incluirProg ? 'con' : 'sin'];
    return pct <= u.verde ? 'verde' : pct <= u.amarillo ? 'amarillo' : 'rojo';
  }
  return { GRUPOS, UNIDADES, CATALOGO, COD_TRAB, porDefecto, normalizar, aIso, leer, repartir, calcular, totales, porMes, porPersona, mesesDe, detalle, semaforo, sumarMeses };
});
