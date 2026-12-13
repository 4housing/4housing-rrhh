/* ==========================================================================
   RRHH · pantalla «Escalas salariales»: la evolución mes a mes de cada categoría (operarios y administrativos), el IPC de Compras
   y la actualización con aprobación y cierre del mes. Se monta con RRHHVistaEscalas.montar({ sb, $main, esc, PERM, XLSX, Hist, Grilla, Tabla, titulo }).
   Necesita sql/rrhh_28_escalas_cierre.sql (sin eso se ve la grilla pero no se puede cerrar). Ver y editar: sección «costos».
   Cerrar un mes lo vuelve historia: la base no deja modificarlo. No se guardan proyecciones.
   ========================================================================== */
(function (root) {
  'use strict';
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const GRUPOS = { operario: 'Escala Operarios', administrativo: 'Escala Administrativos', nqn: 'Escala Neuquén' };
    const nomMes = p => MESES[+p.slice(5) - 1] + ' ' + p.slice(2, 4);
  const fmt = (n, d) => n == null || !Number.isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const mon = v => v == null || !Number.isFinite(v) ? '' : '$' + fmt(v, 2);   // pesos siempre con dos decimales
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
    const { sb, $main, esc, PERM, XLSX, Hist: H, Grilla: G, Excel: EX, Paritaria: PU, Tabla, titulo } = ctx;
    titulo('Escalas salariales', 'Evolución mes a mes por categoría, IPC de Compras y actualización con cierre mensual');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver las escalas hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('costos');
    const est = { grupo: 'operario', campo: 'valor_hora', meses: 4, desc: new Map(), coefs: {}, leido: null, cmp: [], verIguales: false, escCat: [], adic: [], cierres: [], hayCierre: true, idx: new Map(), ipcOk: true, grid: null, cols: null, prop: null };
    const $ = id => document.getElementById(id);
    const nqn = root.RRHHVistaNqn.crear({ sb, esc, XLSX, Tabla, Nqn: root.RRHHNqn, puedeEditar, $, msg: (t, c) => msg(t, c) });
    const attr = t => esc(t).replace(/"/g, '&quot;');
    $main.innerHTML = `
      <div class="barra" id="es-tabs"></div>
      <div class="est" id="es-est" style="margin-bottom:8px"></div><div id="es-barra"></div><div id="es-nqn"></div><div id="es-tabla" class="es-centro"></div><div id="es-tabla2" class="es-centro"></div><div id="es-panel"></div><p class="nota" id="es-nota"></p>`;
    const msg = (t, c) => { const e = $('es-est'); e.className = 'est ' + (c || ''); e.innerHTML = t || ''; };
    const campos = () => est.grupo === 'operario' ? [['valor_hora', 'Valor hora']] : [['sueldo_recibo', 'Sueldo recibo (neto)']];
        const cierresDe = g => est.cierres.filter(c => c.grupo === g);
    const cerrado = (g, p) => cierresDe(g).some(c => c.periodo === p);
    const ultimoMes = g => { const m = est.escCat.filter(x => x.grupo === g).map(x => x.periodo).sort(); return m.length ? m[m.length - 1] : null; };

    async function cargar() {
      $('es-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        est.escCat = await traerTodo(sb, 'rrhh_escala_categoria', ['grupo', 'categoria', 'periodo']);
        let catsDb = []; try { catsDb = await traerTodo(sb, 'rrhh_categorias', ['codigo']); } catch (e) { catsDb = []; }
        est.escCat = G.unificar(est.escCat, catsDb);   // administrativos: una categoría con dos códigos (TRA / TRAINEE) se ve y se carga como una sola
        est.adic = await traerTodo(sb, 'rrhh_adicional_hora', ['categoria', 'periodo']).catch(() => []);
        try { est.cierres = await traerTodo(sb, 'rrhh_escala_cierre', ['grupo', 'periodo']); est.hayCierre = true; } catch (e) { est.cierres = []; est.hayCierre = false; }
        try { est.desc = new Map((await traerTodo(sb, 'rrhh_categorias', ['codigo'])).map(c => [String(c.codigo).toUpperCase(), c.descripcion])); } catch (e) { est.desc = new Map(); }
        try { est.coefs = Object.fromEntries((await traerTodo(sb, 'rrhh_copar_coef', ['categoria'])).map(c => [c.categoria, Number(c.coef)])); } catch (e) { est.coefs = {}; }
        const r = await sb.rpc('rrhh_ipc_indice'); est.ipcOk = !r.error; est.idx = G.indiceIpc(r.data || []);
        msg('');
        if (!est.hayCierre) msg('Falta correr <b>sql/rrhh_28_escalas_cierre.sql</b> en Supabase: hasta entonces se ve la grilla pero no se puede aprobar ni cerrar un mes.', 'av');
        else if (!est.ipcOk) msg('No pude leer el IPC de Compras (¿se corrió sql/rrhh_17_ipc_indice.sql?). Podés escribir el % a mano.', 'av');
        pintar();
      } catch (e) { $('es-tabla').innerHTML = ''; msg('No se pudieron leer las escalas: ' + esc(e.message), 'mal'); }
    }

    function pintar() {
      $('es-tabs').innerHTML = Object.entries(GRUPOS).map(([k, v]) => '<button type="button" class="btn' + (k === est.grupo ? '' : ' sec') + '" data-g="' + k + '">' + v + '</button>').join('');
      const nq = est.grupo === 'nqn';   // la solapa NQN tiene su propia pantalla (rrhh-vista-nqn.js)
      ['es-barra', 'es-tabla', 'es-tabla2', 'es-nota'].forEach(i => { $(i).hidden = nq; }); $('es-nqn').hidden = !nq;
      if (nq) { $('es-barra').innerHTML = ''; $('es-tabla').innerHTML = ''; $('es-tabla2').innerHTML = ''; $('es-nota').innerHTML = ''; nqn.pintar(); return; }
      $('es-nqn').innerHTML = '';
      if (!campos().some(c => c[0] === est.campo)) est.campo = campos()[0][0];
      const todos = [...new Set(est.escCat.filter(x => x.grupo === est.grupo).map(x => x.periodo))].sort();
      const pers = est.meses > 0 ? todos.slice(-est.meses) : todos;
      $('es-barra').innerHTML = '<div class="barra">'
        + (campos().length > 1 ? '<label>Mostrar<select id="es-campo">' + campos().map(c => '<option value="' + c[0] + '"' + (c[0] === est.campo ? ' selected' : '') + '>' + c[1] + '</option>').join('') + '</select></label>' : '')
        + '<label>Meses<select id="es-meses">' + [[2, 'Últimos 2'], [4, 'Últimos 4'], [6, 'Últimos 6'], [12, 'Últimos 12'], [24, 'Últimos 24'], [0, 'Todos']].map(o => '<option value="' + o[0] + '"' + (o[0] === est.meses ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>'
        + '<button type="button" class="btn sec" id="es-limpiar">Limpiar filtros</button><button type="button" class="btn sec" id="es-ajustar">Ajustar columnas</button><button type="button" class="btn sec" id="es-xlsx">Exportar a Excel</button>'
        + (puedeEditar && EX ? '<button type="button" class="btn sec" id="es-cargar">Cargar escalas desde Excel…</button>' : '')
        + (puedeEditar ? '<button type="button" class="btn" id="es-actualizar">Actualizar la escala…</button>' : '') + '</div>';
      const m = G.matriz(est.escCat, est.grupo, pers, est.campo);
      const nom = c => est.desc.get(String(c).toUpperCase()) || c, cats = G.ordenar(m.categorias, est.grupo);
      const filaDe = new Map(est.escCat.filter(x => x.grupo === est.grupo).map(x => [x.categoria + '|' + x.periodo, x]));
      const n = (c, p, k) => { const r = filaDe.get(c + '|' + p), v = r && r[k] != null ? Number(r[k]) : null; return Number.isFinite(v) ? v : null; };
      const totalNeto = (c, p) => { const a = n(c, p, 'sueldo_recibo'), cp = n(c, p, 'copar'); return a == null && cp == null ? null : (a || 0) + (cp || 0); };   // sin sueldo de recibo (pagos solo en efectivo) el total es el copar
      const pctDe = (f, c, p) => { const a = f(c, p), b = f(c, G.anterior(p)); return a != null && b ? a / b - 1 : null; };
      const cols = [{ k: 'cod', titulo: 'Código\nrecibo', tipo: 'txt', sticky: true, min: 62, fijo: true, texto: f => f.categoria, valor: f => f.categoria },
        { k: 'categoria', titulo: 'Categoría 4H\n(recibo)', tipo: 'txt', sticky: true, min: 170, fijo: true, texto: f => nom(f.categoria), valor: f => nom(f.categoria) }];
      const pc = v => (v == null ? '' : fmt(v * 100, 2) + '%');
      m.periodos.forEach((p, ip) => {
        // cada mes lleva su cartel arriba (AAAAMM) y un fondo propio, así se ve de un vistazo qué columnas son de cuál
        const g = p.replace('-', '') + (cerrado(est.grupo, p) ? ' 🔒' : ''), a = 'mes' + (ip % 2 ? 'b' : 'a'), base = { grupo: g, grupoCls: a, fijo: true };
        const c1 = (k, extra) => Object.assign({ k, tipo: 'n', cls: a + (extra ? ' ' + extra : '') }, base);
        if (est.grupo === 'operario') cols.push(Object.assign(c1(p, 'mini'), { titulo: 'Valor\nhora', min: 92, valor: f => m.celda(f.categoria, p).valor, texto: f => mon(m.celda(f.categoria, p).valor) }),
          Object.assign(c1(p + '%'), { titulo: '%', min: 58, valor: f => m.celda(f.categoria, p).pct, texto: f => pc(m.celda(f.categoria, p).pct) }));
        else cols.push(Object.assign(c1(p + 's', 'mini'), { titulo: 'Sueldo recibo\n(neto)', min: 100, valor: f => n(f.categoria, p, 'sueldo_recibo'), texto: f => mon(n(f.categoria, p, 'sueldo_recibo')) }),
          Object.assign(c1(p + 'c'), { titulo: 'Copar', min: 92, valor: f => n(f.categoria, p, 'copar'), texto: f => mon(n(f.categoria, p, 'copar')) }),
          Object.assign(c1(p + 't'), { titulo: 'Sueldo total\nneto', min: 104, valor: f => totalNeto(f.categoria, p), texto: f => mon(totalNeto(f.categoria, p)) }),
          Object.assign(c1(p + 'b'), { titulo: 'Bruto\nrecibo', min: 100, valor: f => { const v = n(f.categoria, p, 'sueldo_recibo'); return v == null ? null : v / 0.83; }, texto: f => { const v = n(f.categoria, p, 'sueldo_recibo'); return v == null ? '' : mon(v / 0.83); } }),
          Object.assign(c1(p + '%'), { titulo: '%', min: 58, valor: f => pctDe(totalNeto, f.categoria, p), texto: f => pc(pctDe(totalNeto, f.categoria, p)) }));
      });
      est.cols = cols;
      est.grid = Tabla.crear({ el: $('es-tabla'), id: 'escalas-grilla-v2-' + est.grupo, compacta: true, columnas: cols, esc, pie: rows => ['TOTAL · ' + rows.length, 'categorías'].concat(cols.slice(2).map(() => '')) });
      est.grid.render(cats.map(c => ({ categoria: c })));
      // Operarios: ACFA y presentismo (PRES) mes a mes, con los mismos meses que el cuadro de valor hora (dos columnas por mes)
      $('es-tabla2').innerHTML = ''; est.grid2 = null; est.cols2 = null;
      if (est.grupo === 'operario' && todos.length) {
        const ex = (c, per) => { const k = H.clave(c); return (est.adic || []).find(a => a.periodo === per && H.clave(a.categoria) === k) || null; };
        const acfaDe = (c, per) => { const r = ex(c, per), v = r ? r : H.vigenteAdicional(est.adic || [], c, per); return v ? { v: Number(v.adicional_hora), arr: !r, de: v.periodo } : { v: null }; };
        const presDe = (c, per) => { const x = n(c, per, 'presentismo'); if (x != null) return { v: x, arr: false }; const r = H.presentismoVigente(est.escCat, c, per); return r ? { v: r.valor, arr: r.periodo !== per, de: r.periodo } : { v: null }; };
        const html = (f, per, de) => { const o = f(per); return o.v == null ? '' : o.arr ? '<span style="color:#8a8776;cursor:help" title="Sin registro propio: se arrastra el de ' + attr(nomMes(o.de)) + '">' + mon(o.v) + '</span>' : esc(mon(o.v)); };
        const cols2 = [{ k: 'cod', titulo: 'Código\nrecibo', tipo: 'txt', sticky: true, min: 62, fijo: true, texto: f => f.categoria, valor: f => f.categoria }, { k: 'categoria', titulo: 'Categoría 4H\n(recibo)', tipo: 'txt', sticky: true, min: 170, fijo: true, texto: f => nom(f.categoria), valor: f => nom(f.categoria) }];
        m.periodos.forEach((per, ip) => {
          const g = per.replace('-', '') + (cerrado('operario', per) ? ' 🔒' : ''), a = 'mes' + (ip % 2 ? 'b' : 'a'), base = { grupo: g, grupoCls: a, fijo: true };
          cols2.push(Object.assign({ k: per + 'a', tipo: 'n', cls: a + ' mini', titulo: 'ACFA', min: 78 }, base, { valor: f => acfaDe(f.categoria, per).v, texto: f => mon(acfaDe(f.categoria, per).v), html: f => html(q => acfaDe(f.categoria, q), per) }),
            Object.assign({ k: per + 'p', tipo: 'n', cls: a, titulo: 'PRES', min: 78 }, base, { valor: f => presDe(f.categoria, per).v, texto: f => mon(presDe(f.categoria, per).v), html: f => html(q => presDe(f.categoria, q), per) }));
        });
        est.cols2 = cols2;
        est.grid2 = Tabla.crear({ el: $('es-tabla2'), id: 'escalas-acfa-v2', compacta: true, columnas: cols2, esc, pie: rows => ['TOTAL · ' + rows.length, 'categorías'].concat(cols2.slice(2).map(() => '')) });
        est.grid2.render(cats.map(c => ({ categoria: c })));
        $('es-tabla2').insertAdjacentHTML('afterbegin', '<h3 style="margin:18px 0 6px;font-size:14px">Adicional por hora (ACFA) y presentismo (PRES) mes a mes</h3>');
        $('es-tabla2').insertAdjacentHTML('beforeend', '<p class="nota">Estos valores no siguen la regla de ajuste de UOM: al actualizar la escala se propone el mismo del mes anterior y se pueden cambiar a mano antes de aprobar. En gris = el mes no tiene registro propio y se arrastra el último anterior.</p>');
      }
      // control de baches: meses sin valor entre el primero que tiene cada categoría y el último mes cargado del grupo
      const hay = new Set(est.escCat.filter(x => x.grupo === est.grupo).map(x => x.categoria + '|' + x.periodo)), baches = [];
      for (const c of G.ordenar(m.categorias, est.grupo)) { const ps = todos.filter(p => hay.has(c + '|' + p)), falt = ps.length ? todos.filter(p => p > ps[0] && !hay.has(c + '|' + p)) : []; if (falt.length) baches.push('<b>' + esc(c) + '</b>: ' + falt.map(p => p.replace('-', '')).join(', ')); }
      const uc = cierresDe(est.grupo).map(c => c.periodo).sort().pop(), ult = ultimoMes(est.grupo);
      $('es-nota').innerHTML = '<b>Cómo leerlo:</b> en operarios, cada mes tiene el valor hora (bruto UOM) y el <b>%</b> que subió contra el mes anterior; en administrativos, el sueldo de recibo, la coparticipación, el sueldo total neto (recibo + copar), el bruto de recibo (sueldo ÷ 0,83) y el % de variación del total. El 🔒 marca un mes <b>cerrado</b> (aprobado por RRHH: ya no se puede modificar). '
        + (ult ? 'Último mes cargado: <b>' + nomMes(ult) + '</b>' + (uc ? ' · último cierre: <b>' + nomMes(uc) + '</b>' : ' · todavía no se cerró ningún mes desde acá') + '. ' : '')
        + (baches.length ? '<br><span style="color:#9a6a12"><b>Meses sin valor cargado</b> (celdas en blanco): ' + baches.join(' · ') + '. Cargalos con «Cargar escalas desde Excel…».</span><br>' : '')
        + 'Los meses anteriores a este sistema se cargaron desde el Excel y quedan como historia aunque no tengan 🔒.' + (puedeEditar ? '' : ' Para actualizar hace falta permiso de «Editar» en «Costos».');
    }

    /* ---------- cargar escalas desde el Excel de RRHH (con vista previa) ---------- */
    const ck = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
    const descDe = c => est.desc.get(String(c).toUpperCase()) || c;
    const coefKey = g => { const d = ck(descDe(g)), k = Object.keys(est.coefs).find(x => ck(x) === d || ck(x) === ck(g)); return k || descDe(g); };   // la clave con que ya está guardado el coeficiente, o la descripción de la categoría de efectivo
    function abrirCargar() {
      $('es-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>Cargar escalas desde el Excel de RRHH</h3><button type="button" class="btn sec" data-c="cerrar">Cerrar panel</button></div><div class="card-b">
        <p class="nota" style="margin-top:0">Elegí el Excel con las hojas <b>«Escala Operarios»</b> y <b>«Escala Administrativos»</b>. Se lee en tu navegador y primero te muestro qué cambiaría contra lo que ya tiene la app; no se guarda nada hasta que apretás Aplicar. Los meses futuros (proyecciones) no se cargan y un mes cerrado no se toca.</p>
        <div class="barra"><label>Excel de escalas<input type="file" id="cx-f" accept=".xlsx,.xls"></label><button type="button" class="btn" data-c="leerxl">Leer y comparar</button></div>
        <div id="cx-prev" style="margin-top:10px"></div></div></div>`;
      $('es-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    async function leerExcel() {
      const f = $('cx-f').files[0], pv = $('cx-prev'); if (!f) { pv.innerHTML = '<div class="est mal">Elegí el archivo.</div>'; return; }
      pv.innerHTML = '<div class="est">Leyendo…</div>';
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false }), hoja = re => { const n = wb.SheetNames.find(x => re.test(x.toLowerCase())); return n ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }) : null; };
        const hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0');
        const L = EX.leer(hoja(/escala operarios/), hoja(/escala administrativos/), mesHoy);
        if (L.errores.length) { pv.innerHTML = '<div class="est mal">' + L.errores.map(esc).join('<br>') + '</div>'; return; }
        const pa = L.operarios.map(x => x.periodo).sort().pop() || null;
        const coefs = {}; for (const c of L.copar) { const v = est.coefs[coefKey(c.grupo)]; if (v != null) coefs[ck(c.grupo)] = v; }
        est.leido = L; est.cmp = EX.comparar(L, { escCat: est.escCat, adic: est.adic, coefs, cierres: est.cierres, periodoAcfa: pa }); est.periodoAcfa = pa; pintarPrevia();
      } catch (e) { pv.innerHTML = '<div class="est mal">No pude leer el archivo: ' + esc(e.message) + '</div>'; }
    }
    const TIPOS = { escala: 'Escala', acfa: 'ACFA', pres: 'Presentismo', copar: 'Copar operarios' }, ESTADOS = { nuevo: 'Nuevo', cambia: 'Cambia', igual: 'Igual', cerrado: 'Mes cerrado' };
    function pintarPrevia() {
      const pv = $('cx-prev'), c = {}; est.cmp.forEach(f => { c[f.estado] = (c[f.estado] || 0) + 1; });
      const aplicables = est.cmp.filter(f => f.estado === 'nuevo' || f.estado === 'cambia').length, L = est.leido;
      const filas = est.cmp.filter(f => est.verIguales || f.estado !== 'igual');
      const pc = f => (f.tipo === 'copar' ? fmt(f.antes == null ? null : f.antes * 100, 4) : null);
      const cols = [{ k: 'estado', titulo: 'Estado', cls: 'izq', sticky: true, min: 78, fijo: true, texto: f => ESTADOS[f.estado], valor: f => f.estado },
        { k: 'tipo', titulo: 'Qué', cls: 'izq', min: 100, fijo: true, texto: f => TIPOS[f.tipo] + (f.tipo === 'escala' ? ' ' + (f.grupo === 'operario' ? 'operarios' : 'adm.') : '') },
        { k: 'cod', titulo: 'Código', cls: 'izq', min: 80, fijo: true, texto: f => f.categoria, valor: f => f.categoria },
        { k: 'cat', titulo: 'Categoría', cls: 'izq', min: 150, fijo: true, texto: f => descDe(f.categoria), valor: f => descDe(f.categoria) },
        { k: 'mes', titulo: 'Mes', cls: 'izq', min: 84, fijo: true, texto: f => (f.periodo ? f.periodo.replace('-', '') : '—'), valor: f => f.periodo || '' },
        { k: 'campo', titulo: 'Dato', cls: 'izq', min: 90, fijo: true, texto: f => ({ valor_hora: 'Valor hora', sueldo_recibo: 'Sueldo recibo', copar: 'Copar', adicional_hora: 'ACFA', presentismo: 'PRES', coeficiente: '% facturación' })[f.campo] || f.campo },
        { k: 'antes', titulo: 'Antes', tipo: 'n', min: 90, fijo: true, valor: f => f.antes, texto: f => (f.tipo === 'copar' ? (f.antes == null ? '' : fmt(f.antes * 100, 4) + ' %') : fmt(f.antes, f.campo === 'valor_hora' || f.campo === 'adicional_hora' ? 2 : 0)) },
        { k: 'desp', titulo: 'Después', tipo: 'n', min: 90, fijo: true, valor: f => f.despues, texto: f => (f.tipo === 'copar' ? fmt(f.despues * 100, 4) + ' %' : fmt(f.despues, f.campo === 'valor_hora' || f.campo === 'adicional_hora' ? 2 : 0)) },
        { k: 'dif', titulo: 'Dif. %', tipo: 'n', min: 70, fijo: true, valor: f => (f.antes ? f.despues / f.antes - 1 : null), texto: f => (f.antes ? fpct(f.despues / f.antes - 1) : '') }];
      pv.innerHTML = '<div class="est ' + (aplicables ? 'ok' : '') + '">Leí <b>' + L.operarios.length + '</b> valores de operarios, <b>' + L.administrativos.length + '</b> de administrativos, <b>' + L.acfa.length + '</b> categorías con ACFA/presentismo y <b>' + L.copar.length + '</b> porcentajes de copar. '
        + 'Contra la app: <b>' + (c.nuevo || 0) + '</b> nuevos, <b>' + (c.cambia || 0) + '</b> cambian, <b>' + (c.igual || 0) + '</b> iguales' + (c.cerrado ? ', <b>' + c.cerrado + '</b> en meses cerrados (no se tocan)' : '') + '. ' + (L.ignoradasFuturas ? L.ignoradasFuturas + ' valores de meses futuros se ignoran. ' : '') + (est.periodoAcfa ? 'ACFA y presentismo se cargan en ' + nomMes(est.periodoAcfa) + '.' : '') + '</div>'
        + '<div class="barra" style="margin-top:8px"><label style="flex-direction:row;gap:6px"><input type="checkbox" id="cx-iguales"' + (est.verIguales ? ' checked' : '') + '> Mostrar también los iguales</label>' + (aplicables ? '<button type="button" class="btn" data-c="aplicarxl">Aplicar ' + aplicables + ' cambios</button>' : '') + '</div><div class="est" id="cx-msg" style="margin-top:8px"></div><div id="cx-tabla"></div>';
      Tabla.crear({ el: $('cx-tabla'), id: 'escalas-previa-v1', compacta: true, columnas: cols, esc, filaAttrs: f => (f.estado === 'cambia' ? 'style="background:#fbf6e6"' : f.estado === 'cerrado' ? 'style="color:#8a8776"' : ''), pie: rows => ['TOTAL · ' + rows.length].concat(cols.slice(1).map(() => '')) }).render(filas);
    }
    async function aplicarExcel() {
      const m = $('cx-msg'), L = est.leido, act = est.cmp.filter(f => f.estado === 'nuevo' || f.estado === 'cambia'); if (!act.length) return;
      if (!confirm('Se van a guardar ' + act.length + ' valores de escala. ¿Aplicar?')) return;
      m.className = 'est'; m.textContent = 'Guardando…'; const ahora = new Date().toISOString();
      const clv = (f, k) => f.grupo + '|' + (f.claveDb || f.categoria) + '|' + f.periodo, lote = new Map();
      for (const f of act.filter(x => x.tipo === 'escala' || x.tipo === 'pres')) {
        const k = clv(f), r = lote.get(k) || { grupo: f.grupo, categoria: f.claveDb || f.categoria, periodo: f.periodo, actualizado_en: ahora };
        const src = f.grupo === 'operario' ? L.operarios.find(x => x.categoria === f.categoria && x.periodo === f.periodo) : L.administrativos.find(x => x.categoria === f.categoria && x.periodo === f.periodo);
        if (f.tipo === 'pres') r.presentismo = f.despues;
        else if (f.grupo === 'operario') { r.valor_hora = src.valor_hora; if (src.ipc != null) r.ipc = src.ipc; }
        else { r.sueldo_recibo = src.sueldo_recibo; r.copar = src.copar; if (src.ipc != null) r.ipc = src.ipc; }
        lote.set(k, r);
      }
      try {
        const filas = [...lote.values()]; for (let i = 0; i < filas.length; i += 200) { const { error } = await sb.from('rrhh_escala_categoria').upsert(filas.slice(i, i + 200), { onConflict: 'grupo,categoria,periodo' }); if (error) throw new Error('escalas: ' + error.message); }
        const ac = act.filter(x => x.tipo === 'acfa').map(f => ({ categoria: f.claveDb || f.categoria, periodo: f.periodo, adicional_hora: f.despues, actualizado_en: ahora }));
        if (ac.length) { const { error } = await sb.from('rrhh_adicional_hora').upsert(ac, { onConflict: 'categoria,periodo' }); if (error) throw new Error('ACFA: ' + error.message); }
        const cp = act.filter(x => x.tipo === 'copar').map(f => ({ categoria: coefKey(f.categoria), coef: f.despues, actualizado_en: ahora }));
        if (cp.length) { const { error } = await sb.from('rrhh_copar_coef').upsert(cp, { onConflict: 'categoria' }); if (error) throw new Error('copar: ' + error.message + ' (¿tu usuario puede editar «Copar»?)'); }
        est.leido = null; est.cmp = []; $('es-panel').innerHTML = ''; await cargar(); msg('Listo: se cargaron <b>' + act.length + '</b> valores desde el Excel.', 'ok');
      } catch (e) { m.className = 'est mal'; m.textContent = 'No se pudo guardar: ' + e.message; }
    }

    /* ---------- actualizar ---------- */
    function abrirActualizar() {
      const g = est.grupo, ult = ultimoMes(g); if (!ult) { msg('No hay una escala cargada para ' + (g === 'operario' ? 'operarios' : 'administrativos') + ': cargala primero con «Cargar escalas desde Excel…».', 'av'); return; }
      const w = G.ventanaIpc(est.idx, cierresDe(g).sort((a, b) => a.periodo.localeCompare(b.periodo)).pop() || null), nuevo = G.siguiente(ult), per = w.periodos || [];
      const mesesBase = [...new Set(est.escCat.filter(x => x.grupo === g).map(x => x.periodo))].sort();
      const opts = sel => per.map(p => '<option value="' + p + '"' + (p === sel ? ' selected' : '') + '>' + nomMes(p) + '</option>').join('');
      $('es-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>Actualizar la escala de ${g === 'operario' ? 'operarios' : 'administrativos'}</h3><button type="button" class="btn sec" data-c="cerrar">Cerrar panel</button></div><div class="card-b">
        <div class="barra"><label>Mes nuevo<input type="month" id="ac-mes" value="${nuevo}"></label>
        <label>Calcular sobre<select id="ac-base"><option value="ant">El último mes cargado (${esc(nomMes(ult))})</option><option value="fijo">Un mes base fijo</option></select></label>
        <label id="ac-l-mb" hidden>Mes base<select id="ac-mbase">${mesesBase.map(p => '<option value="' + p + '"' + (p === ult ? ' selected' : '') + '>' + nomMes(p) + '</option>').join('')}</select></label>
        ${g === 'operario' && PU ? '<label>Criterio<select id="ac-crit"><option value="uom">Paritaria UOM</option><option value="ipc">IPC de Compras</option></select></label>' : ''}
        <label id="ac-l-d">IPC desde (mes ya aplicado)<select id="ac-desde">${opts(w.desde)}</select></label>
        <label id="ac-l-h">IPC hasta<select id="ac-hasta">${opts(w.hasta)}</select></label>
        <label>% a aplicar<input type="text" id="ac-pct" size="7" inputmode="decimal"></label>
        <label>Redondeo<input type="text" id="ac-red" size="7" value="${g === 'operario' ? '0,01' : '1000'}" inputmode="decimal"></label>
        <button type="button" class="btn sec" data-c="calcular">Calcular</button></div>
        <p class="nota" id="ac-ipc"></p><div class="est" id="ac-msg"></div><div id="ac-tabla"></div><div id="ac-acc"></div></div></div>`;
      est.alDia = !!w.alDia; if ($('ac-crit') && !PU.pctDeMes(nuevo).cubierto) $('ac-crit').value = 'ipc'; critCambio(); if ($('ac-pct').value) calcular();
      $('es-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    const esUom = () => !!$('ac-crit') && $('ac-crit').value === 'uom';
    /** operarios: el % sale del acta de la paritaria UOM (mismo % para todas las categorías); si no, del IPC */
    function critCambio() {
      const u = esUom(); ['ac-l-d', 'ac-l-h'].forEach(i => { $(i).hidden = u; });
      if (!u) return ipcCambio();
      const r = PU.pctDeMes($('ac-mes').value);
      if (!r.cubierto) { $('ac-pct').value = ''; $('ac-ipc').innerHTML = '<b>Este mes no está en el ' + esc(r.acta) + '.</b> Cuando UOM firme una paritaria nueva, escribí el % de su primer tramo a mano (o elegí el criterio IPC).'; return; }
      $('ac-pct').value = fmt(r.pct * 100, 2);
      $('ac-ipc').innerHTML = '<b>Paritaria UOM (' + esc(r.acta) + '): ' + (r.tramo ? 'este mes arranca un tramo con ' + fmt(r.pct * 100, 2) + ' %' : 'este mes no tiene aumento: los valores se mantienen') + '.</b> UOM aplica el mismo % a todas las categorías (los básicos de la planilla del acta); LIM y los supervisores acompañan con ese mismo %. Es una propuesta: podés cambiar el % o cada valor. Si el acta fija el aumento sobre un mes base (por ejemplo «3 % sobre julio»), elegí «Un mes base fijo» y escribí el % acumulado desde ese mes.';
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
      const ult = ultimoMes(g), baseFija = !!$('ac-base') && $('ac-base').value === 'fijo';
      if (baseFija && !($('ac-mbase').value < mes)) { m.className = 'est mal'; m.textContent = 'El mes base tiene que ser anterior al mes nuevo.'; return; }
      const r = H.proponerMes({ escCat: est.escCat, adic: est.adic, grupo: g, mes, pct: pct / 100, unidad: red > 0 ? red : 0, base: 'mes', mesBase: baseFija ? $('ac-mbase').value : ult });
      est.prop = { grupo: g, mes, pct, red: red > 0 ? red : (g === 'operario' ? 0.01 : 1000), filas: r.filas, fuente: r.fuente };
      if (r.sinFuente.length) { m.className = 'est av'; m.textContent = 'Sin valor en ' + nomMes(r.fuente) + ' (no se calculan): ' + r.sinFuente.join(', '); }
      const op = g === 'operario', d = 2, inp = (k, c, v) => '<input type="text" data-k="' + k + '" data-cat="' + attr(c) + '" value="' + fmt(v, d) + '" size="10" style="text-align:right" inputmode="decimal">';
      const cols = [{ k: 'categoria', titulo: 'Categoría', tipo: 'txt', sticky: true, min: 70, fijo: true }]
        .concat(op ? [{ k: 'anterior', titulo: nomMes(r.fuente), tipo: 'n', min: 70, texto: f => fmt(f.anterior, d) }, { k: 'valor_hora', titulo: 'Nuevo\nvalor hora', tipo: 'n', min: 90, valor: f => f.valor_hora, texto: f => fmt(f.valor_hora, d), html: f => inp('valor_hora', f.categoria, f.valor_hora) },
          { k: 'adicional', titulo: 'Adicional\npor hora', tipo: 'n', min: 80, valor: f => f.adicional, texto: f => fmt(f.adicional, d), html: f => inp('adicional', f.categoria, f.adicional) }, { k: 'presentismo', titulo: 'Presentismo', tipo: 'n', min: 80, valor: f => f.presentismo, texto: f => fmt(f.presentismo, 2), html: f => inp('presentismo', f.categoria, f.presentismo) }]
          : [{ k: 'anteriorSueldo', titulo: 'Sueldo recibo (neto)\n' + nomMes(r.fuente), tipo: 'n', min: 80, texto: f => fmt(f.anteriorSueldo, 0) }, { k: 'sueldo_recibo', titulo: 'Nuevo sueldo recibo\n(neto)', tipo: 'n', min: 95, valor: f => f.sueldo_recibo, texto: f => fmt(f.sueldo_recibo, 0), html: f => inp('sueldo_recibo', f.categoria, f.sueldo_recibo) },
            { k: 'anteriorCopar', titulo: 'Copar\n' + nomMes(r.fuente), tipo: 'n', min: 80, texto: f => fmt(f.anteriorCopar, 0) }, { k: 'copar', titulo: 'Nuevo\ncopar', tipo: 'n', min: 90, valor: f => f.copar, texto: f => fmt(f.copar, 0), html: f => inp('copar', f.categoria, f.copar) }]);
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
      const mal = filas.filter(f => !(f[campoPrincipal] > 0 || (p.grupo !== 'operario' && f.copar > 0)));   // un administrativo solo en efectivo no tiene sueldo de recibo if (mal.length) { m.className = 'est mal'; m.textContent = 'Revisá los valores nuevos de: ' + mal.map(f => f.categoria).join(', '); return; }
      if (!confirm('Vas a cerrar ' + nomMes(p.mes) + ' de la escala de ' + (p.grupo === 'operario' ? 'operarios' : 'administrativos') + ' con ' + fmt(p.pct, 2) + ' %.\n\nUn mes cerrado ya no se puede modificar. ¿Aprobar?')) return;
      const d = esUom() ? '' : $('ac-desde').value, h = esUom() ? '' : $('ac-hasta').value;
      m.className = 'est'; m.textContent = 'Guardando…';
      const { error } = await sb.rpc('rrhh_escala_cerrar', { p_grupo: p.grupo, p_periodo: p.mes, p_filas: filas, p_pct: p.pct, p_ipc_desde: d ? G.ipcDePeriodo(d) : null, p_ipc_hasta: h ? G.ipcDePeriodo(h) : null, p_redondeo: p.red, p_nota: ($('ac-nota').value || '').trim() || (esUom() ? 'Paritaria UOM · ' + PU.pctDeMes(p.mes).acta : null) });
      if (error) { m.className = 'est mal'; m.textContent = 'No se pudo cerrar: ' + error.message + (/function|schema cache/i.test(error.message) ? ' (¿se corrió sql/rrhh_28_escalas_cierre.sql?)' : ''); return; }
      est.prop = null; $('es-panel').innerHTML = ''; await cargar(); msg('Listo: ' + nomMes(p.mes) + ' quedó aprobado y cerrado.', 'ok');
    }

    $('es-tabs').addEventListener('click', ev => { const b = ev.target.closest('button[data-g]'); if (b) { est.grupo = b.dataset.g; est.meses = est.grupo === 'operario' ? 4 : 2; $('es-panel').innerHTML = ''; est.prop = null; if (est.grupo === 'nqn') { msg(''); nqn.cargar().then(pintar); } else pintar(); } });
    $('es-nqn').addEventListener('click', nqn.click); $('es-nqn').addEventListener('change', nqn.cambio);
    $('es-barra').addEventListener('change', ev => { if (ev.target.id === 'es-campo') { est.campo = ev.target.value; pintar(); } else if (ev.target.id === 'es-meses') { est.meses = Number(ev.target.value); pintar(); } });
    $('es-barra').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.id === 'es-limpiar' && est.grid) { est.grid.limpiarFiltros(); if (est.grid2) est.grid2.limpiarFiltros(); } else if (b.id === 'es-ajustar' && est.grid) { est.grid.ajustar(); if (est.grid2) est.grid2.ajustar(); } else if (b.id === 'es-actualizar') abrirActualizar(); else if (b.id === 'es-cargar') abrirCargar();
      else if (b.id === 'es-xlsx' && est.grid && est.cols) {
        const L = Tabla._logica, aoa = [est.cols.map(c => (c.grupo ? c.grupo.replace(' 🔒', '') + ' ' : '') + L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => est.cols.map(c => L.textoDe(c, f))));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Escala ' + GRUPOS[est.grupo]);
        if (est.grid2 && est.cols2) { const a2 = [est.cols2.map(c => (c.grupo ? c.grupo.replace(' 🔒', '') + ' ' : '') + L.tituloPlano(c.titulo))].concat(est.grid2.filtradas().map(f => est.cols2.map(c => L.textoDe(c, f)))); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), 'ACFA y PRES'); }
        XLSX.writeFile(wb, 'escala_' + est.grupo + '_' + est.campo + '.xlsx');
      }
    });
    $('es-panel').addEventListener('change', ev => { if (ev.target.id === 'cx-iguales') { est.verIguales = ev.target.checked; pintarPrevia(); return; } if (ev.target.id === 'ac-base') { $('ac-l-mb').hidden = $('ac-base').value !== 'fijo'; if ($('ac-pct').value) calcular(); return; } if (ev.target.id === 'ac-mbase') { if ($('ac-pct').value) calcular(); return; } if (ev.target.id === 'ac-crit' || (ev.target.id === 'ac-mes' && esUom())) { critCambio(); if ($('ac-pct').value) calcular(); return; } if (ev.target.id === 'ac-desde' || ev.target.id === 'ac-hasta') { ipcCambio(); if ($('ac-pct').value) calcular(); } });
    $('es-panel').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-c]'); if (!b) return; const c = b.dataset.c;
      if (c === 'cerrar') { $('es-panel').innerHTML = ''; est.prop = null; } else if (c === 'calcular') calcular(); else if (c === 'aprobar') aprobar(); else if (c === 'leerxl') leerExcel(); else if (c === 'aplicarxl') aplicarExcel();
    });
    await cargar();
  }
  root.RRHHVistaEscalas = { montar };
})(typeof self !== 'undefined' ? self : this);
