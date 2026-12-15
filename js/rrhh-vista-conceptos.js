/* ==========================================================================
   RRHH · pantalla «Diccionario de conceptos»: el catálogo de conceptos de liquidación (tabla rrhh_conceptos), con su número de Tango y su nombre.
   Es la referencia para todo lo que lleva un código: de acá salen las listas para elegir concepto, y acá se da de alta un código nuevo
   (controlando que el número no esté usado). También compara contra el listado «Conceptos de liquidación» exportado de Tango y agrega los que falten.
   No hace falta SQL nuevo (tabla y permisos vienen de sql/rrhh_01_tablas.sql): ve cualquiera con acceso a RRHH; edita quien tiene «Editar» en «Configuración».
   Se monta con RRHHVistaConceptos.montar({ sb, $main, esc, PERM, XLSX, Tabla, titulo }). Solo números y nombres de concepto (ningún importe ni dato personal).
   ========================================================================== */
(function (root) {
  'use strict';
  const EMPRESAS = { '4H': 'Recibo (4H)', '4H_OC': 'Efectivo (OC)' };
  const TRATA = { costo: 'Costo', directo_proyecto: 'Bono de proyecto', cuenta_rrhh: 'Cuenta RRHH (beneficio)', excluir: 'No es costo (adelanto o descuento)', retencion: 'Retención' };
  const TIPOS = ['Haberes', 'Retenciones', 'Contribuciones', 'No Remunerativo'];
  const TIPO_TANGO = { 1: 'Haberes', 2: 'Retenciones', 4: 'No Remunerativo' };       // «Tipo de concepto» del listado de Tango → tipo del catálogo (el resto queda sin tipo)
  const nroDe = v => String(v == null ? '' : v).trim().replace(/\.0+$/, '');
  const usados = (catalogo, empresa) => new Set((catalogo || []).filter(c => c.empresa === empresa).map(c => nroDe(c.nro_concepto)));

  /** Valida un concepto nuevo. → { error } | { fila } lista para insertar. No deja repetir el número dentro de la misma empresa. */
  function validarNuevo(catalogo, x) {
    const nro = nroDe(x && x.nro), desc = String((x && x.descripcion) || '').trim().replace(/\s+/g, ' ');
    if (!EMPRESAS[x && x.empresa]) return { error: 'Elegí si el concepto es del recibo (4H) o del efectivo (OC).' };
    if (!/^\d{1,6}$/.test(nro)) return { error: 'El número de concepto tiene que ser un número (hasta 6 cifras).' };
    if (!desc) return { error: 'Escribí el nombre del concepto.' };
    const ya = (catalogo || []).find(c => c.empresa === x.empresa && nroDe(c.nro_concepto) === nro);
    if (ya) return { error: 'El ' + nro + ' ya existe en ' + EMPRESAS[x.empresa] + ': «' + ya.descripcion + '». Usá otro número.' };
    if (x.trata && !TRATA[x.trata]) return { error: 'Tratamiento desconocido.' };
    if (x.tipo && !TIPOS.includes(x.tipo)) return { error: 'Tipo desconocido.' };
    return { fila: { nro_concepto: nro, empresa: x.empresa, descripcion: desc, grupo_sistema: x.tipo || null, trata: x.trata || null } };
  }
  /** Primer número libre en esa empresa a partir de `desde` (también saltea los `reservados`: números que existen en Tango aunque no estén en el diccionario). */
  function proximoLibre(catalogo, empresa, desde, reservados) {
    const u = usados(catalogo, empresa), r = new Set([...(reservados || [])].map(nroDe)); let n = Math.max(1, Math.floor(Number(desde) || 1));
    while ((u.has(String(n)) || r.has(String(n))) && n < 999999) n++;
    return n;
  }
  /** Lee el listado «Conceptos de liquidación» de Tango (matriz de celdas de la primera hoja). → [{ nro, descripcion, tipo }] */
  function leerTango(aoa) {
    const filas = aoa || [], norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const ih = filas.findIndex(r => (r || []).some(c => /^numero de concepto$/.test(norm(c)))); if (ih < 0) return { error: 'No encontré la columna «Número de concepto». ¿Es el listado «Conceptos de liquidación» exportado de Tango?' };
    const h = filas[ih].map(norm), iN = h.indexOf('numero de concepto'), iD = h.indexOf('descripcion'), iT = h.indexOf('tipo de concepto');
    if (iD < 0) return { error: 'No encontré la columna «Descripción».' };
    const out = [];
    for (const r of filas.slice(ih + 1)) { const nro = nroDe(r && r[iN]); if (!/^\d{1,6}$/.test(nro)) continue;
      out.push({ nro, descripcion: String(r[iD] == null ? '' : r[iD]).trim().replace(/\s+/g, ' '), tipo: TIPO_TANGO[parseInt(String(iT < 0 ? '' : r[iT]), 10)] || null }); }
    return { filas: out };
  }
  /** Compara el listado de Tango con el diccionario de esa empresa. → { faltan: [en Tango y no en el diccionario], distintos: [mismo número, otro nombre], soloAca: [en el diccionario y no en Tango] } */
  function comparar(catalogo, empresa, tango) {
    const mio = new Map((catalogo || []).filter(c => c.empresa === empresa).map(c => [nroDe(c.nro_concepto), c])), vistos = new Set(), faltan = [], distintos = [];
    const igual = (a, b) => String(a || '').replace(/\s+/g, ' ').trim().toLowerCase() === String(b || '').replace(/\s+/g, ' ').trim().toLowerCase();
    for (const t of tango || []) { if (vistos.has(t.nro)) continue; vistos.add(t.nro); const c = mio.get(t.nro);
      if (!c) faltan.push(t); else if (!igual(c.descripcion, t.descripcion)) distintos.push({ nro: t.nro, aca: c.descripcion, tango: t.descripcion }); }
    return { faltan, distintos, soloAca: [...mio.values()].filter(c => !vistos.has(nroDe(c.nro_concepto))).map(c => ({ nro: nroDe(c.nro_concepto), descripcion: c.descripcion })) };
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, titulo } = ctx;
    titulo('Diccionario de conceptos', 'Código y nombre de cada concepto de liquidación, como en Tango');
    const puede = PERM.editar.has('config'), est = { filas: [], grid: null, cmp: null };
    const opt = (o, sel) => Object.keys(o).map(k => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(o[k]) + '</option>').join('');
    $main.innerHTML = '<div class="barra"><span class="sp"></span><button type="button" class="btn sec" id="cd-xlsx">Exportar a Excel</button></div>'
      + (puede ? '<div class="card" style="margin:8px 0"><div class="card-b"><div class="barra" style="gap:8px;flex-wrap:wrap"><b style="align-self:center">Concepto nuevo</b>'
        + '<label>Empresa<select id="cd-emp">' + opt(EMPRESAS, '4H_OC') + '</select></label><label>Número<input id="cd-nro" size="6" inputmode="numeric" maxlength="6"></label>'
        + '<button type="button" class="btn sec" id="cd-libre" title="Propone el primer número que no está usado, a partir del que escribiste (o del 55000 en efectivo)">Proponer número libre</button>'
        + '<label style="flex:1;min-width:200px">Nombre<input id="cd-desc" maxlength="80" style="width:100%"></label>'
        + '<label>Tipo<select id="cd-tipo"><option value="">—</option>' + TIPOS.map(t => '<option' + (t === 'No Remunerativo' ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>'
        + '<label>Cómo se trata<select id="cd-trata"><option value="">— definir después —</option>' + opt(TRATA) + '</select></label><button type="button" class="btn" id="cd-add">Agregar</button></div>'
        + '<div class="barra" style="gap:8px;flex-wrap:wrap;margin-top:8px;border-top:1px solid #e3e0d6;padding-top:8px"><b style="align-self:center">Comparar con Tango</b><label>Listado «Conceptos de liquidación» (Excel) de la empresa elegida arriba<input type="file" id="cd-file" accept=".xlsx,.xls"></label></div>'
        + '<div class="est" id="cd-msg" style="margin-top:6px"></div><div id="cd-cmp"></div></div></div>' : '<div class="est" id="cd-msg"></div>')
      + '<div id="cd-tabla"></div>'
      + '<p class="nota">Cada vez que en la app hay que cargar un código, se elige de este diccionario. Un concepto sin «Cómo se trata» no se puede costear: si aparece en una liquidación, la app lo marca como pendiente. '
      + 'El mismo número puede existir en el recibo y en el efectivo (por ejemplo el 99999 Redondeo), pero no dos veces en la misma empresa.</p>';
    const $ = id => document.getElementById(id);
    const msg = (t, c) => { const e = $('cd-msg'); if (e) { e.className = 'est ' + (c || ''); e.textContent = t || ''; } };

    async function cargar() {
      try {
        const out = [];
        for (let d = 0; ; d += 1000) { const { data, error } = await sb.from('rrhh_conceptos').select('*').order('nro_concepto').order('empresa').range(d, d + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; }
        est.filas = out;
      } catch (e) { $('cd-tabla').innerHTML = '<div class="empty">No pude cargar el diccionario: ' + esc(e.message) + '</div>'; return false; }
      pintar(); return true;
    }
    function pintar() {
      const cols = [
        { k: 'emp', titulo: 'Empresa', tipo: 'txt', cls: 'izq', min: 84, fijo: true, valor: f => EMPRESAS[f.empresa] || f.empresa, texto: f => EMPRESAS[f.empresa] || f.empresa },
        { k: 'nro', titulo: 'Número', tipo: 'n', min: 64, fijo: true, valor: f => Number(f.nro_concepto) || 0, texto: f => nroDe(f.nro_concepto) },
        { k: 'desc', titulo: 'Nombre', tipo: 'txt', cls: 'izq', min: 150, fijo: true, anchoMin: 150, valor: f => f.descripcion || '', texto: f => f.descripcion || '',
          html: f => (puede ? '<input type="text" data-desc="' + esc(f.empresa + '|' + nroDe(f.nro_concepto)) + '" value="' + esc(f.descripcion || '') + '" maxlength="80" style="width:100%">' : esc(f.descripcion || '')) },
        { k: 'tipo', titulo: 'Tipo', tipo: 'txt', cls: 'izq', min: 90, fijo: true, valor: f => f.grupo_sistema || '', texto: f => f.grupo_sistema || '' },
        { k: 'trata', titulo: 'Cómo\nse trata', tipo: 'txt', cls: 'izq', min: 120, fijo: true, valor: f => TRATA[f.trata] || (f.trata || 'Sin definir'), texto: f => TRATA[f.trata] || (f.trata || 'Sin definir'),
          html: f => (f.trata ? esc(TRATA[f.trata] || f.trata) : '<span class="est av">sin definir</span>') },
        { k: 'agr', titulo: 'Agru-\npador', tipo: 'txt', cls: 'izq', min: 70, fijo: true, valor: f => f.agrupador || '', texto: f => f.agrupador || '' }];
      est.grid = Tabla.crear({ el: $('cd-tabla'), id: 'conceptos-dic-v1', columnas: cols, esc, compacta: true, vacio: 'El diccionario está vacío.' });
      est.grid.render(est.filas);
    }
    $('cd-xlsx').addEventListener('click', () => {
      const f = est.grid ? est.grid.filtradas() : [], wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Empresa', 'Número', 'Nombre', 'Tipo', 'Cómo se trata', 'Agrupador']].concat(f.map(x => [EMPRESAS[x.empresa] || x.empresa, Number(x.nro_concepto) || nroDe(x.nro_concepto), x.descripcion, x.grupo_sistema || '', TRATA[x.trata] || x.trata || '', x.agrupador || '']))), 'Conceptos');
      XLSX.writeFile(wb, 'diccionario_conceptos.xlsx');
    });
    if (puede) {
      const reservados = () => (est.cmp && est.cmp.empresa === $('cd-emp').value ? est.cmp.tango.map(t => t.nro) : []);
      $('cd-libre').addEventListener('click', () => { const e = $('cd-emp').value, n = proximoLibre(est.filas, e, $('cd-nro').value || (e === '4H_OC' ? 55000 : 1), reservados()); $('cd-nro').value = String(n); msg('El ' + n + ' está libre en ' + EMPRESAS[e] + (reservados().length ? ' (también en el listado de Tango que subiste).' : '. Ojo: solo miro este diccionario; si en Tango hay códigos que acá no están, subí el listado de Tango para compararlo.'), 'av'); });
      $('cd-add').addEventListener('click', async () => {
        const v = validarNuevo(est.filas, { empresa: $('cd-emp').value, nro: $('cd-nro').value, descripcion: $('cd-desc').value, tipo: $('cd-tipo').value, trata: $('cd-trata').value });
        if (v.error) return msg(v.error, 'mal');
        const { error } = await sb.from('rrhh_conceptos').insert(v.fila); if (error) return msg('No pude guardar: ' + error.message, 'mal');
        $('cd-nro').value = ''; $('cd-desc').value = ''; if (await cargar()) msg('Agregado: ' + v.fila.nro_concepto + ' · ' + v.fila.descripcion + ' (' + EMPRESAS[v.fila.empresa] + ').', 'ok');
      });
      $('cd-tabla').addEventListener('change', async ev => {
        const k = ev.target.dataset && ev.target.dataset.desc; if (!k) return;
        const [emp, nro] = k.split('|'), d = ev.target.value.trim().replace(/\s+/g, ' '), f = est.filas.find(x => x.empresa === emp && nroDe(x.nro_concepto) === nro);
        if (!d) { msg('El nombre no puede quedar vacío.', 'mal'); ev.target.value = f ? f.descripcion : ''; return; }
        const { error } = await sb.from('rrhh_conceptos').update({ descripcion: d }).eq('empresa', emp).eq('nro_concepto', f.nro_concepto);
        if (error) return msg('No pude guardar: ' + error.message, 'mal');
        f.descripcion = d; msg('Nombre guardado (' + nro + ').', 'ok');
      });
      const pintarCmp = () => {
        const c = est.cmp; if (!c) { $('cd-cmp').innerHTML = ''; return; }
        const li = (a, f) => (a.length ? '<ul style="margin:4px 0 8px 18px">' + a.map(f).join('') + '</ul>' : '');
        $('cd-cmp').innerHTML = '<div style="font-size:13px;line-height:1.6;margin-top:8px"><b>' + esc(EMPRESAS[c.empresa]) + ' · listado de Tango: ' + c.tango.length + ' conceptos.</b><br>'
          + (c.faltan.length ? 'Están en Tango y no en el diccionario (' + c.faltan.length + '): ' + li(c.faltan, t => '<li>' + esc(t.nro + ' · ' + t.descripcion) + '</li>') + '<button type="button" class="btn" id="cd-agregar-faltan">Agregar los ' + c.faltan.length + ' al diccionario</button> <span class="nota">Quedan con «Cómo se trata» sin definir.</span><br>' : 'No falta ninguno: todos los de Tango están en el diccionario.<br>')
          + (c.distintos.length ? 'Mismo número con otro nombre (' + c.distintos.length + '): ' + li(c.distintos, t => '<li>' + esc(t.nro + ' · acá «' + t.aca + '» · en Tango «' + t.tango + '»') + '</li>') : '')
          + (c.soloAca.length ? 'Están en el diccionario y no en ese listado (' + c.soloAca.length + '): ' + li(c.soloAca, t => '<li>' + esc(t.nro + ' · ' + t.descripcion) + '</li>') : '') + '</div>';
      };
      $('cd-file').addEventListener('change', async ev => {
        const file = ev.target.files && ev.target.files[0]; if (!file) return;
        try {
          const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }), r = leerTango(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: null }));
          if (r.error) { est.cmp = null; pintarCmp(); return msg(r.error, 'mal'); }
          const empresa = $('cd-emp').value; est.cmp = Object.assign({ empresa, tango: r.filas }, comparar(est.filas, empresa, r.filas)); pintarCmp(); msg('Listado leído. No se guardó nada todavía.', 'av');
        } catch (e) { msg('No pude leer el archivo: ' + e.message, 'mal'); }
      });
      $('cd-cmp').addEventListener('click', async ev => {
        if (ev.target.id !== 'cd-agregar-faltan' || !est.cmp) return; const c = est.cmp;
        if (!confirm('Se van a agregar ' + c.faltan.length + ' conceptos a ' + EMPRESAS[c.empresa] + '. ¿Seguimos?')) return;
        const { error } = await sb.from('rrhh_conceptos').insert(c.faltan.map(t => ({ nro_concepto: t.nro, empresa: c.empresa, descripcion: t.descripcion || '(sin nombre)', grupo_sistema: t.tipo || null, trata: null })));
        if (error) return msg('No pude agregarlos: ' + error.message, 'mal');
        const n = c.faltan.length; if (await cargar()) { Object.assign(est.cmp, comparar(est.filas, c.empresa, c.tango)); pintarCmp(); msg('Agregados ' + n + ' conceptos. Definiles «Cómo se trata» cuando se usen.', 'ok'); }
      });
    }
    await cargar();
  }
  const api = { montar, _util: { validarNuevo, proximoLibre, leerTango, comparar, EMPRESAS, TRATA } };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaConceptos = api;
})(typeof self !== 'undefined' ? self : this);
