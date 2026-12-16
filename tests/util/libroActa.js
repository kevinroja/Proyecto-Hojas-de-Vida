/** Libro sintético para probar las actas (sin datos reales). Mismo formato que devuelve leerLibro(). */
let n = 1;
const f = (o) => ({ _fila: n++, ...o });
const staff = (id, nombre, extra = {}) => f({ 'Oracle ID': id, Name: nombre, Division: 'Área X', 'Correo Corporativo': `${nombre.split(' ')[0].toLowerCase()}@test.com`, 'Hiring process status': 'Hired', ...extra });
const pc = (cod, sub, serial, af, fecha, extra = {}) => f({ Employee_Code: cod, Sub_Item: sub, Serial: serial, 'Activo Fijo GCoE': af, Purchase_Month: fecha, ...extra });
const mon = (cod, serial, af, extra = {}) => f({ Employee_Code: cod, Sub_Item: 'Monitor_Samsung', Serial: serial, Modelo: 'S24', 'Activo Fijo GCOE': af, ...extra });

export function libroActa() {
  n = 3;
  return {
    errores: [], hojasFaltantes: [],
    hojas: {
      Staff_control: { filas: [
        staff(100, 'Ana Completa'),
        staff(200, 'Beto SinCorreo', { 'Correo Corporativo': null }),
        staff(300, 'Caro DosPC'),
        staff(400, 'Dani SoloDocking'),
        staff(500, 'Eli Baja', { 'Hiring process status': 'Dismissed' }),
        staff(600, 'Fabi TresMonitores'),
      ] },
      Computer: { filas: [
        pc(100, 'HPEliteBook840G11', 'SER100', 'GCoE-100', new Date('2025-03-01'), { RAM: '16GB' }),
        pc(200, 'Equipo Portatil', 'SER200', 'GCoE-200', new Date('2025-03-01')),
        pc(300, 'Portatil Lenovo ThinkPad L14', 'SER300A', 'GCoE-301', new Date('2024-01-01')),
        pc(300, 'MacBook Pro 16', 'SER300B', 'GCoE-302', new Date('2025-06-01')),
        pc(500, 'HPProbook440G10', 'SER500', 'GCoE-500', null),
        pc(600, 'Portatil Lenovo ThinkPad L14', null, 'GCoE-600', new Date('2025-01-01')),
      ] },
      Monitor: { filas: [
        mon(100, 'MON100', 'GCoE-M100'),
        mon(600, 'MON600A', 'GCoE-M600A'),
        mon(600, null, 'GCoE-M600B'),
        mon(600, 'MON600C', 'GCoE-M600C'),
      ] },
      Docking: { filas: [
        f({ Employee_Code: 100, Sub_Item: 'Dock', 'Activo Fijo': 'D1' }),
        f({ Employee_Code: 100, Sub_Item: 'Dock', 'Activo Fijo': 'D2' }),
        f({ Employee_Code: 400, Sub_Item: 'Dock', 'Activo Fijo': 'D3' }),
      ] },
      KIT: { filas: [f({ Employee_Code: 100, Sub_Item: 'Combo Teclado y Mouse Logitech MK470 Inalámbrico' })] },
      Headset: { filas: [f({ Employee_Code: 100, Sub_Item: 'Headset', 'Activo Fijo': 'H1' })] },
    },
  };
}
