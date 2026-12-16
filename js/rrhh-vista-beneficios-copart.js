/* ==========================================================================
   RRHH · «Importar de Copar» (dentro de Beneficios): lee los Excel de Copar (Administrativos → mensualizados · Operarios → operarios), hoja «Detalle»,
   y carga por persona y mes Combo Hogar, Combo Justino, Cochera, Viáticos, SAC y Adicionales (con nota). Los meses que YA están guardados en Beneficios no se tocan.
   Lógica de clasificación: RRHHBeneficiosCopart (js/rrhh-beneficios-copart.js). Solo legajo, mes e importe; el nombre no se lee ni se guarda.
   Se monta con RRHHVistaBeneficiosCopart.montar({ sb, $el, esc, XLSX, Cop, alTerminar }). Necesita sql/rrhh_93_beneficio_uso_nota.sql (solo si hay notas).
   ========================================================================== */
(function (root) {
  'use strict';
  const sinTil = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const num = n => Math.round(n).toLocaleString('es-AR');
  const GR = { mens: 'mensualizados', ope: 'operarios' };
  const coincide = (nombre, ben) => { const n = sinTil(nombre); return ben === 'Viáticos' ? n.startsWith('viatic') : n === sinTil(ben); };

  async function montar(ctx) {
    const { sb, $el, esc, XLSX, Cop } = ctx;
    const est = { archivos: {}, res: null };
    $el.innerHTML = '<div class="card"><div class="card-h"><h3>Importar de Copar</h3></div><div class="card-b">'
      + '<p class="nota">Elegí los Excel de Copar (<b>Administrativos</b> y/o <b>Operarios</b>): se lee la hoja «Detalle». Carga <b>Combo Hogar, Combo Justino, Cochera, Viáticos, SAC, Adicionales</b> (con nota) y las <b>comisiones</b> (Alquiler y DTM) por persona y mes. '
      + 'Quedan afuera préstamos, compras, adelantos, hurto, errores de pago y lo que no se entiende. <b>Los meses que ya están guardados en Beneficios no se tocan.</b></p>'
      + '<div class="barra" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label>Administrativos <input type="file" id="bc-adm" accept=".xlsx,.xls"></label><label>Operarios <input type="file" id="bc-ope" accept=".xlsx,.xls"></label>'
      + '<label>Desde <input type="month" id="bc-desde" value="2025-04"></label><label>Hasta <input type="month" id="bc-hasta" value="2026-06"></label></div>'
      + '<div id="bc-vista" style="margin-top:8px"></div><button type="button" class="btn" id="bc-guardar" disabled>Guardar en Beneficios</button><div class="est" id="bc-msg" style="margin-top:8px" role="status"></div></div></div>';
    const $ = id => document.getElementById(id), msg = (t, c) => { const e = $('bc-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    async function leer(file, grupo) {
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }), h = wb.SheetNames.find(n => sinTil(n) === 'detalle');
      if (!h) throw new Error('«' + file.name + '» no tiene la hoja «Detalle»: ¿es el Excel de Copar?');
      const filas = Cop.leerDetalle(XLSX.utils.sheet_to_json(wb.Sheets[h], { header: 1, raw: true, defval: null }));
      if (!filas.length) throw new Error('«' + file.name + '»: la hoja «Detalle» no tiene movimientos.');
      return { grupo, nombre: file.name, filas };
    }
    function armar() {
      const lista = Object.values(est.archivos); if (!lista.length) { est.res = null; $('bc-vista').innerHTML = ''; $('bc-guardar').disabled = true; return; }
      est.res = Cop.armar(lista, { desde: $('bc-desde').value || '0000-00', hasta: $('bc-hasta').value || '9999-99' });
      const r = est.res, por = {};
      for (const u of r.usos) { const k = u.ben + '|' + u.grupo, e = por[k] = por[k] || { n: 0, imp: 0, meses: new Set() }; e.n++; e.imp += u.importe || 0; e.meses.add(u.periodo); }
      $('bc-vista').innerHTML = '<table class="tbl" style="font-size:13px"><thead><tr><th>Beneficio</th><th>Grupo</th><th>Meses</th><th>Usos</th><th style="text-align:right">Importe</th></tr></thead><tbody>'
        + Object.entries(por).sort().map(([k, e]) => { const [b, g] = k.split('|'); return '<tr><td>' + esc(b) + '</td><td>' + GR[g] + '</td><td>' + e.meses.size + '</td><td>' + e.n + '</td><td style="text-align:right">' + (e.imp ? '$' + num(e.imp) : '—') + '</td></tr>'; }).join('')
        + '</tbody></table>'
        + (Object.keys(r.afuera).length ? '<p class="nota">Afuera (no se carga): ' + Object.entries(r.afuera).map(([m, v]) => esc(m) + ': ' + v.n + ' fila(s), $' + num(v.importe)).join(' · ') + '.</p>' : '')
        + (r.avisos.length ? r.avisos.slice(0, 5).map(a => '<div class="est av">' + esc(a) + '</div>').join('') : '');
      $('bc-guardar').disabled = !r.usos.length;
    }
    async function elegir(ev, grupo) {
      const f = ev.target.files[0]; delete est.archivos[grupo];
      if (f) { msg('Leyendo…'); try { est.archivos[grupo] = await leer(f, grupo); msg(''); } catch (e) { msg(e.message, 'mal'); ev.target.value = ''; } }
      armar();
    }
    $('bc-adm').addEventListener('change', ev => elegir(ev, 'mens')); $('bc-ope').addEventListener('change', ev => elegir(ev, 'ope'));
    $('bc-desde').addEventListener('change', armar); $('bc-hasta').addEventListener('change', armar);
    $('bc-guardar').addEventListener('click', async () => {
      const r = est.res; if (!r || !r.usos.length) return;
      $('bc-guardar').disabled = true; msg('Guardando…');
      try {
        const pide = async (t, cols) => { const out = []; for (let d = 0; ; d += 1000) { const { data, error } = await sb.from(t).select(cols).range(d, d + 999); if (error) throw new Error(t + ': ' + error.message); out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; };
        let bens = await pide('rrhh_beneficio', 'id,nombre,signo,modo,activo,orden');
        const guardados = new Set((await pide('rrhh_beneficio_mes', 'beneficio_id,periodo,grupo')).map(v => [v.beneficio_id, v.periodo, v.grupo || 'mens'].join('|')));
        const nombres = [...new Set(r.valores.map(v => v.ben))], idDe = {}, faltan = [];
        for (const n of nombres) {
          let b = bens.find(x => coincide(x.nombre, n));
          const CREAR = { 'Combo Justino': -1, [Cop.BEN.comAlq]: 1, [Cop.BEN.comServ]: 1 };   // los que se crean solos: Justino es descuento; las comisiones suman
          if (!b && CREAR[n] !== undefined) {
            const ins = await sb.from('rrhh_beneficio').insert({ nombre: n, signo: CREAR[n], modo: 'individual', orden: bens.length + 1 }).select('id,nombre').single();
            if (ins.error) throw new Error('No pude crear «' + n + '»: ' + ins.error.message); b = ins.data; bens.push(b);
          }
          if (b) idDe[n] = b.id; else faltan.push(n);
        }
        if (faltan.length) throw new Error('No encuentro en Beneficios: ' + faltan.join(', ') + '. Creá el beneficio con ese nombre y volvé a intentar.');
        const aGuardar = r.valores.filter(v => !guardados.has([idDe[v.ben], v.periodo, v.grupo].join('|'))), omitidos = r.valores.length - aGuardar.length;
        const claves = new Set(aGuardar.map(v => [v.ben, v.periodo, v.grupo].join('|')));
        const usos = r.usos.filter(u => claves.has([u.ben, u.periodo, u.grupo].join('|'))).map(u => Object.assign({ beneficio_id: idDe[u.ben], periodo: u.periodo, legajo: u.legajo, importe: u.importe, bonificado: false }, u.nota ? { nota: u.nota } : {}));
        for (let i = 0; i < aGuardar.length; i += 500) { const e = (await sb.from('rrhh_beneficio_mes').upsert(aGuardar.slice(i, i + 500).map(v => ({ beneficio_id: idDe[v.ben], periodo: v.periodo, valor: v.valor, grupo: v.grupo })), { onConflict: 'beneficio_id,periodo,grupo' })).error; if (e) throw new Error(e.message); }
        for (let i = 0; i < usos.length; i += 500) { const e = (await sb.from('rrhh_beneficio_uso').insert(usos.slice(i, i + 500))).error; if (e) throw new Error(e.message + (/nota/i.test(e.message) ? ' (¿corriste sql/rrhh_93_beneficio_uso_nota.sql?)' : '')); }
        msg('Listo: ' + usos.length + ' usos en ' + aGuardar.length + ' beneficio(s)-mes-grupo guardados' + (omitidos ? '; ' + omitidos + ' ya estaban guardados y no se tocaron' : '') + '.', 'ok');
        if (ctx.alTerminar) await ctx.alTerminar();
      } catch (e) { msg('No pude guardar: ' + e.message + '. Lo ya guardado queda; volvé a intentar: lo guardado no se repite.', 'mal'); }
      $('bc-guardar').disabled = false;
    });
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaBeneficiosCopart = api;
})(typeof self !== 'undefined' ? self : this);
