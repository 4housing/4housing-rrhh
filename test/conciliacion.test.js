const test = require('node:test'), assert = require('node:assert/strict');
const K = require('../js/rrhh-conciliacion.js');
// Datos SINTÉTICOS
const grupoDe = l => ({ 1: 'mens', 2: 'ope', 3: 'nqn' })[l] || '';
const informeFilas = [{ legajo: 1, costo4H: 1000, oc: 500, aguinaldo: 0, bajas: 0, bono: 0, cuestaTotal: 1500 }, { legajo: 2, costo4H: 800, oc: 300, aguinaldo: 10, bajas: 0, bono: 5, cuestaTotal: 1115 }, { legajo: 3, costo4H: 0, oc: 200, aguinaldo: 0, bajas: 0, bono: 0, cuestaTotal: 200 }];
const filas = [{ empresa: '4H_OC', legajo: 1, nro_concepto: 55000, importe: 500 }, { empresa: '4H_OC', legajo: 2, nro_concepto: 55010, importe: 300 }, { empresa: '4H_OC', legajo: 3, nro_concepto: 55011, importe: 200 }, { empresa: '4H', legajo: 1, nro_concepto: 6000, importe: 999 }, { empresa: '4H_OC', legajo: 1, nro_concepto: 91000, importe: 77 }, { empresa: '4H_OC', legajo: 1, nro_concepto: 99999, importe: 0 }];
test('agrupa el costo y el efectivo Tango por grupo y cierra contra el total', () => {
  const r = K.conciliar({ informeFilas, filas, grupoDe, efHist: null });
  assert.deepStrictEqual(r.grupos.map(g => g.clave), ['mens', 'ope', 'nqn']);          // sin grupo no aparece si está vacío
  assert.equal(r.total.efectivoTango, 1000); assert.equal(r.total.cuesta, 2815);
  assert.equal(r.controles.find(c => c.clave === 'cuesta').ok, true);
  assert.equal(r.ok, true);
});
test('persona sin grupo con efectivo: el control falla; histórico distinto de Tango: falla', () => {
  const r = K.conciliar({ informeFilas: informeFilas.concat([{ legajo: 9, costo4H: 0, oc: 50, cuestaTotal: 50 }]), filas: filas.concat([{ empresa: '4H_OC', legajo: 9, nro_concepto: 55000, importe: 50 }]), grupoDe, efHist: [{ legajo: 1, importe: 500 }] });
  assert.equal(r.controles.find(c => c.clave === 'sin_grupo').ok, false);
  assert.equal(r.controles.find(c => c.clave === 'ef_hist').ok, false);
  assert.equal(r.grupos.find(g => g.clave === '').efectivoTango, 50);
});
test('con fotos de las solapas de efectivo: compara lo calculado por la app contra el efectivo Tango del grupo', () => {
  const r = K.conciliar({ informeFilas, filas, grupoDe, efHist: null, fotos: [{ grupo: 'mens', totalApp: 500, totalTango: 500 }, { grupo: 'ope', totalApp: 290, totalTango: 300 }] });
  assert.equal(r.controles.find(c => c.clave === 'app_mens').ok, true);
  assert.equal(r.controles.find(c => c.clave === 'app_ope').ok, false);
  const nqn = r.controles.find(c => c.clave === 'app_nqn'); assert.equal(nqn.ok, false); assert.equal(nqn.pendiente, true); assert.equal(nqn.a, null);   // sin foto guardada: no se inventa
  assert.equal(r.grupos.find(g => g.clave === 'ope').efApp, 290);
});

test('grupoEfectivo: quien tiene escala administrativa vigente cuenta como mensualizado aunque figure jornalizado; lo asignado a mano y Neuquén no se tocan', () => {
  const esc = [{ grupo: 'administrativo', categoria: 'INT I', periodo: '2026-09' }, { grupo: 'operario', categoria: 'OFI', periodo: '2026-09' }];
  const per = '2026-11';
  assert.equal(K.grupoEfectivo('ope', { legajo: 1, categoria_escala: 'INT I' }, esc, per), 'mens');                 // administrativa por su categoría de escala
  assert.equal(K.grupoEfectivo('ope', { legajo: 2, categoria_recibo: ' INT I ' }, esc, per), 'mens');              // por la del recibo, sin espacios
  assert.equal(K.grupoEfectivo('ope', { legajo: 3, categoria_escala: 'OFI' }, esc, per), 'ope');                    // categoría de operario: sigue operario
  assert.equal(K.grupoEfectivo('ope', { legajo: 4, categoria_escala: 'INT I', grupo: 'operario' }, esc, per), 'ope'); // asignado a mano manda
  assert.equal(K.grupoEfectivo('nqn', { legajo: 5, categoria_escala: 'INT I' }, esc, per), 'nqn');                  // Neuquén no se toca
  assert.equal(K.grupoEfectivo('ope', { legajo: 6, categoria_escala: 'INT I' }, esc, '2026-08'), 'ope');            // todavía no había escala ese mes
  assert.equal(K.grupoEfectivo('ope', { legajo: 7, categoria_escala: 'INT I' }, [], per), 'ope');                   // sin escalas cargadas: queda como estaba
  assert.equal(K.grupoEfectivo('mens', { legajo: 8 }, esc, per), 'mens');
  assert.equal(K.grupoEfectivo('ope', null, esc, per), 'ope');
});
