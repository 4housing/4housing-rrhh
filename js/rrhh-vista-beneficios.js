/* ==========================================================================
   RRHH · pantalla «Beneficios»: Combo Hogar, cochera y los que se agreguen. Valor del mes por beneficio y una casilla por persona de quién lo usó.
   Se monta con RRHHVistaBeneficios.montar({ sb, $main, esc, PERM, XLSX, Ben: RRHHBeneficios, Tabla, titulo }). Sección «costos». Necesita sql/rrhh_52_beneficios.sql.
   El impacto de cada persona (negativo = se le descuenta de su valor a pagar, copar o bonos) se muestra y se exporta; todavía no se resta solo en ninguna otra pantalla.
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), mmy = m => String(m).split('-').reverse().join('/');
  const ars = n => (n == null || !isFinite(n) ? '' : Math.round(n).toLocaleString('es-AR'));
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  async function traerTodo(sb, tabla, columnas, orden) {
    const out = [];
    for (let d = 0; ; d += 1000) {
      const { data, error } = await orden.reduce((x, c) => x.order(c), sb.from(tabla).select(columnas)).range(d, d + 999); if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Ben: B, Tabla, titulo } = ctx;
    titulo('Beneficios', 'Combo Hogar, cochera y otros: valor del mes y quién lo usó');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver los beneficios hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const $ = id => document.getElementById(id), puede = PERM.editar.has('costos'), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { beneficios: [], valores: [], usos: [], emp: [], mes: mesHoy, res: null, grid: null, sucio: false };
    $main.innerHTML = '<div class="barra"><label>Mes <select id="be-mes"></select></label><span class="sp"></span>'
      + (puede ? '<button type="button" class="btn" id="be-guardar" disabled>Guardar mes</button>' : '') + '<button type="button" class="btn sec" id="be-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="be-msg" style="margin:8px 0"></div><div id="be-vals"></div>'
      + (puede ? '<div class="barra" style="margin:6px 0"><input id="be-nuevo-n" type="text" maxlength="60" placeholder="Nuevo beneficio (ej. Gimnasio)" style="min-width:200px"> <select id="be-nuevo-s"><option value="-1">Se descuenta a la persona</option><option value="1">Es a favor de la persona</option></select> <button type="button" class="btn sec" id="be-nuevo-b">Agregar beneficio</button></div>' : '')
      + '<div id="be-tabla"></div>'
      + '<p class="nota">Cada beneficio tiene un valor por mes y una casilla por persona. <b>Se descuenta</b> (Combo Hogar) resta del valor a pagar de la persona (copar o bonos); <b>a favor</b> (cochera) suma. '
      + 'Un mes sin guardar muestra como propuesta el valor y las casillas del último mes guardado: hay que tocar «Guardar mes» para que valga. El impacto es solo informativo: todavía no se descuenta solo en las otras pantallas.</p>';
    const msg = (t, c) => { const e = $('be-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const marcarSucio = v => { est.sucio = v; const b = $('be-guardar'); if (b) b.disabled = !v; if (v) msg('Hay cambios sin guardar en ' + mmy(est.mes) + '.', 'warn'); };

    function meses() {
      const s = new Set([mesHoy, est.mes]); est.valores.forEach(v => s.add(v.periodo));
      for (let i = 0, d = new Date(hoy.getFullYear(), hoy.getMonth(), 1); i < 18; i++, d.setMonth(d.getMonth() - 1)) s.add(d.getFullYear() + '-' + pad(d.getMonth() + 1));
      return [...s].sort().reverse();
    }
    function pintarMeses() { $('be-mes').innerHTML = meses().map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join(''); }
    async function cargar() {
      msg('Cargando…');
      try {
        est.beneficios = await traerTodo(sb, 'rrhh_beneficio', 'id,nombre,signo,activo,orden', ['orden', 'id']);
        est.valores = await traerTodo(sb, 'rrhh_beneficio_mes', 'beneficio_id,periodo,valor', ['periodo', 'beneficio_id']);
        est.usos = await traerTodo(sb, 'rrhh_beneficio_uso', 'beneficio_id,periodo,legajo', ['periodo', 'beneficio_id', 'legajo']);
        est.emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo', ['legajo']);
      } catch (e) { msg('No pude cargar: ' + e.message + ' (¿ya corriste sql/rrhh_52_beneficios.sql?)', 'mal'); return; }
      pintarMeses(); recalcular(); marcarSucio(false); msg('');
    }
    function recalcular() { est.res = B.armar({ periodo: est.mes, beneficios: est.beneficios, valores: est.valores, usos: est.usos, emp: est.emp }); pintar(); }

    function pintarValores() {
      const r = est.res;
      $('be-vals').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:2"><b>' + mmy(est.mes) + '</b>'
        + (r.beneficios.length ? r.beneficios.map(b => ' · <label>' + esc(b.nombre) + ' <span style="color:#5f6368">(' + (b.signo < 0 ? 'se descuenta' : 'a favor') + ')</span> $ <input type="number" min="0" step="0.01" data-bv="' + b.id + '" value="' + b.valor + '" style="width:110px"' + (puede ? '' : ' disabled') + '></label>'
          + (b.guardado ? '' : ' <span style="color:#a15c00" title="' + esc(b.base ? 'Propuesta con el valor de ' + mmy(b.base) : 'No hay valor de ningún mes anterior') + '">●</span>')).join('') : ' · No hay beneficios cargados.')
        + '<br><b>Impacto total:</b> $ ' + ars(r.totales.impacto) + r.beneficios.map(b => ' · ' + esc(b.nombre) + ': $ ' + ars(r.totales.porBeneficio[b.id])).join('')
        + r.avisos.map(a => '<br><span style="color:#a15c00">⚠ ' + esc(a) + '</span>').join('') + '</div></div>';
    }
    function pintar() {
      const r = est.res; pintarValores();
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 50, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 116, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.legajo + ' · ' + (f.nombre || 'sin padrón')) + '">' + esc(corto(f.nombre) || '(sin padrón)') + '</span>', valor: f => f.nombre }];
      for (const b of r.beneficios) cols.push({ k: 'b' + b.id, titulo: b.nombre.replace(/ /, '\n'), cls: 'izq', min: 74, texto: f => (f.marcas[b.id] ? 'Sí' : 'No'), valor: f => (f.marcas[b.id] ? 1 : 0),
        html: f => '<input type="checkbox" data-bf="' + b.id + '" data-l="' + f.legajo + '"' + (f.marcas[b.id] ? ' checked' : '') + (puede ? '' : ' disabled') + ' title="' + esc(b.nombre) + '">' });
      cols.push({ k: 'impacto', titulo: 'Impacto\n$', tipo: 'n', min: 84, texto: f => ars(f.impacto), valor: f => f.impacto });
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('be-tabla'), id: 'beneficios-v1', columnas: cols, esc, compacta: true, vacio: 'No hay personas en el padrón.',
        pie: rows => ['', 'TOTAL · ' + rows.length + ' pers.'].concat(r.beneficios.map(b => String(rows.filter(f => f.marcas[b.id]).length)), [ars(rows.reduce((s, f) => s + f.impacto, 0))]) });
      est.grid.render(r.filas);
    }

    $('be-mes').addEventListener('change', async ev => {
      if (est.sucio && !confirm('Hay cambios sin guardar en ' + mmy(est.mes) + '. Si cambiás de mes se pierden. ¿Seguir?')) { ev.target.value = est.mes; return; }
      est.mes = ev.target.value; recalcular(); marcarSucio(false); msg('');
    });
    $('be-vals').addEventListener('change', ev => {
      const id = ev.target.dataset && ev.target.dataset.bv; if (!id || !puede) return;
      const b = est.res.beneficios.find(x => String(x.id) === id), v = Number(ev.target.value);
      if (!Number.isFinite(v) || v < 0) { ev.target.value = b.valor; return; }
      b.valor = Math.round(v * 100) / 100; b.guardado = false; est.res.filas.forEach(f => { f.impacto = B.impactoDe(f.marcas, est.res.beneficios); });
      est.res.totales.porBeneficio[b.id] = Math.round(est.res.filas.filter(f => f.marcas[b.id]).length * b.valor * b.signo * 100) / 100;
      est.res.totales.impacto = Math.round(est.res.filas.reduce((s, f) => s + f.impacto, 0) * 100) / 100; pintar(); marcarSucio(true);
    });
    $('be-tabla').addEventListener('change', ev => {
      const t = ev.target, id = t.dataset && t.dataset.bf; if (!id || !puede) return;
      const f = est.res.filas.find(x => String(x.legajo) === t.dataset.l); if (!f) return;
      f.marcas[id] = t.checked; f.impacto = B.impactoDe(f.marcas, est.res.beneficios);
      const b = est.res.beneficios.find(x => String(x.id) === id); b.guardado = false;
      est.res.totales.porBeneficio[b.id] = Math.round(est.res.filas.filter(x => x.marcas[b.id]).length * b.valor * b.signo * 100) / 100;
      est.res.totales.impacto = Math.round(est.res.filas.reduce((s, x) => s + x.impacto, 0) * 100) / 100; pintar(); marcarSucio(true);
    });
    if (puede) {
      $('be-guardar').addEventListener('click', async () => {
        const g = B.paraGuardar(est.res, est.mes), ids = g.valores.map(v => v.beneficio_id); if (!ids.length) return;
        msg('Guardando…'); $('be-guardar').disabled = true;
        try {
          let e = (await sb.from('rrhh_beneficio_mes').upsert(g.valores, { onConflict: 'beneficio_id,periodo' })).error; if (e) throw e;
          e = (await sb.from('rrhh_beneficio_uso').delete().eq('periodo', est.mes).in('beneficio_id', ids)).error; if (e) throw e;
          for (let i = 0; i < g.usos.length; i += 500) { e = (await sb.from('rrhh_beneficio_uso').insert(g.usos.slice(i, i + 500))).error; if (e) throw e; }
        } catch (e) { msg('No pude guardar: ' + e.message + '. Volvé a tocar «Guardar mes» (los tildes se reescriben completos).', 'mal'); $('be-guardar').disabled = false; return; }
        await cargar(); msg('Guardado ' + mmy(est.mes) + '.', 'ok');
      });
      $('be-nuevo-b').addEventListener('click', async () => {
        const n = $('be-nuevo-n').value.trim(); if (!n) { msg('Escribí el nombre del beneficio.', 'warn'); return; }
        if (est.sucio && !confirm('Hay cambios sin guardar; al agregar el beneficio se pierden. ¿Seguir?')) return;
        const { error } = await sb.from('rrhh_beneficio').insert({ nombre: n, signo: Number($('be-nuevo-s').value), orden: est.beneficios.length + 1 });
        if (error) { msg('No pude agregarlo: ' + (/duplicate|unique/i.test(error.message) ? 'ya existe un beneficio con ese nombre.' : error.message), 'mal'); return; }
        await cargar(); msg('Beneficio «' + n + '» agregado. Poné su valor y tildá a las personas.', 'ok');
      });
    }
    $('be-xlsx').addEventListener('click', () => {
      if (!est.grid) return; const bs = est.res.beneficios, filas = est.grid.filtradas();
      const aoa = [['Legajo', 'Persona'].concat(bs.map(b => b.nombre), ['Impacto $'])].concat(filas.map(f => [f.legajo, f.nombre].concat(bs.map(b => (f.marcas[b.id] ? 'Sí' : 'No')), [f.impacto])));
      aoa.push(['', 'Valor del mes (' + est.mes + ')'].concat(bs.map(b => b.signo * b.valor), ['']));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Beneficios'); XLSX.writeFile(wb, 'beneficios_' + est.mes + '.xlsx');
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaBeneficios = api;
})(typeof self !== 'undefined' ? self : this);
