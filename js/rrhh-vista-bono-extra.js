/* ==========================================================================
   RRHH · «Bonos Extra» (solapa de «Bonos de proyecto»): bonos excepcionales por proyecto, pagados por hitos (mes y porcentaje).
   Sub-solapas: «Proyección» (por persona y por mes, de todos los proyectos o de uno) y «Proyectos» (hitos y personas de cada proyecto, editable).
   Se monta con RRHHVistaBonoExtra.montar({ sb, $main, esc, PERM, XLSX, Tabla, Be: RRHHBonoExtra }). Sección «costos». Necesita sql/rrhh_63_bonos_extra.sql.
   El bono de la persona en un hito = base × porcentaje; si se escribe otro importe queda como ajuste. La Liquidación toma lo que cae en cada mes.
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const mesC = m => (m ? MES[Number(m.slice(5, 7)) - 1] + '/' + m.slice(2, 4) : '');                                        // 2026-12 → Dic/26
  const num2 = n => (n == null || !isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const mon = n => (n == null || !isFinite(n) ? '' : '$ ' + num2(n));                                                       // moneda: $ 1.234,56
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  const aMonto = t => { let x = String(t == null ? '' : t).trim().replace(/[$\s]/g, ''); if (x === '') return null; if (x.includes(',')) x = x.replace(/\./g, '').replace(',', '.'); else if (!/^\d+\.\d{1,2}$/.test(x)) x = x.replace(/\./g, ''); const n = Number(x); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null; };
  const pctTxt = f => String(Math.round(Number(f) * 10000) / 100).replace('.', ',');
  const INPUT = 'border:2px solid #1a73e8;border-radius:4px;padding:3px 6px;background:#fff';
  async function traerTodo(sb, tabla, columnas, orden) {
    const out = [];
    for (let d = 0; ; d += 1000) {
      const { data, error } = await orden.reduce((x, c) => x.order(c), sb.from(tabla).select(columnas)).range(d, d + 999); if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla } = ctx, Be = ctx.Be || root.RRHHBonoExtra;
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver los bonos extra hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const $ = id => document.getElementById(id), puede = PERM.editar.has('costos'), hoy = new Date();
    const est = { bonos: [], hitos: [], personas: [], ajustes: [], emp: [], nombres: new Map(), sub: 'proy', sel: null, filtro: '', grid: null };
    $main.innerHTML = '<div class="barra" style="gap:8px"><button type="button" class="btn" data-bs="proy">Proyección</button><button type="button" class="btn sec" data-bs="proyectos">Proyectos</button><span class="sp"></span><button type="button" class="btn sec" id="bx-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="bx-msg" style="margin:8px 0"></div><div id="bx-cab"></div><div id="bx-tabla" class="es-centro lq-compu"></div><div id="bx-pie"></div>';
    const msg = (t, c) => { const e = $('bx-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };

    async function cargar() {
      try {
        est.bonos = await traerTodo(sb, 'rrhh_bono_extra', 'id,nombre,nota,activo', ['id']);
        est.hitos = await traerTodo(sb, 'rrhh_bono_extra_hito', 'bono_id,nro,descripcion,referencia,periodo,porcentaje', ['bono_id', 'nro']);
        est.personas = await traerTodo(sb, 'rrhh_bono_extra_persona', 'bono_id,legajo,base', ['bono_id', 'legajo']);
        est.ajustes = await traerTodo(sb, 'rrhh_bono_extra_ajuste', 'bono_id,nro,legajo,importe', ['bono_id', 'nro', 'legajo']);
        est.emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo', ['legajo']); est.nombres = new Map(est.emp.map(e => [Number(e.legajo), e.nombre]));
      } catch (e) { $('bx-tabla').innerHTML = '<div class="empty">No pude cargar: ' + esc(e.message) + '<br>¿Se corrió <code>sql/rrhh_63_bonos_extra.sql</code> en Supabase?</div>'; return; }
      if (!est.bonos.some(b => b.id === est.sel)) est.sel = est.bonos.length ? est.bonos[0].id : null;
      pintar();
    }
    const pagos = () => Be.pagos({ bonos: est.bonos, hitos: est.hitos, personas: est.personas, ajustes: est.ajustes });
    function pintar() {
      document.querySelectorAll('[data-bs]').forEach(b => b.classList.toggle('sec', b.dataset.bs !== est.sub));
      if (est.sub === 'proy') pintarProy(); else pintarProyectos();
    }

    /* ---------------- Proyección: persona × mes ---------------- */
    function pintarProy() {
      $('bx-pie').innerHTML = '';
      const pg = pagos().filter(p => !est.filtro || String(p.bono_id) === est.filtro), r = Be.proyeccion(pg, est.nombres);
      $('bx-cab').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><div class="barra" style="margin:0 0 6px"><label>Proyecto <select id="bx-filtro"><option value="">Todos</option>'
        + est.bonos.map(b => '<option value="' + b.id + '"' + (String(b.id) === est.filtro ? ' selected' : '') + '>' + esc(b.nombre) + '</option>').join('') + '</select></label></div>'
        + (r.bonos.length ? r.bonos.map(b => '<b>' + esc(b.nombre) + ':</b> ' + r.meses.filter(m => r.totales.porBonoMes[b.id][m]).map(m => mesC(m) + ' ' + mon(r.totales.porBonoMes[b.id][m])).join(' · ')).join('<br>')
          + '<br><b>Total proyectado: ' + mon(r.totales.total) + '</b> · ' + r.filas.length + ' persona(s). Solo bonos (sin coparticipación).' : 'Todavía no hay bonos extra cargados. Creá un proyecto en la solapa «Proyectos».') + '</div></div>';
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 44, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 120, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.legajo + ' · ' + (f.nombre || 'sin padrón')) + '">' + esc(corto(f.nombre) || '(sin padrón)') + '</span>', valor: f => f.nombre },
        ...r.meses.map(m => ({ k: 'm' + m, titulo: mesC(m), tipo: 'n', min: 100, texto: f => (f.porMes[m] ? mon(f.porMes[m]) : ''), valor: f => f.porMes[m] || 0,
          html: f => (f.porMes[m] ? '<span title="' + esc(r.bonos.filter(b => (f.porBonoMes[b.id] || {})[m]).map(b => b.nombre + ': ' + mon(f.porBonoMes[b.id][m])).join(' · ')) + '">' + mon(f.porMes[m]) + '</span>' : '') })),
        { k: 'tot', titulo: 'Total', tipo: 'n', min: 104, texto: f => mon(f.total), valor: f => f.total }];
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('bx-tabla'), id: 'bono-extra-proy-v1', columnas: cols, esc, compacta: true, vacio: 'No hay bonos extra para mostrar.',
        pie: rows => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + rows.length + ' pers.' : c.k === 'leg' ? '' : mon(rows.reduce((s, f) => s + (c.valor(f) || 0), 0)))) });
      est.grid.render(r.filas);
    }

    /* ---------------- Proyectos: hitos y personas ---------------- */
    function pintarProyectos() {
      const b = est.bonos.find(x => x.id === est.sel), hs = est.hitos.filter(h => h.bono_id === est.sel).sort((x, y) => x.nro - y.nro);
      $('bx-cab').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px"><div class="barra" style="margin:0 0 8px"><label>Proyecto <select id="bx-sel">' + est.bonos.map(x => '<option value="' + x.id + '"' + (x.id === est.sel ? ' selected' : '') + '>' + esc(x.nombre) + '</option>').join('') + '</select></label>'
        + (puede ? ' <input id="bx-nuevo-n" maxlength="60" placeholder="Nuevo proyecto (ej. Vicuña)" style="min-width:180px"> <button type="button" class="btn sec" id="bx-nuevo-b">Crear proyecto</button>' : '') + '</div>'
        + (b ? '<b>Hitos</b> (mes en que se paga y porcentaje de la base de cada persona)<table class="tbl" style="width:auto;margin:6px 0"><thead><tr><th class="izq">Hito</th><th class="izq">Descripción</th><th class="izq">Ref.</th><th class="izq">Mes</th><th>%</th><th></th></tr></thead><tbody>'
          + hs.map(h => '<tr><td class="izq">' + h.nro + '</td><td class="izq"><input data-h="' + h.nro + '" data-c="descripcion" value="' + esc(h.descripcion || '') + '" maxlength="80" style="width:200px;' + INPUT + '"' + (puede ? '' : ' disabled') + '></td>'
            + '<td class="izq"><input data-h="' + h.nro + '" data-c="referencia" value="' + esc(h.referencia || '') + '" maxlength="20" style="width:70px;' + INPUT + '"' + (puede ? '' : ' disabled') + '></td>'
            + '<td class="izq"><input type="month" data-h="' + h.nro + '" data-c="periodo" value="' + esc(h.periodo) + '" style="' + INPUT + '"' + (puede ? '' : ' disabled') + '></td>'
            + '<td><input data-h="' + h.nro + '" data-c="porcentaje" value="' + pctTxt(h.porcentaje) + '" inputmode="decimal" style="width:64px;text-align:right;' + INPUT + '"' + (puede ? '' : ' disabled') + '> %</td>'
            + '<td>' + (puede ? '<button type="button" class="btn sec" style="padding:1px 8px;font-size:12px;min-height:0" data-hq="' + h.nro + '" title="Quitar este hito (y sus ajustes)">Quitar</button>' : '') + '</td></tr>').join('')
          + (hs.length ? '' : '<tr><td colspan="6" class="izq">Sin hitos todavía.</td></tr>') + '</tbody></table>' + (puede ? '<button type="button" class="btn sec" id="bx-hito-b">Agregar hito</button>' : '') : '<span class="nota">Todavía no hay proyectos. ' + (puede ? 'Creá el primero arriba.' : '') + '</span>') + '</div></div>';
      if (!b) { $('bx-tabla').innerHTML = ''; $('bx-pie').innerHTML = ''; est.grid = null; return; }
      const pg = pagos().filter(p => p.bono_id === b.id), por = new Map(pg.map(p => [p.nro + '|' + p.legajo, p]));
      const ps = est.personas.filter(p => p.bono_id === b.id).map(p => ({ legajo: Number(p.legajo), nombre: est.nombres.get(Number(p.legajo)) || '', base: Number(p.base) }));
      const cols = [];
      if (puede) cols.push({ k: 'q', titulo: '', fijo: true, min: 60, anchoMin: 60, texto: () => '', html: f => '<button type="button" class="btn sec" style="padding:1px 8px;font-size:12px;min-height:0" data-pq="' + f.legajo + '" title="Quitar a esta persona del proyecto">Quitar</button>' });
      cols.push({ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 44, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 120, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.legajo + ' · ' + (f.nombre || 'sin padrón')) + '">' + esc(corto(f.nombre) || '(sin padrón)') + '</span>', valor: f => f.nombre },
        { k: 'base', titulo: 'Base', tipo: 'n', min: 124, texto: f => mon(f.base), valor: f => f.base, html: f => '<input data-pb="' + f.legajo + '" value="' + num2(f.base) + '" inputmode="decimal" style="width:108px;text-align:right;' + INPUT + '"' + (puede ? '' : ' disabled') + '>' });
      for (const h of hs) cols.push({ k: 'h' + h.nro, titulo: 'Hito ' + h.nro + ' · ' + mesC(h.periodo), tipo: 'n', min: 124, texto: f => mon((por.get(h.nro + '|' + f.legajo) || {}).importe), valor: f => (por.get(h.nro + '|' + f.legajo) || {}).importe || 0,
        html: f => { const p = por.get(h.nro + '|' + f.legajo) || { importe: 0, auto: 0, ajustado: false }; return '<input data-pa="' + h.nro + '" data-l="' + f.legajo + '" value="' + num2(p.importe) + '" inputmode="decimal" title="' + esc(p.ajustado ? 'Importe a mano (automático: ' + mon(p.auto) + ')' : 'Automático: base × ' + pctTxt(h.porcentaje) + ' %') + '" style="width:108px;text-align:right;' + INPUT + (p.ajustado ? ';background:#fff1cc' : '') + '"' + (puede ? '' : ' disabled') + '>'; } });
      cols.push({ k: 'tot', titulo: 'Total', tipo: 'n', min: 104, texto: f => mon(hs.reduce((s, h) => s + ((por.get(h.nro + '|' + f.legajo) || {}).importe || 0), 0)), valor: f => hs.reduce((s, h) => s + ((por.get(h.nro + '|' + f.legajo) || {}).importe || 0), 0) });
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('bx-tabla'), id: 'bono-extra-pers-v1-' + hs.map(h => h.nro).join('_'), columnas: cols, esc, compacta: true, vacio: 'Todavía no hay personas en este proyecto.',
        pie: rows => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + rows.length + ' pers.' : (c.k === 'leg' || c.k === 'q') ? '' : mon(rows.reduce((s, f) => s + (c.valor(f) || 0), 0)))) });
      est.grid.render(ps);
      $('bx-pie').innerHTML = puede ? '<div class="barra" style="margin:8px 0;gap:8px"><label>Persona <input id="bx-pl" list="bx-dl" placeholder="legajo o apellido" style="min-width:200px" autocomplete="off"></label><datalist id="bx-dl">'
        + est.emp.filter(e => e.activo !== false).map(e => '<option value="' + esc(e.legajo + ' · ' + e.nombre) + '"></option>').join('') + '</datalist>'
        + '<label>Base <input id="bx-pbase" inputmode="decimal" placeholder="$0,00" style="width:120px;text-align:right"></label><button type="button" class="btn sec" id="bx-pb">Agregar persona</button></div>'
        + '<p class="nota">La <b>base</b> es el importe sobre el que se aplica el porcentaje de cada hito (en el Excel de origen: «Total»). El importe de cada hito se calcula solo; si escribís otro queda como ajuste (celda amarilla; 0 = no cobra ese hito).</p>' : '';
    }

    /* ---------------- escritura ---------------- */
    async function guardar(promesa, ok) {
      const r = await promesa; if (r.error) { msg('No pude guardar: ' + r.error.message, 'mal'); return false; }
      await cargar(); if (ok) msg(ok, 'ok'); return true;
    }
    $main.addEventListener('click', ev => {
      const t = ev.target; if (!t.closest) return;
      const bs = t.closest('[data-bs]'); if (bs) { est.sub = bs.dataset.bs; msg(''); pintar(); return; }
      if (!puede) return;
      const hq = t.closest('[data-hq]'), pq = t.closest('[data-pq]');
      if (t.closest('#bx-nuevo-b')) { const n = $('bx-nuevo-n').value.trim(); if (!n) { msg('Escribí el nombre del proyecto.', 'warn'); return; }
        sb.from('rrhh_bono_extra').insert({ nombre: n }).select('id').then(async r => { if (r.error) { msg('No pude crearlo: ' + (/duplicate|unique/i.test(r.error.message) ? 'ya existe un proyecto con ese nombre.' : r.error.message), 'mal'); return; } est.sel = r.data && r.data[0] ? r.data[0].id : null; await cargar(); msg('Proyecto «' + n + '» creado: agregá sus hitos y personas.', 'ok'); }); return; }
      if (t.closest('#bx-hito-b')) { const nro = est.hitos.filter(h => h.bono_id === est.sel).reduce((m, h) => Math.max(m, h.nro), 0) + 1;
        guardar(sb.from('rrhh_bono_extra_hito').insert({ bono_id: est.sel, nro, periodo: hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1), porcentaje: 0 }), 'Hito ' + nro + ' agregado: poné el mes y el porcentaje.'); return; }
      if (hq) { if (!confirm('¿Quitar el hito ' + hq.dataset.hq + ' y sus ajustes?')) return; guardar(sb.from('rrhh_bono_extra_hito').delete().eq('bono_id', est.sel).eq('nro', Number(hq.dataset.hq)), 'Hito quitado.'); return; }
      if (pq) { if (!confirm('¿Quitar a la persona del proyecto?')) return; guardar(sb.from('rrhh_bono_extra_persona').delete().eq('bono_id', est.sel).eq('legajo', Number(pq.dataset.pq)), 'Persona quitada.'); return; }
      if (t.closest('#bx-pb')) { const leg = Number(String($('bx-pl').value).split('·')[0].trim()), base = aMonto($('bx-pbase').value);
        if (!(leg > 0)) { msg('Elegí a la persona de la lista (legajo).', 'warn'); return; } if (base == null) { msg('Escribí la base (un importe).', 'warn'); return; }
        guardar(sb.from('rrhh_bono_extra_persona').upsert({ bono_id: est.sel, legajo: leg, base }, { onConflict: 'bono_id,legajo' }), 'Persona agregada.'); return; }
    });
    $main.addEventListener('change', async ev => {
      const t = ev.target, d = t.dataset || {};
      if (t.id === 'bx-filtro') { est.filtro = t.value; pintar(); return; }
      if (t.id === 'bx-sel') { est.sel = Number(t.value); pintar(); return; }
      if (!puede) return;
      if (d.h && d.c) {                                                                   // campo de un hito
        let v = t.value;
        if (d.c === 'porcentaje') { v = Be.aFraccion(v); if (v == null) { msg('El porcentaje tiene que estar entre 0 y 100.', 'warn'); pintar(); return; } }
        else if (d.c === 'periodo') { if (!/^\d{4}-\d{2}$/.test(v)) { msg('Elegí el mes.', 'warn'); pintar(); return; } }
        else v = v.trim() || null;
        await guardar(sb.from('rrhh_bono_extra_hito').update({ [d.c]: v }).eq('bono_id', est.sel).eq('nro', Number(d.h)), 'Hito ' + d.h + ' actualizado.'); return;
      }
      if (d.pb) { const v = aMonto(t.value); if (v == null) { msg('La base tiene que ser un importe.', 'warn'); pintar(); return; }
        await guardar(sb.from('rrhh_bono_extra_persona').update({ base: v }).eq('bono_id', est.sel).eq('legajo', Number(d.pb)), 'Base actualizada.'); return; }
      if (d.pa) {                                                                         // importe de una persona en un hito: igual al automático = sin ajuste
        const v = aMonto(t.value); if (v == null) { msg('El importe tiene que ser un número.', 'warn'); pintar(); return; }
        const legajo = Number(d.l), nro = Number(d.pa), p = pagos().find(x => x.bono_id === est.sel && x.nro === nro && x.legajo === legajo);
        if (p && Math.abs(v - p.auto) < 0.005) await guardar(sb.from('rrhh_bono_extra_ajuste').delete().eq('bono_id', est.sel).eq('nro', nro).eq('legajo', legajo), 'Vuelve al importe automático.');
        else await guardar(sb.from('rrhh_bono_extra_ajuste').upsert({ bono_id: est.sel, nro, legajo, importe: v }, { onConflict: 'bono_id,nro,legajo' }), 'Importe a mano guardado.');
      }
    });
    $('bx-xlsx').addEventListener('click', () => {
      const pg = pagos(), r = Be.proyeccion(pg, est.nombres); if (!pg.length) return;
      const a1 = [['Legajo', 'Persona'].concat(r.meses.map(mesC), ['Total'])].concat(r.filas.map(f => [f.legajo, f.nombre].concat(r.meses.map(m => f.porMes[m] || 0), [f.total])));
      const a2 = [['Proyecto', 'Hito', 'Referencia', 'Descripción', 'Mes', 'Legajo', 'Persona', 'Base', '% del hito', 'Importe', 'A mano']].concat(pg.map(p => [p.bono, p.nro, p.referencia, p.descripcion, p.periodo, p.legajo, est.nombres.get(p.legajo) || '', p.base, p.porcentaje, p.importe, p.ajustado ? 'Sí' : '']));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a1), 'Proyección'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), 'Detalle'); XLSX.writeFile(wb, 'bonos_extra.xlsx');
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaBonoExtra = api;
})(typeof self !== 'undefined' ? self : this);
