const test = require('node:test'), assert = require('node:assert/strict');
const O = require('../js/rrhh-imputacion-ope.js');
const set = new Set([1, 2]);
test('entradas: con novedades de Tango usa esas (por día y persona) y suma repetidas', () => {
  const r = O.entradas({ mes: '2026-11', set, nov: [
    { legajo: 1, fecha: '2026-11-07', cod_novedad: 'SABADO', cantidad: 1 }, { legajo: 1, fecha: '2026-11-11', cod_novedad: 'FERIADO', cantidad: 1 },
    { legajo: 1, fecha: '2026-11-26', cod_novedad: 'HRSEX1', cantidad: 2 }, { legajo: 9, fecha: '2026-11-07', cod_novedad: 'SABADO', cantidad: 1 },
    { legajo: 2, fecha: '2026-10-31', cod_novedad: 'SABADO', cantidad: 1 }, { legajo: 2, fecha: '2026-11-14', cod_novedad: 'SABADO', cantidad: 0.5 }, { legajo: 2, fecha: '2026-11-14', cod_novedad: 'SABADO', cantidad: 0.5 }] });
  assert.equal(r.entradas.length, 4);   // el legajo 9 no es jornalero y el 31/10 es de otro mes
  assert.deepEqual(r.entradas.map(e => e.tipo + e.legajo), ['sabado1', 'feriado1', 'extra50oc1', 'sabado2']);
  assert.equal(r.entradas[3].cantidad, 1);
  assert.match(r.origenDias, /Tango/);
});
test('entradas: sin novedades de días usa lo aprobado en Fichadas (sábado, domingo y feriado) y las horas de la app', () => {
  const r = O.entradas({ mes: '2026-11', set, nov: [], feriados: new Set(['2026-11-23']),
    partes: [{ legajo: 1, fecha: '2026-11-07', estado: 'revisado', extra50_aprobada_min: 60 }, { legajo: 1, fecha: '2026-11-08', estado: 'revisado', extra100_aprobada_min: 30 },
      { legajo: 1, fecha: '2026-11-23', estado: 'revisado', extra50_aprobada_min: 10 }, { legajo: 1, fecha: '2026-11-10', estado: 'revisado', extra50_aprobada_min: 60 }, { legajo: 2, fecha: '2026-11-14', estado: 'pendiente', extra50_aprobada_min: 60 }],
    carga: [{ legajo: 2, fecha: '2026-11-20', codigo: 'HRSEX1', cantidad: 3, empresa: '4H_OC' }, { legajo: 2, fecha: '2026-11-21', codigo: 'HRSEX1', cantidad: 3, empresa: '4H' }] });
  assert.deepEqual(r.entradas.map(e => e.fecha + e.tipo), ['2026-11-07sabado', '2026-11-08feriado', '2026-11-23feriado', '2026-11-20extra50oc']);
  assert.match(r.origenDias, /Fichadas/);
});
test('filas: importe como Efectivo operarios (sábado ×9×1,5, feriado ×9×2, medio jornal ×5×2, HE ×1,5) y proyecto elegido', () => {
  const e = [{ legajo: 1, fecha: '2026-11-07', tipo: 'sabado', cantidad: 1 }, { legajo: 1, fecha: '2026-11-11', tipo: 'feriado', cantidad: 2 }, { legajo: 2, fecha: '2026-11-11', tipo: 'feriado', cantidad: 1 }, { legajo: 1, fecha: '2026-11-26', tipo: 'extra50oc', cantidad: 2 }, { legajo: 3, fecha: '2026-11-07', tipo: 'sabado', cantidad: 1 }];
  const dest = new Map([[O.key('2026-11-07', 1, 'sabado'), { codigo: 'P1', nombre: 'Uno' }]]);
  const f = O.filas({ entradas: e, valorHora: l => ({ 1: 1000, 2: 2000 })[l] || null, medio: new Set([2]), nombre: l => 'Persona ' + l, destinos: dest });
  assert.equal(f[0].importe, 13500); assert.equal(f[0].proyecto, 'P1');
  assert.equal(f[1].importe, 36000); assert.equal(f[1].proyecto, '');
  assert.equal(f[2].importe, 20000);          // medio jornal: 2000 × 5 × 2
  assert.equal(f[3].importe, 3000);
  assert.equal(f[4].importe, null);           // sin valor hora no se valoriza
  assert.ok(f.every(x => x.estado === 'autorizada' && x.jornal && x.id.startsWith('ope|')));
});
