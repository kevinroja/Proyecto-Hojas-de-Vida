/** Filas sintéticas con la forma de las hojas Catalogo y Equipos (sin datos reales). */
const TIPICA = 'Típico del modelo (sin verificar)';
const REGLA_5CD = 'Serial 5CD = ProBook (referencia original mal categorizada)';
let n = 0;

const cat = (o) => ({ _fila: 5 + n++, Marca: null, Procesador: null, 'Velocidad (GHz)': null, Núcleos: null, 'Bus (MHz)': null,
  Almacenamiento: null, Tecnología: null, 'Sistema operativo': null, Office: null, Antivirus: null, 'Origen / observaciones': null, ...o });
const eq = (o) => ({ _fila: 2 + n++, Serial: null, 'Activo Fijo GCoE': null, 'Sub_Item original': null, SubCategory: 'HP Standard',
  'Referencia estándar final': null, 'Regla aplicada': 'Por referencia', 'RAM (GB)': null, 'Origen de la RAM': null, Alerta: null,
  Procesador: null, 'Velocidad (GHz)': null, Núcleos: null, 'Bus (MHz)': null, Almacenamiento: null, Tecnología: null,
  'Sistema operativo': null, Office: null, Antivirus: null, 'Nota técnica': null, ...o });

const PROBOOK = { Procesador: 'Core i7', 'Velocidad (GHz)': '1,70', Núcleos: 10, 'Bus (MHz)': 3200, Almacenamiento: '512 GB', Tecnología: 'SSD', 'Sistema operativo': 'Windows 11 Enterprise' };
const ELITE = { Procesador: 'Core Ultra 7', 'Velocidad (GHz)': '1,70', Núcleos: 12, 'Bus (MHz)': 5600, Almacenamiento: '1 TB', Tecnología: 'SSD', 'Sistema operativo': 'Windows 11 Enterprise' };

export function filasSinteticas() {
  n = 0;
  const catalogo = [
    cat({ 'Referencia estándar': 'HP ProBook 440', Marca: 'HP', ...PROBOOK, 'Origen / observaciones': 'Equipo de referencia. Velocidad aproximada: verificar.' }),
    cat({ 'Referencia estándar': 'HP EliteBook 840', Marca: 'HP', ...ELITE }),
    cat({ 'Referencia estándar': 'Apple MacBook Pro', Marca: 'Apple', Procesador: 'M4 Pro', Almacenamiento: '512 GB', Tecnología: 'SSD', 'Sistema operativo': 'macOS' }),
    cat({ 'Referencia estándar': 'HP ZBook Power 16', Marca: 'HP', Procesador: 'Core Ultra 9', 'Velocidad (GHz)': '2,30', Núcleos: 16, 'Bus (MHz)': 5600, Almacenamiento: '1 TB', Tecnología: 'SSD', 'Sistema operativo': 'Windows 11 Enterprise' }),
    cat({ 'Referencia estándar': 'Lenovo ThinkPad L14', Marca: 'Lenovo', Procesador: 'Core Ultra 7', 'Velocidad (GHz)': 'muy rápido', Núcleos: 8, 'Bus (MHz)': 8533, Almacenamiento: '512 GB', Tecnología: 'SSD', 'Sistema operativo': 'Windows 11 Enterprise' }),
  ];
  const equipos = [
    eq({ Serial: '5CD0000001', 'Activo Fijo GCoE': 'GCoE-1', 'Sub_Item original': 'HPProbook440G10', 'Referencia estándar final': 'HP ProBook 440', 'RAM (GB)': 16, 'Origen de la RAM': TIPICA, ...PROBOOK }),
    eq({ Serial: 'ABC0000002', 'Activo Fijo GCoE': 'Pendiente Activo', 'Sub_Item original': 'HPEliteBook840G11', 'Referencia estándar final': 'HP EliteBook 840', 'RAM (GB)': 32, 'Origen de la RAM': 'De fábrica (EliteBook)', ...ELITE }),
    eq({ Serial: '5CD0000003', 'Activo Fijo GCoE': 'GCoE-3', 'Sub_Item original': 'HPEliteBook840G11', 'Referencia estándar final': 'HP ProBook 440', 'Regla aplicada': REGLA_5CD, 'RAM (GB)': 16, 'Origen de la RAM': TIPICA, ...PROBOOK }),
    eq({ Serial: 'MAC0000001', 'Activo Fijo GCoE': 'GCoE-4', 'Sub_Item original': 'MacBook Pro 16', SubCategory: 'Macbook', 'Referencia estándar final': 'Apple MacBook Pro 16"', 'RAM (GB)': 128, 'Origen de la RAM': 'Inventario', Procesador: 'Apple M5 Max', Almacenamiento: '2 TB', Tecnología: 'SSD', 'Sistema operativo': 'macOS', 'Nota técnica': 'Chip del nombre del inventario.' }),
    eq({ Serial: 'MAC0000002', 'Activo Fijo GCoE': '0', 'Sub_Item original': 'MacBook Pro', SubCategory: 'Macbook', 'Referencia estándar final': 'POR DEFINIR (MacBook Pro sin tamaño)', 'Nota técnica': 'Chip por verificar (M4 o M5).' }),
    eq({ Serial: 'PORT0000006', 'Sub_Item original': 'Equipo Portatil', 'Referencia estándar final': 'POR DEFINIR (sin marca ni modelo)' }),
    eq({ Serial: 'EB80000007', 'Activo Fijo GCoE': 'GCoE-7', 'Sub_Item original': 'HPEliteBook8G1I14', 'Referencia estándar final': 'HP EliteBook 8 14"', 'RAM (GB)': 32, 'Origen de la RAM': 'De fábrica (EliteBook)' }),
    eq({ Serial: 'DUP0000008', 'Activo Fijo GCoE': 'GCoE-8', 'Sub_Item original': 'HPProbook440G10', 'Referencia estándar final': 'HP ProBook 440', Alerta: 'Serial repetido en Computer', ...PROBOOK }),
    eq({ Serial: '5CD0000001', 'Activo Fijo GCoE': 'GCoE-1', 'Sub_Item original': 'HP Probook 440 G10', 'Referencia estándar final': 'HP ProBook 440', ...PROBOOK }), // mismo serial y Sub_Item que la 1.ª
    eq({ Serial: null, 'Sub_Item original': 'HPProbook440G10', 'Referencia estándar final': 'HP ProBook 440' }),
  ];
  return { catalogo, equipos };
}
