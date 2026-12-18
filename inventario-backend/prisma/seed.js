require("dotenv").config();
const bcrypt = require("bcrypt");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const ORG_NAME = "Cid Pujllay";
const LIMA = "America/Lima";
const MOTIVO_INGRESO = "Carga inicial de inventario";
const MOTIVO_ALTA_UNIDAD = "Alta de unidad física";

// ---------------------------------------------------------------------------
// Utilidades de fechas y azar reproducible
// ---------------------------------------------------------------------------
const hoyLima = () => new Date().toLocaleDateString("en-CA", { timeZone: LIMA });

function sumarDias(iso, dias) {
  const d = new Date(`${iso}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const medianocheUTC = (iso) => new Date(`${iso}T00:00:00.000Z`);
const utcAT = (iso, hora, minuto = 0) =>
  new Date(
    `${iso}T${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}:00.000Z`
  );
const diaSemana = (iso) => new Date(`${iso}T12:00:00.000Z`).getUTCDay();

function hashTexto(texto) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function azar(seed) {
  let a = seed; // mulberry32
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Productos, piezas y equipos (ItemType = SIMPLE)
// [nombre, sku, stock, stock mínimo]
// ---------------------------------------------------------------------------
const PIEZAS = [
  // Ítems que ya existían: se completan si están en cero
  ["beebot", "PUJ-BEE-001", 20, 5],
  ["placa microbit", "PUJ-MIC-001", 30, 10],
  ["sensor de sonido", "PUJ-SEN-SON-001", 18, 5],
  ["camara", "PUJ-CAM-001", 12, 4],
  ["luces let", "PUJ-LED-STRIP-001", 40, 12],

  // Robótica y electrónica
  ["Placa Arduino UNO R3", "PUJ-ARD-UNO-001", 35, 10],
  ["Protoboard 830 puntos", "PUJ-PROTO-830-001", 40, 12],
  ["Cable USB tipo B", "PUJ-USB-B-001", 25, 8],
  ["Sensor ultrasónico HC-SR04", "PUJ-SEN-ULT-001", 22, 6],
  ["Servomotor SG90", "PUJ-SERVO-SG90-001", 45, 12],
  ["LED rojo", "PUJ-LED-ROJO-001", 180, 50],
  ["LED verde", "PUJ-LED-VERDE-001", 160, 50],
  ["LED azul", "PUJ-LED-AZUL-001", 140, 40],
  ["Resistencia 220 ohm", "PUJ-RES-220-001", 500, 150],
  ["Resistencia 1k ohm", "PUJ-RES-1K-001", 400, 120],
  ["Cables jumper macho-macho", "PUJ-JMP-MM-001", 60, 20],
  ["Cables jumper macho-hembra", "PUJ-JMP-MH-001", 50, 15],
  ["Batería 9V", "PUJ-BAT-9V-001", 18, 20],
  ["Placa de expansión micro:bit", "PUJ-MIC-EXP-001", 15, 5],
  ["Cables cocodrilo", "PUJ-COC-001", 60, 15],
  ["Batería AAA", "PUJ-BAT-AAA-001", 80, 30],
  ["Portapilas AAA", "PUJ-PORT-AAA-001", 20, 6],
  ["Transistor 2N2222", "PUJ-TRA-2N2222-001", 100, 30],
  ["Buzzer activo", "PUJ-BUZ-ACT-001", 30, 10],

  // Impresión 3D y fabricación digital
  ["Impresora 3D Creality Ender 3", "PUJ-IMP-3D-001", 3, 1],
  ["Filamento PLA blanco", "PUJ-FIL-PLA-BLA-001", 8, 4],
  ["Filamento PLA negro", "PUJ-FIL-PLA-NEG-001", 2, 6],
  ["Filamento PLA rojo", "PUJ-FIL-PLA-ROJ-001", 5, 3],
  ["Filamento PLA azul", "PUJ-FIL-PLA-AZU-001", 4, 3],
  ["Espátula 3D", "PUJ-ESP-3D-001", 6, 2],
  ["Pinza de corte", "PUJ-PIN-COR-001", 8, 3],
  ["Alcohol isopropílico", "PUJ-ALC-ISO-001", 10, 4],
  ["Cinta de enmascarar", "PUJ-CIN-MAS-001", 15, 5],

  // Energía y ciencias
  ["Panel solar 5V", "PUJ-PAN-SOL-001", 12, 4],
  ["Motor DC 3-6V", "PUJ-MOT-DC-001", 25, 8],
  ["Hélice plástica", "PUJ-HEL-001", 20, 6],
  ["Batería recargable 18650", "PUJ-BAT-18650-001", 16, 8],
  ["Microscopio binocular", "PUJ-MIC-BIN-001", 4, 2],
  ["Juego de portaobjetos", "PUJ-POR-001", 10, 4],
  ["Lupa", "PUJ-LUP-001", 15, 5],
  ["Gotero", "PUJ-GOT-001", 30, 10],
  ["Pinza de disección", "PUJ-PIN-DIS-001", 12, 4],
  ["Guantes de nitrilo (par)", "PUJ-GUA-NIT-001", 8, 20],
  ["Mandil de laboratorio", "PUJ-MAN-LAB-001", 15, 5],

  // Drones y programación
  ["Dron Tello EDU", "PUJ-DRO-TEL-001", 4, 2],
  ["Batería Tello", "PUJ-BAT-TEL-001", 8, 4],
  ["Hélices de repuesto", "PUJ-HEL-TEL-001", 20, 8],
  ["Cargador múltiple Tello", "PUJ-CAR-TEL-001", 4, 2],
  ["Jaula protectora", "PUJ-JAUL-001", 5, 2],
  ["Tarjetas de algoritmos", "PUJ-TAR-ALG-001", 6, 2],
  ["Tablero de programación", "PUJ-TAB-PRO-001", 6, 2],
  ["Dados de movimiento", "PUJ-DAD-MOV-001", 12, 4],
  ["Fichas de personaje", "PUJ-FIC-PER-001", 24, 8],

  // Matemática y tablets
  ["Bloques base 10", "PUJ-BLO-B10-001", 10, 3],
  ["Regletas Cuisenaire", "PUJ-REG-CUI-001", 10, 3],
  ["Geoplano", "PUJ-GEO-001", 8, 3],
  ["Ábaco", "PUJ-ABA-001", 6, 2],
  ["Dados numéricos", "PUJ-DAD-NUM-001", 24, 8],
  ["Tablet Lenovo Tab M10", "PUJ-TAB-LEN-001", 24, 8],
  ["Cargador USB-C", "PUJ-CAR-USBC-001", 20, 8],
  ["Funda protectora", "PUJ-FUN-TAB-001", 24, 8],
  ["Lápiz óptico", "PUJ-LAP-OPT-001", 18, 6],
  ["Audífonos con micrófono", "PUJ-AUD-MIC-001", 25, 10],

  // Realidad virtual y taller maker
  ["Visor VR Meta Quest 2", "PUJ-VR-Q2-001", 3, 1],
  ["Mando VR izquierdo", "PUJ-VR-MAN-I-001", 3, 1],
  ["Mando VR derecho", "PUJ-VR-MAN-D-001", 3, 1],
  ["Estación de carga VR", "PUJ-VR-CAR-001", 3, 1],
  ["Paño de limpieza", "PUJ-PAN-LIM-001", 20, 5],
  ["Taladro inalámbrico", "PUJ-TAL-001", 4, 2],
  ["Juego de brocas", "PUJ-BRO-001", 6, 2],
  ["Destornillador estrella", "PUJ-DES-EST-001", 10, 4],
  ["Destornillador plano", "PUJ-DES-PLA-001", 10, 4],
  ["Juego de llaves Allen", "PUJ-LLA-ALL-001", 6, 2],
  ["Pistola de silicona", "PUJ-PIS-SIL-001", 8, 3],
  ["Silicona en barra", "PUJ-SIL-BAR-001", 40, 15],
  ["Cutter", "PUJ-CUT-001", 12, 4],
  ["Gafas de seguridad", "PUJ-GAF-SEG-001", 10, 4],

  // Equipamiento general del centro
  ["Laptop HP 240 G8", "PUJ-LAP-HP-001", 18, 5],
  ["Proyector Epson PowerLite", "PUJ-PRO-EPS-001", 6, 2],
  ["Parlante Bluetooth JBL", "PUJ-PAR-JBL-001", 8, 3],
  ["Router TP-Link Archer", "PUJ-ROU-TPL-001", 5, 2],
  ["Switch TP-Link 8 puertos", "PUJ-SWI-TPL-001", 4, 2],
  ["Cable HDMI 3m", "PUJ-CAB-HDMI-001", 15, 5],
  ["Alargador 6 tomas", "PUJ-ALA-6T-001", 12, 4],
  ["Cinta aislante", "PUJ-CIN-AIS-001", 3, 10],
  ["Multímetro digital", "PUJ-MUL-DIG-001", 7, 3],
  ["Cautín 60W", "PUJ-CAU-60-001", 6, 2],
  ["Estaño para soldar", "PUJ-EST-SOL-001", 10, 4],
  ["Caja organizadora 5L", "PUJ-CAJ-ORG-001", 20, 6],
  ["Maletín de transporte", "PUJ-MAL-TRA-001", 8, 3],
  ["Mesa plegable", "PUJ-MES-PLE-001", 6, 2],
  ["Silla universitaria", "PUJ-SIL-UNI-001", 30, 10],
  ["Estante metálico", "PUJ-EST-MET-001", 4, 2],
  ["Botiquín de primeros auxilios", "PUJ-BOT-PRI-001", 3, 1],
  ["Pizarra acrílica", "PUJ-PIZ-ACR-001", 5, 2],
  ["Kit de limpieza de pantallas", "PUJ-LIM-PAN-001", 10, 3],
];

// ---------------------------------------------------------------------------
// Kits educativos (ItemType = KIT)
// units: [código, estado deseado]
// components: [nombre de pieza, cantidad]
// ---------------------------------------------------------------------------
const KITS = [
  {
    name: "kit ludio",
    sku: "PUJ-KIT-LUDIO-001",
    units: [
      ["LUDIO-002", "COMPLETE"],
      ["LUDIO-003", "INCOMPLETE"],
      ["LUDIO-004", "COMPLETE"],
    ],
    components: [
      ["placa microbit", 1],
      ["sensor de sonido", 1],
      ["camara", 1],
      ["luces let", 1],
    ],
  },
  {
    name: "Kit Robótica Arduino",
    sku: "PUJ-KIT-ARD-001",
    units: [
      ["ARD-001", "COMPLETE"],
      ["ARD-002", "COMPLETE"],
      ["ARD-003", "INCOMPLETE"],
    ],
    components: [
      ["Placa Arduino UNO R3", 1],
      ["Protoboard 830 puntos", 1],
      ["Cable USB tipo B", 1],
      ["Sensor ultrasónico HC-SR04", 1],
      ["Servomotor SG90", 2],
      ["LED rojo", 3],
      ["LED verde", 3],
      ["Resistencia 220 ohm", 10],
      ["Cables jumper macho-macho", 20],
      ["Batería 9V", 1],
    ],
  },
  {
    name: "Kit Micro:bit Explorador",
    sku: "PUJ-KIT-MB-001",
    units: [
      ["MB-001", "COMPLETE"],
      ["MB-002", "INCOMPLETE"],
      ["MB-003", "COMPLETE"],
    ],
    components: [
      ["placa microbit", 1],
      ["Placa de expansión micro:bit", 1],
      ["sensor de sonido", 1],
      ["luces let", 4],
      ["Cables cocodrilo", 4],
      ["Batería AAA", 2],
      ["Portapilas AAA", 1],
    ],
  },
  {
    name: "Kit Impresión 3D",
    sku: "PUJ-KIT-3D-001",
    units: [
      ["3D-001", "COMPLETE"],
      ["3D-002", "REPAIR"],
    ],
    components: [
      ["Impresora 3D Creality Ender 3", 1],
      ["Filamento PLA blanco", 1],
      ["Espátula 3D", 1],
      ["Pinza de corte", 1],
      ["Alcohol isopropílico", 1],
      ["Cinta de enmascarar", 1],
    ],
  },
  {
    name: "Kit Energía Solar",
    sku: "PUJ-KIT-SOL-001",
    units: [
      ["SOL-001", "COMPLETE"],
      ["SOL-002", "COMPLETE"],
    ],
    components: [
      ["Panel solar 5V", 1],
      ["Motor DC 3-6V", 1],
      ["Hélice plástica", 1],
      ["Cables cocodrilo", 2],
      ["LED rojo", 1],
      ["Batería recargable 18650", 1],
    ],
  },
  {
    name: "Kit Ciencias Naturales",
    sku: "PUJ-KIT-CIE-001",
    units: [
      ["CIE-001", "COMPLETE"],
      ["CIE-002", "INCOMPLETE"],
      ["CIE-003", "COMPLETE"],
    ],
    components: [
      ["Microscopio binocular", 1],
      ["Juego de portaobjetos", 1],
      ["Lupa", 1],
      ["Gotero", 2],
      ["Pinza de disección", 1],
      ["Guantes de nitrilo (par)", 5],
      ["Mandil de laboratorio", 1],
    ],
  },
  {
    name: "Kit Drones Educativos",
    sku: "PUJ-KIT-DRO-001",
    units: [
      ["DRO-001", "COMPLETE"],
      ["DRO-002", "REPAIR"],
    ],
    components: [
      ["Dron Tello EDU", 1],
      ["Batería Tello", 2],
      ["Hélices de repuesto", 4],
      ["Cargador múltiple Tello", 1],
      ["Jaula protectora", 1],
    ],
  },
  {
    name: "Kit Programación Desconectada",
    sku: "PUJ-KIT-PRO-001",
    units: [
      ["PRO-001", "COMPLETE"],
      ["PRO-002", "COMPLETE"],
    ],
    components: [
      ["Tarjetas de algoritmos", 1],
      ["Tablero de programación", 1],
      ["Dados de movimiento", 2],
      ["Fichas de personaje", 4],
    ],
  },
  {
    name: "Kit Electrónica Básica",
    sku: "PUJ-KIT-ELE-001",
    units: [
      ["ELE-001", "COMPLETE"],
      ["ELE-002", "INCOMPLETE"],
      ["ELE-003", "COMPLETE"],
    ],
    components: [
      ["Placa Arduino UNO R3", 1],
      ["Protoboard 830 puntos", 1],
      ["LED rojo", 5],
      ["LED verde", 5],
      ["LED azul", 5],
      ["Resistencia 220 ohm", 20],
      ["Resistencia 1k ohm", 10],
      ["Transistor 2N2222", 5],
      ["Buzzer activo", 2],
      ["Cables jumper macho-hembra", 20],
    ],
  },
  {
    name: "Kit Matemática Manipulativa",
    sku: "PUJ-KIT-MAT-001",
    units: [
      ["MAT-001", "COMPLETE"],
      ["MAT-002", "COMPLETE"],
    ],
    components: [
      ["Bloques base 10", 1],
      ["Regletas Cuisenaire", 1],
      ["Geoplano", 1],
      ["Ábaco", 1],
      ["Dados numéricos", 2],
    ],
  },
  {
    name: "Kit Tablet Educativa",
    sku: "PUJ-KIT-TAB-001",
    units: [
      ["TAB-001", "COMPLETE"],
      ["TAB-002", "COMPLETE"],
      ["TAB-003", "INCOMPLETE"],
    ],
    components: [
      ["Tablet Lenovo Tab M10", 1],
      ["Cargador USB-C", 1],
      ["Funda protectora", 1],
      ["Lápiz óptico", 1],
      ["Audífonos con micrófono", 1],
    ],
  },
  {
    name: "Kit Realidad Virtual",
    sku: "PUJ-KIT-VR-001",
    units: [["VR-001", "COMPLETE"]],
    components: [
      ["Visor VR Meta Quest 2", 1],
      ["Mando VR izquierdo", 1],
      ["Mando VR derecho", 1],
      ["Estación de carga VR", 1],
      ["Paño de limpieza", 1],
    ],
  },
  {
    name: "Kit Maker Herramientas",
    sku: "PUJ-KIT-MAK-001",
    units: [
      ["MAK-001", "COMPLETE"],
      ["MAK-002", "INCOMPLETE"],
    ],
    components: [
      ["Taladro inalámbrico", 1],
      ["Juego de brocas", 1],
      ["Destornillador estrella", 2],
      ["Destornillador plano", 2],
      ["Juego de llaves Allen", 1],
      ["Pistola de silicona", 1],
      ["Silicona en barra", 10],
      ["Cutter", 2],
      ["Gafas de seguridad", 2],
    ],
  },
];

// ---------------------------------------------------------------------------
// Generador masivo de inventario (más de 1,000 productos adicionales)
// ---------------------------------------------------------------------------
const PIEZAS_GENERADAS = [];
const normalizarNombre = (s) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

const nombresUsados = new Set(
  [...PIEZAS.map((p) => p[0]), ...KITS.map((k) => k.name)].map(normalizarNombre)
);
let secuenciaGenerada = 0;

function agregarGenerado(nombre, prefijo, stock, min) {
  const limpio = String(nombre).replace(/\s+/g, " ").trim();
  const clave = normalizarNombre(limpio);
  if (nombresUsados.has(clave)) return;
  nombresUsados.add(clave);
  secuenciaGenerada++;
  const stockFinal = Math.max(1, Math.floor(stock));
  const minFinal = Math.max(0, Math.min(Math.floor(min), Math.floor(stockFinal * 0.5)));
  PIEZAS_GENERADAS.push([
    limpio,
    `${prefijo}-${String(secuenciaGenerada).padStart(4, "0")}`,
    stockFinal,
    minFinal,
  ]);
}

// --- Electrónica: resistencias, capacitores, LEDs, diodos y transistores ---
const valoresResistencia = [
  "10 Ω", "22 Ω", "47 Ω", "100 Ω", "150 Ω", "220 Ω", "330 Ω", "470 Ω",
  "680 Ω", "1 kΩ", "1.5 kΩ", "2.2 kΩ", "3.3 kΩ", "4.7 kΩ", "6.8 kΩ",
  "10 kΩ", "22 kΩ", "47 kΩ", "100 kΩ", "220 kΩ", "470 kΩ", "1 MΩ",
  "2.2 MΩ", "10 MΩ",
];
const presentacionesResistencia = ["unidad", "pack x10", "pack x100"];
for (let i = 0; i < valoresResistencia.length; i++) {
  for (let j = 0; j < presentacionesResistencia.length; j++) {
    agregarGenerado(
      `Resistencia ${valoresResistencia[i]} (${presentacionesResistencia[j]})`,
      "GEN-RES",
      120 + ((i * 17 + j * 23) % 380),
      20 + ((i * 7) % 60)
    );
  }
}

const valoresCapacitor = [
  "1 µF", "4.7 µF", "10 µF", "22 µF", "47 µF",
  "100 µF", "220 µF", "470 µF", "1000 µF", "2200 µF",
];
const voltajesCapacitor = ["16 V", "25 V"];
for (let i = 0; i < valoresCapacitor.length; i++) {
  for (let j = 0; j < voltajesCapacitor.length; j++) {
    agregarGenerado(
      `Capacitor electrolítico ${valoresCapacitor[i]} ${voltajesCapacitor[j]}`,
      "GEN-CAP",
      50 + ((i * 13 + j * 9) % 250),
      10 + ((i * 5) % 40)
    );
  }
}

const valoresCeramico = [
  "10 pF", "22 pF", "47 pF", "100 pF", "1 nF",
  "10 nF", "100 nF", "1 µF", "2.2 µF", "4.7 µF",
];
const presentacionesCeramico = ["unidad", "pack x10"];
for (let i = 0; i < valoresCeramico.length; i++) {
  for (let j = 0; j < presentacionesCeramico.length; j++) {
    agregarGenerado(
      `Capacitor cerámico ${valoresCeramico[i]} (${presentacionesCeramico[j]})`,
      "GEN-CER",
      60 + ((i * 19 + j * 7) % 260),
      10 + ((i * 6) % 45)
    );
  }
}

const coloresLed = ["rojo", "verde", "azul", "amarillo", "blanco", "RGB"];
const tamanosLed = ["3 mm", "5 mm"];
for (let i = 0; i < coloresLed.length; i++) {
  for (let j = 0; j < tamanosLed.length; j++) {
    agregarGenerado(
      `LED ${coloresLed[i]} ${tamanosLed[j]}`,
      "GEN-LED",
      120 + ((i * 31 + j * 17) % 380),
      25 + ((i * 9) % 60)
    );
  }
}
for (const variante of [
  "LED rojo alta luminosidad",
  "LED verde alta luminosidad",
  "LED azul alta luminosidad",
  "LED UV 5 mm",
]) {
  agregarGenerado(variante, "GEN-LED", 150, 30);
}

const tiposDiodo = [
  "1N4001", "1N4007", "1N4148", "1N5408", "1N5819",
  "1N5822", "BAT54", "Zener 5.1 V", "Zener 12 V", "Puente rectificador",
];
const presentacionesDiodo = ["unidad", "pack x10"];
for (let i = 0; i < tiposDiodo.length; i++) {
  for (let j = 0; j < presentacionesDiodo.length; j++) {
    agregarGenerado(
      `Diodo ${tiposDiodo[i]} (${presentacionesDiodo[j]})`,
      "GEN-DIO",
      60 + ((i * 23 + j * 11) % 200),
      12 + ((i * 7) % 35)
    );
  }
}

const tiposTransistor = [
  "2N2222", "2N3904", "2N3906", "BC547", "BC557",
  "TIP120", "TIP122", "IRFZ44N", "IRF540N", "MOSFET AO3400",
];
const presentacionesTransistor = ["unidad", "pack x10"];
for (let i = 0; i < tiposTransistor.length; i++) {
  for (let j = 0; j < presentacionesTransistor.length; j++) {
    agregarGenerado(
      `Transistor ${tiposTransistor[i]} (${presentacionesTransistor[j]})`,
      "GEN-TRA",
      50 + ((i * 27 + j * 13) % 180),
      10 + ((i * 8) % 30)
    );
  }
}

// --- Sensores, módulos, cables, conectores y fuentes ---
const nombresSensores = [
  "Temperatura DHT11", "Temperatura y humedad DHT22", "Ultrasónico HC-SR04",
  "Ultrasónico JSN-SR04T", "PIR HC-SR501", "Luz LDR", "Sonido KY-038",
  "Gas MQ-2", "Gas MQ-135", "Llama KY-026", "Infrarrojo KY-022",
  "Inclinación SW-520D", "Vibración SW-420", "Magnético Reed",
  "Humedad de suelo", "Nivel de agua", "Lluvia", "Pulso cardíaco",
  "Joystick analógico", "Botón pulsador", "Potenciómetro 10k",
  "Fotorresistencia", "Temperatura LM35", "Temperatura DS18B20",
  "Presión BMP280", "Acelerómetro MPU6050", "Giroscopio MPU6050",
  "Color TCS3200", "Distancia VL53L0X", "Presencia humana AM312",
];
for (let i = 0; i < nombresSensores.length; i++) {
  agregarGenerado(
    `Sensor ${nombresSensores[i]}`,
    "GEN-SEN",
    12 + ((i * 11) % 45),
    3 + (i % 10)
  );
}

const nombresModulos = [
  "Relé 5V 1 canal", "Relé 5V 4 canales", "Bluetooth HC-05", "Bluetooth HC-06",
  "WiFi ESP8266", "WiFi ESP32", "RFID RC522", "Lector SD", "LCD 16x2",
  "OLED 0.96 pulgadas", "Driver L298N", "Driver A4988", "Driver DRV8825",
  "RTC DS3231", "Reloj RTC DS1307", "Convertidor USB-TTL", "Amplificador LM386",
  "Módulo buzzer", "Módulo LED RGB", "Módulo teclado 4x4",
  "Módulo display 7 segmentos", "Módulo joystick", "Módulo relé estado sólido",
  "Módulo sensor hall", "Módulo GPS NEO-6M", "Módulo GSM SIM800L",
  "Módulo LoRa SX1278", "Módulo Ethernet W5100", "Módulo DAC MCP4725",
  "Módulo ADC ADS1115",
];
for (let i = 0; i < nombresModulos.length; i++) {
  agregarGenerado(
    `Módulo ${nombresModulos[i]}`,
    "GEN-MOD",
    10 + ((i * 13) % 50),
    2 + (i % 8)
  );
}

const tiposCable = [
  "Cable jumper macho-macho", "Cable jumper macho-hembra",
  "Cable jumper hembra-hembra", "Cable Dupont 40 pines",
  "Cable cocodrilo", "Cable USB tipo A-B", "Cable USB tipo A-C",
  "Cable HDMI", "Cable de alimentación", "Cable de red Ethernet",
];
const longitudesCable = ["10 cm", "20 cm", "1 m"];
for (let i = 0; i < tiposCable.length; i++) {
  for (let j = 0; j < longitudesCable.length; j++) {
    agregarGenerado(
      `${tiposCable[i]} ${longitudesCable[j]}`,
      "GEN-CAB",
      30 + ((i * 17 + j * 11) % 120),
      8 + ((i * 5) % 25)
    );
  }
}

const nombresConectores = [
  "Conector JST XH 2 pines", "Conector JST XH 3 pines",
  "Conector JST XH 4 pines", "Conector barrel hembra",
  "Conector barrel macho", "Borne de tornillo 2 pines",
  "Borne de tornillo 3 pines", "Header macho 40 pines",
  "Header hembra 40 pines", "Zócalo DIP 8 pines",
  "Zócalo DIP 16 pines", "Conector RCA", "Conector audio jack 3.5 mm",
  "Conector USB tipo C", "Conector micro USB",
];
for (let i = 0; i < nombresConectores.length; i++) {
  agregarGenerado(
    nombresConectores[i],
    "GEN-CON",
    25 + ((i * 19) % 100),
    6 + (i % 20)
  );
}

const nombresFuentes = [
  "Fuente de alimentación 5V 2A", "Fuente de alimentación 9V 1A",
  "Fuente de alimentación 12V 2A", "Fuente de alimentación 12V 5A",
  "Batería LiPo 3.7V 1000mAh", "Batería LiPo 7.4V 2200mAh",
  "Batería 18650 2600mAh", "Batería 18650 3400mAh",
  "Batería AAA recargable", "Batería AA recargable",
  "Batería 9V recargable", "Portapilas AA", "Portapilas 18650",
  "Cargador LiPo", "Cargador 18650",
];
for (let i = 0; i < nombresFuentes.length; i++) {
  agregarGenerado(
    nombresFuentes[i],
    "GEN-FUE",
    12 + ((i * 7) % 45),
    3 + (i % 8)
  );
}

const herramientasElectronica = [
  "Estación de soldadura", "Cautín 30W", "Cautín 60W", "Pistola de calor",
  "Multímetro digital", "Multímetro automático", "Osciloscopio portátil",
  "Fuente de banco", "Generador de señales", "Pinza amperimétrica",
  "Punta de prueba", "Tercera mano", "Extractor de estaño",
  "Lupa con luz", "Tapete antiestático", "Pulsera antiestática",
  "Alcohol isopropílico 500 ml", "Flux para soldar", "Estaño 0.8 mm",
  "Malla desoldadora",
];
for (let i = 0; i < herramientasElectronica.length; i++) {
  agregarGenerado(
    herramientasElectronica[i],
    "GEN-HEL",
    6 + ((i * 5) % 25),
    2 + (i % 5)
  );
}

// --- Impresión 3D: filamentos, boquillas y accesorios ---
const materialesFilamento = ["PLA", "PETG", "ABS", "TPU"];
const coloresFilamento = [
  "blanco", "negro", "rojo", "azul", "verde",
  "amarillo", "naranja", "gris", "rosa", "transparente",
];
const pesosFilamento = ["250 g", "500 g", "1 kg"];
for (let i = 0; i < materialesFilamento.length; i++) {
  for (let j = 0; j < coloresFilamento.length; j++) {
    for (let k = 0; k < pesosFilamento.length; k++) {
      agregarGenerado(
        `Filamento ${materialesFilamento[i]} ${coloresFilamento[j]} ${pesosFilamento[k]}`,
        "GEN-FIL",
        4 + ((i * 7 + j * 3 + k * 5) % 18),
        1 + ((j + k) % 5)
      );
    }
  }
}

const medidasNozzle = ["0.2 mm", "0.3 mm", "0.4 mm", "0.5 mm", "0.6 mm", "0.8 mm", "1.0 mm", "1.2 mm"];
const materialesNozzle = ["latón", "acero inoxidable"];
for (let i = 0; i < medidasNozzle.length; i++) {
  for (let j = 0; j < materialesNozzle.length; j++) {
    agregarGenerado(
      `Boquilla ${medidasNozzle[i]} ${materialesNozzle[j]}`,
      "GEN-NOZ",
      8 + ((i * 5 + j * 7) % 25),
      2 + ((i + j) % 5)
    );
  }
}

const accesorios3D = [
  "Cama caliente 220x220", "Cristal templado 235x235", "Lámina PEI",
  "Raspador de cama", "Pegamento en barra", "Limpiador de nozzle",
  "Kit de agujas", "Tubo PTFE", "Engranaje extrusor", "Ventilador 40 mm",
  "Termistor 100k", "Cartucho calefactor", "Correa GT2", "Polea GT2",
  "Rodamiento lineal LM8UU",
];
for (let i = 0; i < accesorios3D.length; i++) {
  agregarGenerado(
    accesorios3D[i],
    "GEN-3D",
    5 + ((i * 9) % 25),
    1 + (i % 5)
  );
}

// --- Robótica: servos, motores, ruedas, chasis, drivers y piezas ---
const nombresServos = [
  "Servo SG90", "Servo MG90S", "Servo MG996R", "Servo SG92R",
  "Servo DS3218", "Servo HS-311", "Servo continuo FS90R", "Servo 20 kg",
];
for (let i = 0; i < nombresServos.length; i++) {
  agregarGenerado(
    nombresServos[i],
    "GEN-SRV",
    15 + ((i * 7) % 40),
    4 + (i % 8)
  );
}

const nombresMotores = [
  "Motor DC 3V", "Motor DC 6V", "Motor DC 12V",
  "Motorreductor 200 rpm", "Motorreductor 300 rpm",
  "Motor paso a paso NEMA 17", "Motor paso a paso 28BYJ-48",
  "Motor vibrador", "Motor brushless 2205", "Motor brushless 2212",
];
for (let i = 0; i < nombresMotores.length; i++) {
  agregarGenerado(
    nombresMotores[i],
    "GEN-MOT",
    10 + ((i * 9) % 35),
    3 + (i % 6)
  );
}

const nombresRuedas = [
  "Rueda 65 mm", "Rueda 80 mm", "Rueda 100 mm",
  "Rueda Mecanum 60 mm", "Rueda omnidireccional 58 mm", "Rueda loca",
  "Rueda de goma 70 mm", "Rueda de tracción 90 mm",
  "Rueda LEGO compatible", "Rueda de oruga",
];
for (let i = 0; i < nombresRuedas.length; i++) {
  agregarGenerado(
    nombresRuedas[i],
    "GEN-RUE",
    12 + ((i * 7) % 35),
    3 + (i % 6)
  );
}

const nombresChasis = [
  "Chasis 2WD acrílico", "Chasis 4WD acrílico", "Chasis metálico 2WD",
  "Chasis metálico 4WD", "Chasis tanque", "Chasis robot educativo",
  "Chasis para Arduino", "Chasis para micro:bit",
];
for (let i = 0; i < nombresChasis.length; i++) {
  agregarGenerado(
    nombresChasis[i],
    "GEN-CHA",
    6 + ((i * 5) % 18),
    2 + (i % 4)
  );
}

const nombresDrivers = [
  "Driver L298N", "Driver L293D", "Driver A4988", "Driver DRV8825",
  "Driver TB6600", "Driver BTS7960", "Driver MX1508", "Driver TB6612FNG",
  "Driver ULN2003", "Driver relé de potencia",
];
for (let i = 0; i < nombresDrivers.length; i++) {
  agregarGenerado(
    nombresDrivers[i],
    "GEN-DRV",
    8 + ((i * 7) % 25),
    2 + (i % 5)
  );
}

const piezasMecanicas = [
  "Engranaje 20 dientes", "Engranaje 40 dientes", "Eje 3 mm x 100 mm",
  "Eje 5 mm x 200 mm", "Acoplador flexible 5x8", "Rodamiento 608ZZ",
  "Rodamiento 623ZZ", "Tornillo M3 x 10 mm", "Tornillo M3 x 20 mm",
  "Tuerca M3", "Separador M3", "Arandela M3", "Bisagra plástica",
  "Soporte servo SG90", "Soporte motor NEMA 17", "Polea 20 dientes",
  "Correa 200 mm", "Resorte", "Tope mecánico", "Varilla roscada M5",
  "Ángulo metálico", "Placa perforada", "Escuadra", "Chumacera",
  "Casquillo", "Arandela de nylon", "Prisionero M3",
  "Silicona de alta temperatura", "Cinta de fibra", "Lubricante para engranajes",
];
for (let i = 0; i < piezasMecanicas.length; i++) {
  agregarGenerado(
    piezasMecanicas[i],
    "GEN-MEC",
    15 + ((i * 11) % 60),
    4 + (i % 12)
  );
}

// --- Ciencias: material de laboratorio, reactivos, equipos e insumos ---
const materialLaboratorio = [
  "Vaso de precipitado 50 ml", "Vaso de precipitado 100 ml",
  "Vaso de precipitado 250 ml", "Vaso de precipitado 500 ml",
  "Vaso de precipitado 1000 ml", "Matraz Erlenmeyer 100 ml",
  "Matraz Erlenmeyer 250 ml", "Matraz Erlenmeyer 500 ml",
  "Matraz aforado 100 ml", "Matraz aforado 250 ml",
  "Probeta graduada 10 ml", "Probeta graduada 50 ml",
  "Probeta graduada 100 ml", "Probeta graduada 250 ml",
  "Pipeta graduada 1 ml", "Pipeta graduada 5 ml", "Pipeta graduada 10 ml",
  "Bureta 25 ml", "Embudo de vidrio", "Embudo de plástico",
  "Vidrio de reloj", "Cápsula de porcelana", "Mortero de porcelana",
  "Mortero de ágata", "Tubo de ensayo 13x100", "Tubo de ensayo 16x150",
  "Gradilla para tubos", "Pinza para tubos", "Pinza para bureta",
  "Soporte universal", "Aro metálico", "Rejilla de asbesto",
  "Mechero Bunsen", "Mechero de alcohol", "Termómetro de laboratorio",
  "Densímetro", "Picnómetro", "Desecador", "Caja Petri",
  "Portaobjetos de vidrio",
];
for (let i = 0; i < materialLaboratorio.length; i++) {
  agregarGenerado(
    materialLaboratorio[i],
    "GEN-LAB",
    5 + ((i * 7) % 40),
    1 + (i % 8)
  );
}

const reactivos = [
  "Agua destilada 1 L", "Alcohol etílico 70% 1 L",
  "Alcohol isopropílico 1 L", "Solución salina 0.9% 1 L",
  "Solución de yodo 100 ml", "Azul de metileno 100 ml",
  "Indicador universal 100 ml", "Fenolftaleína 100 ml",
  "Papel pH tiras", "Papel tornasol azul", "Papel tornasol rojo",
  "Bicarbonato de sodio 500 g", "Vinagre blanco 1 L",
  "Jabón líquido neutro 1 L", "Glicerina 250 ml", "Agar agar 100 g",
  "Medio de cultivo LB 250 g", "Guantes de látex caja",
  "Hisopos estériles", "Placas Petri estériles",
];
for (let i = 0; i < reactivos.length; i++) {
  agregarGenerado(
    reactivos[i],
    "GEN-REA",
    4 + ((i * 5) % 25),
    1 + (i % 5)
  );
}

const equiposLaboratorio = [
  "Microscopio monocular", "Microscopio binocular avanzado",
  "Lupa binocular", "Balanza digital 0.01 g", "Balanza granera 5 kg",
  "Centrífuga de laboratorio", "Incubadora de laboratorio",
  "Baño María", "Agitador magnético", "Medidor de pH digital",
];
for (let i = 0; i < equiposLaboratorio.length; i++) {
  agregarGenerado(
    equiposLaboratorio[i],
    "GEN-EQU",
    2 + ((i * 3) % 8),
    1 + (i % 3)
  );
}

const insumosLaboratorio = [
  "Guantes de nitrilo talla S", "Guantes de nitrilo talla M",
  "Guantes de nitrilo talla L", "Guantes de látex talla S",
  "Guantes de látex talla M", "Guantes de látex talla L",
  "Mascarilla quirúrgica caja", "Mascarilla KN95",
  "Mandil desechable", "Mandil de algodón", "Gafas de protección",
  "Protector facial", "Papel absorbente", "Gasas estériles",
  "Algodón 500 g", "Venda elástica", "Esparadrapo", "Jeringa 5 ml",
  "Jeringa 10 ml", "Jeringa 20 ml", "Aguja hipodérmica",
  "Tubo de centrífuga 15 ml", "Tubo de centrífuga 50 ml",
  "Pipeta Pasteur", "Puntas de micropipeta", "Cubrebocas",
  "Bolsa de residuos biológicos", "Etiquetas para muestras",
  "Marcador para vidrio", "Cinta para autoclave",
];
for (let i = 0; i < insumosLaboratorio.length; i++) {
  agregarGenerado(
    insumosLaboratorio[i],
    "GEN-INS",
    10 + ((i * 13) % 80),
    3 + (i % 12)
  );
}

// --- Matemática manipulativa ---
const materialesMatematica = [
  "Bloques base 10", "Regletas Cuisenaire", "Geoplano", "Ábaco",
  "Dados numéricos", "Fichas de fracciones", "Círculos de fracciones",
  "Sólidos geométricos", "Tangram", "Pentominó", "Hexágono de patrones",
  "Tablero de valor posicional", "Recta numérica", "Balanza matemática",
  "Reloj didáctico", "Monedas didácticas", "Billetes didácticos",
  "Cartas de números", "Dominó de fracciones", "Bingo matemático",
  "Laberinto de operaciones", "Cubos de conteo", "Varillas de conteo",
  "Discos de fracciones", "Pizarra geométrica", "Compás de pizarra",
  "Transportador", "Escuadra", "Regla", "Juego de pesas",
];
for (let i = 0; i < materialesMatematica.length; i++) {
  agregarGenerado(
    `Material matemático: ${materialesMatematica[i]} (set básico)`,
    "GEN-MAT",
    6 + ((i * 5) % 25),
    2 + (i % 6)
  );
  agregarGenerado(
    `Material matemático: ${materialesMatematica[i]} (set ampliado)`,
    "GEN-MAT",
    4 + ((i * 7) % 18),
    1 + (i % 5)
  );
}

// --- Tecnología: equipos serializados y accesorios ---
for (let i = 1; i <= 60; i++) {
  agregarGenerado(
    `Tablet Lenovo Tab M10 - Serie ${String(i).padStart(3, "0")}`,
    "GEN-TAB",
    1,
    0
  );
}
for (let i = 1; i <= 40; i++) {
  agregarGenerado(
    `Laptop HP 240 G8 - Serie ${String(i).padStart(3, "0")}`,
    "GEN-LAP",
    1,
    0
  );
}
for (let i = 1; i <= 10; i++) {
  agregarGenerado(
    `Proyector Epson PowerLite - Serie ${String(i).padStart(3, "0")}`,
    "GEN-PRO",
    1,
    0
  );
}

const nombresCargadores = [
  "Cargador USB-C 20W", "Cargador USB-C 45W", "Cargador USB-C 65W",
  "Cargador Lightning", "Cargador micro USB", "Cargador universal",
  "Cargador múltiple 4 puertos", "Cargador inalámbrico",
  "Cargador para laptop", "Cargador para tablet",
];
for (let i = 0; i < nombresCargadores.length; i++) {
  agregarGenerado(
    nombresCargadores[i],
    "GEN-CAR",
    15 + ((i * 7) % 30),
    4 + (i % 8)
  );
}

const coloresAccesorio = ["negro", "azul", "rojo", "gris", "rosa"];
for (let i = 0; i < coloresAccesorio.length; i++) {
  agregarGenerado(
    `Funda protectora 10 pulgadas ${coloresAccesorio[i]}`,
    "GEN-FUN",
    10 + ((i * 5) % 20),
    3 + (i % 5)
  );
  agregarGenerado(
    `Funda protectora 11 pulgadas ${coloresAccesorio[i]}`,
    "GEN-FUN",
    8 + ((i * 7) % 18),
    2 + (i % 4)
  );
}

const modelosAudifonos = [
  "Audífonos con micrófono - Modelo A1",
  "Audífonos con micrófono - Modelo A2",
  "Audífonos con micrófono - Modelo A3",
  "Audífonos con micrófono - Modelo A4",
  "Audífonos con micrófono - Modelo A5",
  "Audífonos plegables - Modelo B1",
  "Audífonos plegables - Modelo B2",
  "Audífonos infantiles - Modelo C1",
  "Audífonos infantiles - Modelo C2",
  "Audífonos USB - Modelo D1",
];
for (let i = 0; i < modelosAudifonos.length; i++) {
  agregarGenerado(
    modelosAudifonos[i],
    "GEN-AUD",
    10 + ((i * 5) % 25),
    3 + (i % 6)
  );
}

const tiposLapiz = [
  "Lápiz óptico para tablet - Punta fina",
  "Lápiz óptico para tablet - Punta gruesa",
  "Lápiz óptico para tablet - Ergonómico",
  "Lápiz óptico para tablet - Infantil",
  "Lápiz óptico para tablet - Metálico",
  "Lápiz óptico para tablet - Recargable",
  "Lápiz óptico para tablet - Con borrador",
  "Lápiz óptico para tablet - Antiestático",
  "Lápiz óptico para tablet - Universal",
  "Lápiz óptico para tablet - Compacto",
];
for (let i = 0; i < tiposLapiz.length; i++) {
  agregarGenerado(
    tiposLapiz[i],
    "GEN-LAP",
    8 + ((i * 5) % 20),
    2 + (i % 4)
  );
}

// --- Drones: hélices, baterías, motores, cargadores y repuestos ---
const nombresHelices = [
  "Hélice dron 5 pulgadas", "Hélice dron 6 pulgadas",
  "Hélice dron 7 pulgadas", "Hélice Tello original",
  "Hélice Tello roja", "Hélice Tello azul",
  "Hélice de fibra de carbono 5 pulgadas",
  "Hélice de fibra de carbono 6 pulgadas",
  "Hélice plegable 8 pulgadas", "Hélice de repuesto universal",
];
for (let i = 0; i < nombresHelices.length; i++) {
  agregarGenerado(
    nombresHelices[i],
    "GEN-DRO",
    12 + ((i * 7) % 35),
    3 + (i % 6)
  );
}

const nombresBateriasDron = [
  "Batería Tello 1100mAh", "Batería Tello 1500mAh",
  "Batería LiPo 3S 2200mAh", "Batería LiPo 3S 3000mAh",
  "Batería LiPo 4S 1500mAh", "Batería LiPo 4S 2200mAh",
  "Batería LiPo 6S 1000mAh", "Batería LiPo 2S 850mAh",
  "Batería para dron educativo", "Batería recargable para control",
];
for (let i = 0; i < nombresBateriasDron.length; i++) {
  agregarGenerado(
    nombresBateriasDron[i],
    "GEN-DRO",
    5 + ((i * 5) % 20),
    1 + (i % 4)
  );
}

const nombresMotoresDron = [
  "Motor dron 2205 2300KV", "Motor dron 2207 2400KV",
  "Motor dron 2306 1700KV", "Motor dron 2212 920KV",
  "Motor dron 1404 4500KV", "Motor dron 1104 7500KV",
  "Motor dron 0802 19000KV", "Motor dron 2208 1800KV",
  "Motor dron 2806 1300KV", "Motor dron 3110 900KV",
];
for (let i = 0; i < nombresMotoresDron.length; i++) {
  agregarGenerado(
    nombresMotoresDron[i],
    "GEN-DRO",
    6 + ((i * 7) % 22),
    2 + (i % 4)
  );
}

const nombresCargadoresDron = [
  "Cargador Tello 4 puertos", "Cargador LiPo balanceador",
  "Cargador USB-C para dron", "Cargador de batería 3S",
  "Cargador de batería 4S",
];
for (let i = 0; i < nombresCargadoresDron.length; i++) {
  agregarGenerado(
    nombresCargadoresDron[i],
    "GEN-DRO",
    4 + ((i * 3) % 12),
    1 + (i % 3)
  );
}

const repuestosDron = [
  "Tren de aterrizaje para Tello", "Protector de hélices Tello",
  "Marco superior Tello", "Marco inferior Tello",
  "Tornillos para dron M2", "Tornillos para dron M3",
  "Cinta de fibra para dron", "Espuma protectora para dron",
  "Bolsa de transporte para dron", "Arnés para control",
  "Hélice protectora universal", "Cable de carga Tello",
  "Módulo de cámara para dron", "Sensor de flujo óptico",
  "Control remoto para dron educativo",
];
for (let i = 0; i < repuestosDron.length; i++) {
  agregarGenerado(
    repuestosDron[i],
    "GEN-DRO",
    6 + ((i * 5) % 25),
    2 + (i % 5)
  );
}

// --- Taller: destornilladores, brocas, llaves, pinzas, adhesivos y seguridad ---
const nombresDestornilladores = [
  "Destornillador plano 3 mm", "Destornillador plano 5 mm",
  "Destornillador plano 6 mm", "Destornillador estrella PH0",
  "Destornillador estrella PH1", "Destornillador estrella PH2",
  "Destornillador estrella PH3", "Destornillador Torx T5",
  "Destornillador Torx T6", "Destornillador Torx T8",
  "Destornillador Torx T10", "Destornillador hexagonal 2 mm",
  "Destornillador hexagonal 2.5 mm", "Destornillador hexagonal 3 mm",
  "Destornillador de precisión", "Juego de destornilladores 12 piezas",
  "Destornillador eléctrico", "Destornillador de impacto",
  "Destornillador para joyería", "Destornillador telescópico",
];
for (let i = 0; i < nombresDestornilladores.length; i++) {
  agregarGenerado(
    nombresDestornilladores[i],
    "GEN-TAL",
    6 + ((i * 7) % 24),
    2 + (i % 5)
  );
}

const nombresBrocas = [
  "Broca 1 mm para metal", "Broca 2 mm para metal",
  "Broca 3 mm para metal", "Broca 4 mm para metal",
  "Broca 5 mm para metal", "Broca 6 mm para metal",
  "Broca 8 mm para metal", "Broca 10 mm para metal",
  "Broca 3 mm para madera", "Broca 5 mm para madera",
  "Broca 6 mm para madera", "Broca 8 mm para madera",
  "Broca 10 mm para madera", "Broca 12 mm para madera",
  "Broca 4 mm para concreto", "Broca 6 mm para concreto",
  "Broca 8 mm para concreto", "Broca 10 mm para concreto",
  "Juego de brocas 10 piezas", "Juego de brocas 20 piezas",
];
for (let i = 0; i < nombresBrocas.length; i++) {
  agregarGenerado(
    nombresBrocas[i],
    "GEN-TAL",
    8 + ((i * 5) % 28),
    2 + (i % 6)
  );
}

const nombresLlaves = [
  "Llave Allen 1.5 mm", "Llave Allen 2 mm", "Llave Allen 2.5 mm",
  "Llave Allen 3 mm", "Llave Allen 4 mm", "Llave Allen 5 mm",
  "Llave Allen 6 mm", "Llave Allen 8 mm",
  "Juego de llaves Allen 9 piezas", "Llave inglesa 8 pulgadas",
  "Llave inglesa 10 pulgadas", "Llave ajustable 12 pulgadas",
  "Llave de tuercas 8 mm", "Llave de tuercas 10 mm",
  "Juego de llaves combinadas",
];
for (let i = 0; i < nombresLlaves.length; i++) {
  agregarGenerado(
    nombresLlaves[i],
    "GEN-TAL",
    6 + ((i * 5) % 20),
    2 + (i % 4)
  );
}

const nombresPinzas = [
  "Pinza de punta", "Pinza de corte diagonal", "Pinza de corte lateral",
  "Pinza de electricista", "Pinza de presión", "Pinza para terminales",
  "Pinza pela cables", "Pinza de joyería", "Pinza antiestática",
  "Pinza de sujeción", "Pinza de resorte", "Pinza de tubo",
  "Pinza de bloqueo", "Pinza multiusos", "Juego de pinzas 5 piezas",
];
for (let i = 0; i < nombresPinzas.length; i++) {
  agregarGenerado(
    nombresPinzas[i],
    "GEN-TAL",
    6 + ((i * 7) % 20),
    2 + (i % 4)
  );
}

const nombresAdhesivos = [
  "Cinta métrica 3 m", "Cinta métrica 5 m", "Cinta métrica 8 m",
  "Cinta aislante negra", "Cinta aislante roja", "Cinta aislante azul",
  "Cinta de embalaje", "Cinta de doble contacto", "Cinta de vela",
  "Cinta de aluminio", "Pegamento instantáneo", "Pegamento epóxico",
  "Pegamento para madera", "Silicona transparente",
  "Pistola de pegar en frío",
];
for (let i = 0; i < nombresAdhesivos.length; i++) {
  agregarGenerado(
    nombresAdhesivos[i],
    "GEN-TAL",
    10 + ((i * 5) % 30),
    3 + (i % 6)
  );
}

const nombresSeguridad = [
  "Gafas de protección transparente", "Gafas de protección oscura",
  "Careta facial", "Guantes de trabajo talla M", "Guantes de trabajo talla L",
  "Guantes anticorte", "Guantes dieléctricos", "Mascarilla para polvo",
  "Protección auditiva", "Mandil de taller", "Botas de seguridad talla 39",
  "Botas de seguridad talla 40", "Botas de seguridad talla 41",
  "Chaleco reflectivo", "Botiquín de taller",
];
for (let i = 0; i < nombresSeguridad.length; i++) {
  agregarGenerado(
    nombresSeguridad[i],
    "GEN-TAL",
    5 + ((i * 5) % 18),
    2 + (i % 4)
  );
}

// --- Oficina, escritura, archivo, limpieza y botiquín ---
const nombresPapeleria = [
  "Papel bond A4 75 g", "Papel bond A4 80 g", "Papel bond A3 75 g",
  "Papel fotográfico A4", "Papel kraft", "Cartulina blanca",
  "Cartulina de colores", "Cartulina negra", "Folder manila A4",
  "Folder plástico A4", "Funda plástica A4", "Sobre manila A4",
  "Sobre blanco carta", "Block de notas A5", "Cuaderno cuadriculado A4",
  "Cuaderno rayado A4", "Cuaderno de dibujo A4", "Libreta de campo",
  "Agenda 2027", "Calendario de pared", "Post-it 3x3",
  "Post-it flechas", "Etiquetas adhesivas", "Papel de regalo",
  "Papel periódico", "Papel lustre", "Goma en barra",
  "Tijeras escolares", "Tijeras de oficina", "Regla 30 cm",
  "Regla 50 cm", "Transportador escolar", "Compás escolar",
  "Sacapuntas metálico", "Perforadora 2 huecos", "Engrapadora",
  "Grapas 26/6", "Clips metálicos", "Binder clips", "Cinta correctora",
];
for (let i = 0; i < nombresPapeleria.length; i++) {
  agregarGenerado(
    nombresPapeleria[i],
    "GEN-OFI",
    20 + ((i * 13) % 180),
    5 + (i % 20)
  );
}

const nombresEscritura = [
  "Lápiz grafito HB", "Lápiz grafito 2B", "Lápiz grafito 2H",
  "Lapicero azul", "Lapicero negro", "Lapicero rojo", "Lapicero verde",
  "Bolígrafo gel azul", "Bolígrafo gel negro", "Plumón grueso negro",
  "Plumón grueso azul", "Plumón grueso rojo", "Plumón delgado negro",
  "Plumón delgado azul", "Plumón para pizarra", "Resaltador amarillo",
  "Resaltador verde", "Resaltador rosa", "Marcador permanente",
  "Corrector líquido",
];
for (let i = 0; i < nombresEscritura.length; i++) {
  agregarGenerado(
    nombresEscritura[i],
    "GEN-OFI",
    25 + ((i * 11) % 120),
    6 + (i % 15)
  );
}

const nombresArchivo = [
  "Archivador palanca A4", "Archivador de anillos A4",
  "Archivador de palanca oficio", "Caja archivero A4",
  "Caja archivero oficio", "Organizador de escritorio",
  "Bandeja apilable", "Separadores de colores", "Índice alfabético",
  "Portafolio A4", "Portafolio oficio", "Carpeta de proyectos",
  "Carpeta de argollas", "Sobre de archivo", "Etiqueta para archivador",
];
for (let i = 0; i < nombresArchivo.length; i++) {
  agregarGenerado(
    nombresArchivo[i],
    "GEN-OFI",
    10 + ((i * 7) % 40),
    3 + (i % 8)
  );
}

const nombresLimpieza = [
  "Limpiador multiusos 1 L", "Limpiador de vidrios 1 L",
  "Desinfectante 1 L", "Alcohol gel 500 ml", "Jabón líquido 1 L",
  "Papel toalla", "Paño microfibra", "Esponja abrasiva", "Escoba",
  "Recogedor", "Trapeador", "Balde 10 L", "Bolsas de basura 30 L",
  "Bolsas de basura 50 L", "Guantes de limpieza",
];
for (let i = 0; i < nombresLimpieza.length; i++) {
  agregarGenerado(
    nombresLimpieza[i],
    "GEN-LIM",
    8 + ((i * 7) % 35),
    2 + (i % 7)
  );
}

const nombresBotiquin = [
  "Alcohol 70% 250 ml", "Agua oxigenada 250 ml", "Gasas estériles caja",
  "Vendas elásticas", "Curitas caja", "Esparadrapo hipoalergénico",
  "Guantes estériles", "Mascarillas quirúrgicas", "Termómetro digital",
  "Botiquín portátil",
];
for (let i = 0; i < nombresBotiquin.length; i++) {
  agregarGenerado(
    nombresBotiquin[i],
    "GEN-BOT",
    6 + ((i * 5) % 20),
    2 + (i % 4)
  );
}

// --- Mobiliario y equipamiento del centro ---
const nombresMobiliario = [
  "Mesa plegable 120x60", "Mesa plegable 180x60",
  "Mesa de trabajo 150x70", "Mesa de laboratorio",
  "Mesa para impresora 3D", "Escritorio 120x60", "Escritorio 140x70",
  "Silla universitaria", "Silla ergonómica", "Silla fija",
  "Silla giratoria", "Silla infantil", "Banco de trabajo",
  "Estante metálico 4 niveles", "Estante metálico 5 niveles",
  "Estante de madera 3 niveles", "Armario metálico 2 puertas",
  "Armario de oficina", "Gavetero 3 cajones", "Archivador metálico",
  "Pizarra acrílica 120x90", "Pizarra acrílica 180x120",
  "Pizarra corcho", "Panel de herramientas", "Locker 4 puertas",
  "Cajonera móvil", "Carrito organizador", "Mesa de reuniones",
  "Sillas para reuniones", "Perchero",
];
for (let i = 0; i < nombresMobiliario.length; i++) {
  agregarGenerado(
    nombresMobiliario[i],
    "GEN-MOB",
    2 + ((i * 3) % 16),
    1 + (i % 3)
  );
}


// ---------------------------------------------------------------------------
// Usuarios, colegios y alumnos
// [nombre, correo, contraseña, rol]
// ---------------------------------------------------------------------------
const USUARIOS = [
  ["Administrador", "admin@cidpujllay.com", "admin123", "ADMIN"],
  ["María Fernanda Quispe", "maria.quispe@cidpujllay.com", "demo123", "ENCARGADO"],
  ["Carlos Mamani", "carlos.mamani@cidpujllay.com", "demo123", "DOCENTE"],
  ["Lucía Torres", "lucia.torres@cidpujllay.com", "demo123", "DOCENTE"],
];

const ESCUELAS = [
  {
    name: "I.E. Neptali Valderrama Ampuero",
    level: "Secundaria",
    district: "Cerro Colorado",
    department: "Arequipa",
    ugel: "UGEL Arequipa Norte",
  },
  {
    name: "I.E. Independencia Americana",
    level: "Secundaria",
    district: "Arequipa",
    department: "Arequipa",
    ugel: "UGEL Arequipa Norte",
  },
  {
    name: "I.E. San José",
    level: "Secundaria",
    district: "Arequipa",
    department: "Arequipa",
    ugel: "UGEL Arequipa Norte",
  },
  {
    name: "I.E. Micaela Bastidas",
    level: "Secundaria",
    district: "Arequipa",
    department: "Arequipa",
    ugel: "UGEL Arequipa Sur",
  },
  {
    name: "I.E. Francisco García Calderón",
    level: "Secundaria",
    district: "Arequipa",
    department: "Arequipa",
    ugel: "UGEL Arequipa Norte",
  },
  {
    name: "I.E. José Antonio Encinas",
    level: "Secundaria",
    district: "Arequipa",
    department: "Arequipa",
    ugel: "UGEL Arequipa Sur",
  },
  {
    name: "I.E. Nuestra Señora de Fátima",
    level: "Primaria",
    district: "Arequipa",
    department: "Arequipa",
    ugel: "UGEL Arequipa Sur",
  },
  {
    name: "I.E. Ludwig van Beethoven",
    level: "Primaria",
    district: "Cerro Colorado",
    department: "Arequipa",
    ugel: "UGEL Arequipa Norte",
  },
  {
    name: "I.E. 40002 Almirante Miguel Grau",
    level: "Primaria",
    district: "Arequipa",
    department: "Arequipa",
    ugel: "UGEL Arequipa Norte",
  },
];

const ALUMNOS = [
  "Ana Lucía Quispe Mamani",
  "Luis Fernando Condori Apaza",
  "María José Cárdenas Rojas",
  "Diego Alonso Ticona Flores",
  "Camila Fernanda Huanca Cruz",
  "Sebastián Rodrigo Medina Salas",
  "Valeria Nicole Chávez Torres",
  "Mateo Alejandro Vargas Núñez",
  "Luciana Sofía Paredes Ríos",
  "Joaquín Andrés Zeballos Luna",
  "Ariana Belén Cáceres Pinto",
  "Gabriel Ignacio Ramos Huamán",
  "Daniela Alejandra Sotomayor Paz",
  "Adrián Nicolás Valdivia Soto",
  "Isabella Rocío Chávez Gálvez",
  "Renato Fabricio Díaz Cornejo",
  "Fernanda Ximena Rojas Aguilar",
  "Emilio Sebastián Lazo Rivera",
  "Paula Andrea Begazo Torres",
  "Santiago Alonso Núñez Paredes",
  "Mariana Lucía Zegarra Flores",
  "Mathías Gael Ortiz Salas",
  "Camila Alejandra Pacheco Luna",
  "Diego Armando Chura Apaza",
  "Fátima Nicole Paye Colque",
  "José Manuel Ticona Huanca",
  "Sandra Milagros Ccama Quispe",
  "Kevin Bryan Flores Mamani",
  "Milagros del Carmen Ataucuri Rojas",
  "Ronaldinho Cáceres Taco",
  "Yulissa Nayeli Condori Choque",
  "Percy Alexander Chambi Huayta",
  "Dayana Estefany Puma Ccorimanya",
  "Bruno Sebastián Guevara Salas",
  "Alexandra Nicole Béjar Ponce",
  "Cristian André Alpaca Chura",
  "Melany Yuliana Huillca Ttito",
  "José Carlos Cárdenas Cabrera",
  "Ana Paula Villanueva Rosas",
  "Gianfranco Alessandro Torres Muñoz",
  "Sheyla Brigitte Cayo Huamán",
  "Ítalo Marcelo Ramos Paredes",
  "Danna Valentina Zúñiga Lazo",
  "Jhonatan Eduardo Apaza Ticona",
  "Priscila Fernanda Chávez Núñez",
  "Marco Antonio Salas Córdova",
  "Xiomara Belén Cáceres Villalba",
  "Santiago Matías Rojas Enríquez",
  "Karla Sofía Paredes Medina",
  "Renzo Gabriel Arapa Quispe",
  "Adriana Lucía Choquenaira Ccama",
  "Wálter Andrés Mamani Ccama",
  "Yesenia Rocío Turpo Cahua",
  "Jorge Luis Chirinos Portillo",
  "Andrea Belén Moscoso Álvarez",
  "David Alonso Zea Carpio",
  "Camila Antonella Huamani Farfán",
  "Bryant Smith Cahuana Huillca",
  "Flor de María Ccahuana Tito",
  "Eduardo Sebastián Chávez Tirado",
  "Nicole Dayana Aparicio Coaquira",
  "Rodrigo Fortunato Cáceres Puma",
  "Rocío del Pilar Bellido Valdivia",
  "Elías Mateo Corrales Vela",
  "Nayeli Fernanda Gallegos Carpio",
  "Ángel Gabriel Cuadros Pinto",
  "Solange Antonella Rentería Cáceres",
  "Bruno Alessandro Zavala Medina",
  "Micaela Fernanda Ríos Salas",
  "Juan Pablo Villanueva Núñez",
  "Grecia Valentina Alpaca Quispe",
  "Máximo Alessandro Chávez Cornejo",
];

// ---------------------------------------------------------------------------
// Funciones de carga idempotentes
// ---------------------------------------------------------------------------
async function asegurarOrganizacion(nombre) {
  return prisma.organization.upsert({
    where: { name: nombre },
    update: {},
    create: { name: nombre },
  });
}

async function asegurarUsuario(orgId, [name, email, password, role]) {
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        organizationId: orgId,
        name,
        email,
        passwordHash: await bcrypt.hash(password, 10),
        role,
      },
    });
  }
  return user;
}

async function asegurarSimple(orgId, [name, sku, stock, min]) {
  let item = await prisma.item.findFirst({
    where: { organizationId: orgId, name },
  });
  if (item) {
    if (item.type !== "SIMPLE") {
      throw new Error(`"${name}" ya existe pero no es un producto simple`);
    }
    const data = {};
    if (!item.sku && sku) data.sku = sku;

    // Solo se completa la primera vez; después se respetan los ajustes manuales.
    const yaSembrado = await prisma.stockMovement.findFirst({
      where: {
        organizationId: orgId,
        itemId: item.id,
        type: "INGRESO",
        reason: MOTIVO_INGRESO,
      },
    });
    if (!yaSembrado) {
      if (item.stock === 0 && stock > 0) data.stock = stock;
      if (item.minStock === 0 && min > 0) data.minStock = min;
    }
    if (Object.keys(data).length) {
      item = await prisma.item.update({ where: { id: item.id }, data });
    }
    return item;
  }

  return prisma.item.create({
    data: {
      organizationId: orgId,
      name,
      sku,
      type: "SIMPLE",
      stock,
      minStock: min,
    },
  });
}

async function asegurarKit(orgId, kit) {
  let item = await prisma.item.findFirst({
    where: { organizationId: orgId, name: kit.name },
  });
  if (item) {
    if (item.type !== "KIT") {
      throw new Error(`"${kit.name}" ya existe pero no es un kit`);
    }
    if (!item.sku && kit.sku) {
      item = await prisma.item.update({
        where: { id: item.id },
        data: { sku: kit.sku },
      });
    }
    return item;
  }
  return prisma.item.create({
    data: {
      organizationId: orgId,
      name: kit.name,
      sku: kit.sku,
      type: "KIT",
      stock: 0,
      minStock: 0,
    },
  });
}

async function asegurarComponentes(orgId, kitItem, kit) {
  const actuales = await prisma.kitComponent.findMany({
    where: { kitId: kitItem.id },
  });
  for (const [nombrePieza, cantidad] of kit.components) {
    const pieza = await prisma.item.findFirst({
      where: { organizationId: orgId, name: nombrePieza, type: "SIMPLE" },
    });
    if (!pieza) throw new Error(`No existe la pieza "${nombrePieza}" para ${kit.name}`);
    if (!actuales.some((c) => c.pieceId === pieza.id)) {
      await prisma.kitComponent.create({
        data: { kitId: kitItem.id, pieceId: pieza.id, quantity: cantidad },
      });
    }
  }
  return prisma.kitComponent.findMany({ where: { kitId: kitItem.id } });
}

async function asegurarUnidades(orgId, kitItem, kit, componentes) {
  const nuevas = [];
  for (let i = 0; i < kit.units.length; i++) {
    const [code, estado] = kit.units[i];
    const existe = await prisma.kitUnit.findUnique({
      where: { organizationId_code: { organizationId: orgId, code } },
    });
    if (existe) continue;

    const createdAt = utcAT(sumarDias(hoyLima(), -(70 - i * 3)), 10, 30);
    let unit = await prisma.kitUnit.create({
      data: {
        organizationId: orgId,
        kitId: kitItem.id,
        code,
        status: "COMPLETE",
        createdAt,
      },
    });
    await prisma.kitUnitStock.createMany({
      data: componentes.map((c) => ({
        kitUnitId: unit.id,
        pieceId: c.pieceId,
        expected: c.quantity,
        current: c.quantity,
      })),
    });

    if (estado === "INCOMPLETE") {
      const stocks = await prisma.kitUnitStock.findMany({
        where: { kitUnitId: unit.id },
        orderBy: { id: "asc" },
      });
      let faltantes = 0;
      for (const s of stocks) {
        if (faltantes >= 2) break;
        if (s.expected > 0) {
          const quitar = Math.min(s.expected, 1 + (i % 2));
          await prisma.kitUnitStock.update({
            where: { id: s.id },
            data: { current: Math.max(0, s.current - quitar) },
          });
          faltantes++;
        }
      }
      unit = await prisma.kitUnit.update({
        where: { id: unit.id },
        data: { status: "INCOMPLETE" },
      });
    } else if (estado === "REPAIR") {
      unit = await prisma.kitUnit.update({
        where: { id: unit.id },
        data: { status: "REPAIR" },
      });
    }
    nuevas.push(unit);
  }
  return nuevas;
}

async function asegurarEscuela(orgId, escuela) {
  let school = await prisma.school.findFirst({
    where: { organizationId: orgId, name: escuela.name },
  });
  if (!school) {
    return prisma.school.create({ data: { organizationId: orgId, ...escuela } });
  }
  const data = {};
  for (const campo of ["level", "district", "department", "ugel"]) {
    if (!school[campo] && escuela[campo]) data[campo] = escuela[campo];
  }
  if (Object.keys(data).length) {
    school = await prisma.school.update({ where: { id: school.id }, data });
  }
  return school;
}

async function asegurarAlumno(orgId, fullName) {
  let student = await prisma.student.findFirst({
    where: { organizationId: orgId, fullName },
  });
  if (!student) {
    student = await prisma.student.create({
      data: { organizationId: orgId, fullName },
    });
  }
  return student;
}

async function asegurarPiezasGeneradas(orgId) {
  const existentes = await prisma.item.findMany({
    where: { organizationId: orgId },
    select: { name: true },
  });
  const porNombre = new Set(existentes.map((i) => normalizarNombre(i.name)));
  const nuevos = [];
  for (const [name, sku, stock, min] of PIEZAS_GENERADAS) {
    const clave = normalizarNombre(name);
    if (porNombre.has(clave)) continue;
    porNombre.add(clave);
    nuevos.push({
      organizationId: orgId,
      name,
      sku,
      type: "SIMPLE",
      stock,
      minStock: min,
    });
  }
  for (let i = 0; i < nuevos.length; i += 500) {
    await prisma.item.createMany({
      data: nuevos.slice(i, i + 500),
      skipDuplicates: true,
    });
  }
  return nuevos.length;
}

async function crearMovimientosIniciales(orgId, userId) {
  const [simples, movimientosSimples, units, movimientosUnidades] =
    await Promise.all([
      prisma.item.findMany({
        where: { organizationId: orgId, type: "SIMPLE" },
        select: { id: true, stock: true },
      }),
      prisma.stockMovement.findMany({
        where: {
          organizationId: orgId,
          type: "INGRESO",
          reason: MOTIVO_INGRESO,
        },
        select: { itemId: true },
      }),
      prisma.kitUnit.findMany({
        where: { organizationId: orgId },
        select: { id: true, kitId: true, createdAt: true },
      }),
      prisma.stockMovement.findMany({
        where: {
          organizationId: orgId,
          type: "INGRESO",
          reason: MOTIVO_ALTA_UNIDAD,
        },
        select: { kitUnitId: true },
      }),
    ]);

  const conIngreso = new Set(movimientosSimples.map((m) => m.itemId));
  const fechaIngreso = utcAT(sumarDias(hoyLima(), -60), 15, 0);
  const nuevosSimples = simples
    .filter((i) => !conIngreso.has(i.id))
    .map((i) => ({
      organizationId: orgId,
      itemId: i.id,
      userId,
      type: "INGRESO",
      quantity: Math.max(i.stock, 1),
      reason: MOTIVO_INGRESO,
      createdAt: fechaIngreso,
    }));
  for (let i = 0; i < nuevosSimples.length; i += 500) {
    await prisma.stockMovement.createMany({
      data: nuevosSimples.slice(i, i + 500),
    });
  }

  const conAlta = new Set(movimientosUnidades.map((m) => m.kitUnitId));
  const nuevasAltas = units
    .filter((u) => !conAlta.has(u.id))
    .map((u) => ({
      organizationId: orgId,
      itemId: u.kitId,
      kitUnitId: u.id,
      userId,
      type: "INGRESO",
      quantity: 1,
      reason: MOTIVO_ALTA_UNIDAD,
      createdAt: u.createdAt,
    }));
  for (let i = 0; i < nuevasAltas.length; i += 500) {
    await prisma.stockMovement.createMany({
      data: nuevasAltas.slice(i, i + 500),
    });
  }
}

// ---------------------------------------------------------------------------
// Historial de sesiones, grupos, usos y gastos de piezas
// ---------------------------------------------------------------------------
function elegirUnidad(kit, usadas) {
  const libres = kit.kitUnits.filter((u) => !usadas.has(u.id));
  const pool = libres.length ? libres : kit.kitUnits;
  return pool.find((u) => u.status === "COMPLETE") || pool[0];
}

function elegirKit(kits, inicio, usadas) {
  for (let i = 0; i < kits.length; i++) {
    const kit = kits[(inicio + i) % kits.length];
    if (!kit.kitUnits.length) continue;
    if (kit.kitUnits.some((u) => !usadas.has(u.id))) return kit;
  }
  return kits.find((k) => k.kitUnits.length) || null;
}

async function consumirDeUnidad({ orgId, userId, sessionId, unit, when, rng }) {
  const disponibles = unit.stocks.filter((s) => s.current > 0);
  if (!disponibles.length) return false;

  // Se eligen más seguido las piezas que existen en mayor cantidad (cables, LED, resistencias)
  const pesoTotal = disponibles.reduce((n, s) => n + s.expected, 0);
  let objetivo = rng() * pesoTotal;
  let stock = disponibles[disponibles.length - 1];
  for (const s of disponibles) {
    objetivo -= s.expected;
    if (objetivo <= 0) {
      stock = s;
      break;
    }
  }

  const maximo = Math.min(
    stock.current,
    stock.expected >= 10 ? 4 : stock.expected >= 5 ? 3 : 1
  );
  const cantidad = 1 + Math.floor(rng() * maximo);

  const roll = rng();
  const type = roll < 0.72 ? "CONSUMO" : roll < 0.9 ? "DANO" : "PERDIDA";
  const motivos =
    type === "CONSUMO"
      ? [
          "Práctica de sensores",
          "Armado de circuito",
          "Desgaste por uso",
          "Actividad de robótica",
          "Uso en clase",
          "Práctica de programación",
        ]
      : type === "DANO"
      ? [
          "LED quemado",
          "Pin doblado",
          "Sensor golpeado",
          "Cable cortado",
          "Pieza quebrada por caída",
        ]
      : [
          "Pieza extraviada en traslado",
          "No se encontró al cierre",
          "Préstamo no devuelto",
          "Pieza perdida en el aula",
        ];

  const reason = motivos[Math.floor(rng() * motivos.length)];

  await prisma.kitUnitStock.update({
    where: { id: stock.id },
    data: { current: { decrement: cantidad } },
  });
  stock.current -= cantidad;

  await prisma.stockMovement.create({
    data: {
      organizationId: orgId,
      itemId: stock.pieceId,
      kitUnitId: unit.id,
      sessionId,
      userId,
      type,
      quantity: cantidad,
      reason,
      createdAt: when,
    },
  });
  return true;
}

async function actualizarEstadoUnidad(unit) {
  if (unit.status === "REPAIR") return;
  const stocks = await prisma.kitUnitStock.findMany({
    where: { kitUnitId: unit.id },
  });
  const status = stocks.some((s) => s.current < s.expected)
    ? "INCOMPLETE"
    : "COMPLETE";
  if (unit.status !== status) {
    unit.status = status;
    await prisma.kitUnit.update({ where: { id: unit.id }, data: { status } });
  }
}

// Después de las clases se reponen las piezas de los kits que quedan operativos.
// Así el dashboard muestra una mezcla realista de kits completos, incompletos y en reparación.
async function reponerKits(orgId, userId, incompletos) {
  const units = await prisma.kitUnit.findMany({
    where: { organizationId: orgId },
    include: { stocks: true },
    orderBy: { code: "asc" },
  });
  let repuestos = 0;
  for (const unit of units) {
    if (unit.status === "REPAIR" || incompletos.has(unit.code)) continue;

    // Si ya se repuso en una ejecución anterior, no se vuelve a tocar.
    const yaRepuesto = await prisma.stockMovement.findFirst({
      where: {
        organizationId: orgId,
        kitUnitId: unit.id,
        reason: "Reposición de piezas del kit",
      },
    });
    if (yaRepuesto) continue;

    for (const s of unit.stocks) {
      const falta = s.expected - s.current;
      if (falta > 0) {
        await prisma.kitUnitStock.update({
          where: { id: s.id },
          data: { current: s.expected },
        });
        await prisma.stockMovement.create({
          data: {
            organizationId: orgId,
            itemId: s.pieceId,
            kitUnitId: unit.id,
            userId,
            type: "AJUSTE",
            quantity: falta,
            reason: "Reposición de piezas del kit",
            createdAt: utcAT(hoyLima(), 17, 0),
          },
        });
      }
    }
    if (unit.status !== "COMPLETE") {
      await prisma.kitUnit.update({
        where: { id: unit.id },
        data: { status: "COMPLETE" },
      });
      repuestos++;
    }
  }
  return repuestos;
}

async function crearSesionesDemo({ orgId, users, schools, students, kits }) {
  const hoy = hoyLima();
  const simples = await prisma.item.findMany({
    where: {
      organizationId: orgId,
      type: "SIMPLE",
      name: {
        in: [
          "beebot",
          "Tablet Lenovo Tab M10",
          "Laptop HP 240 G8",
          "Proyector Epson PowerLite",
        ],
      },
    },
    orderBy: { name: "asc" },
  });

  const notasKit = [
    "Robótica básica",
    "Programación con bloques",
    "Práctica de sensores",
    "Armado de circuitos",
    "Impresión de prototipo",
    "Energía solar",
    "Observación en laboratorio",
    "Vuelo de dron",
    "Matemática con material concreto",
    "Realidad virtual",
    "Uso de herramientas maker",
  ];
  const notasSimple = [
    "Pensamiento computacional",
    "Práctica de conteo",
    "Investigación guiada",
    "Refuerzo en aula",
  ];

  let cursorAlumnos = 0;
  let creadas = 0;

  for (let offset = 13; offset >= 0; offset--) {
    const iso = sumarDias(hoy, -offset);
    if (diaSemana(iso) === 0) continue; // domingo

    const cantidadSesiones = offset === 0 ? 2 : 1 + ((offset * 2 + 1) % 3);
    for (let k = 0; k < cantidadSesiones; k++) {
      const school = schools[(offset + k) % schools.length];
      const date = medianocheUTC(iso);
      const existente = await prisma.session.findFirst({
        where: { organizationId: orgId, schoolId: school.id, date },
      });
      if (existente) continue;

      const creador = users[(offset + k) % users.length];
      const rng = azar(hashTexto(`${iso}-${k}-${school.id}`));
      let session = await prisma.session.create({
        data: {
          organizationId: orgId,
          schoolId: school.id,
          createdById: creador.id,
          date,
          status: "OPEN",
          createdAt: utcAT(iso, 12, 30),
        },
      });
      creadas++;

      const grupos = 2 + (offset % 2);
      const alumnosDeLaSesion = new Set();
      const unidadesUsadas = new Set();
      const unidadesTocadas = new Set();

      for (let g = 0; g < grupos; g++) {
        const cantidadAlumnos = 6 + ((offset + g) % 3);
        const elegidos = [];
        while (elegidos.length < cantidadAlumnos) {
          const alumno = students[cursorAlumnos % students.length];
          cursorAlumnos++;
          if (alumnosDeLaSesion.has(alumno.id)) continue;
          alumnosDeLaSesion.add(alumno.id);
          elegidos.push(alumno);
        }

        const level =
          school.level || ((offset + g) % 2 === 0 ? "Primaria" : "Secundaria");
        const grados =
          level === "Primaria"
            ? ["4°", "5°", "6°"]
            : ["1°", "2°", "3°", "4°", "5°"];
        const grade = grados[(offset + g) % grados.length];

        const group = await prisma.group.create({
          data: {
            sessionId: session.id,
            name: `Grupo ${g + 1}`,
            level,
            grade,
          },
        });
        await prisma.groupMember.createMany({
          data: elegidos.map((a) => ({ groupId: group.id, studentId: a.id })),
        });

        // Uso de un kit con su unidad física
        const kit = elegirKit(kits, offset * 3 + k * 2 + g, unidadesUsadas);
        if (kit) {
          const unit = elegirUnidad(kit, unidadesUsadas);
          if (unit) {
            await prisma.sessionUsage.create({
              data: {
                sessionId: session.id,
                groupId: group.id,
                itemId: kit.id,
                kitUnitId: unit.id,
                notes: notasKit[(offset + g) % notasKit.length],
              },
            });
            unidadesUsadas.add(unit.id);

            if (rng() < 0.8) {
              const when = utcAT(iso, 14 + g, (g * 15 + 5) % 60);
              const consumio = await consumirDeUnidad({
                orgId,
                userId: creador.id,
                sessionId: session.id,
                unit,
                when,
                rng,
              });
              if (consumio) unidadesTocadas.add(unit);
            }
          }
        }

        // Algunos grupos también usan un producto suelto (beebot, tablet, laptop...)
        if (simples.length && (offset + g) % 4 === 0) {
          const simple = simples[(offset + g) % simples.length];
          await prisma.sessionUsage.create({
            data: {
              sessionId: session.id,
              groupId: group.id,
              itemId: simple.id,
              notes: notasSimple[(offset + g) % notasSimple.length],
            },
          });
        }
      }

      for (const unit of unidadesTocadas) {
        await actualizarEstadoUnidad(unit);
      }

      const estadoFinal =
        offset === 0 && k === 1 ? "OPEN" : "CLOSED";
      await prisma.session.update({
        where: { id: session.id },
        data: { status: estadoFinal },
      });
    }
  }

  return creadas;
}

// ---------------------------------------------------------------------------
// Programa principal
// ---------------------------------------------------------------------------
async function main() {
  const org = await asegurarOrganizacion(ORG_NAME);

  const users = [];
  for (const usuario of USUARIOS) {
    users.push(await asegurarUsuario(org.id, usuario));
  }
  const admin = users.find((u) => u.role === "ADMIN") || users[0];

  for (const pieza of PIEZAS) {
    await asegurarSimple(org.id, pieza);
  }

  const generadasNuevas = await asegurarPiezasGeneradas(org.id);

  for (const kit of KITS) {
    const kitItem = await asegurarKit(org.id, kit);
    const componentes = await asegurarComponentes(org.id, kitItem, kit);
    await asegurarUnidades(org.id, kitItem, kit, componentes);
  }

  const schools = [];
  for (const escuela of ESCUELAS) {
    schools.push(await asegurarEscuela(org.id, escuela));
  }

  for (const nombre of ALUMNOS) {
    await asegurarAlumno(org.id, nombre);
  }
  const students = await prisma.student.findMany({
    where: { organizationId: org.id },
    orderBy: { id: "asc" },
  });

  await crearMovimientosIniciales(org.id, admin.id);

  const kits = await prisma.item.findMany({
    where: { organizationId: org.id, type: "KIT" },
    include: { kitUnits: { include: { stocks: true } } },
    orderBy: { name: "asc" },
  });

  const sesionesNuevas = await crearSesionesDemo({
    orgId: org.id,
    users,
    schools,
    students,
    kits,
  });

  const kitsRepuestos = await reponerKits(
    org.id,
    admin.id,
    new Set([
      "LUDIO-003",
      "ARD-003",
      "MB-002",
      "CIE-002",
      "ELE-002",
      "TAB-003",
      "MAK-002",
    ])
  );

  const [
    totalItems,
    totalKits,
    totalSimples,
    totalUnits,
    totalSchools,
    totalStudents,
    totalSessions,
    totalGroups,
    totalUsages,
    totalMovements,
  ] = await Promise.all([
    prisma.item.count({ where: { organizationId: org.id } }),
    prisma.item.count({ where: { organizationId: org.id, type: "KIT" } }),
    prisma.item.count({ where: { organizationId: org.id, type: "SIMPLE" } }),
    prisma.kitUnit.count({ where: { organizationId: org.id } }),
    prisma.school.count({ where: { organizationId: org.id } }),
    prisma.student.count({ where: { organizationId: org.id } }),
    prisma.session.count({ where: { organizationId: org.id } }),
    prisma.group.count({ where: { session: { organizationId: org.id } } }),
    prisma.sessionUsage.count({ where: { session: { organizationId: org.id } } }),
    prisma.stockMovement.count({ where: { organizationId: org.id } }),
  ]);

  console.log("\nInventario de demostración cargado en:", org.name);
  console.log(`  Catálogo generado  : ${PIEZAS_GENERADAS.length} (${generadasNuevas} nuevos)`);
  console.log(`  Productos y piezas : ${totalSimples}`);
  console.log(`  Tipos de kit       : ${totalKits}`);
  console.log(`  Kits físicos       : ${totalUnits} (${kitsRepuestos} repuestos)`);
  console.log(`  Colegios           : ${totalSchools}`);
  console.log(`  Alumnos            : ${totalStudents}`);
  console.log(`  Sesiones           : ${totalSessions} (${sesionesNuevas} nuevas)`);
  console.log(`  Grupos             : ${totalGroups}`);
  console.log(`  Usos registrados   : ${totalUsages}`);
  console.log(`  Movimientos        : ${totalMovements}`);
  console.log("\nAcceso administrador: admin@cidpujllay.com / admin123");
  console.log("Usuarios demo: maria.quispe@cidpujllay.com, carlos.mamani@cidpujllay.com, lucia.torres@cidpujllay.com / demo123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });




