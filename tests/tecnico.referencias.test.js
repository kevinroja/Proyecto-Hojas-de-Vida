import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  claveAlias, claveEquipo, crearTablaAlias, resolverReferencia, construirContextoSeriales, REGLA_5CD,
} from '../src/tecnico/referencias.js';

const alias = crearTablaAlias([
  { textoOriginal: 'HPProbook440G10', referencia: 'HP ProBook 440' },
  { textoOriginal: 'HPEliteBook840G11', referencia: 'HP EliteBook 840' },
  { textoOriginal: 'Hp Zbook Power 16 Inch', referencia: 'HP ZBook Power 16' },
  { textoOriginal: 'Equipo Portatil', referencia: null, porDefinir: 'sin marca ni modelo' },
  { textoOriginal: 'HP ProBook', referencia: null, porDefinir: 'ProBook sin número de modelo' },
]);
const r = (subItem, serial, subCategoria) => resolverReferencia({ subItem, serial, subCategoria }, alias);

test('clave de alias: ignora mayúsculas, tildes, espacios y signos', () => {
  assert.equal(claveAlias('HP ProBook 440 G10'), claveAlias('HPProbook440G10'));
  assert.equal(claveAlias(' Portátil  Lenovo-L14 '), 'portatillenovol14');
  assert.equal(claveAlias(null), '');
});

test('clave de equipo: serial en mayúsculas + Sub_Item normalizado', () => {
  assert.equal(claveEquipo(' abc1 ', 'HP Probook 440'), 'ABC1|hpprobook440');
});

test('tabla de alias: duplicados coherentes se aceptan; destinos contradictorios fallan', () => {
  assert.equal(crearTablaAlias([{ textoOriginal: 'A b', referencia: 'X' }, { textoOriginal: 'ab', referencia: 'X' }]).size, 1);
  assert.throws(() => crearTablaAlias([{ textoOriginal: 'A b', referencia: 'X' }, { textoOriginal: 'ab', referencia: 'Y' }]), /conflicto/);
});

test('resolución por alias: definida, por definir y sin alias', () => {
  assert.deepEqual(r('HP Probook 440 G10', 'XYZ1'), { referencia: 'HP ProBook 440', estado: 'definida', regla: 'Por referencia', motivo: null });
  const pd = r('Equipo Portatil', 'XYZ1');
  assert.deepEqual([pd.referencia, pd.estado, pd.motivo], [null, 'por_definir', 'sin marca ni modelo']);
  const sin = r('Algo Nuevo 3000', 'XYZ1');
  assert.deepEqual([sin.referencia, sin.estado], [null, 'sin_alias']);
});

test('regla 5CD: EliteBook 840 y "sin marca ni modelo" con serial 5CD son ProBook', () => {
  for (const sub of ['HPEliteBook840G11', 'Equipo Portatil']) {
    const x = r(sub, '5CD1234ABC');
    assert.equal(x.referencia, 'HP ProBook 440');
    assert.equal(x.regla, REGLA_5CD.nombre);
  }
  assert.equal(r('HPEliteBook840G11', ' 5cd1234abc ').referencia, 'HP ProBook 440'); // sin distinguir mayúsculas
});

test('regla 5CD: no se aplica sin prefijo 5CD ni a referencias que no son reclasificables', () => {
  assert.equal(r('HPEliteBook840G11', 'ABC1234').referencia, 'HP EliteBook 840');
  assert.equal(r('Hp Zbook Power 16 Inch', '5CD0000001').referencia, 'HP ZBook Power 16'); // ZBook con 5CD: se conserva
  const pb = r('HP ProBook', '5CD5014YKC'); // ProBook sin número: sigue por definir
  assert.deepEqual([pb.referencia, pb.estado], [null, 'por_definir']);
  assert.equal(r('HPProbook440G10', '5CD1').referencia, 'HP ProBook 440');
});

test('regla 5CD: excepciones que quedan para revisión (Macbook y serial también ZBook)', () => {
  const mac = r('Equipo Portatil', '5CD5141J49', 'Macbook');
  assert.equal(mac.referencia, null);
  assert.match(mac.conflicto, /Macbook/);

  const registros = [
    { subItem: 'Hp Zbook Power 16 Inch', serial: '5CD5141J49' },
    { subItem: 'Equipo Portatil', serial: '5cd5141j49' },
  ];
  const ctx = construirContextoSeriales(registros, alias);
  assert.ok(ctx.serialesConZBook.has('5CD5141J49'));
  const rep = resolverReferencia({ subItem: 'Equipo Portatil', serial: '5CD5141J49' }, alias, ctx);
  assert.equal(rep.referencia, null);
  assert.match(rep.conflicto, /ZBook/);
  // otro serial 5CD no afectado
  assert.equal(resolverReferencia({ subItem: 'Equipo Portatil', serial: '5CD9999999' }, alias, ctx).referencia, 'HP ProBook 440');
});
