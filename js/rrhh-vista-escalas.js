/* ==========================================================================
   RRHH · pantalla «Escalas salariales»: la evolución mes a mes de cada categoría (operarios y administrativos), el IPC de Compras
   y la actualización con aprobación y cierre del mes. Se monta con RRHHVistaEscalas.montar({ sb, $main, esc, PERM, XLSX, Hist, Grilla, Tabla, titulo }).
   Necesita sql/rrhh_28_escalas_cierre.sql (sin eso se ve la grilla pero no se puede cerrar). Ver y editar: sección «costos».
   Cerrar un mes lo vuelve historia: la base no deja modificarlo. No se guardan proyecciones.
   ========================================================================== */
(function (root) {
  'use strict';
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const GRUPOS = { operario: 'Escala Operarios', administrativo: 'Escala Administrativos' };
  const fechaMes = p => '01/' + p.slice(5) + '/' + p.slice(0, 4);
  const nomMes = p => MESES[+p.slice(5) - 1] + ' ' + p.slice(2, 4);
  const fmt = (n, d) => n == null || !Number.isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const fpct = x => x == null ? '' : (x >= 0 ? '+' : '') + fmt(x * 100, 1) + ' %';
  const aNum = s => { const n = Number(String(s == null ? '' : s).trim().replace(/\./g, '').replace(',', '.')); return String(s).trim() === '' || !Number.isFinite(n) ? null : n; };
  async function traerTodo(sb, tabla, orden) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await orden.reduce((x, c) => x.order(c), sb.from(tabla).select('*')).range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Hist: H, Grilla: G, Tabla, titulo } = ctx;
    titulo('Escalas salariales', 'Evolución mes a mes por categoría, IPC de Compras y actualización con cierre mensual');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver las escalas hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('costos');
    const est = { grupo: 'operario', campo: 'valor_hora', meses: 4, desc: new Map(), escCat: [], adic: [], cierres: [], hayCierre: true, idx: new Map(), ipcOk: true, grid: null, cols: null, prop: null };
    const $ = id => document.getElementById(id);
    const attr = t => esc(t).replace(/"/g, '&quot;');
    $main.innerHTML = `
      <div class="barra" id="es-tabs"></div>
      <div class="est" id="es-est" style="margin-bottom:8px"></div><div id="es-barra"></div><div id="es-tabla"></div><div id="es-tabla2"></div><div id="es-panel"></div><p class="nota" id="es-nota"></p>`;
    const msg = (t, c) => { const e = $('es-est'); e.className = 'est ' + (c || ''); e.innerHTML = t || ''; };
    const campos = () => est.grupo === 'operario' ? [['valor_hora', 'Valor hora']] : [['sueldo_recibo', 'Sueldo de recibo']];
    const decimales = () => est.campo === 'valor_hora' ? 2 : 0;
    const cierresDe = g => est.cierres.filter(c => c.grupo === g);
    const cerrado = (g, p) => cierresDe(g).some(c => c.periodo === p);
    const ultimoMes = g => { const m = est.escCat.filter(x => x.grupo === g).map(x => x.periodo).sort(); return m.length ? m[m.length - 1] : null; };

    async function cargar() {
      $('es-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        est.escCat = await traerTodo(sb, 'rrhh_escala_categoria', ['grupo', 'categoria', 'periodo']);
        est.adic = await traerTodo(sb, 'rrhh_adicional_hora', ['categoria', 'periodo']).catch(() => []);
        try { est.cierres = await traerTodo(sb, 'rrhh_escala_cierre', ['grupo', 'periodo']); est.hayCierre = true; } catch (e) { est.cierres = []; est.hayCierre = false; }
        try { est.desc = new Map((await traerTodo(sb, 'rrhh_categorias', ['codigo'])).map(c => [String(c.codigo).toUpperCase(), c.descripcion])); } catch (e) { est.desc = new Map(); }
        const r = await sb.rpc('rrhh_ipc_indice'); est.ipcOk = !r.error; est.idx = G.indiceIpc(r.data || []);
        msg('');
        if (!est.hayCierre) msg('Falta correr <b>sql/rrhh_28_escalas_cierre.sql</b> en Supabase: hasta entonces se ve la grilla pero no se puede aprobar ni cerrar un mes.', 'av');
        else if (!est.ipcOk) msg('No pude leer el IPC de Compras (¿se corrió sql/rrhh_17_ipc_indice.sql?). Podés escribir el % a mano.', 'av');
        pintar();
      } catch (e) { $('es-tabla').innerHTML = ''; msg('No se pudieron leer las escalas: ' + esc(e.message), 'mal'); }
    }

    function pintar() {
      $('es-tabs').innerHTML = Object.entries(GRUPOS).map(([k, v]) => '<button type="button" class="btn' + (k === est.grupo ? '' : ' sec') + '" data-g="' + k + '">' + v + '</button>').join('');
      if (!campos().some(c => c[0] === est.campo)) est.campo = campos()[0][0];
      const todos = [...new Set(est.escCat.filter(x => x.grupo === est.grupo).map(x => x.periodo))].sort();
      const pers = est.meses > 0 ? todos.slice(-est.meses) : todos;
      $('es-barra').innerHTML = '<div class="barra">'
        + (campos().length > 1 ? '<label>Mostrar<select id="es-campo">' + campos().map(c => '<option value="' + c[0] + '"' + (c[0] === est.campo ? ' selected' : '') + '>' + c[1] + '</option>').join('') + '</select></label>' : '')
        + '<label>Meses<select id="es-meses">' + [[2, 'Últimos 2'], [4, 'Últimos 4'], [6, 'Últimos 6'], [12, 'Últimos 12'], [24, 'Últimos 24'], [0, 'Todos']].map(o => '<option value="' + o[0] + '"' + (o[0] === est.meses ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>'
        + '<button type="button" class="btn sec" id="es-limpiar">Limpiar filtros</button><button type="button" class="btn sec" id="es-ajustar">Ajustar columnas</button><button type="button" class="btn sec" id="es-xlsx">Exportar a Excel</button>'
        + (puedeEditar ? '<button type="button" class="btn" id="es-actualizar">Actualizar la escala…</button>' : '') + '</div>';
      const m = G.matriz(est.escCat, est.grupo, pers, est.campo), d = decimales();
      const nom = c => est.desc.get(String(c).toUpperCase()) || c, cats = G.ordenar(m.categorias, est.grupo);
      const filaDe = new Map(est.escCat.filter(x => x.grupo === est.grupo).map(x => [x.categoria + '|' + x.periodo, x]));
      const n = (c, p, k) => { const r = filaDe.get(c + '|' + p), v = r && r[k] != null ? Number(r[k]) : null; return Number.isFinite(v) ? v : null; };
      const totalNeto = (c, p) => { const a = n(c, p, 'sueldo_recibo'); return a == null ? null : a + (n(c, p, 'copar') || 0); };
      const pctDe = (f, c, p) => { const a = f(c, p), b = f(c, G.anterior(p)); return a != null && b ? a / b - 1 : null; };
      const cols = [{ k: 'cod', titulo: 'Código\nrecibo', tipo: 'txt', sticky: true, min: 62, fijo: true, texto: f => f.categoria, valor: f => f.categoria },
        { k: 'categoria', titulo: 'Categoría 4H\n(recibo)', tipo: 'txt', sticky: true, min: 170, fijo: true, texto: f => nom(f.categoria), valor: f => nom(f.categoria) }];
      const pc = v => (v == null ? '' : fmt(v * 100, 2) + '%');
      for (const p of m.periodos) {
        const t = fechaMes(p) + (cerrado(est.grupo, p) ? ' 🔒' : '');
        if (est.grupo === 'operario') cols.push({ k: p, titulo: t, tipo: 'n', min: 78, fijo: true, valor: f => m.celda(f.categoria, p).valor, texto: f => fmt(m.celda(f.categoria, p).valor, d) },
          { k: p + '%', titulo: '%', tipo: 'n', min: 54, fijo: true, valor: f => m.celda(f.categoria, p).pct, texto: f => pc(m.celda(f.categoria, p).pct) });
        else cols.push({ k: p + 's', titulo: 'Sueldo recibo\n' + t, tipo: 'n', min: 92, fijo: true, valor: f => n(f.categoria, p, 'sueldo_recibo'), texto: f => fmt(n(f.categoria, p, 'sueldo_recibo'), 0) },
          { k: p + 'c', titulo: 'Copar\n' + t, tipo: 'n', min: 84, fijo: true, valor: f => n(f.categoria, p, 'copar'), texto: f => fmt(n(f.categoria, p, 'copar'), 0) },
          { k: p + 't', titulo: 'Sueldo total neto\n' + t, tipo: 'n', min: 98, fijo: true, valor: f => totalNeto(f.categoria, p), texto: f => fmt(totalNeto(f.categoria, p), 0) },
          { k: p + 'b', titulo: 'Bruto recibo\n' + t, tipo: 'n', min: 92, fijo: true, valor: f => { const v = n(f.categoria, p, 'sueldo_recibo'); return v == null ? null : v / 0.83; }, texto: f => { const v = n(f.categoria, p, 'sueldo_recibo'); return v == null ? '' : fmt(v / 0.83, 0); } },
          { k: p + '%', titulo: '%', tipo: 'n', min: 54, fijo: true, valor: f => pctDe(totalNeto, f.categoria, p), texto: f => pc(pctDe(totalNeto, f.categoria, p)) });
      }
      est.cols = cols;
      est.grid = Tabla.crear({ el: $('es-tabla'), id: 'escalas-grilla-v2-' + est.grupo, compacta: true, columnas: cols, esc, pie: rows => ['TOTAL · ' + rows.length, 'categorías'].concat(cols.slice(2).map(() => '')) });
      est.grid.render(cats.map(c => ({ categoria: c })));
      // Operarios: el adicional por hora (ACFA) y el presentismo (PRES) vigentes de cada categoría
      $('es-tabla2').innerHTML = '';
      if (est.grupo === 'operario' && todos.length) {
        const ult = todos[todos.length - 1];
        const cols2 = [{ k: 'cod', titulo: 'Código\nrecibo', tipo: 'txt', sticky: true, min: 62, fijo: true, texto: f => f.categoria, valor: f => f.categoria }, { k: 'categoria', titulo: 'Categoría 4H\n(recibo)', tipo: 'txt', min: 170, fijo: true, texto: f => nom(f.categoria), valor: f => nom(f.categoria) },
          { k: 'acfa', titulo: 'ACFA\n(adicional por hora)', tipo: 'n', min: 110, fijo: true, valor: f => f.acfa, texto: f => fmt(f.acfa, 2) }, { k: 'pres', titulo: 'PRES\n(presentismo)', tipo: 'n', min: 100, fijo: true, valor: f => f.pres, texto: f => fmt(f.pres, 0) }];
        est.grid2 = Tabla.crear({ el: $('es-tabla2'), id: 'escalas-acfa-v1', compacta: true, columnas: cols2, esc, pie: rows => ['TOTAL · ' + rows.length, '', '', ''] });
        est.grid2.render(cats.map(c => { const ad = H.vigenteAdicional(est.adic || [], c, ult), r = H.vigente(est.escCat, 'operario', c, ult); return { categoria: c, acfa: ad ? Number(ad.adicional_hora) : null, pres: r && r.presentismo != null ? Number(r.presentismo) : null }; }));
        $('es-tabla2').insertAdjacentHTML('afterbegin', '<h3 style="margin:18px 0 6px;font-size:14px">ACFA y presentismo vigentes (' + fechaMes(ult) + ')</h3>');
      }
      const uc = cierresDe(est.grupo).map(c => c.periodo).sort().pop(), ult = ultimoMes(est.grupo);
      $('es-nota').innerHTML = '<b>Cómo leerlo:</b> en operarios, cada mes tiene el valor hora (bruto UOM) y el <b>%</b> que subió contra el mes anterior; en administrativos, el sueldo de recibo, la coparticipación, el sueldo total neto (recibo + copar), el bruto de recibo (sueldo ÷ 0,83) y el % de variación del total. El 🔒 marca un mes <b>cerrado</b> (aprobado por RRHH: ya no se puede modificar). '
        + (ult ? 'Último mes cargado: <b>' + nomMes(ult) + '</b>' + (uc ? ' · último cierre: <b>' + nomMes(uc) + '</b>' : ' · todavía no se cerró ningún mes desde acá') + '. ' : '')
        + 'Los meses anteriores a este sistema se cargaron desde el Excel y quedan como historia aunque no tengan 🔒.' + (puedeEditar ? '' : ' Para actualizar hace falta permiso de «Editar» en «Costos».');
    }

    /* ---------- actualizar ---------- */
    function abrirActualizar() {
      const g = est.grupo, ult = ultimoMes(g); if (!ult) { msg('No hay una escala cargada para ' + GRUPOS[g].toLowerCase() + ': cargala primero desde el Excel (Escalas individuales).', 'av'); return; }
      const w = G.ventanaIpc(est.idx, cierresDe(g).sort((a, b) => a.periodo.localeCompare(b.periodo)).pop() || null), nuevo = G.siguiente(ult), per = w.periodos || [];
      const opts = sel => per.map(p => '<option value="' + p + '"' + (p === sel ? ' selected' : '') + '>' + nomMes(p) + '</option>').join('');
      $('es-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>Actualizar la escala de ${esc(GRUPOS[g].toLowerCase())}</h3><button type="button" class="btn sec" data-c="cerrar">Cerrar panel</button></div><div class="card-b">
        <div class="barra"><label>Mes nuevo<input type="month" id="ac-mes" value="${nuevo}"></label>
        <label>IPC desde (mes ya aplicado)<select id="ac-desde">${opts(w.desde)}</select></label>
        <label>IPC hasta<select id="ac-hasta">${opts(w.hasta)}</select></label>
        <label>% a aplicar<input type="text" id="ac-pct" size="7" inputmode="decimal"></label>
        <label>Redondeo<input type="text" id="ac-red" size="7" value="${g === 'operario' ? '0,01' : '1000'}" inputmode="decimal"></label>
        <button type="button" class="btn sec" data-c="calcular">Calcular</button></div>
        <p class="nota" id="ac-ipc"></p><div class="est" id="ac-msg"></div><div id="ac-tabla"></div><div id="ac-acc"></div></div></div>`;
      est.alDia = !!w.alDia; ipcCambio(); if ($('ac-pct').value) calcular();
      $('es-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    function ipcCambio() {
      const d = $('ac-desde').value, h = $('ac-hasta').value, a = d && h ? G.acumulado(est.idx, d, h) : null;
      if (est.alDia && d === h) { $('ac-pct').value = ''; $('ac-ipc').innerHTML = 'El último cierre ya usó el IPC hasta <b>' + nomMes(h) + '</b>, el último que publicó Compras. Cuando haya un mes nuevo, elegilo en «IPC hasta»; o escribí el % a mano.'; return; }
      if (a == null) { $('ac-ipc').innerHTML = est.idx.size ? 'Elegí dos meses del IPC (desde menor que hasta) o escribí el % a mano.' : 'Sin IPC cargado en Compras: escribí el % a mano.'; return; }
      $('ac-pct').value = fmt(a * 100, 2);
      const det = []; for (let p = G.siguiente(d); p <= h; p = G.siguiente(p)) det.push(nomMes(p) + ' ' + fpct(G.variacion(est.idx, p)));
      $('ac-ipc').innerHTML = '<b>IPC acumulado de ' + nomMes(d) + ' (sin contar) a ' + nomMes(h) + ': ' + fmt(a * 100, 2) + ' %</b> = índice ' + nomMes(h) + ' ÷ índice ' + nomMes(d) + ' − 1 (se compone, no se suma). Meses que entran: ' + esc(det.join(' · ')) + '. Es una propuesta: podés cambiar el % y el redondeo.';
    }
    function calcular() {
      const g = est.grupo, mes = $('ac-mes').value, pct = aNum($('ac-pct').value), red = aNum($('ac-red').value), m = $('ac-msg');
      m.className = 'est';
      if (!/^\d{4}-\d{2}$/.test(mes)) { m.className = 'est mal'; m.textContent = 'Elegí el mes nuevo.'; return; }
      if (pct == null) { m.className = 'est mal'; m.textContent = 'Escribí el % a aplicar.'; return; }
      if (cerrado(g, mes)) { m.className = 'est mal'; m.textContent = nomMes(mes) + ' ya está cerrado: no se puede volver a calcular.'; return; }
      const ult = ultimoMes(g), r = H.proponerMes({ escCat: est.escCat, adic: est.adic, grupo: g, mes, pct: pct / 100, unidad: red > 0 ? red : 0, base: 'mes', mesBase: ult });
      est.prop = { grupo: g, mes, pct, red: red > 0 ? red : (g === 'operario' ? 0.01 : 1000), filas: r.filas, fuente: r.fuente };
      if (r.sinFuente.length) { m.className = 'est av'; m.textContent = 'Sin valor en ' + nomMes(r.fuente) + ' (no se calculan): ' + r.sinFuente.join(', '); }
      const op = g === 'operario', d = op ? 2 : 0, inp = (k, c, v) => '<input type="text" data-k="' + k + '" data-cat="' + attr(c) + '" value="' + fmt(v, d) + '" size="10" style="text-align:right" inputmode="decimal">';
      const cols = [{ k: 'categoria', titulo: 'Categoría', tipo: 'txt', sticky: true, min: 70, fijo: true }]
        .concat(op ? [{ k: 'anterior', titulo: nomMes(r.fuente), tipo: 'n', min: 70, texto: f => fmt(f.anterior, d) }, { k: 'valor_hora', titulo: 'Nuevo<br>valor hora', tipo: 'n', min: 90, valor: f => f.valor_hora, texto: f => fmt(f.valor_hora, d), html: f => inp('valor_hora', f.categoria, f.valor_hora) },
          { k: 'adicional', titulo: 'Adicional<br>por hora', tipo: 'n', min: 80, valor: f => f.adicional, texto: f => fmt(f.adicional, d), html: f => inp('adicional', f.categoria, f.adicional) }, { k: 'presentismo', titulo: 'Presentismo', tipo: 'n', min: 80, valor: f => f.presentismo, texto: f => fmt(f.presentismo, 2), html: f => inp('presentismo', f.categoria, f.presentismo) }]
          : [{ k: 'anteriorSueldo', titulo: 'Sueldo<br>' + nomMes(r.fuente), tipo: 'n', min: 80, texto: f => fmt(f.anteriorSueldo, 0) }, { k: 'sueldo_recibo', titulo: 'Nuevo<br>sueldo recibo', tipo: 'n', min: 95, valor: f => f.sueldo_recibo, texto: f => fmt(f.sueldo_recibo, 0), html: f => inp('sueldo_recibo', f.categoria, f.sueldo_recibo) },
            { k: 'anteriorCopar', titulo: 'Copar<br>' + nomMes(r.fuente), tipo: 'n', min: 80, texto: f => fmt(f.anteriorCopar, 0) }, { k: 'copar', titulo: 'Nuevo<br>copar', tipo: 'n', min: 90, valor: f => f.copar, texto: f => fmt(f.copar, 0), html: f => inp('copar', f.categoria, f.copar) }]);
      const grid = Tabla.crear({ el: $('ac-tabla'), id: 'escalas-propuesta-v1-' + g, compacta: true, columnas: cols, esc, pie: rows => ['TOTAL · ' + rows.length].concat(cols.slice(1).map(() => '')) });
      grid.render(r.filas);
      $('ac-acc').innerHTML = '<div class="barra" style="margin-top:10px"><label>Nota (opcional)<input type="text" id="ac-nota" size="40" maxlength="200"></label><button type="button" class="btn" data-c="aprobar"' + (est.hayCierre ? '' : ' disabled') + '>Aprobar y cerrar ' + esc(nomMes(mes)) + '</button></div>'
        + '<p class="nota">Los valores nuevos se pueden editar a mano antes de aprobar. <b>Al aprobar, el mes queda cerrado y no se puede modificar.</b> Porcentaje ' + fmt(pct, 2) + ' % sobre ' + nomMes(r.fuente) + ', redondeo ' + fmt(est.prop.red, op ? 2 : 0) + '.</p>';
    }
    async function aprobar() {
      const p = est.prop, m = $('ac-msg'); if (!p) return;
      const filas = p.filas.map(f => ({ categoria: f.categoria }));
      for (const f of filas) for (const inp of document.querySelectorAll('#ac-tabla input[data-cat]')) if (inp.dataset.cat === f.categoria) f[inp.dataset.k] = aNum(inp.value);
      const campoPrincipal = p.grupo === 'operario' ? 'valor_hora' : 'sueldo_recibo';
      const mal = filas.filter(f => !(f[campoPrincipal] > 0)); if (mal.length) { m.className = 'est mal'; m.textContent = 'Revisá los valores nuevos de: ' + mal.map(f => f.categoria).join(', '); return; }
      if (!confirm('Vas a cerrar ' + nomMes(p.mes) + ' de la escala de ' + GRUPOS[p.grupo].toLowerCase() + ' con ' + fmt(p.pct, 2) + ' %.\n\nUn mes cerrado ya no se puede modificar. ¿Aprobar?')) return;
      const d = $('ac-desde').value, h = $('ac-hasta').value;
      m.className = 'est'; m.textContent = 'Guardando…';
      const { error } = await sb.rpc('rrhh_escala_cerrar', { p_grupo: p.grupo, p_periodo: p.mes, p_filas: filas, p_pct: p.pct, p_ipc_desde: d ? G.ipcDePeriodo(d) : null, p_ipc_hasta: h ? G.ipcDePeriodo(h) : null, p_redondeo: p.red, p_nota: ($('ac-nota').value || '').trim() || null });
      if (error) { m.className = 'est mal'; m.textContent = 'No se pudo cerrar: ' + error.message + (/function|schema cache/i.test(error.message) ? ' (¿se corrió sql/rrhh_28_escalas_cierre.sql?)' : ''); return; }
      est.prop = null; $('es-panel').innerHTML = ''; await cargar(); msg('Listo: ' + nomMes(p.mes) + ' quedó aprobado y cerrado.', 'ok');
    }

    $('es-tabs').addEventListener('click', ev => { const b = ev.target.closest('button[data-g]'); if (b) { est.grupo = b.dataset.g; est.meses = est.grupo === 'operario' ? 4 : 2; $('es-panel').innerHTML = ''; est.prop = null; pintar(); } });
    $('es-barra').addEventListener('change', ev => { if (ev.target.id === 'es-campo') { est.campo = ev.target.value; pintar(); } else if (ev.target.id === 'es-meses') { est.meses = Number(ev.target.value); pintar(); } });
    $('es-barra').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.id === 'es-limpiar' && est.grid) est.grid.limpiarFiltros(); else if (b.id === 'es-ajustar' && est.grid) est.grid.ajustar(); else if (b.id === 'es-actualizar') abrirActualizar();
      else if (b.id === 'es-xlsx' && est.grid && est.cols) {
        const L = Tabla._logica, aoa = [est.cols.map(c => L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => est.cols.map(c => L.textoDe(c, f))));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Escala ' + GRUPOS[est.grupo]); XLSX.writeFile(wb, 'escala_' + est.grupo + '_' + est.campo + '.xlsx');
      }
    });
    $('es-panel').addEventListener('change', ev => { if (ev.target.id === 'ac-desde' || ev.target.id === 'ac-hasta') { ipcCambio(); if ($('ac-pct').value) calcular(); } });
    $('es-panel').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-c]'); if (!b) return; const c = b.dataset.c;
      if (c === 'cerrar') { $('es-panel').innerHTML = ''; est.prop = null; } else if (c === 'calcular') calcular(); else if (c === 'aprobar') aprobar();
    });
    await cargar();
  }
  root.RRHHVistaEscalas = { montar };
})(typeof self !== 'undefined' ? self : this);
