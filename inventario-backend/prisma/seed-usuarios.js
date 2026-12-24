require("dotenv").config();
const bcrypt = require("bcrypt");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const ORG_NAME = "Cid Pujllay";
const OBJETIVO = { ADMIN: 2, ENCARGADO: 3, DOCENTE: 5 };
const CANDIDATOS = [
  ["ADMIN", "Ana Lucía Quispe", "admin2@cidpujllay.com"],
  ["ENCARGADO", "Carlos Mamani Flores", "encargado01@cidpujllay.com"],
  ["ENCARGADO", "María Fernanda Rojas", "encargado02@cidpujllay.com"],
  ["DOCENTE", "Lucía Torres Vargas", "docente01@cidpujllay.com"],
  ["DOCENTE", "Jorge Luis Chirinos", "docente02@cidpujllay.com"],
];
const PASSWORD = { ADMIN: "admin123", ENCARGADO: "demo123", DOCENTE: "demo123" };

async function main() {
  const org = await prisma.organization.upsert({
    where: { name: ORG_NAME },
    update: {},
    create: { name: ORG_NAME },
  });

  const borrados = await prisma.$executeRaw`DELETE FROM "User" WHERE "organizationId" = ${org.id} AND email ~ '[0-9]{4}@cidpujllay\\.com$'`;

  const conteo = await prisma.user.groupBy({
    by: ["role"],
    where: { organizationId: org.id },
    _count: { _all: true },
  });
  const porRol = Object.fromEntries(conteo.map((c) => [c.role, c._count._all]));

  const correos = CANDIDATOS.map((c) => c[2]);
  const existentes = await prisma.user.findMany({
    where: { email: { in: correos } },
    select: { email: true },
  });
  const yaExisten = new Set(existentes.map((u) => u.email));

  const hashes = {};
  for (const role of Object.keys(OBJETIVO)) {
    hashes[role] = await bcrypt.hash(PASSWORD[role], 10);
  }

  const pendientes = [];
  for (const [role, name, email] of CANDIDATOS) {
    if ((porRol[role] || 0) >= OBJETIVO[role] || yaExisten.has(email)) continue;
    pendientes.push({
      organizationId: org.id,
      name,
      email,
      passwordHash: hashes[role],
      role,
      active: true,
    });
    porRol[role] = (porRol[role] || 0) + 1;
  }

  await prisma.user.createMany({ data: pendientes, skipDuplicates: true });

  const total = await prisma.user.count({ where: { organizationId: org.id } });
  console.log(`Usuarios exagerados borrados: ${borrados}`);
  console.log(`Usuarios creados ahora: ${pendientes.length}`);
  console.log(`Total de usuarios en ${org.name}: ${total}`);
  for (const rol of ["ADMIN", "ENCARGADO", "DOCENTE"]) {
    console.log(`  ${rol}: ${porRol[rol] || 0}`);
  }
  console.log("Contraseñas: admin123 para ADMIN, demo123 para ENCARGADO y DOCENTE");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
