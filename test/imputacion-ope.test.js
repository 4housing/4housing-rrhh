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

test('desdePlani: proyecto del día según la planificación, ignora ausentes y no habilitados', () => {
  const lista = [{ codigo: 'IF4417', nombre: 'IF4417 VICUÑA' }, { codigo: 'PL0096', nombre: 'PL0096 ANDY' }];
  const entradas = [{ legajo: 7, fecha: '2030-01-05', tipo: 'sabado', cantidad: 1 }, { legajo: 7, fecha: '2030-01-06', tipo: 'sabado', cantidad: 1 }, { legajo: 8, fecha: '2030-01-05', tipo: 'extra50oc', cantidad: 2 }, { legajo: 9, fecha: '2030-01-05', tipo: 'sabado', cantidad: 1 }];
  const detalle = [
    { fecha: '2030-01-05', legajo: 7, proyecto_codigo: null, proyecto_nombre: '4417 VICUÑA', horas_normales: 8, horas_extra: 0 },
    { fecha: '2030-01-05', legajo: 7, proyecto_nombre: 'PL0096 ANDY', horas_normales: 2, horas_extra: 0 },
    { fecha: '2030-01-06', legajo: 7, proyecto_nombre: 'PL0096 ANDY', horas_normales: 8, ausente: true },
    { fecha: '2030-01-05', legajo: 8, proyecto_nombre: 'PL0096 ANDY', horas_normales: 8, horas_extra: 1 },
    { fecha: '2030-01-05', legajo: 8, proyecto_nombre: 'IF4417 VICUÑA', horas_normales: 0, horas_extra: 3 },
    { fecha: '2030-01-05', legajo: 9, proyecto_nombre: 'OTRO SIN HABILITAR', horas_normales: 8 }];
  const m = O.desdePlani({ entradas, detalle, lista });
  assert.equal(m.get(O.key('2030-01-05', 7, 'sabado')).codigo, 'IF4417');
  assert.equal(m.get(O.key('2030-01-05', 7, 'sabado')).varios, true);
  assert.equal(m.has(O.key('2030-01-06', 7, 'sabado')), false);
  assert.equal(m.get(O.key('2030-01-05', 8, 'extra50oc')).codigo, 'IF4417');
  assert.equal(m.has(O.key('2030-01-05', 9, 'sabado')), false);
});

test('emparejar: deduce por el código alfanumérico aunque el nombre no coincida', () => {
  const lista = [{ codigo: 'IF4417', nombre: 'IF4417 VICUÑA' }, { codigo: 'PL0096', nombre: 'PL0096 ANDY' }, { codigo: 'PL0090', nombre: 'PL0090 MARIQUEL' }];
  assert.equal(O.emparejar(lista, { nombre: 'Vicuña obra 4417' }).codigo, 'IF4417');
  assert.equal(O.emparejar(lista, { nombre: 'IF-4417 Vicuna' }).codigo, 'IF4417');
  assert.equal(O.emparejar(lista, { nombre: 'ANDY pl96x', codigo: 'PL0096' }).codigo, 'PL0096');
  assert.equal(O.emparejar(lista, { nombre: 'PL 0090 otro' }).codigo, 'PL0090');
  assert.equal(O.emparejar(lista, { nombre: 'Proyecto 9999' }), null);
});

test('textoPlani: dice qué figura en la plani, o que no figura', () => {
  const en = [{ legajo: 1, fecha: '2030-01-05', tipo: 'sabado' }, { legajo: 2, fecha: '2030-01-05', tipo: 'sabado' }];
  const m = O.textoPlani({ entradas: en, detalle: [{ fecha: '2030-01-05', legajo: 1, proyecto_codigo: 'X1', proyecto_nombre: 'Obra' }] });
  assert.equal(m.get(O.key('2030-01-05', 1, 'sabado')), 'X1 · Obra');
  assert.match(m.get(O.key('2030-01-05', 2, 'sabado')), /No figura/);
});

test('emparejar: «OE-V-4432-03» es el IF4432 (prefijo distinto, mismo número)', () => {
  const lista = [{ codigo: 'IF4432', nombre: 'IF4432 SECINT VM' }, { codigo: 'IF4417', nombre: 'IF4417 VICUÑA' }];
  assert.equal(O.emparejar(lista, { codigo: 'OE-V-4432-03', nombre: 'Edificio' }).codigo, 'IF4432');
  assert.equal(O.emparejar(lista, { codigo: 'OE-V-5555-03' }), null);
});
