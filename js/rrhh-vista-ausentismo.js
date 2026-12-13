/* ==========================================================================
   RRHH · pantalla «Ausentismo» (operarios jornalizados): semáforo de ausencias por mes y por persona, apertura por motivo, costo y ficha individual.
   Se monta con RRHHVistaAusentismo.montar({ sb, $main, esc, PERM, XLSX, Ausentismo, Tabla, titulo }).
   Los datos salen de la base (lo importado en «Importar de Tango», empresa 4H: manda en los meses que tiene) y, para el histórico que todavía no se importó, de dos Excel de Delta (se leen en el navegador y NO se guarda nada de ellos):
     1) «Novedades registradas» → horas trabajadas y todas las ausencias (también las no pagadas).
     2) «Resumen de conceptos liquidados» (opcional) → horas de feriado (no figuran como novedad) y costo de cada ausencia. Es la liquidación en blanco: NO incluye el efectivo.
   Lo único que se guarda son los parámetros (glosario: rubro y unidad de cada novedad, concepto liquidado → novedad, horas por día, umbrales) en rrhh_ausentismo_param (sql/rrhh_41).
   Permiso: sección «liquidación» (Ver para mirar, Editar para guardar parámetros).
   ========================================================================== */
(function (root) {
  'use strict';
  const RECUERDO = {};   // estado de la pantalla, solo en memoria de la página: sobrevive al cambiar de solapa (archivos cargados, período, tildes, filtros) y se pierde al refrescar
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const mmyy = ym => ym.slice(5, 7) + '/' + ym.slice(0, 4);
  const dmy = iso => (iso ? iso.split('-').reverse().join('/') : '');
  const h1 = n => (Math.round(n * 10) / 10).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  const pc = n => (n == null ? '–' : n.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %');
  const pesos = n => '$ ' + Math.round(n).toLocaleString('es-AR');
  const miles = n => Math.round(n / 1000).toLocaleString('es-AR');
  const corto = n => { const [ap, resto] = String(n || '').split(','); const no = String(resto || '').trim().split(' ')[0] || ''; return ap.trim() + (no ? ', ' + no.slice(0, 3) + '.' : ''); };
  const SEM = { verde: ['Verde', '#d9f0de', '#1e6b32'], amarillo: ['Amarillo', '#fff1c2', '#8a6a00'], rojo: ['Rojo', '#f8d7d4', '#a5271f'], sin: ['Sin datos', '#eceff1', '#5f6368'], larga: ['Licencia larga (fuera del semáforo)', '#e3e3df', '#55554f'] };
  const SEMC = { verde: 'Verde', amarillo: 'Amar.', rojo: 'Rojo', sin: 's/d', larga: 'Gris' };   // etiqueta corta en las tablas (la completa va en el cursor y en el Excel)
  const pill = (k, corta) => '<span title="' + SEM[k][0] + '" style="background:' + SEM[k][1] + ';color:' + SEM[k][2] + ';padding:1px 6px;border-radius:4px;font-weight:600">' + (corta ? SEMC[k] : SEM[k][0]) + '</span>';

  function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, titulo } = ctx, A = ctx.Ausentismo || root.RRHHAusentismo;
    titulo('Ausentismo', 'Semáforo de ausencias de operarios jornalizados (en horas) y su costo');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver el ausentismo hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('liquidacion');
    const est = RECUERDO.est || (RECUERDO.est = { cfg: A.porDefecto(), guardada: false, notaCfg: '', movs: [], liqFilas: [], calc: null, nombres: new Map(), tab: 'mes', desde: '', hasta: '', prog: true, fer: false, persona: null, grid: null, cols: null, hoja: '', uid: null, ficha: null, padron: new Map(), filtro: 'activos', art: true, listo: false, pendNov: false, pendLiq: false, guardado: null });
    const $ = id => document.getElementById(id);
    $main.innerHTML = '<div class="card"><div class="card-b"><div class="barra"><label>1) Excel «Novedades registradas» de Delta<input type="file" id="au-file" accept=".xlsx,.xls"></label>'
      + '<label>2) Excel «Resumen de conceptos liquidados» (opcional: feriados y costo)<input type="file" id="au-file2" accept=".xlsx,.xls"></label></div>'
      + '<p class="nota" style="margin:6px 0 0"><b>Los meses importados en «Importar de Tango» se leen solos de la base</b> y mandan sobre el Excel; los Excel de acá sirven para el histórico que todavía no importaste. Los Excel se leen en tu navegador y <b>no se guardan</b>; lo que sí se puede guardar (botón «Guardar lo cargado») son solo los datos de los operarios que se usan acá, para no volver a subirlos. Del primero salen las horas trabajadas y las ausencias de los <b>operarios jornalizados</b> (los que tienen HSTRA); del segundo, solo legajo, período, concepto, cantidad e importe liquidados. '
      + 'El costo es el de la liquidación en blanco: <b>no incluye el efectivo</b>.</p><div class="est" id="au-msg" style="margin-top:8px"></div><div class="nota" id="au-fuente" style="margin:6px 0 0"></div>'
      + '<div class="barra" id="au-gbar" style="margin-top:8px;display:none"><button type="button" class="btn" id="au-guardar-datos">Guardar lo cargado</button><span class="nota" id="au-gtxt" style="margin:0"></span></div></div></div>'
      + '<div class="barra"><button type="button" class="btn" data-t="mes">Resumen por mes</button> <button type="button" class="btn sec" data-t="persona">Por persona</button> <button type="button" class="btn sec" data-t="apertura">Apertura y costo</button> <button type="button" class="btn sec" data-t="glosario">Glosario y semáforo</button>'
      + '<span class="sp"></span><button type="button" class="btn sec" id="au-xlsx">Exportar a Excel</button></div>'
      + '<div id="au-ctl" class="barra" style="margin:6px 0"></div><div id="au-resumen" class="nota" style="margin:0 0 6px"></div><div id="au-cont"></div><div id="au-ficha"></div>';
    const msg = (t, c) => { const e = $('au-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const opt = () => ({ prog: est.prog, fer: est.fer && !!(est.calc && est.calc.tieneLiq), art: est.art, inj: est.inj });

    /* ---------- parámetros guardados ---------- */
    async function cargarCfg() {
      try {
        const [r, u] = await Promise.all([sb.from('rrhh_ausentismo_param').select('valor').eq('clave', 'config').maybeSingle(), sb.auth.getUser()]);
        est.uid = u && u.data && u.data.user ? u.data.user.id : null;
        if (r.error) throw new Error(r.error.message);
        if (r.data && r.data.valor) { est.cfg = A.normalizar(r.data.valor); est.guardada = true; est.notaCfg = ''; }
        else est.notaCfg = 'Todavía no hay parámetros guardados: se usan los valores sugeridos.';
      } catch (e) { est.notaCfg = 'No pude leer los parámetros guardados (' + (e.message || e) + '). Se usan los valores sugeridos; ¿se corrió sql/rrhh_41_ausentismo_param.sql?'; }
      if (!est.listo) { est.prog = est.cfg.incluirProgramadas; est.fer = est.cfg.incluirFeriados; est.art = est.cfg.incluirArt; est.inj = est.cfg.incluirInjustificadas; est.listo = true; }   // los tildes elegidos en esta sesión no se pisan
    }
    async function cargarNombres() {
      try {
        let r = await sb.from('rrhh_empleados').select('legajo,nombre,tipo_pago,activo,mensual_desde,horas_dia').limit(2000);   // mensual_desde: sql/rrhh_47; horas_dia: sql/rrhh_48
        if (r.error) r = await sb.from('rrhh_empleados').select('legajo,nombre,tipo_pago,activo,mensual_desde').limit(2000);
        if (r.error) r = await sb.from('rrhh_empleados').select('legajo,nombre,tipo_pago,activo').limit(2000);
        if (r.error) r = await sb.from('rrhh_empleados').select('legajo,nombre').limit(2000);
        if (!r.error) { est.nombres = new Map((r.data || []).map(e => [e.legajo, e.nombre])); est.padron = new Map((r.data || []).map(e => [e.legajo, e])); }
      } catch (e) { /* sin padrón: se muestra solo el legajo y no se puede filtrar */ }
    }
    /* Vista filtrada: fuera los mensualizados (según el padrón) y, por defecto, solo legajos activos. Sin padrón cargado no se filtra nada. */
    // «mensual desde»: fue jornalero hasta esa fecha, así que sigue en la vista y recalcular() cuenta solo los meses anteriores
    const vista = () => {
      const c = est.calc; if (!c || !est.padron.size) return c;
      const ps = new Map([...c.personas].filter(([l]) => { const e = est.padron.get(l); if (e && e.tipo_pago === 'mensualizado' && !e.mensual_desde) return false; return est.filtro === 'todos' || (e && e.activo !== false); }));
      return Object.assign({}, c, { personas: ps });
    };
    const jornalizadoPadron = l => { const e = est.padron.get(l); return !!(e && e.tipo_pago === 'jornalizado'); };
    const nom = leg => est.nombres.get(leg) || '';
    function recalcular() {
      // quien pasó a mensualizado cuenta como jornalero solo hasta el mes anterior a «mensual desde»
      const corte = new Map(); est.padron.forEach((e, l) => { if (e.mensual_desde) corte.set(l, String(e.mensual_desde).slice(0, 10)); });
      // la base (lo importado en «Importar de Tango») manda en los meses que tiene; el Excel pone el resto
      const b = est.base || { movs: [], liq: [], mesesNov: new Set(), mesesLiq: new Set() };
      est.movsEf = A.combinarFuentes(est.movs, b.movs, b.mesesNov, m => m.fecha.slice(0, 7));
      est.liqEf = A.combinarFuentes(est.liqFilas, b.liq, b.mesesLiq, f => f.ym);
      const movs = corte.size ? est.movsEf.filter(m => !(corte.has(m.legajo) && m.fecha >= corte.get(m.legajo))) : est.movsEf;
      const liq = corte.size ? est.liqEf.filter(f => !(corte.has(f.legajo) && f.ym >= corte.get(f.legajo).slice(0, 7))) : est.liqEf;
      est.cfg.horasLegajo = {}; est.padron.forEach((e, l) => { if (Number(e.horas_dia) > 0) est.cfg.horasLegajo[l] = Number(e.horas_dia); });   // media jornada: sus días valen menos horas
      // operario = tuvo horas de jornal (HSTRA) o el padrón lo marca jornalizado (p. ej. quien estuvo todo el período con licencia y no tiene horas)
      est.calc = movs.length ? A.calcular(movs, est.cfg, { esOperario: (l, tuvo) => tuvo || jornalizadoPadron(l) }) : null;
      if (est.calc && liq.length) A.aplicarLiquidado(est.calc, liq, undefined, est.cat);
      if (est.calc && est.calc.meses.length) {
        const ms = est.calc.meses;
        if (!ms.includes(est.desde)) est.desde = ms.includes('2025-04') ? '2025-04' : ms[0];
        if (!ms.includes(est.hasta)) est.hasta = ms[ms.length - 1];
        if (est.hasta < est.desde) est.hasta = est.desde;
      }
    }

    /* ---------- controles ---------- */
    function controles() {
      const el = $('au-ctl');
      if (est.tab === 'glosario' || !est.calc) { el.innerHTML = ''; return; }
      const opts = v => est.calc.meses.map(m => '<option value="' + m + '"' + (m === v ? ' selected' : '') + '>' + MESES[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4) + '</option>').join('');
      const tieneLiq = est.calc.tieneLiq;
      const personas = est.tab === 'apertura' ? '<label>Persona <select id="au-per"><option value="">Todos los operarios</option>' + [...vista().personas.keys()].sort((a, b) => a - b).map(l => '<option value="' + l + '"' + (est.persona === l ? ' selected' : '') + '>' + l + ' · ' + esc(corto(nom(l)) || 'sin padrón') + '</option>').join('') + '</select></label>' : '';
      const filtroSel = est.padron.size ? '<label>Legajos <select id="au-fil"><option value="activos"' + (est.filtro === 'activos' ? ' selected' : '') + '>Solo activos</option><option value="todos"' + (est.filtro === 'todos' ? ' selected' : '') + '>Todos (incluye bajas)</option></select></label>' : '';
      el.innerHTML = filtroSel + '<label>Desde <select id="au-d">' + opts(est.desde) + '</select></label><label>Hasta <select id="au-h">' + opts(est.hasta) + '</select></label>' + personas
        + (est.tab === 'apertura' ? '' : '<label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="au-prog"' + (est.prog ? ' checked' : '') + '> Incluir vacaciones y descanso</label>'
          + '<label style="display:flex;align-items:center;gap:6px"' + (tieneLiq ? '' : ' title="Subí el resumen de conceptos liquidados para tener las horas de feriado"') + '><input type="checkbox" id="au-fer"' + (est.fer && tieneLiq ? ' checked' : '') + (tieneLiq ? '' : ' disabled') + '> Incluir feriados</label>'
          + '<label style="display:flex;align-items:center;gap:6px" title="Tildado: las horas de licencia ART cuentan como pagadas (arriba y abajo del %). Destildado: salen del %."><input type="checkbox" id="au-art"' + (est.art ? ' checked' : '') + '> Incluir licencia ART</label>'
          + '<label style="display:flex;align-items:center;gap:6px" title="Tildado: las horas injustificadas y las no pagadas (licencia sin goce, excedencia, suspensión) cuentan como ausencia, arriba y abajo del %: es el ausentismo total, con o sin costo. Destildado: solo el que se paga."><input type="checkbox" id="au-inj"' + (est.inj ? ' checked' : '') + '> Incluir injustificadas y no pagadas</label>');
      $('au-d').addEventListener('change', ev => { est.desde = ev.target.value; if (est.hasta < est.desde) est.hasta = est.desde; est.ficha = null; pintar(); });
      $('au-h').addEventListener('change', ev => { est.hasta = ev.target.value; if (est.hasta < est.desde) est.desde = est.hasta; est.ficha = null; pintar(); });
      if ($('au-fil')) $('au-fil').addEventListener('change', ev => { est.filtro = ev.target.value; est.persona = null; est.ficha = null; pintar(); });
      if ($('au-prog')) $('au-prog').addEventListener('change', ev => { est.prog = ev.target.checked; pintar(); });
      if ($('au-art')) $('au-art').addEventListener('change', ev => { est.art = ev.target.checked; pintar(); });
      if ($('au-inj')) $('au-inj').addEventListener('change', ev => { est.inj = ev.target.checked; pintar(); });
      if ($('au-fer')) $('au-fer').addEventListener('change', ev => { est.fer = ev.target.checked; pintar(); });
      if ($('au-per')) $('au-per').addEventListener('change', ev => { est.persona = ev.target.value ? Number(ev.target.value) : null; pintar(); });
    }
    const sem = pct => A.semaforo(pct, est.cfg, opt());
    const incluyeTxt = () => { const o = opt(); return o.prog || o.fer ? 'con ' + [o.prog ? 'vacaciones y descanso' : '', o.fer ? 'feriados' : ''].filter(Boolean).join(' y ') : 'sin vacaciones, descanso ni feriados'; };
    const umbralTxt = () => { const o = opt(), u = est.cfg.umbrales[o.prog || o.fer ? 'con' : 'sin']; return 'Verde hasta ' + u.verde + ' % · amarillo hasta ' + u.amarillo + ' % · rojo más (' + incluyeTxt() + '; se cambia en «Glosario y semáforo»)'; };
    const notaExcluidos = () => { const o = opt(), ex = [o.art ? '' : 'licencia ART', o.prog ? '' : 'vacaciones y descanso', o.fer ? '' : (est.calc && est.calc.tieneLiq ? 'feriados' : '')].filter(Boolean); return (ex.length ? '<br>* ' + ex.join(' y ') + ' se muestran pero no cuentan en el %.' : '') + (o.inj ? '<br>Cuentan también las injustificadas y las no pagadas (ausentismo total, con o sin costo).' : '<br>Las injustificadas y otras no pagadas no cuentan en el %: se muestran aparte (tildá «Incluir injustificadas y no pagadas» para el ausentismo total).'); };
    /* Lo pagado por horas trabajadas contra lo pagado por ausencias, cargas aparte. */
    const resumenCosto = k => {
      if (!k || !est.calc.tieneLiq) return '';
      if (!est.cat) return '<br><b>Costo de las horas trabajadas:</b> no disponible (no pude leer el catálogo de conceptos, ¿tenés permiso para verlo?).';
      if (!k.hay) return '<br><b>Costo de las horas trabajadas:</b> para verlo, subí de nuevo el «Resumen de conceptos liquidados» y tocá «Guardar lo cargado» (lo guardado hasta ahora solo trae los conceptos de ausencia).';
      const tot = k.trab + k.aus;
      return '<br><b>Costo de las horas trabajadas</b> (horas, extras, antigüedad, presentismo, compensatorios y demás haberes que no son ausencia): <b>' + pesos(k.trab) + '</b>. <b>Costo de las ausencias:</b> <b>' + pesos(k.aus) + '</b> = ' + pc(k.aus / k.trab * 100) + ' sobre lo pagado por horas trabajadas.'
        + '<br><b>TOTAL del mes</b> = haberes (trabajadas + ausencias) + cargas sociales + SAC + indemnizaciones + adelantos de sueldo (neto: adelanto menos su descuento, que se compensan en el tiempo) + lo que el catálogo no clasifica (vacaciones no gozadas, gratificaciones y conceptos nuevos). No incluye las retenciones al empleado. Es lo que se compara con lo gastado.'
        + '<br>Solo cuentan los operarios jornalizados que figuran en esta pantalla: si hay personas liquidadas fuera de ella (por ejemplo un legajo dado de baja del padrón), el total queda por debajo de la liquidación completa.';
    };
    const notaCosto = () => (est.calc && est.calc.tieneLiq ? '<br>Costo = lo liquidado en blanco (no incluye efectivo). Se liquidan 7 días por semana en vacaciones y licencias, por eso las horas liquidadas pueden ser más que las que cuentan para el %.'
      : '<br>Sin el resumen de conceptos liquidados no hay feriados ni costo.');

    /* ---------- columnas ---------- */
    const num = (k, titulo, min) => ({ k, titulo, tipo: 'n', cls: 'der', fijo: true, min: min || 46, texto: f => h1(f[k]), valor: f => f[k] });
    /* En pantallas anchas los títulos van completos y las columnas se reparten el ancho (hasta 1,9 veces); en tablet (≈ 820 px) quedan angostas y sin scroll. */
    const LARGO = { 'Hs\ntrab.': 'Horas\ntrabajadas', 'Lic.\nemp.': 'Licencias\nempresa', 'Lic.\nART': 'Licencia\nART', 'Aus.\ninj.': 'Ausencias\ninjust.', 'Feri-\nados': 'Feriados', '% aus.': '% de\nausentismo', '% per.': '% del\nperíodo', 'Sem.': 'Semáforo', 'Costo\n$ mil': 'Costo\n($ miles)', 'Ope-\nr.': 'Operarios', 'Lic.\nlarga': 'Licencia\nlarga', '% últ.\n3 m.': '% últimos\n3 meses' };
    const ancha = () => ($('au-cont').clientWidth || 0) >= 1250;
    const fit = cols => {
      if (!ancha()) return cols;
      const out = cols.map(c => { let t = c.titulo; if (LARGO[t]) t = LARGO[t]; else if (/^Vac\. y\ndesc\./.test(t)) t = t.replace('Vac. y\ndesc.', 'Vacaciones\ny descansos'); return Object.assign({}, c, { titulo: t }); });
      const suma = out.reduce((a, c) => a + (c.min || 0), 0), f = Math.max(1, Math.min(1.9, (($('au-cont').clientWidth || 0) - 30) / suma));
      return out.map(c => (c.titulo && c.min ? Object.assign({}, c, { min: Math.round(c.min * f) }) : c));
    };
    const tid = base => base + (ancha() ? '-ancha' : '-tablet');
    const colsHoras = () => [num('trab', 'Hs\ntrab.'), num('empresa', 'Lic.\nemp.'), num('art', 'Lic.\nART'), num('sinpago', 'Aus.\ninj.'), num('programada', 'Vac. y\ndesc.' + (est.prog ? '' : ' *')), num('feriado', 'Feri-\nados' + (opt().fer ? '' : ' *'))];
    /* Semáforo de una fila: quien tuvo licencia larga en el período va en gris (no es ausentismo gestionable: se mide aparte). largaDias solo existe en «Por persona». */
    const semF = (f, k) => (f.largaDias ? 'larga' : sem(f[k]));
    const colPct = (k, titulo, min) => ({ k, titulo, tipo: 'n', cls: 'der', fijo: true, min: min || 50, texto: f => pc(f[k]), valor: f => (f[k] == null ? -1 : f[k]),
      html: f => (f[k] == null ? '–' : '<span style="color:' + SEM[semF(f, k)][2] + ';font-weight:700">' + esc(pc(f[k])) + '</span>') });
    const colSem = k => ({ k: k + 'S', titulo: 'Sem.', cls: 'izq', fijo: true, min: 48, texto: f => SEM[semF(f, k)][0], html: f => pill(semF(f, k), true) });
    const colCosto = () => ({ k: 'imp', titulo: 'Costo\n$ mil', tipo: 'n', cls: 'der', fijo: true, min: 56, texto: f => (est.calc.tieneLiq ? miles(f.imp) : '–'), valor: f => f.imp });
    const sumas = rows => { const s = k => rows.reduce((a, f) => a + f[k], 0), t = s('trab'), a = s('aus'); return { t, a, pct: t + a > 0 ? a / (t + a) * 100 : null, s }; };
    const pieCosto = rows => (est.calc.tieneLiq ? miles(rows.reduce((a, f) => a + f.imp, 0)) : '–');

    function pintarMes() {
      const filas = A.porMes(vista(), est.desde, est.hasta, opt()); est.hoja = 'Por mes';
      est.cols = fit([{ k: 'ym', titulo: 'Mes', cls: 'izq', sticky: true, fijo: true, min: 74, texto: f => mmyy(f.ym) + (f.parcial ? ' (parc.)' : ''), valor: f => f.ym },
        { k: 'personas', titulo: 'Ope-\nr.', tipo: 'n', cls: 'der', fijo: true, min: 38, texto: f => String(f.personas), valor: f => f.personas },
        ...colsHoras(), colPct('pct', '% aus.', 56), colSem('pct'), colCosto()]);
      est.grid = Tabla.crear({ el: $('au-cont'), id: tid('ausentismo-mes-v3'), columnas: est.cols, esc, compacta: true,
        pie: rows => { const x = sumas(rows); return ['TOTAL · ' + rows.length, '', h1(x.s('trab')), h1(x.s('empresa')), h1(x.s('art')), h1(x.s('sinpago')), h1(x.s('programada')), h1(x.s('feriado')), pc(x.pct), '', pieCosto(rows)]; } });
      est.grid.render(filas);
      const x = sumas(filas), imp = filas.reduce((a, f) => a + f.imp, 0), art = filas.reduce((a, f) => a + f.impArt, 0);
      $('au-resumen').innerHTML = '<b>' + filas.length + '</b> mes(es) · ausentismo del período: <b style="color:' + SEM[sem(x.pct)][2] + '">' + pc(x.pct) + '</b> ' + pill(sem(x.pct)) + '<br>' + esc(umbralTxt())
        + (est.calc.tieneLiq ? '<br>Costo de las ausencias del período: <b>' + esc(pesos(imp)) + '</b>, de los cuales ' + esc(pesos(art)) + ' los reintegra la ART.' : '')
        + (est.calc.mesParcial && est.calc.mesParcial >= est.desde && est.calc.mesParcial <= est.hasta ? '<br>⚠ ' + mmyy(est.calc.mesParcial) + ' está incompleto en las novedades: llegan hasta el ' + dmy(est.calc.ultimaFecha) + '.' : '')
        + notaExcluidos() + notaCosto();
    }

    function pintarPersona() {
      const filas = A.porPersona(vista(), est.desde, est.hasta, opt()); est.hoja = 'Por persona';
      // el otro % (con o sin injustificadas y no pagadas), para verlos lado a lado en pantalla ancha
      const otro = new Map(A.porPersona(vista(), est.desde, est.hasta, Object.assign({}, opt(), { inj: !est.inj })).map(r => [r.legajo, r.pct]));
      filas.forEach(f => { f.pctOtro = otro.has(f.legajo) ? otro.get(f.legajo) : null; });
      const largas = A.licenciasLargas(est.movsEf || est.movs, est.cfg, est.desde, est.hasta); filas.forEach(f => { const l = largas.get(f.legajo); f.largaDias = l ? l.dias : 0; f.largaTxt = l ? l.motivo + ' del ' + dmy(l.desde) + ' al ' + dmy(l.hasta) + ' (' + l.dias + ' días corridos)' : ''; });
      est.cols = fit([{ k: 'acc', titulo: '', cls: 'izq', min: 34, fijo: true, texto: () => '', html: f => '<button type="button" class="btn-mini" data-fi="' + f.legajo + '" title="Ver la ficha de esta persona">▸</button>' },
        { k: 'persona', titulo: 'Leg. y persona', cls: 'izq', sticky: true, fijo: true, min: 86, texto: f => f.legajo + ' ' + corto(nom(f.legajo)), html: f => '<span title="' + esc(nom(f.legajo)) + '"><b>' + f.legajo + '</b> ' + esc(corto(nom(f.legajo)) || '(sin padrón)') + '</span>' },
        ...colsHoras(), colPct('pct', '% per.', 50), colSem('pct'),
        { k: 'largaDias', titulo: 'Lic.\nlarga', tipo: 'n', cls: 'der', fijo: true, min: 46, texto: f => (f.largaDias ? f.largaDias + ' d' : ''), valor: f => f.largaDias, html: f => (f.largaDias ? '<span title="' + esc(f.largaTxt) + '" style="background:#fde8d0;color:#8a4a00;padding:1px 5px;border-radius:4px;font-weight:600">' + f.largaDias + ' d</span>' : '') },
        ...(ancha() ? [{ k: 'pctOtro', titulo: est.inj ? '% solo\npagado' : '% total\n(c/ inj.)', tipo: 'n', cls: 'der', fijo: true, min: 56, texto: f => pc(f.pctOtro), valor: f => (f.pctOtro == null ? -1 : f.pctOtro) }] : []),
        ...(ancha() ? [colPct('pct3', '% últ.\n3 m.', 50)] : []), colCosto()]);   // en tablet no entra: «% últimos 3 meses» solo en pantalla ancha
      est.grid = Tabla.crear({ el: $('au-cont'), id: tid('ausentismo-persona-v4'), columnas: est.cols, esc, compacta: true,
        pie: rows => { const x = sumas(rows); return ['', 'TOTAL · ' + rows.length, h1(x.s('trab')), h1(x.s('empresa')), h1(x.s('art')), h1(x.s('sinpago')), h1(x.s('programada')), h1(x.s('feriado')), pc(x.pct), '', '', ...(ancha() ? ['', ''] : []), pieCosto(rows)]; } });
      est.grid.render(filas);
      const cnt = { verde: 0, amarillo: 0, rojo: 0, sin: 0, larga: 0 }; filas.forEach(f => { cnt[semF(f, 'pct')]++; });
      $('au-resumen').innerHTML = '<b>' + filas.length + '</b> operarios · verde: ' + cnt.verde + ' · amarillo: ' + cnt.amarillo + ' · rojo: ' + cnt.rojo + (cnt.larga ? ' · gris (licencia larga): ' + cnt.larga : '') + '<br>' + esc(umbralTxt())
        + '<br>«Lic. larga» marca a quien tuvo ' + est.cfg.licLargaDias + ' días corridos o más seguidos de enfermedad, ART o maternidad en el período (el cursor muestra las fechas); esas horas igual cuentan en el %, pero la persona va en <b>gris</b> y no suma en verde, amarillo ni rojo (la licencia larga no es un ausentismo que se gestione como las faltas sueltas).<br>El % de cada persona es de todo el período elegido; «% últ. 3 meses» (solo en pantalla ancha) mira solo los últimos 3 meses del período. Un mes suelto de una persona es muy variable (un solo día ya pesa varios puntos).' + notaExcluidos() + notaCosto();
    }

    function pintarApertura() {
      const filas = A.apertura(vista(), est.desde, est.hasta, est.persona, opt()); est.hoja = 'Apertura';
      const hayK = !!(filas.costos && filas.costos.hay), conLiq = est.calc.tieneLiq, num2 = (k, t, min, f) => ({ k, titulo: t, tipo: 'n', cls: 'der', fijo: true, min, texto: f, valor: r => (r[k] == null ? -1 : r[k]) });
      est.cols = fit([{ k: 'etiqueta', titulo: 'Motivo', cls: 'izq', sticky: true, fijo: true, min: 190, texto: f => (f.nivel ? '   ↳ ' : '') + f.etiqueta, html: f => (f.nivel ? '<span style="color:var(--muted)">&nbsp;&nbsp;↳ ' + esc(f.etiqueta) + '</span>' : '<b>' + esc(f.etiqueta) + '</b>'), valor: f => f.clave },
        num2('hs', 'Horas', 56, f => h1(f.hs)), num2('pct', '% de las\nhs teóricas', 70, f => pc(f.pct)), num2('hsLiq', 'Hs\nliquidadas', 64, f => (conLiq && (f.rubro !== 'trab' || f.imp > 0) ? h1(f.hsLiq) : '–')),
        num2('imp', 'Costo ($)', 92, f => (conLiq && (f.rubro !== 'trab' || f.imp > 0) ? pesos(f.imp) : '–')), num2('pctImp', '% del\ncosto', 56, f => (conLiq && f.pctImp != null ? pc(f.pctImp) : '–')),
        ...(hayK ? [num2('pctTrab', '% s/ lo\ntrabajado', 70, f => (f.pctTrab != null ? pc(f.pctTrab) : '–'))] : []),
        { k: 'cuenta', titulo: 'En el\n%', cls: 'izq', fijo: true, min: 44, texto: f => (f.rubro === 'trab' ? '' : f.cuenta ? 'Sí' : 'No') }]);
      est.grid = Tabla.crear({ el: $('au-cont'), id: tid('ausentismo-apertura-v3'), columnas: est.cols, esc, compacta: true,
        pie: rows => {
          const r = rows.filter(f => f.nivel === 0 && f.rubro !== 'trab'), t = rows.find(f => f.rubro === 'trab'), sm = k => r.reduce((a, f) => a + (f[k] || 0), 0);
          const aus = ['TOTAL ausencias', h1(sm('hs')), pc(sm('pct')), conLiq ? h1(sm('hsLiq')) : '–', conLiq ? pesos(sm('imp')) : '–', hayK ? pc(sm('pctImp')) : '', ...(hayK ? [pc(sm('pctTrab'))] : []), ''];
          if (!hayK || !t) return aus;
          const K = filas.costos, tot = t.imp + sm('imp'), mes = tot + K.cargas + K.sac + K.indem + K.adel + K.sin;   // haberes de lo filtrado; lo demás es de todo el período (no se abre por motivo)
          const fila = (et, imp) => [et, '', '', '', pesos(imp), '', '', ''];
          return [aus, ['TOTAL haberes (nómina)', h1(t.hs + sm('hs')), '100,0 %', h1(t.hsLiq + sm('hsLiq')), pesos(tot), '100,0 %', '', ''],
            fila('Cargas sociales', K.cargas), fila('SAC', K.sac), fila('Indemnizaciones', K.indem), ...(K.adel ? [fila('Adelantos de sueldo (neto)', K.adel)] : []), ...(K.sin ? [fila('Otros sin tratamiento', K.sin)] : []), fila('TOTAL del mes', mes)];
        } });
      est.grid.render(filas);
      const quien = est.persona == null ? 'todos los operarios' : (nom(est.persona) || 'legajo ' + est.persona);
      $('au-resumen').innerHTML = 'Apertura de las <b>horas teóricas</b> (trabajadas + todo lo no trabajado) de <b>' + esc(quien) + '</b>, ' + mmyy(est.desde) + ' a ' + mmyy(est.hasta) + '. Los % suman 100 con las horas trabajadas y no dependen de los tildes; «En el %» dice si ese motivo entra hoy en el semáforo.'
        + '<br><b>Horas</b> = las que cuentan (vacaciones y licencias en días: solo lunes a viernes; feriados: las liquidadas). <b>Hs liquidadas</b> = lo que pagó la liquidación (vacaciones y licencias se pagan los 7 días de la semana).'
        + '<br>Las diferencias entre «Horas» y «Hs liquidadas» de una licencia (por ejemplo fallecimiento) suelen venir de cómo se cargó la novedad: conviene revisarlas.' + notaCosto() + resumenCosto(filas.costos);
    }

    function pintarFicha() {
      const el = $('au-ficha'); el.innerHTML = '';
      if (est.tab !== 'persona' || est.ficha == null || !est.calc) return;
      const leg = est.ficha, meses = A.mesesDe(est.calc, leg, est.desde, est.hasta, opt()), det = A.detalle(est.movsEf || est.movs, leg, est.cfg, est.desde, est.hasta), tot = A.totales(est.calc, est.calc.personas.get(leg) || { meses: {} }, est.desde, est.hasta, opt());
      el.innerHTML = '<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>' + esc(nom(leg) || 'Legajo ' + leg) + ' · legajo ' + leg + '</h3><span style="margin-left:auto;display:flex;gap:8px"><button type="button" class="btn sec" id="au-fap">Ver apertura y costo</button><button type="button" class="btn sec" id="au-fcerrar">Cerrar</button></span></div><div class="card-b">'
        + '<p class="nota" style="margin:0 0 8px">Período ' + mmyy(est.desde) + ' a ' + mmyy(est.hasta) + ': <b style="color:' + SEM[sem(tot.pct)][2] + '">' + pc(tot.pct) + '</b> ' + pill(sem(tot.pct)) + ' · ' + h1(tot.aus) + ' hs de ausencia sobre ' + h1(tot.trab) + ' hs trabajadas'
        + (est.calc.tieneLiq ? ' · costo ' + esc(pesos(tot.imp)) : '') + '.</p>'
        + '<div id="au-f-meses"></div><p class="nota" style="margin:10px 0 4px"><b>Novedades de ausencia del período</b> (las horas ya están convertidas: los días se pasan a lunes-viernes × ' + est.cfg.horasDia + ' hs; los feriados vienen de lo liquidado y no figuran acá)</p><div id="au-f-det"></div></div></div>';
      const num2 = (k, t) => ({ k, titulo: t, tipo: 'n', cls: 'der', fijo: true, min: 46, texto: f => h1(f[k]), valor: f => f[k] });
      const cm = [{ k: 'ym', titulo: 'Mes', cls: 'izq', fijo: true, min: 98, texto: f => mmyy(f.ym) + (f.ym === est.calc.mesParcial ? ' (parc.)' : ''), valor: f => f.ym }, num2('trab', 'Hs\ntrab.'), num2('empresa', 'Lic.\nemp.'), num2('art', 'Lic.\nART'), num2('sinpago', 'Aus.\ninj.'), num2('programada', 'Vac. y\ndesc.'), num2('feriado', 'Feri-\nados'),
        colPct('pct', '% aus.', 56), colSem('pct'), colCosto()];
      Tabla.crear({ el: $('au-f-meses'), id: 'ausentismo-ficha-meses-v2', columnas: cm, esc, compacta: true }).render(meses);
      const cd = [{ k: 'fecha', titulo: 'Fecha', cls: 'izq', fijo: true, min: 80, texto: f => dmy(f.fecha), valor: f => f.fecha },
        { k: 'codigo', titulo: 'Novedad', cls: 'izq', fijo: true, min: 84, texto: f => f.codigo, html: f => '<span title="' + esc((A.CATALOGO[f.codigo] || [''])[0]) + '">' + esc(f.codigo) + '</span>' },
        { k: 'rubro', titulo: 'Motivo', cls: 'izq', fijo: true, min: 120, texto: f => A.RUBROS[f.rubro] },
        { k: 'cantidad', titulo: 'Cantidad\ncargada', tipo: 'n', cls: 'der', fijo: true, min: 64, texto: f => h1(f.cantidad) + (f.unidad === 'HS' ? ' hs' : f.unidad === 'DIAS_CORRIDOS' ? ' d corr.' : ' d háb.'), valor: f => f.cantidad },
        { k: 'horas', titulo: 'Horas que\ncuentan', tipo: 'n', cls: 'der', fijo: true, min: 64, texto: f => h1(f.horas), valor: f => f.horas }];
      Tabla.crear({ el: $('au-f-det'), id: 'ausentismo-ficha-det-v2', columnas: cd, esc, compacta: true, pie: rows => ['TOTAL · ' + rows.length, '', '', '', h1(rows.reduce((a, f) => a + f.horas, 0))] }).render(det);
      $('au-fcerrar').addEventListener('click', () => { est.ficha = null; pintarFicha(); });
      $('au-fap').addEventListener('click', () => { est.persona = leg; est.tab = 'apertura'; est.ficha = null; pintar(); });
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    /* ---------- glosario y semáforo (parámetros editables) ---------- */
    function pintarGlosario() {
      est.grid = null; est.cols = null; $('au-ficha').innerHTML = '';
      const c = est.cfg, filas = {}; Object.keys(c.novedades).forEach(k => { filas[k] = c.novedades[k]; });
      const extra = est.calc ? Object.keys(est.calc.sinClasificar) : []; extra.forEach(k => { if (!filas[k]) filas[k] = { rubro: 'no', grupo: 'no', unidad: 'HS' }; });
      const orden = [...A.ORDEN_RUBROS, 'no'], cods = Object.keys(filas).sort((a, b) => orden.indexOf(filas[a].rubro) - orden.indexOf(filas[b].rubro) || a.localeCompare(b));
      const dis = puedeEditar ? '' : ' disabled';
      const sel = (cls, opciones, v, cod) => '<select class="' + cls + '" data-c="' + esc(cod) + '"' + dis + '>' + Object.keys(opciones).map(k => '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + esc(opciones[k]) + '</option>').join('') + '</select>';
      const ent = (id, v, w) => '<input type="text" id="' + id + '" inputmode="decimal" value="' + esc(String(v).replace('.', ',')) + '" style="width:' + (w || 56) + 'px"' + dis + '>';
      const opsCod = (v, cod) => '<select class="au-cn" data-n="' + esc(cod) + '"' + dis + '><option value="">(ninguna: no es ausencia)</option>' + Object.keys(c.novedades).filter(k => k !== A.COD_TRAB).sort().map(k => '<option value="' + esc(k) + '"' + (k === v ? ' selected' : '') + '>' + esc(k + ' · ' + ((A.CATALOGO[k] || [k])[0])) + '</option>').join('') + '</select>';
      const conc = Object.keys(c.conceptos).sort((a, b) => Number(a) - Number(b));
      $('au-resumen').innerHTML = est.notaCfg ? '⚠ ' + esc(est.notaCfg) : '';
      $('au-cont').innerHTML = '<div class="card" style="max-width:none"><div class="card-h"><h3>Semáforo y parámetros</h3></div><div class="card-b">'
        + '<div class="barra"><label>Horas por día (para pasar días a horas)' + ent('au-hd', c.horasDia) + '</label><label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="au-pd"' + (c.incluirProgramadas ? ' checked' : '') + dis + '> Incluir vacaciones y descanso por defecto</label>'
        + '<label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="au-pf"' + (c.incluirFeriados ? ' checked' : '') + dis + '> Incluir feriados por defecto</label>'
        + '<label>Licencia larga desde (días corridos)' + ent('au-ll', c.licLargaDias, 44) + '</label><label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="au-pa"' + (c.incluirArt ? ' checked' : '') + dis + '> Incluir licencia ART por defecto</label><label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="au-pi"' + (c.incluirInjustificadas ? ' checked' : '') + dis + '> Incluir injustificadas y no pagadas por defecto</label></div>'
        + '<p class="nota" style="margin:10px 0 4px"><b>Umbrales del semáforo</b> (en % de ausentismo): <b>verde</b> si el % es menor o igual al primer valor, <b>amarillo</b> si es menor o igual al segundo, <b>rojo</b> si es mayor.</p>'
        + '<div class="barra"><span>Sin vacaciones, descanso ni feriados: verde hasta ' + ent('au-us-v', c.umbrales.sin.verde, 44) + ' % · amarillo hasta ' + ent('au-us-a', c.umbrales.sin.amarillo, 44) + ' %</span>'
        + '<span>Si se incluye alguno de ellos: verde hasta ' + ent('au-uc-v', c.umbrales.con.verde, 44) + ' % · amarillo hasta ' + ent('au-uc-a', c.umbrales.con.amarillo, 44) + ' %</span></div>'
        + '<p class="nota" style="margin:6px 0 10px">Valores sugeridos de partida: salen de tu historial de operarios (abr-2025 a oct-2026) y del corte que se ve en Tango (cerca del 10 % pasa a rojo). No son un estándar externo: cambialos cuando lo decidas.</p>'
        + '<p class="nota" style="margin:0 0 4px"><b>Glosario de novedades</b>: el <b>motivo</b> (rubro) de cada una y en qué unidad viene. Del motivo sale cómo cuenta: vacaciones y descanso, feriados, ART, no pagadas, o pagadas por la empresa. ⚠ = clasificación que puse yo por suposición, revisar.</p>'
        + '<div class="tblwrap"><table class="tbl fija" style="width:auto"><thead><tr><th class="izq">Código</th><th class="izq">Descripción</th><th class="izq">Unidad</th><th class="izq">Motivo</th></tr></thead><tbody>'
        + cods.map(k => '<tr><td class="izq"><b>' + esc(k) + '</b></td><td class="izq">' + esc((A.CATALOGO[k] || ['(no está en el catálogo)'])[0]) + ((A.CATALOGO[k] || [])[3] ? ' <span title="Clasificación por suposición: revisar con RRHH">⚠</span>' : '') + '</td>'
          + '<td class="izq">' + sel('au-un', A.UNIDADES, filas[k].unidad, k) + '</td><td class="izq">' + sel('au-ru', A.RUBROS, filas[k].rubro, k) + '</td></tr>').join('') + '</tbody></table></div>'
        + (extra.length ? '<p class="nota" style="margin:6px 0 0">Aparecen como «No es ausencia» las novedades del archivo que no estaban en el glosario: ' + esc(extra.join(', ')) + '.</p>' : '')
        + '<p class="nota" style="margin:14px 0 4px"><b>Conceptos de la liquidación</b>: a qué novedad equivale cada concepto del «Resumen de conceptos liquidados» (de ahí salen las horas de feriado y el costo). Los demás conceptos (sueldo, extras, descanso de almuerzo, retenciones…) no se tocan.</p>'
        + '<div class="tblwrap"><table class="tbl fija" style="width:auto"><thead><tr><th class="izq">Nº</th><th class="izq">Concepto (Delta)</th><th class="izq">Equivale a la novedad</th></tr></thead><tbody>'
        + conc.map(n => '<tr><td class="izq"><b>' + esc(n) + '</b></td><td class="izq">' + esc((A.CONCEPTOS[n] || ['(agregado por vos)'])[0]) + '</td><td class="izq">' + opsCod(c.conceptos[n], n) + '</td></tr>').join('') + '</tbody></table></div>'
        + (puedeEditar ? '<div class="barra" style="margin-top:6px"><label>Agregar concepto Nº<input type="text" id="au-cn-n" inputmode="numeric" style="width:70px"></label><label>Equivale a<span id="au-cn-s">' + opsCod('', '__nuevo') + '</span></label><button type="button" class="btn sec" id="au-cn-add">Agregar</button></div>' : '')
        + '<div class="barra" style="margin-top:10px">' + (puedeEditar ? '<button type="button" class="btn" id="au-guardar">Guardar parámetros</button> ' : '') + '<button type="button" class="btn sec" id="au-sug">Volver a los valores sugeridos</button></div>'
        + '<p class="nota" style="margin:10px 0 0"><b>Cómo se calcula.</b> % = horas pagadas que no se trabajaron ÷ horas pagadas, donde horas pagadas = trabajadas (novedad HSTRA; las extras no entran) + lo pagado sin trabajar que esté tildado. Cada tilde (vacaciones y descanso, feriados, licencia ART, injustificadas y no pagadas) suma o resta esas horas arriba y abajo del %. '
        + '<b>Pagada por la empresa</b>: enfermedad, justificadas y licencias varias. <b>Licencia ART</b>: se paga en el recibo y después la ART la reintegra o no (a confirmar con RRHH): por eso tiene su tilde. <b>No pagada</b> (injustificadas, licencia sin goce, excedencia): no son horas pagadas: quedan fuera del % salvo que tildes «Incluir injustificadas y no pagadas» (ausentismo total, con o sin costo). '
        + '<b>Vacaciones y descanso</b> y <b>feriados</b>: días que se pagan sin trabajar; se pueden incluir o no en el %. Las horas de feriado salen solo de lo liquidado. <b>No es ausencia</b>: horas extra, adelantos y demás. '
        + 'Las novedades en horas cuentan en el mes de su fecha; las que vienen en días se reparten desde la fecha (solo lunes a viernes). Los feriados dentro de una licencia no se descuentan. El descanso de almuerzo (conceptos 1100 y 1102) no es una ausencia.</p>'
        + '<p class="nota" style="margin:10px 0 0"><b>Criterio del semáforo.</b> Los cortes son una <b>meta</b> definida por RRHH y administración (diciembre 2026), no un estándar externo ni un percentil de los datos: con vacaciones, descanso y feriados contados, verde hasta 18 % y amarillo hasta 24 %; sin ellos, verde hasta 6 % y amarillo hasta 10 %. '
        + 'Cada juego de cortes solo vale para la definición con la que se calculó el %: al cambiar los tildes cambia la vara. Las personas con licencia larga (' + c.licLargaDias + ' días corridos seguidos o más de enfermedad, ART o maternidad) van en gris y no se pintan: se miden aparte. '
        + 'Con el tilde de injustificadas y no pagadas se usan los mismos cortes; a revisar con unos meses de datos. Las metas se revisan una vez por trimestre.</p>'
        + (puedeEditar ? '' : '<p class="nota" style="margin:6px 0 0">Para cambiar los parámetros hace falta permiso de <b>Editar</b> en «Liquidación».</p>') + '</div></div>';
      const leerForm = () => {
        const n = id => Number(String($(id).value).replace(',', '.')), o = { horasDia: n('au-hd'), incluirProgramadas: $('au-pd').checked, incluirFeriados: $('au-pf').checked, incluirArt: $('au-pa').checked, incluirInjustificadas: $('au-pi').checked, licLargaDias: n('au-ll'),
          umbrales: { sin: { verde: n('au-us-v'), amarillo: n('au-us-a') }, con: { verde: n('au-uc-v'), amarillo: n('au-uc-a') } }, novedades: {}, conceptos: {} };
        const malo = !(o.licLargaDias >= 1 && o.licLargaDias <= 366) || [o.horasDia, o.umbrales.sin.verde, o.umbrales.sin.amarillo, o.umbrales.con.verde, o.umbrales.con.amarillo].some(v => !Number.isFinite(v) || v < 0) || !(o.horasDia > 0 && o.horasDia <= 24);
        document.querySelectorAll('.au-ru').forEach(s => { o.novedades[s.dataset.c] = { rubro: s.value, unidad: [...document.querySelectorAll('.au-un')].find(u => u.dataset.c === s.dataset.c).value }; });
        document.querySelectorAll('.au-cn').forEach(s => { if (s.dataset.n !== '__nuevo') o.conceptos[s.dataset.n] = s.value; });
        return { o, malo };
      };
      const g = $('au-guardar');
      if (g) g.addEventListener('click', async () => {
        const { o, malo } = leerForm(); if (malo) { msg('Revisá los números: horas por día entre 0 y 24 y porcentajes positivos.', 'mal'); return; }
        msg('Guardando…');
        const { error } = await sb.from('rrhh_ausentismo_param').upsert({ clave: 'config', valor: o, actualizado_por: est.uid, actualizado_en: new Date().toISOString() }, { onConflict: 'clave' });
        if (error) { msg('No se pudo guardar: ' + error.message + ' (¿se corrió sql/rrhh_41_ausentismo_param.sql y tenés permiso de Editar en Liquidación?)', 'mal'); return; }
        est.cfg = A.normalizar(o); est.guardada = true; est.notaCfg = ''; est.prog = est.cfg.incluirProgramadas; est.fer = est.cfg.incluirFeriados; est.art = est.cfg.incluirArt; est.inj = est.cfg.incluirInjustificadas; recalcular(); pintar(); msg('Parámetros guardados.', 'ok');
      });
      const add = $('au-cn-add');
      if (add) add.addEventListener('click', () => {
        const nro = $('au-cn-n').value.trim(), cod = document.querySelector('#au-cn-s select').value;
        if (!/^\d{1,6}$/.test(nro)) { msg('El número de concepto tiene que ser un número (hasta 6 cifras).', 'mal'); return; }
        const { o } = leerForm(); o.conceptos[String(Number(nro))] = cod; est.cfg = A.normalizar(o); est.notaCfg = 'Concepto agregado en pantalla: no se guarda hasta que aprietes «Guardar parámetros».'; pintarGlosario();
      });
      $('au-sug').addEventListener('click', () => { est.cfg = A.porDefecto(); est.notaCfg = 'Valores sugeridos cargados en pantalla: no se guardan hasta que aprietes «Guardar parámetros».'; pintarGlosario(); });
    }

    function barraGuardar() {
      const falta = [est.pendNov ? 'las novedades' : '', est.pendLiq ? 'los conceptos liquidados' : ''].filter(Boolean);
      $('au-gbar').style.display = falta.length && puedeEditar && sb ? '' : 'none';
      $('au-gtxt').textContent = falta.length ? 'Sin guardar: ' + falta.join(' y ') + '. Reemplaza lo guardado antes.' : '';
    }
    function pintar() {
      barraGuardar(); pintarFuente();
      document.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('sec', b.dataset.t !== est.tab));
      controles();
      if (est.tab === 'glosario') { pintarGlosario(); return; }
      $('au-ficha').innerHTML = '';
      if (!est.calc || !est.calc.meses.length) { est.grid = null; est.cols = null; $('au-resumen').textContent = ''; $('au-cont').innerHTML = '<div class="empty">Todavía no hay novedades: importalas en «Importar de Tango» o subí el Excel «Novedades registradas» de Delta.</div>'; return; }
      if (est.tab === 'mes') pintarMes(); else if (est.tab === 'apertura') pintarApertura(); else { pintarPersona(); pintarFicha(); }
    }

    const hojaDe = (wb, re) => wb.SheetNames.find(s => re.test(s)) || wb.SheetNames.find(s => !/ayuda|_metadata|^[A-Z_]+$/.test(s));
    $('au-file').addEventListener('change', async ev => {
      const f = ev.target.files[0]; if (!f) return;
      const f0 = ev.target; setTimeout(() => { try { f0.value = ''; } catch (e) { /* algunos navegadores no dejan limpiar */ } }, 0);   // así se puede volver a elegir el mismo archivo
      msg('Leyendo…');
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true }), hoja = hojaDe(wb, /^novedades registradas/i);
        const r = A.leer(XLSX.utils.sheet_to_json(wb.Sheets[hoja], { defval: null, raw: true }));
        if (!r.movs.some(m => m.codigo === A.COD_TRAB)) { msg('No encontré horas trabajadas (HSTRA) en la hoja «' + hoja + '». ¿Es el Excel de «Novedades registradas»?' + (r.errores.length ? ' ' + r.errores.slice(0, 3).join(' · ') : ''), 'mal'); return; }
        est.movs = r.movs; est.pendNov = true; est.ficha = null;
        if (est.base && r.movs.some(m => m.codigo === A.COD_TRAB && !est.base.ops.has(m.legajo))) await cargarBase();   // operarios nuevos: la liquidación de la base se había traído solo para los anteriores
        recalcular();
        const fs = r.movs.map(m => m.fecha).sort(), sc = Object.keys(est.calc.sinClasificar), pisados = est.base ? [...new Set(r.movs.map(m => m.fecha.slice(0, 7)))].filter(m => est.base.mesesNov.has(m)).sort() : [];
        msg(r.movs.length + ' novedades (de ' + dmy(fs[0]) + ' a ' + dmy(fs[fs.length - 1]) + ') · ' + est.calc.personas.size + ' operarios jornalizados.' + (est.liqFilas.length ? ' Liquidado ya cargado: ' + est.calc.usadasLiq + ' renglones usados.' : '') + (pisados.length ? ' ℹ Ya están en la base y mandan sobre este Excel: ' + pisados.map(mmyy).join(', ') + '.' : '') + (sc.length ? ' ⚠ Novedades que no están en el glosario (no cuentan): ' + sc.join(', ') + '.' : '')
          + (r.errores.length ? ' ⚠ ' + r.errores.length + ' con error y no contadas: ' + r.errores.slice(0, 3).join(' · ') + (r.errores.length > 3 ? '…' : '') : ''), sc.length || r.errores.length ? 'av' : 'ok');   // el aviso «ya están en la base» es informativo
        pintar();
      } catch (e) { msg('No se pudo leer el archivo: ' + (e.message || e), 'mal'); }
    });
    $('au-file2').addEventListener('change', async ev => {
      const f = ev.target.files[0]; if (!f) return;
      const f0 = ev.target; setTimeout(() => { try { f0.value = ''; } catch (e) { /* algunos navegadores no dejan limpiar */ } }, 0);   // así se puede volver a elegir el mismo archivo
      if (!(est.movsEf || est.movs).length) { msg('Primero hacen falta las novedades (importadas en «Importar de Tango» o el Excel «Novedades registradas»): definen quiénes son los operarios.', 'av'); return; }
      msg('Leyendo el resumen de liquidados…');
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true }), hoja = hojaDe(wb, /resumen.*conceptos|conceptos.*liquidados/i);
        const r = A.leerLiquidado(XLSX.utils.sheet_to_json(wb.Sheets[hoja], { defval: null, raw: true }));
        if (!r.filas.length) { msg('No encontré liquidaciones de quincena en la hoja «' + hoja + '». ¿Es el «Resumen de conceptos liquidados»?' + (r.errores.length ? ' ' + r.errores.slice(0, 3).join(' · ') : ''), 'mal'); return; }
        est.liqFilas = r.filas; est.pendLiq = true; recalcular();
        const ms = est.calc.mesesLiq;
        msg('Liquidado: ' + est.calc.usadasLiq + ' renglones de ausencias y feriados de los operarios (liquidaciones de ' + mmyy(ms[0]) + ' a ' + mmyy(ms[ms.length - 1]) + '). Es la liquidación en blanco: el costo no incluye efectivo.' + (r.errores.length ? ' ⚠ ' + r.errores.length + ' renglones con error y no contados.' : ''), r.errores.length ? 'av' : 'ok');
        pintar();
      } catch (e) { msg('No se pudo leer el archivo: ' + (e.message || e), 'mal'); }
    });
    $main.addEventListener('click', ev => {
      const t = ev.target.closest('[data-t]'); if (t) { est.tab = t.dataset.t; est.ficha = null; pintar(); return; }
      const fi = ev.target.closest('[data-fi]'); if (fi) { est.ficha = Number(fi.dataset.fi); pintarFicha(); }
    });
    $('au-xlsx').addEventListener('click', () => {
      if (!est.grid || !est.cols) { msg('Exportá desde «Resumen por mes», «Por persona» o «Apertura y costo».', 'av'); return; }
      const L = Tabla._logica, cols = est.cols.filter(c => c.titulo);
      const aoa = [cols.map(c => L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => cols.map(c => (c.tipo === 'n' && c.k !== 'legajo' ? (c.k.startsWith('pct') ? (f[c.k] == null ? '' : Math.round(f[c.k] * 10) / 10) : f[c.k]) : L.textoDe(c, f)))));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), est.hoja); XLSX.writeFile(wb, 'ausentismo_' + (est.tab === 'mes' ? 'por_mes' : est.tab === 'apertura' ? 'apertura' : 'por_persona') + '.xlsx');
    });
    const uuid = () => ((self.crypto && self.crypto.randomUUID) ? self.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const n = Math.random() * 16 | 0; return (c === 'x' ? n : (n & 3 | 8)).toString(16); }));
    /* Lo guardado vive en pocas filas («bloques» de hasta 2000 renglones, sql/rrhh_44): se leen de una vez. Si por una carga a medias hubiera dos lotes del mismo tipo, se usa el más nuevo. */
    async function leerBloques() {
      const q = await sb.from('rrhh_aus_datos').select('tipo,lote,cargado_en,datos').order('id', { ascending: true });
      if (q.error) throw new Error('rrhh_aus_datos: ' + q.error.message);
      const res = { nov: { filas: [], en: null }, liq: { filas: [], en: null } };
      for (const t of ['nov', 'liq']) {
        const bl = (q.data || []).filter(b => b.tipo === t); if (!bl.length) continue;
        const ult = bl.reduce((a, b) => (String(b.cargado_en) > String(a.cargado_en) ? b : a)).lote;
        for (const b of bl) if (b.lote === ult) res[t].filas.push(...(Array.isArray(b.datos) ? b.datos : []));
        res[t].en = bl.filter(b => b.lote === ult).map(b => b.cargado_en).sort().pop();
      }
      return res;
    }
    /* Lo importado en «Importar de Tango» (empresa 4H): novedades y liquidado de los meses que tienen lote. Manda sobre el Excel en esos meses. */
    async function traerPaginas(tabla, cols, filtrar) {
      const out = [];
      for (let desde = 0; ; desde += 1000) {
        const { data, error } = await filtrar(sb.from(tabla).select(cols)).order('id').range(desde, desde + 999);
        if (error) throw new Error(tabla + ': ' + error.message);
        out.push(...(data || [])); if (!data || data.length < 1000) break;
      }
      return out;
    }
    async function cargarBase() {
      est.base = null; est.errorBase = '';
      if (!sb) return;
      try {
        const l = await sb.from('rrhh_lotes').select('periodo,tipo').eq('empresa', '4H').limit(1000);
        if (l.error) throw new Error(l.error.message);
        const mesesNov = new Set((l.data || []).filter(x => x.tipo === 'novedades').map(x => x.periodo)), mesesLiq = new Set((l.data || []).filter(x => (x.tipo === 'liquidacion' || x.tipo === 'resumen')).map(x => x.periodo));
        const movs = mesesNov.size ? A.novedadesDeBase(await traerPaginas('rrhh_novedades', 'fecha,legajo,cod_novedad,cantidad', q => q.eq('empresa', '4H').in('periodo', [...mesesNov])), mesesNov) : [];
        // operarios: con horas de jornal (en la base o en el Excel) o jornalizados en el padrón; solo de ellos se trae el liquidado (el resto no se usa)
        const ops = new Set(movs.concat(est.movs).filter(m => m.codigo === A.COD_TRAB).map(m => m.legajo)); est.padron.forEach((e, lg) => { if (e.tipo_pago === 'jornalizado') ops.add(lg); });
        const liq = mesesLiq.size && ops.size ? A.liquidadoDeBase(await traerPaginas('rrhh_liquidacion_filas', 'legajo,periodo,tipo_liquidacion,nro_concepto,importe,cantidad', q => q.eq('empresa', '4H').in('periodo', [...mesesLiq]).in('legajo', [...ops]))) : [];
        est.base = { movs, liq, mesesNov, mesesLiq, ops };
      } catch (e) { est.errorBase = e.message || String(e); }
    }
    /* De dónde sale cada mes: una línea con los rangos por fuente. */
    function pintarFuente() {
      const el = $('au-fuente'); if (!el) return;
      if (est.errorBase) { el.textContent = 'No pude leer lo importado en «Importar de Tango» (' + est.errorBase + '): se usan solo los Excel.'; return; }
      const b = est.base; if (!b || (!b.mesesNov.size && !b.mesesLiq.size)) { el.textContent = ''; return; }
      const lab = ym => MESES[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4), fmt = r => (r[0] === r[1] ? lab(r[0]) : lab(r[0]) + ' a ' + lab(r[1]));
      const fuentes = (exMeses, baseMeses) => A.rangosDeMeses(exMeses.filter(m => !baseMeses.has(m))).map(r => [r, 'Excel']).concat(A.rangosDeMeses([...baseMeses]).map(r => [r, 'base'])).sort((x, y) => x[0][0].localeCompare(y[0][0])).map(x => fmt(x[0]) + ': ' + x[1]).join(' · ') || 'sin datos';
      el.textContent = 'De dónde sale cada mes. Novedades → ' + fuentes(est.movs.map(m => m.fecha.slice(0, 7)), b.mesesNov) + '. Liquidado → ' + fuentes(est.liqFilas.map(f => f.ym), b.mesesLiq) + '. («base» = lo importado en «Importar de Tango», empresa 4H; manda sobre el Excel.)';
    }
    async function cargarGuardados() {
      if (!sb || est.movs.length) return false;
      msg('Cargando los datos guardados…');
      try {
        const g = await leerBloques();
        if (!g.nov.filas.length) { if (est.base && est.base.movs.length) return false; msg('No hay novedades guardadas en la base. Subí el Excel y apretá «Guardar lo cargado».' + (puedeEditar ? '' : ' Para guardar hace falta permiso de Editar en Liquidación.'), 'av'); return false; }
        est.movs = g.nov.filas.map(x => ({ fecha: x[0], legajo: Number(x[1]), codigo: x[2], cantidad: Number(x[3]) }));
        est.liqFilas = g.liq.filas.map(x => ({ legajo: Number(x[0]), ym: x[1], concepto: Number(x[2]), cantidad: Number(x[3]), importe: Number(x[4]) }));
        est.pendNov = est.pendLiq = false; est.guardado = { nov: g.nov.en, liq: g.liq.en };
        recalcular();
        const fs = est.movs.map(m => m.fecha).sort();
        msg('Datos guardados: novedades cargadas el ' + dmy(String(g.nov.en).slice(0, 10)) + ' (' + est.movs.length + ' movimientos de ' + est.calc.personas.size + ' operarios, de ' + dmy(fs[0]) + ' a ' + dmy(fs[fs.length - 1]) + ')'
          + (g.liq.en ? '; liquidados cargados el ' + dmy(String(g.liq.en).slice(0, 10)) + ' (' + est.liqFilas.length + ' renglones)' : '; sin conceptos liquidados guardados (sin feriados ni costo)') + '. Para actualizar, subí el Excel nuevo y guardalo.', 'ok');
        return true;
      } catch (e) { msg('No pude leer lo guardado (' + (e.message || e) + '). ¿Se corrió sql/rrhh_44_ausentismo_bloques.sql? Podés subir los Excel igual, pero no se van a poder guardar.', 'av'); return false; }
    }
    async function guardarBloques(tipo, renglones) {
      const id = uuid();
      try {
        for (let i = 0; i < renglones.length; i += 2000) {
          const { error } = await sb.from('rrhh_aus_datos').insert({ lote: id, tipo, datos: renglones.slice(i, i + 2000) });
          if (error) throw new Error(error.message);
        }
        const d = await sb.from('rrhh_aus_datos').delete().eq('tipo', tipo).neq('lote', id);       // recién ahora se borra la carga anterior
        if (d.error) throw new Error('se guardó lo nuevo pero no se pudo borrar lo anterior: ' + d.error.message);
      } catch (e) { await sb.from('rrhh_aus_datos').delete().eq('tipo', tipo).eq('lote', id); throw e; }   // no deja una carga a medias
    }
    $('au-guardar-datos').addEventListener('click', async () => {
      if (!est.pendNov && !est.pendLiq) return;
      const b = $('au-guardar-datos'); b.disabled = true; msg('Guardando…');
      try {
        const ops = new Set(est.movs.filter(m => m.codigo === A.COD_TRAB).map(m => m.legajo)), partes = []; est.padron.forEach((e, l) => { if (e.tipo_pago === 'jornalizado') ops.add(l); });
        if (est.pendNov) {
          const filas = est.movs.filter(m => ops.has(m.legajo));
          await guardarBloques('nov', filas.map(m => [m.fecha, m.legajo, m.codigo, m.cantidad])); est.pendNov = false; partes.push(filas.length + ' novedades de ' + ops.size + ' operarios');
        }
        if (est.pendLiq) {
          const filas = est.liqFilas.filter(f => ops.has(f.legajo));   // todos los conceptos de los operarios: las ausencias y también haberes y cargas, para costear las horas trabajadas
          await guardarBloques('liq', filas.map(f => [f.legajo, f.ym, f.concepto, f.cantidad, f.importe])); est.pendLiq = false; partes.push(filas.length + ' renglones liquidados');
        }
        msg('Guardado: ' + partes.join(' y ') + '. La próxima vez que abras Ausentismo se cargan solos.', 'ok');
      } catch (e) { msg('No se pudo guardar: ' + (e.message || e) + ' (¿se corrió sql/rrhh_44_ausentismo_bloques.sql y tenés permiso de Editar en Liquidación?)', 'mal'); }
      finally { b.disabled = false; barraGuardar(); }
    });
    /* Catálogo de conceptos (rrhh_conceptos): dice cuáles son costo, cuáles contribuciones y cuáles no tienen tratamiento. Sin él no se costean las horas trabajadas. */
    async function cargarCatalogo() {
      try {
        const r = await sb.from('rrhh_conceptos').select('nro_concepto,empresa,descripcion,agrupador,trata,grupo_sistema,tipo_hora').limit(2000);
        if (r.error || !r.data) return;
        const cat = {}; r.data.filter(c => c.empresa !== '4H_OC' || !cat[String(c.nro_concepto)]).forEach(c => { cat[String(c.nro_concepto)] = { trata: c.trata, grupo: c.grupo_sistema, tipoHora: c.tipo_hora, desc: c.descripcion, agr: c.agrupador }; });
        est.cat = cat;
      } catch (e) { /* sin catálogo: no se costean las horas trabajadas */ }
    }
    Promise.all([cargarCfg(), cargarNombres(), cargarCatalogo()]).then(async () => {
      await cargarBase();
      const deBase = est.movs.length ? false : await cargarGuardados();
      if (!est.movs.length && est.base && est.base.movs.length) { recalcular(); msg('Datos de la base (importados en «Importar de Tango»): ' + est.base.movs.length + ' novedades' + (est.base.liq.length ? ' y ' + est.base.liq.length + ' renglones liquidados' : '') + '. El Excel sirve para el histórico que todavía no importaste.', 'ok'); }
      if (est.movs.length && !deBase) {
        recalcular();
        msg('Se conservan los archivos que ya cargaste en esta sesión (' + est.movs.length + ' novedades' + (est.liqFilas.length ? ' y el resumen de liquidados' : '') + '). ' + (est.pendNov || est.pendLiq ? ' Todavía hay datos sin guardar: si refrescás la página hay que volver a subirlos.' : ' Ya están guardados: si refrescás se cargan solos.'), 'ok');
      }
      pintar();
    });
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaAusentismo = api;
})(typeof self !== 'undefined' ? self : this);
