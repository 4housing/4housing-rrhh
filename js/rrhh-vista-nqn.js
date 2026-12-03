/* ==========================================================================
   RRHH · solapa «Escala Neuquén» de Escalas: los conceptos de la escala de los jornalizados de Neuquén (recibo por hora y efectivo por día) mes a mes con su % de variación,
   y la carga del histórico desde el Excel de RRHH («Resumen Quincenal») con vista previa.
   Se monta desde la pantalla de Escalas: RRHHVistaNqn.crear({ sb, esc, XLSX, Tabla, Nqn, puedeEditar, $: id => elemento, msg }).
   Necesita sql/rrhh_32_escala_nqn.sql. Ver y editar: sección «costos». Los totales de cada quincena liquidada no se cargan acá: esta solapa es de escalas, no de liquidaciones.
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
    const est = { meses: [], quin: [], leido: null, cmp: [], verIguales: false, ok: true, cuantos: 3 };

    async function cargar() {
      try {
        est.meses = (await traer(sb, 'rrhh_escala_nqn', ['periodo'])).map(x => Object.assign({}, x, { jornal_efectivo: num(x.jornal_efectivo), hora_recibo: num(x.hora_recibo), mejora_hora: num(x.mejora_hora), presentismo_quincena: num(x.presentismo_quincena), recibo_quincenal_ref: num(x.recibo_quincenal_ref), efectivo_quincenal_ref: num(x.efectivo_quincenal_ref) }));
        est.ok = true;
      } catch (e) { est.ok = false; est.meses = []; est.quin = []; msg('No se pudo leer la escala de NQN: ' + esc(e.message) + ' ¿Se corrió <b>sql/rrhh_32_escala_nqn.sql</b> en Supabase?', 'av'); }
    }

    const r2h = x => Math.round(x * 100 + 1e-7) / 100;   // redondeo a centavos como Tango (0,5 sube)
    /** Los conceptos de la escala: cada uno es una fila y cada mes una columna (como en Operarios y Administrativos). Son escalas, no liquidaciones reales. */
    const FILAS = [
      { liq: 'Recibo', cod: '1000', concepto: 'Hora Jornalizados (UOM)', unidad: 'hora', v: m => m.hora_recibo },
      { liq: 'Recibo', cod: '1100', concepto: 'Descanso Art-20 (6,25 %)', unidad: 'hora', v: m => m.hora_recibo == null ? null : r2h(m.hora_recibo * N.DESCANSO) },
      { liq: 'Recibo', cod: '1102', concepto: 'Hs Desc. Adicional (6,25 %)', unidad: 'hora', v: m => m.hora_recibo == null ? null : r2h(m.hora_recibo * N.DESCANSO) },
      { liq: 'Recibo', cod: '1600', concepto: 'Mejora a cuenta de aumentos', unidad: 'hora', v: m => m.mejora_hora },
      { liq: 'Recibo', cod: '', concepto: 'Hora con descansos y mejora', unidad: 'hora', v: m => m.hora_recibo == null ? null : r2h(m.hora_recibo * (1 + 2 * N.DESCANSO) + (m.mejora_hora || 0)) },
      { liq: 'Recibo', cod: '3000', concepto: 'Hora extra al 50 %', unidad: 'hora', v: m => m.hora_recibo == null ? null : r2h(m.hora_recibo * 1.5) },
      { liq: 'Recibo', cod: '1550', concepto: 'Presentismo', unidad: 'quincena', v: m => m.presentismo_quincena },
      { liq: 'Efectivo', cod: '55011', concepto: 'Jornal efectivo', unidad: 'día', v: m => m.jornal_efectivo },
      { liq: 'Efectivo', cod: '', concepto: 'Valor hora efectivo', unidad: 'hora', v: m => m.jornal_efectivo == null ? null : r2h(m.jornal_efectivo / N.HS_DIA) },
      { liq: 'Efectivo', cod: '', concepto: 'Hora extra 50 % efectivo', unidad: 'hora', v: m => m.jornal_efectivo == null ? null : r2h(m.jornal_efectivo / N.HS_DIA * 1.5) }];

    function pintar() {
      const el = $('es-nqn'), todos = [...est.meses].sort((a, b) => a.periodo < b.periodo ? -1 : 1), pers = est.cuantos > 0 ? todos.slice(-est.cuantos) : todos;
      el.innerHTML = '<div class="barra"><label>Meses<select id="nq-meses">' + [[3, 'Últimos 3'], [6, 'Últimos 6'], [12, 'Últimos 12'], [0, 'Todos']].map(o => '<option value="' + o[0] + '"' + (o[0] === est.cuantos ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>'
        + '<button type="button" class="btn sec" data-n="xlsx">Exportar a Excel</button>' + (puedeEditar ? '<button type="button" class="btn" data-n="cargar">Cargar histórico desde Excel…</button>' : '') + '</div>'
        + '<div id="nq-t1" class="es-centro"></div><div id="nq-panel"></div>'
        + '<p class="nota"><b>Cómo leerlo:</b> cada fila es un concepto de la escala y cada mes tiene su valor y el <b>%</b> que subió contra el mes anterior. Los jornalizados de Neuquén se liquidan en dos partes: el <b>recibo</b> (Tango, por hora: la hora UOM más dos descansos de 6,25 % cada uno, la mejora «a cuenta de futuros aumentos» por hora y el presentismo por quincena) y el <b>efectivo</b> (jornal por día; en Tango figura como «Copar. Neuquén»). '
        + 'Son <b>escalas</b>, no liquidaciones: los importes reales de cada quincena no se muestran acá. Los valores son los del mes (el mayor liquidado en él: si el aumento llegó con retroactivo, rige el nuevo). Los sábados, domingos y feriados se definen más adelante.</p>';
      const cols = [{ k: 'liq', titulo: 'Liqui-\ndación', tipo: 'txt', cls: 'izq', sticky: true, min: 66, fijo: true, texto: f => f.liq, valor: f => f.liq },
        { k: 'cod', titulo: 'Código\nTango', tipo: 'txt', cls: 'izq', sticky: true, min: 60, fijo: true, texto: f => f.cod, valor: f => f.cod },
        { k: 'concepto', titulo: 'Concepto', tipo: 'txt', cls: 'izq', sticky: true, min: 190, fijo: true, texto: f => f.concepto, valor: f => f.concepto },
        { k: 'unidad', titulo: 'Unidad', tipo: 'txt', cls: 'izq', min: 66, fijo: true, texto: f => f.unidad, valor: f => f.unidad }];
      const valorDe = (f, per) => { const m = todos.find(x => x.periodo === per); return m ? f.v(m) : null; };
      const pctDe = (f, per) => { const i = todos.findIndex(x => x.periodo === per), a = valorDe(f, per), b = i > 0 ? valorDe(f, todos[i - 1].periodo) : null; return a != null && b ? a / b - 1 : null; };
      pers.forEach((m, ip) => {
        const a = 'mes' + (ip % 2 ? 'b' : 'a'), base = { grupo: aaaamm(m.periodo), grupoCls: a, fijo: true, tipo: 'n' };
        cols.push(Object.assign({ k: m.periodo, cls: a + ' mini', titulo: 'Valor', min: 92, valor: f => valorDe(f, m.periodo), texto: f => mon(valorDe(f, m.periodo)) }, base),
          Object.assign({ k: m.periodo + '%', cls: a, titulo: '%', min: 62, valor: f => pctDe(f, m.periodo), texto: f => pc(pctDe(f, m.periodo)) }, base));
      });
      est.c1 = cols; est.g1 = Tabla.crear({ el: $('nq-t1'), id: 'escala-neuquen-v1', compacta: true, columnas: cols, esc, pie: rows => ['TOTAL · ' + rows.length, 'conceptos'].concat(cols.slice(2).map(() => '')) });
      est.g1.render(FILAS);
      if (!est.meses.length && est.ok) msg('Todavía no hay escala de Neuquén cargada: usá «Cargar histórico desde Excel…».', 'av');
    }

    /* ---------- cargar el histórico desde el Excel de RRHH (con vista previa) ---------- */
    function abrirCargar() {
      $('nq-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>Cargar el histórico de la escala de Neuquén desde el Excel</h3><button type="button" class="btn sec" data-n="cerrar">Cerrar panel</button></div><div class="card-b">
        <p class="nota" style="margin-top:0">Elegí el Excel de jornalizados (hoja <b>«Resumen Quincenal»</b> y, si está, <b>«Hoja1»</b> con la base) o el de la liquidación del año de Tango (hojas <b>«NQN An 4H»</b> y <b>«NQN An OC»</b>); podés cargar uno y después el otro. Se lee en tu navegador y primero te muestro qué cambiaría; no se guarda nada hasta que apretás Aplicar. Del detalle por empleado solo se cuenta cuántas personas hay en cada quincena; de la liquidación solo se leen período, concepto y valores (ni nombres, ni legajos, ni C.U.I.L.).</p>
        <div class="barra"><label>Excel de Neuquén<input type="file" id="nq-f" accept=".xlsx,.xls"></label><button type="button" class="btn" data-n="leer">Leer y comparar</button></div><div id="nq-prev" style="margin-top:10px"></div></div></div>`;
      $('nq-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    async function leer() {
      const f = $('nq-f').files[0], pv = $('nq-prev'); if (!f) { pv.innerHTML = '<div class="est mal">Elegí el archivo.</div>'; return; }
      pv.innerHTML = '<div class="est">Leyendo…</div>';
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false }), hoja = re => { const n = wb.SheetNames.find(x => re.test(x.toLowerCase().trim())); return n ? XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }) : null; };
        const h = new Date(), hoy = h.getFullYear() + '-' + String(h.getMonth() + 1).padStart(2, '0');
        const resumen = hoja(/^resumen quincenal/), rec = hoja(/^nqn an 4h/), oc = hoja(/^nqn an oc/);
        const L = N.unir(resumen ? N.leer(resumen, hoja(/^hoja1$/), hoy) : null, rec || oc ? N.leerLiquidacion(rec, oc, hoy) : null);
        if (!resumen && !rec && !oc) L.errores.push('No encuentro ninguna hoja conocida: «Resumen Quincenal» (jornales y quincenas) o «NQN An 4H» / «NQN An OC» (liquidación de Tango). Hojas del archivo: ' + wb.SheetNames.join(', ') + '.');
        if (L.errores.length) { pv.innerHTML = '<div class="est mal">' + L.errores.map(esc).join('<br>') + '</div>'; return; }
        L.quincenas = [];   // los totales de cada quincena son liquidaciones reales, no escala: no se cargan acá
        est.leido = L; est.cmp = N.comparar(L, { meses: est.meses, quincenas: est.quin }); previa();
      } catch (e) { pv.innerHTML = '<div class="est mal">No pude leer el archivo: ' + esc(e.message) + '</div>'; }
    }
    const CAMPOS = { jornal_efectivo: 'Jornal efectivo', hora_recibo: 'Hora recibo', mejora_hora: 'Mejora por hora', presentismo_quincena: 'Presentismo quincena', recibo_quincenal_ref: 'Recibo ref. quincena', efectivo_quincenal_ref: 'Efectivo ref. quincena', dias: 'Días hábiles', jornal_base: 'Jornal aplicado', neto_recibo: 'Neto recibo', neto_efectivo: 'Neto efectivo', personas: 'Personas' }, ESTADOS = { nuevo: 'Nuevo', cambia: 'Cambia', igual: 'Igual' };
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
      const pe0 = (L.meses.find(m => m.jornal_efectivo != null) || {}).periodo;
      const meses = L.meses.filter(x => cam.has('mes|' + x.periodo)).map(x => { const o = pm.get(x.periodo) || {}, pick = k => (x[k] != null ? x[k] : (o[k] == null ? null : o[k]));
        const r = { periodo: x.periodo, jornal_efectivo: pick('jornal_efectivo'), hora_recibo: pick('hora_recibo'), mejora_hora: pick('mejora_hora'), presentismo_quincena: pick('presentismo_quincena'), actualizado_en: ahora };
        if (pe0 === x.periodo && L.base) { r.recibo_quincenal_ref = L.base.recibo; r.efectivo_quincenal_ref = L.base.efectivo; } else { r.recibo_quincenal_ref = o.recibo_quincenal_ref == null ? null : o.recibo_quincenal_ref; r.efectivo_quincenal_ref = o.efectivo_quincenal_ref == null ? null : o.efectivo_quincenal_ref; } return r; });
      const quin = L.quincenas.filter(q => cam.has('quincena|' + q.periodo + ' ' + q.quincena + 'Q')).map(q => ({ periodo: q.periodo, quincena: q.quincena, dias: q.dias, jornal_base: q.jornal_base, neto_recibo: q.neto_recibo, neto_efectivo: q.neto_efectivo, personas: q.personas || null, actualizado_en: ahora }));
      try {
        if (meses.length) { const { error } = await sb.from('rrhh_escala_nqn').upsert(meses, { onConflict: 'periodo' }); if (error) throw new Error('escala: ' + error.message); }
        for (let i = 0; i < quin.length; i += 200) { const { error } = await sb.from('rrhh_escala_nqn_quincena').upsert(quin.slice(i, i + 200), { onConflict: 'periodo,quincena' }); if (error) throw new Error('quincenas: ' + error.message); }
        est.leido = null; est.cmp = []; await cargar(); pintar(); msg('Listo: se cargaron <b>' + meses.length + '</b> meses y <b>' + quin.length + '</b> quincenas de NQN.', 'ok');
      } catch (e) { m.className = 'est mal'; m.textContent = 'No se pudo guardar: ' + e.message; }
    }
    function exportar() {
      if (!est.g1) return; const L = Tabla._logica;
      const aoa = [est.c1.map(c => (c.grupo ? c.grupo + ' ' : '') + L.tituloPlano(c.titulo))].concat(est.g1.filtradas().map(f => est.c1.map(c => L.textoDe(c, f))));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Escala Neuquén'); XLSX.writeFile(wb, 'escala_neuquen.xlsx');
    }
    function cambio(ev) { if (ev.target.id === 'nq-meses') { est.cuantos = Number(ev.target.value); pintar(); } }
    function click(ev) {
      const b = ev.target.closest('button[data-n]'); if (!b) return; const n = b.dataset.n;
      if (n === 'cargar') abrirCargar(); else if (n === 'leer') leer(); else if (n === 'aplicar') aplicar(); else if (n === 'cerrar') { $('nq-panel').innerHTML = ''; est.leido = null; }
      else if (n === 'xlsx') exportar();
    }
    return { cargar, pintar, click, cambio };
  }
  root.RRHHVistaNqn = { crear };
})(typeof self !== 'undefined' ? self : this);
