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
  const GRUPOS = { empresa: 'Pagada por la empresa', art: 'Pagada, la reintegra la ART', sinpago: 'No pagada', programada: 'Vacaciones y descanso', feriado: 'Feriados', no: 'No es ausencia' };
  const UNIDADES = { HS: 'Horas', DIAS_CORRIDOS: 'Días corridos', DIAS_HABILES: 'Días hábiles' };
  /** Rubro = el motivo de la ausencia (para la apertura). De cada rubro sale el grupo (cómo cuenta en el % y en el costo). */
  const RUBROS = { vac: 'Vacaciones', desc: 'Descanso compensatorio', fer: 'Feriados', enf: 'Enfermedad', art: 'ART', just: 'Horas justificadas', lic: 'Licencias varias', inj: 'Injustificadas', sinpago: 'Sin goce y otras no pagadas', no: 'No es ausencia' };
  const ORDEN_RUBROS = ['vac', 'desc', 'fer', 'enf', 'art', 'just', 'lic', 'inj', 'sinpago'];
  const GRUPO_DE_RUBRO = { vac: 'programada', desc: 'programada', fer: 'feriado', enf: 'empresa', just: 'empresa', lic: 'empresa', art: 'art', inj: 'sinpago', sinpago: 'sinpago', no: 'no' };
  const RUBRO_DE_GRUPO = { empresa: 'lic', art: 'art', sinpago: 'sinpago', programada: 'vac', feriado: 'fer', no: 'no' };
  /** Novedades de Delta (catálogo «Novedades_4», dic-2026): código → [descripción, unidad, rubro, ¿suposición mía?] */
  const CATALOGO = {
    LICART: ['Licencia por ART', 'HS', 'art', 0], HSENF: ['Hs enfermedad', 'HS', 'enf', 0], HSJUS: ['Hs justificadas', 'HS', 'just', 0], HSJUSVA: ['Hs justificadas por vac. adicionales', 'HS', 'just', 0],
    'MÉDICO': ['Turno médico', 'HS', 'lic', 0], TRAMITE: ['Licencia por trámite autorizado', 'HS', 'lic', 0], LICCUIFAM: ['Licencia por cuidado familiar', 'HS', 'lic', 0],
    EXAMEN: ['Licencia por examen', 'DIAS_CORRIDOS', 'lic', 0], FALLECIM: ['Licencia por fallecimiento de familiar', 'DIAS_CORRIDOS', 'lic', 0], MATRIM: ['Licencia por matrimonio', 'DIAS_CORRIDOS', 'lic', 0],
    MATRIMONIO: ['Licencia por matrimonio (no usar)', 'HS', 'lic', 0], NACIMIENTO: ['Licencia por nacimiento', 'HS', 'lic', 0], MUDANZA: ['Licencia por mudanza', 'DIAS_CORRIDOS', 'lic', 0],
    SANGRE: ['Donación de sangre', 'HS', 'lic', 0], TEMPORAL: ['Inconvenientes por temporal', 'HS', 'lic', 0],
    MATERNIDAD: ['Licencia por maternidad', 'DIAS_CORRIDOS', 'lic', 1],
    GREMIAL: ['Licencia gremial', 'HS', 'lic', 1], PATERNIDAD: ['Licencia por paternidad', 'HS', 'lic', 1], TRANSPORTE: ['Inconvenientes de transporte', 'HS', 'lic', 1],
    HSINJ: ['Hs injustificadas', 'HS', 'inj', 0], LICSSDO: ['Licencia sin goce de sueldo', 'DIAS_CORRIDOS', 'sinpago', 0], EXCEDENCIA: ['Licencia por maternidad (excedencia)', 'DIAS_CORRIDOS', 'sinpago', 0],
    SUSP: ['Días de suspensión', 'DIAS_CORRIDOS', 'sinpago', 1],
    VACJOR: ['Vacaciones jornalizados', 'DIAS_CORRIDOS', 'vac', 0], VACM: ['Vacaciones mensualizados', 'DIAS_CORRIDOS', 'vac', 0], HSDESC: ['Descanso compensatorio', 'HS', 'desc', 0],
    HSFER: ['Hs feriado', 'HS', 'fer', 0],
    HSTRA: ['Horas trabajadas (denominador)', 'HS', 'no', 0], HRSEX1: ['Horas extra 50%', 'HS', 'no', 0], HRSEX2: ['Horas extra 100%', 'HS', 'no', 0],
    AJTE: ['Ajuste quincena anterior ($)', 'HS', 'no', 0], ADELANTO: ['Adelanto ($)', 'HS', 'no', 0], DESCADEL: ['Descuento de adelantos ($)', 'HS', 'no', 0], 'CUOTA-A': ['Cuota alimentaria ($)', 'HS', 'no', 0] };
  /** Conceptos del «Resumen de conceptos liquidados» (Delta) → novedad equivalente. Número → [descripción, novedad]. Los de descanso de almuerzo (1100, 1102) no son ausencia. */
  const CONCEPTOS = {
    1010: ['Horas feriado', 'HSFER'], 1029: ['Horas por enfermedad', 'HSENF'], 1031: ['Licencia por ART', 'LICART'], 1005: ['Hora justificadas', 'HSJUS'], 1482: ['Hora justificadas V. Ad.', 'HSJUSVA'],
    1003: ['Horas descanso compensatorio', 'HSDESC'], 1490: ['Vacaciones jornalizado', 'VACJOR'], 1491: ['Vacaciones jornalizado', 'VACJOR'], 8000: ['Plus vacacional', 'VACJOR'],
    1487: ['Trámites personales', 'TRAMITE'], 1493: ['Turno médico', 'MÉDICO'], 1492: ['Licencia por cuidado familiar', 'LICCUIFAM'], 1488: ['Licencia por fallecimiento', 'FALLECIM'], 1489: ['Licencia por nacimiento', 'NACIMIENTO'],
    1483: ['Lic. por examen', 'EXAMEN'], 1484: ['Lic. por mudanza', 'MUDANZA'], 6001: ['Lic. por maternidad', 'MATERNIDAD'], 6002: ['Excedencia por maternidad', 'EXCEDENCIA'], 6040: ['Licencia sin goce de sueldo', 'LICSSDO'], 8005: ['Licencia por matrimonio', 'MATRIM'] };
  const TIPOS_LIQ = ['primera quincena', 'segunda quincena', 'bajas', 'aguinaldo', 'contribuciones', 'extraordinaria remunerativa', 'extraordinaria no remunerativa', 'vacaciones'];   // todo lo que se paga a jornalizados; «mensual» queda afuera (es de mensualizados). Aguinaldo = SAC; «contribuciones» = cargas sociales hasta feb-2026 (después van en las quincenas)
  const COD_TRAB = 'HSTRA';

  /** Valores sugeridos. Umbrales: verde si % ≤ verde · amarillo si % ≤ amarillo · rojo si más. Dos juegos: «sin» (sin vacaciones, descanso ni feriados) y «con» (si se incluye alguno).
   *  Salen de TU historial de operarios (abr-2025 a oct-2026) y del corte que se ve en Tango (≈10 % pasa a rojo); no son un estándar externo. */
  function porDefecto() {
    const novedades = {}; Object.keys(CATALOGO).forEach(k => { novedades[k] = { rubro: CATALOGO[k][2], grupo: GRUPO_DE_RUBRO[CATALOGO[k][2]], unidad: CATALOGO[k][1] }; });
    const conceptos = {}; Object.keys(CONCEPTOS).forEach(k => { conceptos[k] = CONCEPTOS[k][1]; });
    return { horasDia: 8, incluirProgramadas: true, incluirFeriados: true, incluirArt: true, incluirInjustificadas: false, licLargaDias: 30, umbrales: { sin: { verde: 6, amarillo: 10 }, con: { verde: 18, amarillo: 24 } }, novedades, conceptos };
  }
  const nro = (v, d) => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : d; };
  /** Mezcla lo guardado con lo sugerido y descarta lo inválido (lo guardado nunca rompe la pantalla). */
  function normalizar(guardado) {
    const cfg = porDefecto(), g = guardado && typeof guardado === 'object' ? guardado : {};
    cfg.horasDia = nro(g.horasDia, cfg.horasDia) || cfg.horasDia;
    cfg.horasLegajo = {};                                   // horas por día propias de un legajo (media jornada); no se guarda con los parámetros, sale del padrón
    if (g.horasLegajo && typeof g.horasLegajo === 'object') for (const k of Object.keys(g.horasLegajo)) { const h = nro(g.horasLegajo[k], 0); if (h > 0 && h <= 24) cfg.horasLegajo[k] = h; }
    if (typeof g.incluirProgramadas === 'boolean') cfg.incluirProgramadas = g.incluirProgramadas;
    if (typeof g.incluirFeriados === 'boolean') cfg.incluirFeriados = g.incluirFeriados;
    if (typeof g.incluirArt === 'boolean') cfg.incluirArt = g.incluirArt;
    if (typeof g.incluirInjustificadas === 'boolean') cfg.incluirInjustificadas = g.incluirInjustificadas;
    cfg.licLargaDias = Math.round(nro(g.licLargaDias, cfg.licLargaDias)) || cfg.licLargaDias;
    for (const k of ['sin', 'con']) {
      const u = g.umbrales && g.umbrales[k]; if (!u) continue;
      const v = nro(u.verde, cfg.umbrales[k].verde), a = nro(u.amarillo, cfg.umbrales[k].amarillo);
      cfg.umbrales[k] = { verde: Math.min(v, a), amarillo: Math.max(v, a) };
    }
    for (const [cod, x] of Object.entries(g.novedades || {})) {
      if (!x || !UNIDADES[x.unidad]) continue;
      const rubro = RUBROS[x.rubro] ? x.rubro : (GRUPOS[x.grupo] ? RUBRO_DE_GRUPO[x.grupo] : null); if (!rubro) continue;
      cfg.novedades[String(cod).toUpperCase()] = { rubro, grupo: GRUPO_DE_RUBRO[rubro], unidad: x.unidad };
    }
    cfg.novedades[COD_TRAB] = { rubro: 'no', grupo: 'no', unidad: 'HS' };
    for (const [n, cod] of Object.entries(g.conceptos || {})) {
      const c = String(cod || '').toUpperCase();
      if (/^\d{1,6}$/.test(String(n)) && (c === '' || cfg.novedades[c])) cfg.conceptos[String(Number(n))] = c;
    }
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
  /** Filas del Excel de novedades (objetos por encabezado) → { movs:[{fecha, legajo, codigo, cantidad}], errores, ignoradas }. Los renglones de $ se leen igual: el glosario los pone en «No es ausencia». */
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
  /** Filas del «Resumen de conceptos liquidados» → { filas:[{legajo, ym, concepto, cantidad, importe}], ignoradas, errores }.
   *  Solo se leen legajo, tipo de liquidación, período, número de concepto, cantidad e importe liquidados (nada de nombres, C.U.I.L. ni sueldos de base). Solo quincenas y bajas. */
  function leerLiquidado(filas) {
    const out = { filas: [], ignoradas: 0, errores: [] };
    (filas || []).forEach((f, i) => {
      const g = {}; Object.keys(f).forEach(k => { g[norm(k)] = f[k]; });
      const tipo = norm(g['tipo de liquidacion - dato fijo'] != null ? g['tipo de liquidacion - dato fijo'] : g['tipo de liquidacion']);
      if (!TIPOS_LIQ.includes(tipo)) { out.ignoradas++; return; }
      const legajo = Number(g['legajo']), ym = (aIso(g['periodo liquidado']) || '').slice(0, 7), concepto = Number(g['nro. de concepto']);
      const cantidad = g['cantidad liquidada'] == null || g['cantidad liquidada'] === '' ? 0 : num(g['cantidad liquidada']), importe = g['importe liquidado'] == null || g['importe liquidado'] === '' ? 0 : num(g['importe liquidado']);
      if (!Number.isInteger(legajo) || legajo <= 0 || !ym || !Number.isInteger(concepto) || !Number.isFinite(cantidad) || !Number.isFinite(importe)) { out.errores.push('Fila ' + (i + 2) + ': datos no válidos'); return; }
      out.filas.push({ legajo, ym, concepto, cantidad, importe });
    });
    return out;
  }

  /** Novedades de la base (rrhh_novedades, empresa 4H: lo que se importó en «Importar de Tango») → el mismo formato que leer(): [{fecha, legajo, codigo, cantidad}].
   *  `meses` (Set de 'AAAA-MM', opcional): solo se quedan las filas de esos meses (un lote puede traer algún día del mes siguiente; ese mes lo cubre el Excel). */
  function novedadesDeBase(filas, meses) {
    const out = [];
    for (const f of filas || []) {
      const codigo = String(f.cod_novedad == null ? '' : f.cod_novedad).trim().toUpperCase(), fecha = aIso(f.fecha), legajo = Number(f.legajo);
      const cantidad = f.cantidad == null || f.cantidad === '' ? 0 : Number(f.cantidad);
      if (!codigo || !fecha || !Number.isInteger(legajo) || legajo <= 0 || !Number.isFinite(cantidad) || cantidad < 0) continue;
      if (meses && !meses.has(fecha.slice(0, 7))) continue;
      out.push({ fecha, legajo, codigo, cantidad });
    }
    return out;
  }
  /** Liquidado de la base (rrhh_liquidacion_filas, empresa 4H) → el mismo formato que leerLiquidado().filas: [{legajo, ym, concepto, cantidad, importe}], con los mismos tipos de liquidación.
   *  El mes es el período del lote (la base no guarda el «período liquidado» de cada renglón). */
  function liquidadoDeBase(filas) {
    const out = [];
    for (const f of filas || []) {
      if (!TIPOS_LIQ.includes(norm(f.tipo_liquidacion))) continue;
      const legajo = Number(f.legajo), concepto = Number(f.nro_concepto), ym = String(f.periodo || '').slice(0, 7);
      const cantidad = f.cantidad == null || f.cantidad === '' ? 0 : Number(f.cantidad), importe = f.importe == null || f.importe === '' ? 0 : Number(f.importe);
      if (!Number.isInteger(legajo) || legajo <= 0 || !Number.isInteger(concepto) || !/^\d{4}-\d{2}$/.test(ym) || !Number.isFinite(cantidad) || !Number.isFinite(importe)) continue;
      out.push({ legajo, ym, concepto, cantidad, importe });
    }
    return out;
  }
  /** Une las dos fuentes: la base manda en los meses que tiene; el Excel pone el resto. `mesDe(x)` da el 'AAAA-MM' de cada renglón. */
  function combinarFuentes(excel, base, mesesBase, mesDe) {
    const mb = mesesBase instanceof Set ? mesesBase : new Set(mesesBase || []);
    return (excel || []).filter(x => !mb.has(mesDe(x))).concat(base || []);
  }
  /** [ 'AAAA-MM', ... ] → rangos [[desde, hasta], ...] de meses seguidos (para decir de dónde sale cada mes). */
  function rangosDeMeses(meses) {
    const ms = [...new Set(meses)].sort(), out = [];
    for (const m of ms) { const u = out[out.length - 1]; if (u && sumarMeses(u[1], 1) === m) u[1] = m; else out.push([m, m]); }
    return out;
  }

  const sumarDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  /** Horas por día de un legajo: la propia (media jornada) o la general. */
  const hd = (cfg, legajo) => (cfg.horasLegajo && cfg.horasLegajo[legajo]) || cfg.horasDia;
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
  function sumarMeses(ym, n) { const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); }

  const CAMPOS = ['trab', 'empresa', 'art', 'sinpago', 'programada', 'feriado'];
  const mesVacio = () => ({ trab: 0, empresa: 0, art: 0, sinpago: 0, programada: 0, feriado: 0, cod: {} });
  const codDe = (x, c) => x.cod[c] || (x.cod[c] = { hs: 0, hsLiq: 0, imp: 0 });
  /** Movimientos → { personas: Map(legajo → { meses: { ym: { trab, empresa, art, sinpago, programada, feriado, cod:{código:{hs,hsLiq,imp}} } } }), meses:[ym…], sinClasificar, ultimaFecha, mesParcial, cfg }.
   *  Las horas de feriado y el costo vienen solo de lo liquidado (aplicarLiquidado). opts.esOperario(legajo, tuvoHSTRA) decide quién entra (por defecto: quien tiene HSTRA). */
  function calcular(movs, cfg0, opts) {
    const cfg = normalizar(cfg0), o = opts || {}, personas = new Map(), sinClasificar = {}, tuvo = new Set(), meses = new Set();
    for (const m of movs) if (m.codigo === COD_TRAB) tuvo.add(m.legajo);
    let ultimaFecha = '';
    for (const m of movs) {
      if (m.fecha > ultimaFecha && m.codigo === COD_TRAB) ultimaFecha = m.fecha;
      if (!(o.esOperario ? o.esOperario(m.legajo, tuvo.has(m.legajo)) : tuvo.has(m.legajo))) continue;
      const def = cfg.novedades[m.codigo];
      if (!def) { sinClasificar[m.codigo] = (sinClasificar[m.codigo] || 0) + 1; continue; }
      const campo = m.codigo === COD_TRAB ? 'trab' : (def.grupo === 'no' || def.grupo === 'feriado') ? null : def.grupo;
      if (!campo) continue;
      if (!personas.has(m.legajo)) personas.set(m.legajo, { legajo: m.legajo, meses: {} });
      const p = personas.get(m.legajo);
      for (const r of repartir(m, m.codigo === COD_TRAB ? 'HS' : def.unidad, hd(cfg, m.legajo))) {
        const x = p.meses[r.ym] || (p.meses[r.ym] = mesVacio());
        x[campo] += r.horas; meses.add(r.ym);
        if (campo !== 'trab') codDe(x, m.codigo).hs += r.horas;
      }
    }
    const finMes = ultimaFecha ? sumarDias(sumarMeses(ultimaFecha.slice(0, 7), 1) + '-01', -1) : '';
    return { personas, meses: [...meses].sort(), sinClasificar, ultimaFecha, mesParcial: ultimaFecha && ultimaFecha < finMes ? ultimaFecha.slice(0, 7) : null, cfg, tieneLiq: false, mesesLiq: [] };
  }
  /** Suma lo liquidado a lo ya calculado: horas de feriado (reales) y costo por novedad. Solo para las personas que ya están en `calc`. Cambia `calc` y lo devuelve. */
  /** cat (opcional): catálogo de conceptos { nro: { trata, grupo, tipoHora, desc, agr } } para costear lo que NO es ausencia: los haberes (horas, extras, antigüedad, presentismo, compensatorios y demás) van a «horas trabajadas», las contribuciones a «cargas», y lo sin tratamiento definido a «sin tratamiento». */
  function aplicarLiquidado(calc, filas, cfg0, cat) {
    const cfg = cfg0 ? normalizar(cfg0) : calc.cfg, ms = new Set(calc.meses), mesesLiq = new Set(); let usadas = 0, hayCosto = false;
    for (const f of filas) {
      const cod = cfg.conceptos[String(f.concepto)];
      if (!cod) {
        const info = cat && cat[String(f.concepto)], p0 = calc.personas.get(f.legajo); if (!cat || !p0) continue;
        const x0 = p0.meses[f.ym] || (p0.meses[f.ym] = mesVacio());
        if (!info) { if (f.importe) x0.impSin = (x0.impSin || 0) + f.importe; ms.add(f.ym); mesesLiq.add(f.ym); continue; }   // concepto que no está en el catálogo
        if (info.trata === 'costo') {
          if (info.grupo === 'Contribuciones') x0.impCargas = (x0.impCargas || 0) + f.importe;
          else { x0.impTrab = (x0.impTrab || 0) + f.importe; if (/^(trabajada|extra50|extra100)$/.test(info.tipoHora || '')) x0.hsLiqTrab = (x0.hsLiqTrab || 0) + f.cantidad; hayCosto = true; }
          ms.add(f.ym); mesesLiq.add(f.ym);
        } else if (info.trata === 'excluir') { x0.impAdel = (x0.impAdel || 0) + f.importe; ms.add(f.ym); mesesLiq.add(f.ym); }   // adelantos de sueldo y su descuento
        else if (!info.trata && info.grupo !== 'Retenciones') {
          if (/^\s*SAC/i.test(info.desc || '')) x0.impSac = (x0.impSac || 0) + f.importe;
          else if (/INDEMNIZ/i.test(info.agr || '')) x0.impIndem = (x0.impIndem || 0) + f.importe;
          else x0.impSin = (x0.impSin || 0) + f.importe;
          ms.add(f.ym); mesesLiq.add(f.ym);
        }
        continue;
      }
      const p = calc.personas.get(f.legajo); if (!p) continue;
      const x = p.meses[f.ym] || (p.meses[f.ym] = mesVacio()), c = codDe(x, cod), rubro = (cfg.novedades[cod] || {}).rubro;
      c.hsLiq += f.cantidad; c.imp += f.importe; usadas++; ms.add(f.ym); mesesLiq.add(f.ym);
      if (rubro === 'fer') { c.hs += f.cantidad; x.feriado += f.cantidad; }
    }
    calc.meses = [...ms].sort(); calc.mesesLiq = [...mesesLiq].sort(); calc.tieneLiq = mesesLiq.size > 0; calc.usadasLiq = usadas; calc.tieneCosto = hayCosto;
    return calc;
  }

  const r1 = x => Math.round(x * 10) / 10;
  const opcion = o => (typeof o === 'object' && o ? { prog: !!o.prog, fer: !!o.fer, art: o.art !== false, inj: !!o.inj } : { prog: !!o, fer: false, art: true, inj: false });
  /** Rubro de un código según el glosario. */
  const rubroDe = (calc, cod) => ((calc.cfg.novedades[cod] || {}).rubro) || 'no';
  /** Costo de un mes de una persona: total de lo liquidado en rubros de ausencia y la parte que reintegra la ART. */
  function costoDe(calc, x) {
    let imp = 0, art = 0;
    for (const [c, v] of Object.entries(x.cod)) { const r = rubroDe(calc, c); if (r === 'no') continue; imp += v.imp; if (r === 'art') art += v.imp; }
    return { imp, impArt: art };
  }
  function completar(t, opt) {
    const o = opcion(opt), aus = t.empresa + (o.art ? t.art : 0) + (o.prog ? t.programada : 0) + (o.fer ? t.feriado : 0) + (o.inj ? t.sinpago : 0), den = t.trab + aus;
    return { trab: r1(t.trab), empresa: r1(t.empresa), art: r1(t.art), sinpago: r1(t.sinpago), programada: r1(t.programada), feriado: r1(t.feriado), imp: t.imp || 0, impArt: t.impArt || 0, aus: r1(aus), pct: den > 0 ? aus / den * 100 : null };
  }
  const vacioT = () => ({ trab: 0, empresa: 0, art: 0, sinpago: 0, programada: 0, feriado: 0, imp: 0, impArt: 0 });
  function sumarMes(t, x, calc) { for (const k of CAMPOS) t[k] += x[k]; const c = costoDe(calc, x); t.imp += c.imp; t.impArt += c.impArt; }
  /** Suma los meses [desde, hasta] de una persona → horas por grupo, costo, aus y pct según lo que se incluya (opt = { prog, fer } o solo el booleano de vacaciones y descanso). */
  function totales(calc, p, desde, hasta, opt) {
    const t = vacioT();
    for (const [ym, x] of Object.entries(p.meses)) if (ym >= desde && ym <= hasta) sumarMes(t, x, calc);
    return completar(t, opt);
  }
  /** Una fila por mes con el total de todos los operarios. */
  function porMes(calc, desde, hasta, opt) {
    const out = [];
    for (const ym of calc.meses.filter(m => m >= desde && m <= hasta)) {
      const t = vacioT(); let n = 0;
      for (const p of calc.personas.values()) { const x = p.meses[ym]; if (!x) continue; n++; sumarMes(t, x, calc); }
      out.push({ ym, personas: n, parcial: calc.mesParcial === ym, conCosto: calc.mesesLiq.includes(ym), ...completar(t, opt) });
    }
    return out;
  }
  /** Una fila por persona: total del período y % de los últimos 3 meses del período. */
  function porPersona(calc, desde, hasta, opt) {
    const d3 = sumarMeses(hasta, -2) > desde ? sumarMeses(hasta, -2) : desde;
    return [...calc.personas.values()].map(p => ({ legajo: p.legajo, ...totales(calc, p, desde, hasta, opt), pct3: totales(calc, p, d3, hasta, opt).pct }))
      .filter(f => f.trab + f.empresa + f.art + f.sinpago + f.programada + f.feriado > 0).sort((a, b) => a.legajo - b.legajo);
  }
  /** Una persona, mes a mes. */
  function mesesDe(calc, legajo, desde, hasta, opt) {
    const p = calc.personas.get(legajo); if (!p) return [];
    return calc.meses.filter(m => m >= desde && m <= hasta).map(ym => {
      const x = p.meses[ym] || mesVacio(), t = vacioT(); sumarMes(t, x, calc);
      return { ym, conCosto: calc.mesesLiq.includes(ym), ...completar(t, opt) };
    });
  }
  /** Apertura de las horas teóricas (trabajadas + todo lo no trabajado) por rubro y por novedad, con horas liquidadas y costo.
   *  legajo = null → todos los operarios. El % es sobre las horas teóricas y no depende de los tildes; «cuenta» dice si el rubro entra en el % del semáforo. */
  function apertura(calc, desde, hasta, legajo, opt) {
    const o = opcion(opt), porCod = {}; let trab = 0; const K = { trab: 0, cargas: 0, sin: 0, sac: 0, indem: 0, adel: 0, hsTrab: 0 };
    for (const p of calc.personas.values()) {
      if (legajo != null && p.legajo !== legajo) continue;
      for (const [ym, x] of Object.entries(p.meses)) {
        if (ym < desde || ym > hasta) continue;
        trab += x.trab; K.trab += x.impTrab || 0; K.cargas += x.impCargas || 0; K.sin += x.impSin || 0; K.sac += x.impSac || 0; K.indem += x.impIndem || 0; K.adel += x.impAdel || 0; K.hsTrab += x.hsLiqTrab || 0;
        for (const [c, v] of Object.entries(x.cod)) { const a = porCod[c] || (porCod[c] = { hs: 0, hsLiq: 0, imp: 0 }); a.hs += v.hs; a.hsLiq += v.hsLiq; a.imp += v.imp; }
      }
    }
    const rubros = {}; let hsTot = 0, impTot = 0;
    for (const [c, v] of Object.entries(porCod)) {
      const r = rubroDe(calc, c); if (r === 'no') continue;
      const a = rubros[r] || (rubros[r] = { hs: 0, hsLiq: 0, imp: 0, lineas: [] });
      a.hs += v.hs; a.hsLiq += v.hsLiq; a.imp += v.imp; if (v.hs || v.hsLiq || v.imp) a.lineas.push({ cod: c, ...v });
      hsTot += v.hs; impTot += v.imp;
    }
    const den = trab + hsTot, pc = h => (den > 0 ? h / den * 100 : null), pi = i => { const b = K.trab > 0 ? K.trab + impTot : impTot; return b > 0 ? i / b * 100 : null; };   // con costo de las trabajadas, el % del costo es sobre el total de haberes (trabajadas + ausencias)
    const cuenta = r => (r === 'vac' || r === 'desc' ? o.prog : r === 'fer' ? o.fer : r === 'art' ? o.art : r === 'inj' || r === 'sinpago' ? o.inj : true);
    const conK = K.trab > 0, pt = i => (conK ? i / K.trab * 100 : null);
    const out = [{ clave: 'trab', rubro: 'trab', etiqueta: 'Horas trabajadas', nivel: 0, hs: r1(trab), hsLiq: r1(K.hsTrab), imp: K.trab, pct: pc(trab), pctImp: conK ? pi(K.trab) : null, pctTrab: conK ? 100 : null, cuenta: true }];
    for (const r of ORDEN_RUBROS) {
      const a = rubros[r] || { hs: 0, hsLiq: 0, imp: 0, lineas: [] };
      out.push({ clave: r, rubro: r, etiqueta: RUBROS[r], nivel: 0, hs: r1(a.hs), hsLiq: r1(a.hsLiq), imp: a.imp, pct: pc(a.hs), pctImp: pi(a.imp), pctTrab: pt(a.imp), cuenta: cuenta(r) });
      if (a.lineas.length > 1 || (r === 'lic' && a.lineas.length)) for (const l of a.lineas.sort((x, y) => y.hs - x.hs || y.imp - x.imp))
        out.push({ clave: r + '|' + l.cod, rubro: r, cod: l.cod, etiqueta: (CATALOGO[l.cod] || [l.cod])[0], nivel: 1, hs: r1(l.hs), hsLiq: r1(l.hsLiq), imp: l.imp, pct: pc(l.hs), pctImp: pi(l.imp), pctTrab: pt(l.imp), cuenta: cuenta(r) });
    }
    out.costos = { trab: K.trab, aus: impTot, cargas: K.cargas, sac: K.sac, indem: K.indem, adel: K.adel, sin: K.sin, hay: conK };   // para el resumen: lo pagado por horas trabajadas, por ausencias, cargas sociales y lo sin tratamiento
    return out;
  }
  /** Las novedades de una persona con su grupo y las horas que cuentan (para la ficha). Los feriados vienen de lo liquidado y no figuran acá. */
  function detalle(movs, legajo, cfg0, desde, hasta) {
    const cfg = normalizar(cfg0), out = [];
    for (const m of movs) {
      if (m.legajo !== legajo || m.codigo === COD_TRAB) continue;
      const def = cfg.novedades[m.codigo]; if (!def || def.grupo === 'no' || def.grupo === 'feriado') continue;
      const rep = repartir(m, def.unidad, hd(cfg, m.legajo)).filter(r => r.ym >= desde && r.ym <= hasta); if (!rep.length) continue;
      out.push({ fecha: m.fecha, codigo: m.codigo, grupo: def.grupo, rubro: def.rubro, cantidad: m.cantidad, unidad: def.unidad, horas: rep.reduce((a, r) => a + r.horas, 0) });
    }
    return out.sort((a, b) => a.fecha.localeCompare(b.fecha));
  }
  /** Licencias largas: por legajo, la racha más larga de días de enfermedad, ART o maternidad (novedades que el glosario clasifica como enfermedad o ART, y MATERNIDAD)
   *  dentro de los meses [desde, hasta]. Dos días de licencia separados por hasta 4 días corridos (fin de semana o feriado) son la misma racha.
   *  Devuelve Map(legajo → { dias (corridos, de la primera a la última fecha), desde, hasta, motivo }) solo si dias ≥ minDias (por defecto cfg.licLargaDias). */
  function licenciasLargas(movs, cfg0, desde, hasta, minDias) {
    const cfg = normalizar(cfg0), min = minDias || cfg.licLargaDias, porLeg = new Map();
    for (const m of movs) {
      if (m.codigo === COD_TRAB) continue;
      const def = cfg.novedades[m.codigo]; if (!def || !(def.rubro === 'enf' || def.rubro === 'art' || m.codigo === 'MATERNIDAD')) continue;
      for (const r of repartir(m, def.unidad, hd(cfg, m.legajo))) {
        if (r.ym < desde || r.ym > hasta) continue;
        if (!porLeg.has(m.legajo)) porLeg.set(m.legajo, new Map());
        porLeg.get(m.legajo).set(r.fecha, def.rubro === 'art' ? 'ART' : m.codigo === 'MATERNIDAD' ? 'Maternidad' : 'Enfermedad');
      }
    }
    const dif = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000), out = new Map();
    for (const [leg, mp] of porLeg) {
      const fs = [...mp.keys()].sort(); let ini = fs[0], prev = fs[0], mejor = null, cuenta = {};
      const cerrar = () => { const dias = dif(ini, prev) + 1; if (dias >= min && (!mejor || dias > mejor.dias)) mejor = { dias, desde: ini, hasta: prev, motivo: Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0] }; };
      for (const f of fs) { if (dif(prev, f) > 4) { cerrar(); ini = f; cuenta = {}; } cuenta[mp.get(f)] = (cuenta[mp.get(f)] || 0) + 1; prev = f; }
      cerrar(); if (mejor) out.set(leg, mejor);
    }
    return out;
  }
  /** 'verde' | 'amarillo' | 'rojo' | 'sin' (sin datos). Usa el juego «con» si se incluye vacaciones/descanso o feriados. */
  function semaforo(pct, cfg0, opt) {
    if (pct == null || !Number.isFinite(pct)) return 'sin';
    const o = opcion(opt), u = normalizar(cfg0).umbrales[o.prog || o.fer ? 'con' : 'sin'];
    return pct <= u.verde ? 'verde' : pct <= u.amarillo ? 'amarillo' : 'rojo';
  }
  return { novedadesDeBase, liquidadoDeBase, combinarFuentes, rangosDeMeses, GRUPOS, UNIDADES, RUBROS, ORDEN_RUBROS, GRUPO_DE_RUBRO, CATALOGO, CONCEPTOS, COD_TRAB, porDefecto, normalizar, aIso, leer, leerLiquidado, repartir, calcular, aplicarLiquidado, totales, porMes, porPersona, mesesDe, apertura, detalle, licenciasLargas, semaforo, sumarMeses };
});
