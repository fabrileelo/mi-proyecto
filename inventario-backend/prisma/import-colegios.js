// Uso: node prisma/import-colegios.js "C:\ruta\PADRON.dbf"   (también acepta .xlsx o .csv)
// Si los acentos salen mal, prueba: $env:CODEPAGE=1252; node prisma/import-colegios.js ...
require("dotenv").config();
const XLSX = require("xlsx");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const norm = (s) => String(s).toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]/g, "");

// Nombres posibles de cada columna (el MINEDU los ha cambiado entre años)
const MAP = {
  codModular: ["CODMOD", "CODINST", "CODMODULAR"],
  anexo: ["ANEXO"],
  name: ["CENEDU", "NOMBREIE", "NOMBRE", "INSTITUCIONEDUCATIVA"],
  level: ["DNIVMOD", "NIVELMODALIDAD", "NIVEL"],
  management: ["DGESTION", "GESTION"],
  department: ["DDPTO", "DEPARTAMENTO"],
  province: ["DPROV", "PROVINCIA"],
  district: ["DDIST", "DISTRITO"],
  ugel: ["DDREUGEL", "DUGEL", "UGEL", "DREUGEL"],
  address: ["DIRCEN", "DIRECCION"],
  lat: ["NLATIE", "LATITUD"],
  lng: ["NLONGIE", "LONGITUD"],
};

const get = (r, names) => {
  for (const n of names) if (r[n] !== undefined && String(r[n]).trim() !== "") return String(r[n]).trim();
  return null;
};
const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : null; };

async function main() {
  const file = process.argv[2];
  if (!file) { console.log('Uso: node prisma/import-colegios.js "ruta\\PADRON.dbf"'); process.exit(1); }

  const wb = XLSX.readFile(file, process.env.CODEPAGE ? { codepage: Number(process.env.CODEPAGE) } : {});
  const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
  console.log(`Filas leídas: ${raw.length}`);
  if (!raw.length) process.exit(1);

  const data = [];
  for (const row of raw) {
    const r = {};
    for (const k in row) r[norm(k)] = row[k];
    const cod = get(r, MAP.codModular);
    const name = get(r, MAP.name);
    if (!cod || !name) continue;
    data.push({
      codModular: /^\d+$/.test(cod) && cod.length < 7 ? cod.padStart(7, "0") : cod,
      anexo: get(r, MAP.anexo) || "0",
      name,
      level: get(r, MAP.level),
      management: get(r, MAP.management),
      department: get(r, MAP.department),
      province: get(r, MAP.province),
      district: get(r, MAP.district),
      ugel: get(r, MAP.ugel),
      address: get(r, MAP.address),
      lat: num(get(r, MAP.lat)),
      lng: num(get(r, MAP.lng)),
    });
  }

  if (!data.length) {
    console.log("No pude reconocer las columnas. Estas son las del archivo:");
    console.log(Object.keys(raw[0]).join(", "));
    process.exit(1);
  }

  let n = 0;
  for (let i = 0; i < data.length; i += 1000) {
    const r = await prisma.catalogSchool.createMany({ data: data.slice(i, i + 1000), skipDuplicates: true });
    n += r.count;
    process.stdout.write(`\rImportados: ${n}`);
  }
  console.log(`\nListo: ${n} instituciones nuevas en el catálogo.`);
}

main().finally(() => prisma.$disconnect());
