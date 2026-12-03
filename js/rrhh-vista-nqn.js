/* ==========================================================================
   RRHH · solapa «NQN» de Escalas: el jornal de los jornalizados de Neuquén mes a mes (efectivo, valor hora, hora extra, quincena de 10/11/12 días),
   los totales de cada quincena liquidada y la carga del histórico desde el Excel de RRHH («Resumen Quincenal») con vista previa.
   Se monta desde la pantalla de Escalas: RRHHVistaNqn.crear({ sb, esc, XLSX, Tabla, Nqn, puedeEditar, $: id => elemento, msg }).
   Necesita sql/rrhh_32_escala_nqn.sql. Ver y editar: sección «costos». El recibo no es una escala: sale de la liquidación de Tango.
   ========================================================================== */
(function (root) {
  'use strict';
  const fmt = (n, d) => n == null || !Number.isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const mon = v => v == null || !Number.isFinite(v) ? '' : '$' + fmt(v, 2);
  const pc = v => v == null ? '' : (Math.round(v * 10000) > 0 ? '+' : '') + fmt(Math.round(v * 10000) === 0 ? 0 : v * 100, 2) + '%';
  const aaaamm = p => p.replace('-', '');
  async function traer(sb, tabla, orden) {
    const out = [];
    for (let d = 0; ; d += 1000) { const { data, error } = await orden.reduce((x, c) => x.order(c), sb.from(tabla).select('*')).range(d, d + 999); if (error) throw new Error(tabla + ': ' + error.message); out.push(...(data || [])); if (!data || data.length < 1000) break; }
    return out;
  }
  const num = x => x == null ? null : Number(x);

  function crear(ctx) {
    const { sb, esc, XLSX, Tabla, Nqn: N, puedeEditar, $, msg } = ctx;
    const est = { meses: [], quin: [], leido: null, cmp: [], verIguales: false, ok: true };

    async function cargar() {
      try {
        est.meses = (await traer(sb, 'rrhh_escala_nqn', ['periodo'])).map(x => Object.assign({}, x, { jornal_efectivo: num(x.jornal_efectivo), recibo_quincenal_ref: num(x.recibo_quincenal_ref), efectivo_quincenal_ref: num(x.efectivo_quincenal_ref) }));
        est.quin = (await traer(sb, 'rrhh_escala_nqn_quincena', ['periodo', 'quincena'])).map(x => ({ periodo: x.periodo, quincena: x.quincena, dias: num(x.dias), jornal_base: num(x.jornal_base), neto_recibo: num(x.neto_recibo), neto_efectivo: num(x.neto_efectivo), personas: num(x.personas) }));
        est.ok = true;
      } catch (e) { est.ok = false; est.meses = []; est.quin = []; msg('No se pudo leer la escala de NQN: ' + esc(e.message) + ' ¿Se corrió <b>sql/rrhh_32_escala_nqn.sql</b> en Supabase?', 'av'); }
    }

    function pintar() {
      const el = $('es-nqn');
      el.innerHTML = '<div class="barra"><button type="button" class="btn sec" data-n="xlsx">Exportar a Excel</button>'
        + (puedeEditar ? '<button type="button" class="btn" data-n="cargar">Cargar histórico desde Excel…</button>' : '') + '</div>'
        + '<h3 style="margin:10px 0 6px;font-size:14px">Escala mensual (por día, base de ' + N.DIAS_BASE + ' días por quincena)</h3><div id="nq-t1" class="es-centro"></div>'
        + '<h3 style="margin:18px 0 6px;font-size:14px">Quincenas liquidadas</h3><div id="nq-t2" class="es-centro"></div><div id="nq-panel"></div>'
        + '<p class="nota"><b>Cómo leerlo:</b> el <b>jornal efectivo</b> es el de la escala y sube con la paritaria UOM; valor hora = jornal ÷ 8, hora extra al 50 % = valor hora × 1,5 y la quincena de 10/11/12 días es jornal × días. '
        + 'El <b>recibo no es una escala</b>: lo liquida Tango y cambia con ausencias, adelantos y extras; por eso se muestra el <b>promedio por persona y por día</b> de lo liquidado, solo como referencia. El recibo de referencia de partida (base de 11 días) se carga en el primer mes. Son totales por quincena: no se guarda nada por persona.</p>';
      const vm = N.variaciones(est.meses.filter(m => m.jornal_efectivo != null), 'jornal_efectivo'), pctJ = new Map(vm.map(x => [x.periodo, x.pct]));
      // recibo por persona y día de cada mes = Σ neto recibo ÷ Σ (personas × días) de sus quincenas (solo las que tienen personas y días)
      const porMes = new Map();
      for (const q of est.quin) if (q.personas && q.dias && q.neto_recibo != null) { const a = porMes.get(q.periodo) || { r: 0, e: 0, pd: 0 }; a.r += q.neto_recibo; a.e += q.neto_efectivo || 0; a.pd += q.personas * q.dias; porMes.set(q.periodo, a); }
      const recMes = p => porMes.has(p) ? porMes.get(p).r / porMes.get(p).pd : null, efMes = p => porMes.has(p) ? porMes.get(p).e / porMes.get(p).pd : null;
      const pctMes = (f, p) => { const ps = [...porMes.keys()].sort(), i = ps.indexOf(p); if (i < 1) return null; const a = f(p), b = f(ps[i - 1]); return a != null && b ? a / b - 1 : null; };
      const filas1 = est.meses.map(m => { const d = N.derivar(m.jornal_efectivo); return Object.assign({}, m, d); }).sort((a, b) => a.periodo < b.periodo ? 1 : -1);
      const c1 = [
        { k: 'mes', titulo: 'Mes', tipo: 'txt', cls: 'izq', sticky: true, min: 64, fijo: true, texto: f => aaaamm(f.periodo), valor: f => f.periodo },
        { k: 'j', titulo: 'Jornal\nefectivo', tipo: 'n', min: 96, fijo: true, valor: f => f.jornal_efectivo, texto: f => mon(f.jornal_efectivo) },
        { k: 'pj', titulo: '% jornal\nefectivo', tipo: 'n', min: 70, fijo: true, valor: f => pctJ.get(f.periodo), texto: f => pc(pctJ.get(f.periodo)) },
        { k: 'vh', titulo: 'Valor\nhora', tipo: 'n', min: 84, fijo: true, valor: f => f.valor_hora, texto: f => mon(f.valor_hora) },
        { k: 'he', titulo: 'Hora extra\n50 %', tipo: 'n', min: 84, fijo: true, valor: f => f.hora_extra_50, texto: f => mon(f.hora_extra_50) },
        { k: 'q10', titulo: 'Quincena\n10 días', tipo: 'n', min: 96, fijo: true, valor: f => f.q10, texto: f => mon(f.q10) },
        { k: 'q11', titulo: 'Quincena\n11 días', tipo: 'n', min: 96, fijo: true, valor: f => f.q11, texto: f => mon(f.q11) },
        { k: 'q12', titulo: 'Quincena\n12 días', tipo: 'n', min: 96, fijo: true, valor: f => f.q12, texto: f => mon(f.q12) },
        { k: 'rr', titulo: 'Recibo ref.\nquincena', tipo: 'n', min: 92, fijo: true, valor: f => f.recibo_quincenal_ref, texto: f => mon(f.recibo_quincenal_ref) },
        { k: 'rp', titulo: 'Recibo liquidado\npor persona y día', tipo: 'n', min: 110, fijo: true, valor: f => recMes(f.periodo), texto: f => mon(recMes(f.periodo)) },
        { k: 'prp', titulo: '% recibo\npor día', tipo: 'n', min: 70, fijo: true, valor: f => pctMes(recMes, f.periodo), texto: f => pc(pctMes(recMes, f.periodo)) },
        { k: 'ep', titulo: 'Efectivo liquidado\npor persona y día', tipo: 'n', min: 116, fijo: true, valor: f => efMes(f.periodo), texto: f => mon(efMes(f.periodo)) },
        { k: 'pep', titulo: '% efectivo\npor día', tipo: 'n', min: 70, fijo: true, valor: f => pctMes(efMes, f.periodo), texto: f => pc(pctMes(efMes, f.periodo)) }];
      est.g1 = Tabla.crear({ el: $('nq-t1'), id: 'escala-nqn-mes-v1', compacta: true, columnas: c1, esc, pie: rows => ['TOTAL · ' + rows.length].concat(c1.slice(1).map(() => '')) });
      est.c1 = c1; est.g1.render(filas1);
      const vq = N.variaciones(est.quin.map(q => Object.assign({}, q, { periodo: q.periodo + '-' + q.quincena })), 'jornal_base'), pctQ = new Map(vq.map(x => [x.periodo, x.pct]));
      const pp = (f, k) => f.personas && f.dias && f[k] != null ? f[k] / f.personas / f.dias : null;
      const filas2 = est.quin.map(q => Object.assign({}, q)).sort((a, b) => a.periodo === b.periodo ? b.quincena - a.quincena : a.periodo < b.periodo ? 1 : -1);
      const c2 = [
        { k: 'q', titulo: 'Quincena', tipo: 'txt', cls: 'izq', sticky: true, min: 78, fijo: true, texto: f => aaaamm(f.periodo) + ' ' + f.quincena + 'Q', valor: f => f.periodo + f.quincena },
        { k: 'd', titulo: 'Días\nhábiles', tipo: 'n', min: 58, fijo: true, valor: f => f.dias, texto: f => fmt(f.dias, 0) },
        { k: 'p', titulo: 'Per-\nsonas', tipo: 'n', min: 54, fijo: true, valor: f => f.personas, texto: f => fmt(f.personas, 0) },
        { k: 'j', titulo: 'Jornal\naplicado', tipo: 'n', min: 92, fijo: true, valor: f => f.jornal_base, texto: f => mon(f.jornal_base) },
        { k: 'pj', titulo: '% jornal', tipo: 'n', min: 64, fijo: true, valor: f => pctQ.get(f.periodo + '-' + f.quincena), texto: f => pc(pctQ.get(f.periodo + '-' + f.quincena)) },
        { k: 'nr', titulo: 'Neto recibo\ntotal', tipo: 'n', min: 100, fijo: true, valor: f => f.neto_recibo, texto: f => mon(f.neto_recibo) },
        { k: 'ne', titulo: 'Neto efectivo\ntotal', tipo: 'n', min: 104, fijo: true, valor: f => f.neto_efectivo, texto: f => mon(f.neto_efectivo) },
        { k: 'nt', titulo: 'Total', tipo: 'n', min: 100, fijo: true, valor: f => (f.neto_recibo || 0) + (f.neto_efectivo || 0), texto: f => mon((f.neto_recibo || 0) + (f.neto_efectivo || 0)) },
        { k: 'rd', titulo: 'Recibo por\npersona y día', tipo: 'n', min: 96, fijo: true, valor: f => pp(f, 'neto_recibo'), texto: f => mon(pp(f, 'neto_recibo')) },
        { k: 'ed', titulo: 'Efectivo por\npersona y día', tipo: 'n', min: 100, fijo: true, valor: f => pp(f, 'neto_efectivo'), texto: f => mon(pp(f, 'neto_efectivo')) }];
      const suma = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
      est.g2 = Tabla.crear({ el: $('nq-t2'), id: 'escala-nqn-quincena-v1', compacta: true, columnas: c2, esc, pie: rows => ['TOTAL · ' + rows.length, '', '', '', '', mon(suma(rows, 'neto_recibo')), mon(suma(rows, 'neto_efectivo')), mon(suma(rows, 'neto_recibo') + suma(rows, 'neto_efectivo')), '', ''] });
      est.c2 = c2; est.g2.render(filas2);
      if (!est.meses.length && est.ok) msg('Todavía no hay escala de NQN cargada: usá «Cargar histórico desde Excel…».', 'av');
    }

    /* ---------- cargar el histórico desde el Excel de RRHH (con vista previa) ---------- */
    function abrirCargar() {
      $('nq-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>Cargar el histórico de NQN desde el Excel</h3><button type="button" class="btn sec" data-n="cerrar">Cerrar panel</button></div><div class="card-b">
        <p class="nota" style="margin-top:0">Elegí el Excel de jornalizados (hoja <b>«Resumen Quincenal»</b> y, si está, <b>«Hoja1»</b> con la base). Se lee en tu navegador y primero te muestro qué cambiaría; no se guarda nada hasta que apretás Aplicar. Del detalle por empleado solo se cuenta cuántas personas hay en cada quincena.</p>
        <div class="barra"><label>Excel de NQN<input type="file" id="nq-f" accept=".xlsx,.xls"></label><button type="button" class="btn" data-n="leer">Leer y comparar</button></div><div id="nq-prev" style="margin-top:10px"></div></div></div>`;
      $('nq-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    async function leer() {
      const f = $('nq-f').files[0], pv = $('nq-prev'); if (!f) { pv.innerHTML = '<div class="est mal">Elegí el archivo.</div>'; return; }
      pv.innerHTML = '<div class="est">Leyendo…</div>';
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false }), hoja = re => { const n = wb.SheetNames.find(x => re.test(x.toLowerCase().trim())); return n ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }) : null; };
        const h = new Date(), hoy = h.getFullYear() + '-' + String(h.getMonth() + 1).padStart(2, '0');
        const L = N.leer(hoja(/^resumen quincenal/), hoja(/^hoja1$/), hoy);
        if (L.errores.length) { pv.innerHTML = '<div class="est mal">' + L.errores.map(esc).join('<br>') + '</div>'; return; }
        est.leido = L; est.cmp = N.comparar(L, { meses: est.meses, quincenas: est.quin }); previa();
      } catch (e) { pv.innerHTML = '<div class="est mal">No pude leer el archivo: ' + esc(e.message) + '</div>'; }
    }
    const CAMPOS = { jornal_efectivo: 'Jornal efectivo', recibo_quincenal_ref: 'Recibo ref. quincena', efectivo_quincenal_ref: 'Efectivo ref. quincena', dias: 'Días hábiles', jornal_base: 'Jornal aplicado', neto_recibo: 'Neto recibo', neto_efectivo: 'Neto efectivo', personas: 'Personas' }, ESTADOS = { nuevo: 'Nuevo', cambia: 'Cambia', igual: 'Igual' };
    function previa() {
      const pv = $('nq-prev'), L = est.leido, c = {}; est.cmp.forEach(f => { c[f.estado] = (c[f.estado] || 0) + 1; });
      const aplicables = est.cmp.filter(f => f.estado !== 'igual').length, filas = est.cmp.filter(f => est.verIguales || f.estado !== 'igual');
      const cols = [{ k: 'e', titulo: 'Estado', cls: 'izq', sticky: true, min: 74, fijo: true, texto: f => ESTADOS[f.estado], valor: f => f.estado },
        { k: 't', titulo: 'Qué', cls: 'izq', min: 76, fijo: true, texto: f => f.tabla === 'mes' ? 'Mes' : 'Quincena' },
        { k: 'c', titulo: 'Período', cls: 'izq', min: 84, fijo: true, texto: f => f.clave.replace('-', ''), valor: f => f.clave },
        { k: 'd', titulo: 'Dato', cls: 'izq', min: 130, fijo: true, texto: f => CAMPOS[f.campo] || f.campo },
        { k: 'a', titulo: 'Antes', tipo: 'n', min: 100, fijo: true, valor: f => f.antes, texto: f => fmt(f.antes, 2) },
        { k: 'x', titulo: 'Después', tipo: 'n', min: 100, fijo: true, valor: f => f.despues, texto: f => fmt(f.despues, 2) },
        { k: 'p', titulo: 'Dif. %', tipo: 'n', min: 70, fijo: true, valor: f => f.antes ? f.despues / f.antes - 1 : null, texto: f => f.antes ? pc(f.despues / f.antes - 1) : '' }];
      pv.innerHTML = '<div class="est ' + (aplicables ? 'ok' : '') + '">Leí <b>' + L.meses.length + '</b> meses y <b>' + L.quincenas.length + '</b> quincenas. Contra la app: <b>' + (c.nuevo || 0) + '</b> nuevos, <b>' + (c.cambia || 0) + '</b> cambian, <b>' + (c.igual || 0) + '</b> iguales.'
        + (L.avisos.length ? '<br>' + L.avisos.map(esc).join('<br>') : '') + '</div>'
        + '<div class="barra" style="margin-top:8px"><label style="flex-direction:row;gap:6px"><input type="checkbox" id="nq-iguales"' + (est.verIguales ? ' checked' : '') + '> Mostrar también los iguales</label>' + (aplicables ? '<button type="button" class="btn" data-n="aplicar">Aplicar ' + aplicables + ' cambios</button>' : '') + '</div><div class="est" id="nq-msg" style="margin-top:8px"></div><div id="nq-tabla"></div>';
      Tabla.crear({ el: $('nq-tabla'), id: 'escala-nqn-previa-v1', compacta: true, columnas: cols, esc, filaAttrs: f => f.estado === 'cambia' ? 'style="background:#fbf6e6"' : '', pie: rows => ['TOTAL · ' + rows.length].concat(cols.slice(1).map(() => '')) }).render(filas);
      const ch = $('nq-iguales'); if (ch) ch.addEventListener('change', () => { est.verIguales = ch.checked; previa(); });
    }
    async function aplicar() {
      const m = $('nq-msg'), L = est.leido; const act = est.cmp.filter(f => f.estado !== 'igual'); if (!act.length) return;
      if (!confirm('Se van a guardar ' + act.length + ' valores de la escala de NQN. ¿Aplicar?')) return;
      m.className = 'est'; m.textContent = 'Guardando…'; const ahora = new Date().toISOString();
      const pm = new Map(est.meses.map(x => [x.periodo, x])), pq = new Map(est.quin.map(x => [x.periodo + '|' + x.quincena, x]));
      const cam = new Set(act.map(f => f.tabla + '|' + f.clave));
      const meses = L.meses.filter(x => cam.has('mes|' + x.periodo)).map((x, i) => { const o = pm.get(x.periodo) || {}, r = { periodo: x.periodo, jornal_efectivo: x.jornal_efectivo, actualizado_en: ahora };
        if (L.meses[0].periodo === x.periodo && L.base) { r.recibo_quincenal_ref = L.base.recibo; r.efectivo_quincenal_ref = L.base.efectivo; } else { r.recibo_quincenal_ref = o.recibo_quincenal_ref == null ? null : o.recibo_quincenal_ref; r.efectivo_quincenal_ref = o.efectivo_quincenal_ref == null ? null : o.efectivo_quincenal_ref; } return r; });
      const quin = L.quincenas.filter(q => cam.has('quincena|' + q.periodo + ' ' + q.quincena + 'Q')).map(q => ({ periodo: q.periodo, quincena: q.quincena, dias: q.dias, jornal_base: q.jornal_base, neto_recibo: q.neto_recibo, neto_efectivo: q.neto_efectivo, personas: q.personas || null, actualizado_en: ahora }));
      try {
        if (meses.length) { const { error } = await sb.from('rrhh_escala_nqn').upsert(meses, { onConflict: 'periodo' }); if (error) throw new Error('escala: ' + error.message); }
        for (let i = 0; i < quin.length; i += 200) { const { error } = await sb.from('rrhh_escala_nqn_quincena').upsert(quin.slice(i, i + 200), { onConflict: 'periodo,quincena' }); if (error) throw new Error('quincenas: ' + error.message); }
        est.leido = null; est.cmp = []; await cargar(); pintar(); msg('Listo: se cargaron <b>' + meses.length + '</b> meses y <b>' + quin.length + '</b> quincenas de NQN.', 'ok');
      } catch (e) { m.className = 'est mal'; m.textContent = 'No se pudo guardar: ' + e.message; }
    }
    function exportar() {
      if (!est.g1) return; const L = Tabla._logica, wb = XLSX.utils.book_new();
      const hoja = (g, cols, nom) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([cols.map(c => L.tituloPlano(c.titulo))].concat(g.filtradas().map(f => cols.map(c => L.textoDe(c, f))))), nom);
      hoja(est.g1, est.c1, 'Escala mensual'); hoja(est.g2, est.c2, 'Quincenas'); XLSX.writeFile(wb, 'escala_nqn.xlsx');
    }
    function click(ev) {
      const b = ev.target.closest('button[data-n]'); if (!b) return; const n = b.dataset.n;
      if (n === 'cargar') abrirCargar(); else if (n === 'leer') leer(); else if (n === 'aplicar') aplicar(); else if (n === 'cerrar') { $('nq-panel').innerHTML = ''; est.leido = null; }
      else if (n === 'xlsx') exportar();
    }
    return { cargar, pintar, click };
  }
  root.RRHHVistaNqn = { crear };
})(typeof self !== 'undefined' ? self : this);
