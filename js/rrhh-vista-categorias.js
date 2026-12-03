/* ==========================================================================
   RRHH · pantalla «Categorías»: catálogo unificado (recibo + efectivo) y las dos categorías de cada persona, con su familia (opcional).
   Se monta con RRHHVistaCategorias.montar({ sb, $main, esc, PERM, XLSX, Cat, Tabla, titulo }).
   Necesita sql/rrhh_27_categorias.sql y sql/rrhh_29_categoria_mix.sql (solapa «Catálogo»). Ver: sección «liquidación». Editar: sección «config».
   Importar de Tango lee solo número de legajo y código de categoría de los Excel de Legajos (recibo y efectivo): no guarda ningún dato personal.
   ========================================================================== */
(function (root) {
  'use strict';
  const nombreCorto = n => { const m = /^([^,]+),\s*(\S+)/.exec(n || ''); return m ? m[1].trim() + ', ' + (m[2].length > 3 ? m[2].slice(0, 3) + '.' : m[2]) : (n || ''); };
  const DEPTO = { 'GERENCIA ADMIN Y FINANZAS': 'Admin y Finanzas', 'GERENCIA COMERCIAL': 'Comercial', 'GERENCIA TECNICA': 'Técnica', 'GERENCIA COMPRAS Y LOGISTICA': 'Compras y Logística', 'GERENCIA OPERACIONES': 'Operaciones' };   // mismo texto que Legajos: los dos leen rrhh_empleados.departamento
  async function traerTodo(sb, tabla, orden) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error } = await orden.reduce((x, c) => x.order(c), sb.from(tabla).select('*')).range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Cat, Tabla, titulo } = ctx;
    titulo('Categorías', 'Catálogo unificado y las dos categorías de cada persona (recibo y efectivo), con su departamento');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver las categorías hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('config');
    const est = { tab: 'personas', personas: [], catalogo: [], uid: null, solo: 'activos', soloCat: 'activas', hayTabla: true, hayColumnas: true, mix: [], hayMix: true, soloMix: 'activas', grid: null, cols: null, leido: null };
    const $ = id => document.getElementById(id);
    const attr = t => esc(t).replace(/"/g, '&quot;');
    $main.innerHTML = `
      <div class="barra" id="ct-tabs"><button type="button" class="btn" data-t="personas">Por persona</button><button type="button" class="btn sec" data-t="mix">Catálogo</button></div>
      <div class="est" id="ct-est" style="margin-bottom:8px"></div><div id="ct-barra"></div><div id="ct-tabla"></div><div id="ct-panel"></div><p class="nota" id="ct-nota"></p>`;
    const msg = (t, c) => { const e = $('ct-est'); e.className = 'est ' + (c || ''); e.innerHTML = t || ''; };
    const cat = () => new Map(est.catalogo.map(c => [c.codigo, c]));

    async function cargar() {
      $('ct-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        if (!est.uid && sb.auth && sb.auth.getUser) { const u = await sb.auth.getUser(); est.uid = u && u.data && u.data.user ? u.data.user.id : null; }
        est.personas = await traerTodo(sb, 'rrhh_empleados', ['legajo']);
        est.hayColumnas = est.personas.length ? 'categoria_recibo' in est.personas[0] : true;
        try { est.catalogo = await traerTodo(sb, 'rrhh_categorias', ['codigo']); est.hayTabla = true; } catch (e) { est.catalogo = []; est.hayTabla = false; }
        try { est.mix = (await traerTodo(sb, 'rrhh_categoria_mix', ['id'])).sort((a, b) => (a.orden == null ? 1e9 : a.orden) - (b.orden == null ? 1e9 : b.orden) || a.id - b.id); est.hayMix = true; } catch (e) { est.mix = []; est.hayMix = false; }
      } catch (e) { $('ct-tabla').innerHTML = '<div class="empty">No pude cargar los datos: ' + esc(e.message) + '</div>'; return; }
      pintar();
    }
    const sistemaTxt = c => (c.en_recibo && c.en_efectivo ? 'Ambos' : c.en_recibo ? 'Recibo' : c.en_efectivo ? 'Efectivo' : '—');
    const desc = c => { const x = est.catalogo.find(k => k.codigo === c); return c ? (x ? x.descripcion : c) : 'No aplica'; };
    const conteoMix = x => est.personas.filter(p => Cat.codigo(p.categoria_recibo) === x.recibo && Cat.codigo(p.categoria_efectivo) === x.efectivo).length;
    const conteo = codigo => est.personas.filter(p => Cat.codigo(p.categoria_recibo) === codigo || Cat.codigo(p.categoria_efectivo) === codigo).length;

    function pintar() {
      $('ct-panel').innerHTML = '';
      document.querySelectorAll('#ct-tabs button').forEach(b => { b.className = 'btn' + (b.dataset.t === (est.tab === 'catalogo' ? 'mix' : est.tab) ? '' : ' sec'); });
      if (!est.hayTabla || !est.hayColumnas) msg('Falta correr <code>sql/rrhh_27_categorias.sql</code> en Supabase para guardar las categorías.', 'av'); else msg('');
      if (!est.hayMix) msg('Falta correr <code>sql/rrhh_29_categoria_mix.sql</code> en Supabase para ver y editar el catálogo de combinaciones.', 'av');
      if (est.tab === 'personas') pintarPersonas(); else if (est.tab === 'mix') pintarMix(); else pintarCatalogo();
    }

    /* ---------------- por persona ---------------- */
    function filasPersonas() {
      const m = cat();
      return est.personas.map(p => ({ ...p, rec: Cat.codigo(p.categoria_recibo), efe: Cat.codigo(p.categoria_efectivo), etiqueta: Cat.etiqueta(p.categoria_recibo, p.categoria_efectivo),
        familia: Cat.familiaDe(p, m, est.mix), grupo: Cat.grupoDe(p, m, est.mix), avisos: Cat.estadoDe(p, m, est.mix), activo: !p.fecha_egreso }))
        .filter(f => est.solo === 'todos' || (est.solo === 'activos' ? f.activo : f.activo && f.avisos.length));
    }
    function pintarPersonas() {
      $('ct-barra').innerHTML = `<div class="barra"><label>Mostrar<select id="ct-solo"><option value="todos">Todos</option><option value="activos">Solo activos (sin egreso)</option><option value="resolver">Activos con algo por resolver</option></select></label>
        ${puedeEditar && est.hayTabla && est.hayColumnas ? '<button type="button" class="btn sec" id="ct-leer">Leer categorías de Tango</button>' : ''}<button type="button" class="btn sec" id="ct-orden" title="Si ordenaste por una columna, vuelve al orden de origen">Orden original</button><span class="sp"></span><button type="button" class="btn sec" id="ct-xlsx">Exportar a Excel</button></div>`;
      $('ct-solo').value = est.solo;
      const GR = Cat.GRUPOS;
      const cols = [
        { k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 52, fijo: true, texto: f => String(f.legajo) },
        { k: 'nombre', titulo: 'Persona', cls: 'izq', sticky: true, min: 118, fijo: true, texto: f => nombreCorto(f.nombre), valor: f => f.nombre, html: f => '<span title="' + attr(f.nombre + (f.avisos.length ? ' — ' + f.avisos.join(' · ') : '')) + '">' + esc(nombreCorto(f.nombre)) + '</span>' },
        { k: 'rec', titulo: 'Categoría 4H\n(recibo)', cls: 'izq', min: 150, fijo: true, texto: f => (f.rec ? desc(f.rec) : ''), html: f => '<span title="' + attr(f.rec || 'sin categoría') + '">' + esc(f.rec ? desc(f.rec) : '—') + '</span>' },
        { k: 'efe', titulo: 'Categoría 4H OC\n(efectivo)', cls: 'izq', min: 150, fijo: true, texto: f => (f.efe ? desc(f.efe) : ''), html: f => '<span title="' + attr(f.efe || 'sin categoría') + '">' + esc(f.efe ? desc(f.efe) : '—') + '</span>' },
        { k: 'grupo', titulo: 'Grupo', cls: 'izq', min: 92, fijo: true, texto: f => GR[f.grupo] || '' },
        { k: 'depto', titulo: 'Departamento', cls: 'izq', min: 112, fijo: true, texto: f => DEPTO[f.departamento] || f.departamento || '' },
        { k: 'acc', titulo: '', cls: 'izq', min: 56, fijo: true, texto: () => '', html: f => (puedeEditar && est.hayTabla && est.hayColumnas ? '<button type="button" class="btn-mini" data-ed="' + f.legajo + '">Editar</button>' : '') }];
      est.cols = cols;
      est.grid = Tabla.crear({ el: $('ct-tabla'), id: 'categorias-personas-v1', compacta: true, columnas: cols, esc, filaAttrs: f => (f.avisos.length ? 'style="background:#fbf6e6"' : (!f.activo ? 'style="color:#8a8776"' : '')), pie: rows => ['', 'TOTAL · ' + rows.length + ' personas', '', '', '', '', ''] });
      est.grid.render(filasPersonas());
      $('ct-nota').innerHTML = '<b>Cómo leerlo:</b> cada persona tiene <b>dos categorías</b>: la de <b>recibo</b> (4Commerce: de ahí sale el valor hora y el sueldo de recibo) y la de <b>efectivo</b> (Orden de Compra: en operarios INTERMED1, INTERMED2, SUPERV1, SUPERV2 y MAES son los grupos de coparticipación). '
        + 'El <b>grupo</b> sale de la combinación recibo + efectivo de la solapa «Catálogo»; el <b>departamento</b> es el mismo dato que se ve en Legajos (viene de Tango). Fondo amarillo = falta alguna categoría o la combinación no está (o está inactiva) en el catálogo; el detalle está en el cursor sobre el nombre.'
        + (puedeEditar ? '' : ' Para editar hace falta permiso de «Editar» en «Configuración».');
    }
    const opciones = (sel, sistema) => '<option value="">— sin categoría —</option>' + est.catalogo.filter(c => c.activa || c.codigo === sel).sort((a, b) => (b[sistema] ? 1 : 0) - (a[sistema] ? 1 : 0) || a.codigo.localeCompare(b.codigo))
      .map(c => '<option value="' + attr(c.codigo) + '"' + (c.codigo === sel ? ' selected' : '') + '>' + esc(c.codigo + ' — ' + c.descripcion + (c[sistema] ? '' : ' (no es de este sistema)')) + '</option>').join('')
      + (sel && !est.catalogo.some(c => c.codigo === sel) ? '<option value="' + attr(sel) + '" selected>' + esc(sel + ' (no está en el catálogo)') + '</option>' : '');
    /** Las combinaciones nuevas van al final del catálogo (solo si la base ya tiene la columna «orden», sql/rrhh_30). */
    const ordenNuevo = () => (est.mix.some(x => 'orden' in x) ? { orden: est.mix.reduce((n, x) => Math.max(n, x.orden || 0), 0) + 1 } : {});
    /** Si la combinación de la persona todavía no está en el mix vigente, la agrega (activa). Devuelve un texto para avisar, o ''. */
    async function asegurarMix(p) {
      const rec = Cat.codigo(p.categoria_recibo), efe = Cat.codigo(p.categoria_efectivo);
      if (!est.hayMix || (!rec && !efe) || est.mix.some(x => x.recibo === rec && x.efectivo === efe)) return '';
      const par = { categoria_recibo: rec, categoria_efectivo: efe };
      try {
        const { data, error } = await sb.from('rrhh_categoria_mix').insert({ ...ordenNuevo(), recibo: rec, efectivo: efe, grupo: Cat.grupoDe(par, cat(), []) || null, familia: Cat.familiaDe(par, cat(), []) || null, activa: true, actualizado_en: new Date().toISOString(), actualizado_por: est.uid }).select();
        if (error) throw new Error(error.message);
        est.mix.push(data[0]); return 'Se agregó al Catálogo la combinación nueva <b>' + esc(desc(rec) + ' + ' + desc(efe)) + '</b> (revisá su grupo y familia).';
      } catch (e) { return 'No pude agregar la combinación al Catálogo: ' + esc(e.message); }
    }
    function abrirPersona(leg) {
      const p = est.personas.find(x => x.legajo === Number(leg)); if (!p) return;
      const r = Cat.codigo(p.categoria_recibo), e = Cat.codigo(p.categoria_efectivo);
      $('ct-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>${esc(p.nombre)} · legajo ${p.legajo}</h3><button type="button" class="btn sec" data-c="cerrar">Cerrar</button></div><div class="card-b">
        <div class="barra"><label>Categoría de recibo (4Commerce)<select id="ct-rec" style="min-width:260px">${opciones(r, 'en_recibo')}</select></label>
        <label>Categoría de efectivo (Orden de Compra)<select id="ct-efe" style="min-width:260px">${opciones(e, 'en_efectivo')}</select></label><button type="button" class="btn" data-c="guardar" data-leg="${p.legajo}">Guardar</button></div>
        <div class="est" id="ct-msg" style="margin-top:8px"></div></div></div>`;
      $('ct-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    async function guardarPersona(leg) {
      const m = $('ct-msg'); m.className = 'est'; m.textContent = 'Guardando…';
      try {
        const { data, error } = await sb.from('rrhh_empleados').update({ categoria_recibo: $('ct-rec').value || null, categoria_efectivo: $('ct-efe').value || null }).eq('legajo', Number(leg)).select();
        if (error) throw new Error(error.message);
        const i = est.personas.findIndex(x => x.legajo === Number(leg)); if (i >= 0 && data[0]) est.personas[i] = data[0];
        const aviso = data[0] ? await asegurarMix(data[0]) : '';
        pintar(); if (aviso) msg(aviso, 'ok');
      } catch (e) { m.className = 'est mal'; m.textContent = 'No se pudo guardar: ' + e.message; }
    }

    /* ---------------- importar de Tango ---------------- */
    function abrirImportar() {
      $('ct-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>Leer categorías de los legajos de Tango</h3><button type="button" class="btn sec" data-c="cerrar">Cerrar</button></div><div class="card-b">
        <p class="nota" style="margin-top:0">Elegí el Excel de <b>Legajos</b> de 4Commerce (recibo) y/o el de Orden de Compra (efectivo). Se lee en tu navegador y solo se toman el número de legajo y el código de categoría. Primero te muestro qué cambiaría; no se guarda nada hasta que apretás Aplicar.</p>
        <div class="barra"><label>Legajos · recibo<input type="file" id="ct-f-rec" accept=".xlsx,.xls"></label><label>Legajos · efectivo<input type="file" id="ct-f-efe" accept=".xlsx,.xls"></label><button type="button" class="btn" data-c="leer">Leer</button></div>
        <div id="ct-prev" style="margin-top:10px"></div></div></div>`;
      $('ct-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    async function leerArchivo(input) {
      const f = input.files && input.files[0]; if (!f) return null;
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', sheetRows: 400 });
      const hoja = wb.SheetNames.find(n => /legajo/i.test(n)) || wb.SheetNames[0];
      return Cat.leerLegajos(XLSX.utils.sheet_to_json(wb.Sheets[hoja], { header: 1, defval: '' }));
    }
    async function leerTango() {
      const pv = $('ct-prev'); pv.innerHTML = 'Leyendo…';
      try {
        const rec = await leerArchivo($('ct-f-rec')), efe = await leerArchivo($('ct-f-efe'));
        if (!rec && !efe) { pv.innerHTML = '<div class="est av">Elegí al menos un archivo.</div>'; return; }
        const errs = [rec, efe].filter(Boolean).flatMap(x => x.errores); if (errs.length) { pv.innerHTML = '<div class="est mal">' + errs.map(esc).join('<br>') + '</div>'; return; }
        const cr = rec ? Cat.proponer(est.personas, rec, 'categoria_recibo') : { cambios: [], sinPadron: [] }, ce = efe ? Cat.proponer(est.personas, efe, 'categoria_efectivo') : { cambios: [], sinPadron: [] };
        est.leido = { categoria_recibo: cr.cambios, categoria_efectivo: ce.cambios };
        const fila = (c, sis) => '<tr><td>' + c.legajo + '</td><td>' + sis + '</td><td>' + esc(c.antes || '—') + '</td><td>→</td><td><b>' + esc(c.despues) + '</b></td></tr>';
        const filas = [...cr.cambios.map(c => fila(c, 'Recibo')), ...ce.cambios.map(c => fila(c, 'Efectivo'))];
        const sin = [...new Set([...cr.sinPadron, ...ce.sinPadron])];
        pv.innerHTML = '<div class="est ' + (filas.length ? 'ok' : '') + '">' + (rec ? 'Recibo: ' + rec.filas.length + ' legajos leídos, <b>' + cr.cambios.length + '</b> cambios. ' : '') + (efe ? 'Efectivo: ' + efe.filas.length + ' legajos leídos, <b>' + ce.cambios.length + '</b> cambios.' : '') + (sin.length ? ' No están en el padrón y se ignoran: ' + sin.join(', ') + '.' : '') + '</div>'
          + (filas.length ? '<table class="tbl" style="width:auto;margin-top:8px"><thead><tr><th>Leg.</th><th>Sistema</th><th>Antes</th><th></th><th>Después</th></tr></thead><tbody>' + filas.slice(0, 40).join('') + '</tbody></table>' + (filas.length > 40 ? '<p class="nota">… y ' + (filas.length - 40) + ' más.</p>' : '')
            + '<div class="barra" style="margin-top:10px"><button type="button" class="btn" data-c="aplicar">Aplicar ' + filas.length + ' cambios</button></div><div class="est" id="ct-aplic" style="margin-top:8px"></div>' : '');
      } catch (e) { pv.innerHTML = '<div class="est mal">No pude leer el archivo: ' + esc(e.message) + '</div>'; }
    }
    async function aplicar() {
      const a = $('ct-aplic'), lista = []; if (!est.leido) return;
      for (const campo of ['categoria_recibo', 'categoria_efectivo']) for (const c of est.leido[campo]) lista.push({ legajo: c.legajo, campo, valor: c.despues });
      a.className = 'est'; a.textContent = 'Aplicando…'; let n = 0;
      try {
        for (const x of lista) {
          const { data, error } = await sb.from('rrhh_empleados').update({ [x.campo]: x.valor }).eq('legajo', x.legajo).select();
          if (error) throw new Error('legajo ' + x.legajo + ': ' + error.message);
          const i = est.personas.findIndex(p => p.legajo === x.legajo); if (i >= 0 && data[0]) est.personas[i] = data[0]; n++;
        }
        est.leido = null; let nuevas = 0;
        for (const leg of new Set(lista.map(x => x.legajo))) { const pp = est.personas.find(q => q.legajo === leg), antes = est.mix.length; if (pp) await asegurarMix(pp); if (est.mix.length > antes) nuevas++; }
        pintar(); msg('Se aplicaron <b>' + n + '</b> cambios de categoría.' + (nuevas ? ' Se agregaron <b>' + nuevas + '</b> combinaciones nuevas al Catálogo.' : ''), 'ok');
      } catch (e) { a.className = 'est mal'; a.textContent = 'Se aplicaron ' + n + ' y falló: ' + e.message; }
    }

    /* ---------------- catálogo: combinaciones recibo + efectivo ---------------- */
    function pintarMix() {
      $('ct-barra').innerHTML = `<div class="barra"><label>Mostrar<select id="ct-solomix"><option value="todas">Todas</option><option value="activas">Solo activas</option></select></label>
        ${puedeEditar && est.hayMix ? '<button type="button" class="btn sec" id="ct-nuevamix">Nueva combinación</button>' : ''}<button type="button" class="btn sec" id="ct-codigos" title="Para dar de alta o renombrar un código de categoría de Tango">Códigos de Tango…</button><button type="button" class="btn sec" id="ct-orden" title="Si ordenaste por una columna, vuelve al orden de origen">Orden original</button><span class="sp"></span><button type="button" class="btn sec" id="ct-xlsx">Exportar a Excel</button></div>`;
      $('ct-solomix').value = est.soloMix;
      const GR = Cat.GRUPOS;
      const cols = [
        { k: 'crec', titulo: 'Código\nrecibo', cls: 'izq', sticky: true, min: 62, fijo: true, texto: x => x.recibo, valor: x => x.recibo },
        { k: 'rec', titulo: 'Categoría 4H\n(recibo)', cls: 'izq', min: 190, fijo: true, texto: x => desc(x.recibo), valor: x => desc(x.recibo) },
        { k: 'cefe', titulo: 'Código\nefectivo', cls: 'izq', min: 72, fijo: true, texto: x => x.efectivo, valor: x => x.efectivo },
        { k: 'efe', titulo: 'Categoría 4H OC\n(efectivo)', cls: 'izq', min: 190, fijo: true, texto: x => desc(x.efectivo), valor: x => desc(x.efectivo) },
        { k: 'grupo', titulo: 'Grupo', cls: 'izq', min: 92, fijo: true, texto: x => GR[x.grupo] || '' },
        { k: 'familia', titulo: 'Familia', cls: 'izq', min: 120, fijo: true, texto: x => x.familia || '' },
        { k: 'activa', titulo: 'Activo', cls: 'izq', min: 52, fijo: true, texto: x => (x.activa ? 'Sí' : 'No') },
        { k: 'personas', titulo: 'Personas', tipo: 'n', min: 62, fijo: true, texto: x => String(x.personas), valor: x => x.personas },
        { k: 'acc', titulo: '', cls: 'izq', min: 56, fijo: true, texto: () => '', html: x => (puedeEditar && est.hayMix ? '<button type="button" class="btn-mini" data-mix="' + x.id + '">Editar</button>' : '') }];
      est.cols = cols;
      const filas = est.mix.map(x => ({ ...x, personas: conteoMix(x) })).filter(x => est.soloMix === 'todas' || x.activa);
      est.grid = Tabla.crear({ el: $('ct-tabla'), id: 'categorias-mix-v1', compacta: true, columnas: cols, esc, filaAttrs: x => (!x.activa ? 'style="color:#8a8776"' : ''), pie: rows => ['TOTAL · ' + rows.length, '', '', '', '', '', '', String(rows.reduce((n, x) => n + x.personas, 0)), ''] });
      est.grid.render(filas);
      $('ct-nota').innerHTML = '<b>Cómo leerlo:</b> cada fila es una combinación posible de categoría de <b>recibo</b> y de <b>efectivo</b>; de ahí toma cada persona su grupo y su familia. <b>Activo = Sí</b> es una combinación que se puede usar. «No aplica» = la persona no tiene categoría en ese sistema. '
        + 'Si al editar una persona (o al leer Tango) aparece una combinación que no está, <b>se agrega sola</b> acá. Una combinación <b>no se borra</b>: se desactiva. El grupo y la familia de las combinaciones iniciales son una propuesta editable.';
    }
    function abrirMix(id) {
      const x = id ? est.mix.find(k => String(k.id) === String(id)) : { id: '', recibo: '', efectivo: '', grupo: '', familia: '', activa: true }; if (!x) return;
      const nueva = !id, fams = [...new Set([...Cat.FAMILIAS, ...est.mix.map(k => k.familia).filter(Boolean)])];
      const opt = (sel, sis) => '<option value="">No aplica</option>' + est.catalogo.filter(c => (c.activa && c[sis]) || c.codigo === sel).sort((a, b) => a.codigo.localeCompare(b.codigo)).map(c => '<option value="' + attr(c.codigo) + '"' + (c.codigo === sel ? ' selected' : '') + '>' + esc(c.descripcion + ' (' + c.codigo + ')') + '</option>').join('');
      $('ct-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>${nueva ? 'Nueva combinación' : esc(desc(x.recibo)) + ' + ' + esc(desc(x.efectivo))}</h3><button type="button" class="btn sec" data-c="cerrar">Cerrar</button></div><div class="card-b">
        <div class="barra"><label>Categoría de recibo<select id="cx-rec" style="min-width:230px"${nueva ? '' : ' disabled'}>${opt(x.recibo, 'en_recibo')}</select></label>
        <label>Categoría de efectivo<select id="cx-efe" style="min-width:230px"${nueva ? '' : ' disabled'}>${opt(x.efectivo, 'en_efectivo')}</select></label>
        <label>Grupo<select id="cx-grupo"><option value="">—</option>${Object.entries(Cat.GRUPOS).map(([k, v]) => '<option value="' + k + '"' + (x.grupo === k ? ' selected' : '') + '>' + v + '</option>').join('')}</select></label>
        <label>Familia (opcional)<input type="text" id="cx-fam" list="cx-fams" maxlength="40" size="20" value="${attr(x.familia || '')}"><datalist id="cx-fams">${fams.map(f => '<option value="' + attr(f) + '">').join('')}</datalist></label>
        <label style="flex-direction:row;gap:6px"><input type="checkbox" id="cx-act"${x.activa ? ' checked' : ''}> Activo</label><button type="button" class="btn" data-c="guardarmix" data-id="${attr(x.id)}">Guardar</button></div>
        <div class="est" id="ct-msg" style="margin-top:8px"></div></div></div>`;
      $('ct-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    async function guardarMix(id) {
      const m = $('ct-msg'), nueva = !id, rec = Cat.codigo($('cx-rec').value), efe = Cat.codigo($('cx-efe').value), fam = $('cx-fam').value.trim();
      if (!rec && !efe) { m.className = 'est mal'; m.textContent = 'Elegí al menos una de las dos categorías.'; return; }
      if (fam.length > 40) { m.className = 'est mal'; m.textContent = 'La familia es demasiado larga (máximo 40 caracteres).'; return; }
      if (nueva && est.mix.some(k => k.recibo === rec && k.efectivo === efe)) { m.className = 'est mal'; m.textContent = 'Esa combinación ya existe.'; return; }
      const fila = { grupo: $('cx-grupo').value || null, familia: fam || null, activa: $('cx-act').checked, actualizado_en: new Date().toISOString(), actualizado_por: est.uid };
      m.className = 'est'; m.textContent = 'Guardando…';
      try {
        const q = nueva ? sb.from('rrhh_categoria_mix').insert({ ...fila, recibo: rec, efectivo: efe, ...ordenNuevo() }).select() : sb.from('rrhh_categoria_mix').update(fila).eq('id', Number(id)).select();
        const { data, error } = await q; if (error) throw new Error(error.message);
        if (nueva) est.mix.push(data[0]); else { const i = est.mix.findIndex(k => String(k.id) === String(id)); if (i >= 0) est.mix[i] = data[0]; }
        pintar();
      } catch (e) { m.className = 'est mal'; m.textContent = 'No se pudo guardar: ' + e.message; }
    }

    /* ---------------- códigos de Tango (el catálogo de códigos sueltos) ---------------- */
    function pintarCatalogo() {
      $('ct-barra').innerHTML = `<div class="barra"><label>Mostrar<select id="ct-solocat"><option value="todas">Todas</option><option value="activas">Solo activas</option></select></label>
        <button type="button" class="btn sec" id="ct-volver">← Volver al Catálogo</button>${puedeEditar && est.hayTabla ? '<button type="button" class="btn sec" id="ct-nueva">Nueva categoría</button>' : ''}<button type="button" class="btn sec" id="ct-orden" title="Si ordenaste por una columna, vuelve al orden de origen">Orden original</button><span class="sp"></span><button type="button" class="btn sec" id="ct-xlsx">Exportar a Excel</button></div>`;
      $('ct-solocat').value = est.soloCat;
      const GR = Cat.GRUPOS;
      const cols = [
        { k: 'codigo', titulo: 'Código', cls: 'izq', sticky: true, min: 84, fijo: true, texto: c => c.codigo },
        { k: 'descripcion', titulo: 'Descripción', cls: 'izq', min: 200, fijo: true, texto: c => c.descripcion },
        { k: 'sistema', titulo: 'Sistema', cls: 'izq', min: 70, fijo: true, texto: sistemaTxt },
        { k: 'grupo', titulo: 'Grupo', cls: 'izq', min: 92, fijo: true, texto: c => GR[c.grupo] || '' },
        { k: 'familia', titulo: 'Familia', cls: 'izq', min: 120, fijo: true, texto: c => c.familia || '' },
        { k: 'activa', titulo: 'Activa', cls: 'izq', min: 56, fijo: true, texto: c => (c.activa ? 'Sí' : 'No') },
        { k: 'personas', titulo: 'Personas', tipo: 'n', min: 62, fijo: true, texto: c => String(c.personas), valor: c => c.personas },
        { k: 'acc', titulo: '', cls: 'izq', min: 56, fijo: true, texto: () => '', html: c => (puedeEditar && est.hayTabla ? '<button type="button" class="btn-mini" data-cat="' + attr(c.codigo) + '">Editar</button>' : '') }];
      est.cols = cols;
      const orden = []; for (const x of est.mix) for (const c of [x.recibo, x.efectivo]) if (c && !orden.includes(c)) orden.push(c);   // el orden del Catálogo: primero los códigos en el orden en que aparecen ahí
      const pos = c => { const i = orden.indexOf(c); return i < 0 ? 1e6 : i; };
      const filas = est.catalogo.map(c => ({ ...c, personas: conteo(c.codigo) })).filter(c => est.soloCat === 'todas' || c.activa).sort((a, b) => pos(a.codigo) - pos(b.codigo) || a.codigo.localeCompare(b.codigo));
      est.grid = Tabla.crear({ el: $('ct-tabla'), id: 'categorias-catalogo-v1', compacta: true, columnas: cols, esc, filaAttrs: c => (!c.activa ? 'style="color:#8a8776"' : ''), pie: rows => ['TOTAL · ' + rows.length, '', '', '', '', '', String(rows.reduce((n, c) => n + c.personas, 0)), ''] });
      est.grid.render(filas);
      $('ct-nota').innerHTML = '<b>Cómo leerlo:</b> una sola lista con las categorías de las dos bases de Tango. <b>Sistema</b> dice dónde existe cada código (recibo, efectivo o ambos). El <b>grupo</b> y la <b>familia</b> son una propuesta editable: la familia es opcional y sirve para agrupar en los reportes. '
        + 'Una categoría <b>no se borra</b>: se desactiva («NO USAR»). Las personas de dirección tienen su propia categoría (DIR) para poder liquidarles también el efectivo.';
    }
    function abrirCategoria(codigo) {
      const c = codigo ? est.catalogo.find(x => x.codigo === codigo) : { codigo: '', descripcion: '', en_recibo: true, en_efectivo: true, grupo: '', familia: '', activa: true };
      const nueva = !codigo;
      const fams = [...new Set([...Cat.FAMILIAS, ...est.catalogo.map(x => x.familia).filter(Boolean)])];
      $('ct-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>${nueva ? 'Nueva categoría' : esc(c.codigo) + ' · ' + esc(c.descripcion)}</h3><button type="button" class="btn sec" data-c="cerrar">Cerrar</button></div><div class="card-b">
        <div class="barra"><label>Código<input type="text" id="cc-cod" maxlength="20" size="12" value="${attr(c.codigo)}"${nueva ? '' : ' disabled'}></label>
        <label>Descripción<input type="text" id="cc-desc" maxlength="80" size="30" value="${attr(c.descripcion)}"></label>
        <label>Grupo<select id="cc-grupo"><option value="">—</option>${Object.entries(Cat.GRUPOS).map(([k, v]) => '<option value="' + k + '"' + (c.grupo === k ? ' selected' : '') + '>' + v + '</option>').join('')}</select></label>
        <label>Familia (opcional)<input type="text" id="cc-fam" list="cc-fams" maxlength="40" size="20" value="${attr(c.familia || '')}"><datalist id="cc-fams">${fams.map(f => '<option value="' + attr(f) + '">').join('')}</datalist></label></div>
        <div class="barra"><label style="flex-direction:row;gap:6px"><input type="checkbox" id="cc-rec"${c.en_recibo ? ' checked' : ''}> Existe en recibo (4Commerce)</label>
        <label style="flex-direction:row;gap:6px"><input type="checkbox" id="cc-efe"${c.en_efectivo ? ' checked' : ''}> Existe en efectivo (Orden de Compra)</label>
        <label style="flex-direction:row;gap:6px"><input type="checkbox" id="cc-act"${c.activa ? ' checked' : ''}> Activa</label><button type="button" class="btn" data-c="guardarcat" data-nueva="${nueva ? '1' : ''}">Guardar</button></div>
        <div class="est" id="ct-msg" style="margin-top:8px"></div></div></div>`;
      $('ct-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    async function guardarCategoria(nueva) {
      const m = $('ct-msg');
      const fila = { codigo: Cat.codigo($('cc-cod').value), descripcion: $('cc-desc').value.trim(), en_recibo: $('cc-rec').checked, en_efectivo: $('cc-efe').checked, grupo: $('cc-grupo').value || null, familia: $('cc-fam').value.trim() || null, activa: $('cc-act').checked };
      const errs = Cat.validarCategoria(fila); if (errs.length) { m.className = 'est mal'; m.textContent = errs.join(' '); return; }
      if (nueva && est.catalogo.some(c => c.codigo === fila.codigo)) { m.className = 'est mal'; m.textContent = 'Ya existe una categoría con ese código.'; return; }
      m.className = 'est'; m.textContent = 'Guardando…';
      try {
        const { data, error } = await sb.from('rrhh_categorias').upsert({ ...fila, actualizado_en: new Date().toISOString(), actualizado_por: est.uid }, { onConflict: 'codigo' }).select();
        if (error) throw new Error(error.message);
        const i = est.catalogo.findIndex(c => c.codigo === fila.codigo); if (i >= 0) est.catalogo[i] = data[0]; else est.catalogo.push(data[0]);
        est.catalogo.sort((a, b) => a.codigo.localeCompare(b.codigo)); pintar();
      } catch (e) { m.className = 'est mal'; m.textContent = 'No se pudo guardar: ' + e.message; }
    }

    $('ct-tabs').addEventListener('click', ev => { const b = ev.target.closest('button[data-t]'); if (b) { est.tab = b.dataset.t; pintar(); } });
    $('ct-barra').addEventListener('change', ev => { if (ev.target.id === 'ct-solo') { est.solo = ev.target.value; pintar(); } else if (ev.target.id === 'ct-solocat') { est.soloCat = ev.target.value; pintar(); } else if (ev.target.id === 'ct-solomix') { est.soloMix = ev.target.value; pintar(); } });
    $('ct-barra').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.id === 'ct-leer') abrirImportar(); else if (b.id === 'ct-nueva') abrirCategoria(null); else if (b.id === 'ct-nuevamix') abrirMix(null); else if (b.id === 'ct-codigos') { est.tab = 'catalogo'; pintar(); } else if (b.id === 'ct-volver') { est.tab = 'mix'; pintar(); } else if (b.id === 'ct-orden' && est.grid) est.grid.restablecerOrden();
      else if (b.id === 'ct-xlsx' && est.grid && est.cols) {
        const L = Tabla._logica, cols = est.cols.filter(c => c.titulo);
        const aoa = [cols.map(c => L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => cols.map(c => L.textoDe(c, f))));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), est.tab === 'personas' ? 'Categorías por persona' : est.tab === 'mix' ? 'Catálogo' : 'Códigos de Tango'); XLSX.writeFile(wb, est.tab === 'personas' ? 'categorias_por_persona.xlsx' : est.tab === 'mix' ? 'categorias_catalogo.xlsx' : 'categorias_codigos_tango.xlsx');
      }
    });
    $('ct-tabla').addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.ed) abrirPersona(b.dataset.ed); else if (b.dataset.cat) abrirCategoria(b.dataset.cat); else if (b.dataset.mix) abrirMix(b.dataset.mix); });
    $('ct-panel').addEventListener('click', ev => {
      const b = ev.target.closest('button[data-c]'); if (!b) return; const c = b.dataset.c;
      if (c === 'cerrar') $('ct-panel').innerHTML = ''; else if (c === 'guardar') guardarPersona(b.dataset.leg); else if (c === 'leer') leerTango(); else if (c === 'aplicar') aplicar(); else if (c === 'guardarcat') guardarCategoria(!!b.dataset.nueva); else if (c === 'guardarmix') guardarMix(b.dataset.id);
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaCategorias = api;
})(typeof self !== 'undefined' ? self : this);
