import { test } from 'node:test';
import assert from 'node:assert/strict';
import { valoresTecnicos, valoresParaActa, ORIGEN_RAM_TIPICA } from '../src/tecnico/valores.js';

const referencia = {
  procesador: 'Core i7', velocidad_ghz: 1.7, nucleos: 10, bus_mhz: 3200, almacenamiento: '512 GB', tecnologia: 'SSD',
  sistema_operativo: 'Windows 11', office: null, antivirus: null, otros: null,
  nota: 'Equipo de referencia. Velocidad aproximada: verificar.', origenes: {},
};
const equipo = (o = {}) => ({ ram_gb: 16, origenes: { ram_gb: { origen: ORIGEN_RAM_TIPICA } }, nota_tecnica: null, ...o });

test('prioridad: dato propio del equipo > catálogo > vacío, con su origen', () => {
  const x = valoresTecnicos({ referencia, equipo: equipo({ procesador: 'Core i5', origenes: { procesador: { origen: 'Edición manual' } } }) });
  assert.deepEqual(x.campos.procesador, { valor: 'Core i5', fuente: 'equipo', origen: 'Edición manual' });
  assert.deepEqual(x.campos.nucleos, { valor: 10, fuente: 'referencia', origen: 'Catálogo' });
  assert.deepEqual(x.campos.office, { valor: null, fuente: null, origen: null });
  assert.equal(x.campos.ram_gb.fuente, 'equipo');
});

test('la nota técnica del equipo prevalece y marca "verificar"', () => {
  assert.equal(valoresTecnicos({ referencia, equipo: equipo() }).verificar, true); // viene de la referencia
  const x = valoresTecnicos({ referencia, equipo: equipo({ nota_tecnica: 'Chip por verificar (M4 o M5).' }) });
  assert.equal(x.nota, 'Chip por verificar (M4 o M5).');
  assert.equal(valoresTecnicos({ referencia: { ...referencia, nota: 'ok' }, equipo: equipo() }).verificar, false);
});

test('sin referencia ni equipo: todo vacío y no se inventa nada', () => {
  const x = valoresTecnicos({});
  assert.ok(Object.values(x.campos).every((c) => c.valor === null));
  assert.equal(x.nota, null);
});

test('valores para el acta: unidades y coma decimal', () => {
  const a = valoresParaActa(valoresTecnicos({ referencia, equipo: equipo({ origenes: { ram_gb: { origen: 'Hoja Memory (ampliación)' } }, ram_gb: 32 }) }));
  assert.deepEqual(a, {
    procesador: 'Core i7', velocidad: '1,70 GHz', nucleos: '10', bus: '3200 MHz', ram: '32 GB',
    almacenamiento: '512 GB', tecnologia: 'SSD', sistemaOperativo: 'Windows 11', office: null, antivirus: null, otros: null,
  });
});

test('la RAM típica sin verificar no se imprime por defecto; con la opción activada sí', () => {
  const v = valoresTecnicos({ referencia, equipo: equipo() });
  assert.equal(valoresParaActa(v).ram, null);
  assert.equal(valoresParaActa(v, { imprimirRamSinVerificar: false }).ram, null);
  assert.equal(valoresParaActa(v, { imprimirRamSinVerificar: true }).ram, '16 GB');
});
