/* ==========================================================================
   RRHH · «Del Cuesta total al Costo Excel»: panel con casillas para ver de dónde viene cada diferencia entre los dos costos.
   Lógica pura (calcular / resultado) + un dibujo chico (pintar) que usa la tabla estándar. Solo lee el informe de costo; no guarda nada en la base.

   Dos costos:
     Cuesta total  (devengado) = costo4H + OC costo + aguinaldo + bajas + bono de proyecto
     Costo Excel   (caja)      = neto4H + cargas + todo lo liquidado por OC (con signo)
   Identidad (aguinaldo, bajas, OC costo y bono de proyecto están en los dos y se cancelan):
     Costo Excel = Cuesta total + adelantos y descuentos del recibo 4H + beneficios de cuenta RRHH + adelantos de copar (OC «excluir») + otros
   «Otros» es lo que queda: debe ser 0; si no, hay algo sin clasificar (sin catalogar, sin tratamiento) o un ajuste manual.
   Cada casilla tildada SUMA esa partida al Cuesta total; con todas tildadas el resultado es el Costo Excel.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHPuenteCosto = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const suma = (lista, k) => lista.reduce((s, f) => s + num(f[k]), 0);

  const PARTIDAS = [
    { clave: 'adel4H', etiqueta: 'Adelantos y descuentos del recibo 4H', ayuda: 'No remunerativo del recibo con tratamiento «excluir» (p. ej. adelantos de sueldo): están en el neto pero no son costo.' },
    { clave: 'benef', etiqueta: 'Beneficios (cuenta RRHH)', ayuda: 'Combo Hogar, cochera, viáticos: se descuentan/pagan por OC pero van a la cuenta de RRHH, no son costo de la persona.' },
    { clave: 'adelOC', etiqueta: 'Adelantos de copar (OC)', ayuda: 'Adelantos de coparticipación liquidados por OC con tratamiento «excluir».' },
    { clave: 'otros', etiqueta: 'Otros / sin clasificar', ayuda: 'Lo que queda para llegar al Costo Excel. Debe ser 0; si no, hay conceptos sin catalogar o sin tratamiento, o ajustes manuales.' },
  ];

  /** filas: filas del informe de costo (todas o un grupo / las filtradas). → { base, excel, partidas:[{clave,etiqueta,ayuda,importe}], info:{lineas,bono}, personas } */
  function calcular(filas) {
    filas = filas || [];
    const base = r2(suma(filas, 'cuestaTotal')), excel = r2(suma(filas, 'costoExcel'));
    const v = { adel4H: r2(suma(filas, 'adelantos4H')), benef: r2(suma(filas, 'cuentaRRHH')), adelOC: r2(suma(filas, 'excluidosOC')) };
    v.otros = r2(excel - base - v.adel4H - v.benef - v.adelOC);
    return {
      base, excel, personas: filas.length,
      partidas: PARTIDAS.map(p => ({ ...p, importe: v[p.clave] })),
      info: { lineas: r2(suma(filas, 'aguinaldo') + suma(filas, 'bajas')), bono: r2(suma(filas, 'bono')) },
    };
  }

  /** Cuesta total + las partidas tildadas. tildadas: Set de claves. → { total, dif } (dif = Costo Excel − total; 0 si están todas tildadas) */
  function resultado(c, tildadas) {
    const t = tildadas instanceof Set ? tildadas : new Set(tildadas || []);
    const total = r2(c.base + c.partidas.filter(p => t.has(p.clave)).reduce((s, p) => s + p.importe, 0));
    return { total, dif: r2(c.excel - total) };
  }

  const LS = 'rrhh-puente-costo-v1';
  const leer = () => { try { const a = JSON.parse(localStorage.getItem(LS)); return Array.isArray(a) ? new Set(a) : new Set(); } catch (e) { return new Set(); } };
  const guardar = s => { try { localStorage.setItem(LS, JSON.stringify([...s])); } catch (e) { /* sin almacenamiento: no pasa nada */ } };

  /**
   * Dibuja el panel en `el` (con la tabla estándar). o: { Tabla, esc, ars, id, filas }. Devuelve { actualizar(filas) } para cuando cambian los datos o el filtro.
   * Las casillas se recuerdan en este navegador (solo un gusto de pantalla; no es un dato).
   */
  function pintar(el, o) {
    const { Tabla, esc, ars } = o, est = { c: calcular(o.filas), t: leer() };
    el.innerHTML = '<div id="pc-tabla"></div><p class="nota" id="pc-nota"></p>';
    const filasT = () => [{ clave: '', etiqueta: 'Cuesta total (devengado)', ayuda: 'Punto de partida: lo que cuesta el trabajo del mes.', importe: est.c.base, base: true }].concat(est.c.partidas);
    const grid = Tabla.crear({
      el: el.querySelector('#pc-tabla'), id: o.id || 'puente-costo-v1', compacta: true, esc, vacio: 'Sin datos.',
      columnas: [
        { k: 'suma', titulo: 'Suma', tipo: 'txt', fijo: true, min: 46, texto: f => (f.base ? '✓' : est.t.has(f.clave) ? '✓' : ''),
          html: f => (f.base ? '<span title="Punto de partida">●</span>' : '<input type="checkbox" data-pc="' + esc(f.clave) + '"' + (est.t.has(f.clave) ? ' checked' : '') + ' aria-label="Sumar ' + esc(f.etiqueta) + '">') },
        { k: 'etiqueta', titulo: 'Partida', tipo: 'txt', cls: 'izq', fijo: true, min: 250, texto: f => f.etiqueta, html: f => '<span title="' + esc(f.ayuda) + '">' + esc(f.etiqueta) + '</span>' },
        { k: 'importe', titulo: 'Importe', tipo: 'n', fijo: true, min: 110, texto: f => ars(f.importe), valor: f => f.importe || 0 },
      ],
      pie: () => { const r = resultado(est.c, est.t); return ['', 'Costo con lo tildado', ars(r.total)]; },
    });
    const nota = () => {
      const r = resultado(est.c, est.t);
      el.querySelector('#pc-nota').innerHTML = 'Tildá las partidas para sumarlas al Cuesta total; con todas tildadas llegás al <b>Costo Excel: ' + esc(ars(est.c.excel)) + '</b>. '
        + (Math.abs(r.dif) < 0.5 ? '<b>Coincide con lo tildado.</b>' : 'Falta explicar con lo tildado: <b>' + esc(ars(r.dif)) + '</b>.') + ' Aguinaldo y bajas (' + esc(ars(est.c.info.lineas)) + ') y bono de proyecto (' + esc(ars(est.c.info.bono)) + ') están en los dos costos, por eso no explican la diferencia.'
        + (Math.abs(est.c.partidas[3].importe) >= 0.5 ? ' «Otros / sin clasificar» no es cero: revisá conceptos sin catalogar o sin tratamiento.' : '');
    };
    el.addEventListener('change', ev => {
      const b = ev.target && ev.target.closest && ev.target.closest('[data-pc]'); if (!b) return;
      if (b.checked) est.t.add(b.dataset.pc); else est.t.delete(b.dataset.pc);
      guardar(est.t); grid.render(filasT()); nota();
    });
    grid.render(filasT()); nota();
    return { actualizar(filas) { est.c = calcular(filas); grid.render(filasT()); nota(); } };
  }

  return { calcular, resultado, pintar, PARTIDAS };
});
