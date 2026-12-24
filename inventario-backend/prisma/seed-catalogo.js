require("dotenv").config();
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const ORG_NAME = "Cid Pujllay";
const META_PRODUCTOS = 3000;
const META_COLEGOS = 40;

const CATEGORIAS = [
  "Cuaderno escolar", "Lápiz de grafito", "Lapicero", "Resaltador", "Cartulina",
  "Papel bond", "Folder manila", "Regla", "Compás", "Transportador",
  "Tijeras", "Pegamento", "Goma", "Clips", "Grapas",
  "Resistencia", "Capacitor", "LED", "Sensor", "Cable jumper",
  "Protoboard", "Servomotor", "Batería", "Interruptor", "Potenciómetro",
  "Motor DC", "Rueda", "Chasis", "Engranaje", "Tornillo",
  "Vaso de precipitado", "Tubo de ensayo", "Microscopio", "Balanza", "Termómetro",
  "Tablet", "Laptop", "Proyector", "Audífonos", "Cargador",
  "Mesa plegable", "Silla", "Estante", "Pizarra", "Armario",
  "Guantes", "Mascarilla", "Alcohol", "Papel toalla", "Escoba",
];

const DISTRITOS = [
  "Arequipa", "Cerro Colorado", "Mariano Melgar", "Miraflores", "Paucarpata",
  "Socabaya", "Jesús Nazareno", "Characato", "Uchumayo", "Tiabaya",
];

async function main() {
  const org = await prisma.organization.upsert({
    where: { name: ORG_NAME },
    update: {},
    create: { name: ORG_NAME },
  });

  const [totalItems, escuelas] = await Promise.all([
    prisma.item.count({ where: { organizationId: org.id } }),
    prisma.school.findMany({
      where: { organizationId: org.id },
      select: { name: true },
    }),
  ]);

  const faltanProductos = Math.max(0, META_PRODUCTOS - totalItems);
  const productos = [];
  for (let i = 1; i <= faltanProductos; i++) {
    const categoria = CATEGORIAS[(i - 1) % CATEGORIAS.length];
    const serie = Math.ceil(i / CATEGORIAS.length);
    productos.push({
      organizationId: org.id,
      name: `${categoria} - Serie ${String(serie).padStart(3, "0")}`,
      sku: `MAS-${String(i).padStart(5, "0")}`,
      type: "SIMPLE",
      stock: 5 + ((i * 7) % 120),
      minStock: 1 + (i % 10),
    });
  }

  for (let i = 0; i < productos.length; i += 500) {
    await prisma.item.createMany({
      data: productos.slice(i, i + 500),
      skipDuplicates: true,
    });
  }

  const nombresColegios = new Set(escuelas.map((e) => e.name));
  const faltanColegios = Math.max(0, META_COLEGOS - escuelas.length);
  const colegios = [];
  for (let i = 1; i <= META_COLEGOS && colegios.length < faltanColegios; i++) {
    const name = `I.E. Colegio Innovador ${String(i).padStart(2, "0")}`;
    if (nombresColegios.has(name)) continue;
    colegios.push({
      organizationId: org.id,
      name,
      codModular: String(100000 + i),
      level: i % 2 ? "Primaria" : "Secundaria",
      district: DISTRITOS[i % DISTRITOS.length],
      department: "Arequipa",
      ugel: i % 2 ? "UGEL Arequipa Norte" : "UGEL Arequipa Sur",
    });
  }
  if (colegios.length) {
    await prisma.school.createMany({ data: colegios });
  }

  const [totalProductos, totalColegiosFinal] = await Promise.all([
    prisma.item.count({ where: { organizationId: org.id } }),
    prisma.school.count({ where: { organizationId: org.id } }),
  ]);

  console.log(`Productos agregados ahora: ${productos.length}`);
  console.log(`Colegios agregados ahora: ${colegios.length}`);
  console.log(`Total de productos: ${totalProductos}`);
  console.log(`Total de colegios: ${totalColegiosFinal}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
