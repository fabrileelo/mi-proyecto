require("dotenv").config();
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const ORG_NAME = "Cid Pujllay";
const MESES = [38, 35, 40, 37, 36, 39, 35, 40, 38, 36, 37, 39];

const NOTAS_KIT = [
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

const NOTAS_SIMPLE = [
  "Pensamiento computacional",
  "Práctica de conteo",
  "Investigación guiada",
  "Refuerzo en aula",
];

async function main() {
  const hoy = new Date().toISOString().slice(0, 10);
  const anio = Number(hoy.slice(0, 4));
  const mesActual = Number(hoy.slice(5, 7)) - 1;

  const org = await prisma.organization.findUnique({ where: { name: ORG_NAME } });
  if (!org) throw new Error(`No existe la organización ${ORG_NAME}`);

  const [sesiones, schools, users, students, kits, simples] = await Promise.all([
    prisma.session.findMany({
      where: { organizationId: org.id },
      select: { date: true, schoolId: true },
    }),
    prisma.school.findMany({ where: { organizationId: org.id }, orderBy: { id: "asc" } }),
    prisma.user.findMany({ where: { organizationId: org.id, role: { not: "ADMIN" } }, orderBy: { id: "asc" } }),
    prisma.student.findMany({ where: { organizationId: org.id }, orderBy: { id: "asc" } }),
    prisma.item.findMany({
      where: { organizationId: org.id, type: "KIT" },
      include: { kitUnits: { where: { status: "COMPLETE" } } },
      orderBy: { id: "asc" },
    }),
    prisma.item.findMany({
      where: {
        organizationId: org.id,
        type: "SIMPLE",
        name: { in: ["beebot", "Tablet Lenovo Tab M10", "Laptop HP 240 G8", "Proyector Epson PowerLite"] },
      },
      orderBy: { id: "asc" },
    }),
  ]);

  if (!schools.length || !users.length || !students.length) {
    throw new Error("Faltan colegios, usuarios o alumnos para generar sesiones");
  }

  const kitsConUnidades = kits.filter((k) => k.kitUnits.length);
  const itemsSimples = simples.length
    ? simples
    : await prisma.item.findMany({
        where: { organizationId: org.id, type: "SIMPLE" },
        orderBy: { id: "asc" },
        take: 4,
      });

  const existentes = new Set(
    sesiones.map((s) => `${s.date.toISOString().slice(0, 10)}|${s.schoolId}`)
  );

  const creadasPorMes = [];

  for (let mes = 0; mes <= mesActual; mes++) {
    const objetivo = MESES[mes];
    const prefijo = `${anio}-${String(mes + 1).padStart(2, "0")}`;
    const yaHay = sesiones.filter((s) => s.date.toISOString().startsWith(prefijo)).length;
    const falta = Math.max(0, objetivo - yaHay);
    const diasMes = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
    const diasValidos = mes === mesActual ? Number(hoy.slice(8, 10)) : diasMes;
    const nuevas = new Set();
    let creadas = 0;
    let intentos = 0;

    while (creadas < falta && intentos < objetivo * 20) {
      const k = intentos++;
      let dia = 1 + Math.floor((k % objetivo) * diasValidos / objetivo);
      let iso = `${prefijo}-${String(dia).padStart(2, "0")}`;
      if (new Date(`${iso}T00:00:00.000Z`).getUTCDay() === 0) {
        dia = 1 + (dia % diasValidos);
        iso = `${prefijo}-${String(dia).padStart(2, "0")}`;
      }
      const school = schools[(k * 7 + mes) % schools.length];
      const clave = `${iso}|${school.id}`;
      if (existentes.has(clave) || nuevas.has(clave)) continue;

      const fecha = new Date(`${iso}T00:00:00.000Z`);
      const creador = users[(k + mes) % users.length];
      const session = await prisma.session.create({
        data: {
          organizationId: org.id,
          schoolId: school.id,
          createdById: creador.id,
          date: fecha,
          status: iso === hoy ? "OPEN" : "CLOSED",
          createdAt: new Date(fecha.getTime() + (12 + (k % 4)) * 3600000),
        },
      });

      nuevas.add(clave);
      existentes.add(clave);
      creadas++;

      const cantidadGrupos = 2 + (k % 2);
      for (let g = 0; g < cantidadGrupos; g++) {
        const level = school.level || ((k + g) % 2 ? "Primaria" : "Secundaria");
        const grados = level === "Primaria" ? ["4°", "5°", "6°"] : ["1°", "2°", "3°", "4°", "5°"];
        const group = await prisma.group.create({
          data: {
            sessionId: session.id,
            name: `Grupo ${g + 1}`,
            level,
            grade: grados[(k + g) % grados.length],
          },
        });

        const alumnos = [];
        const vistos = new Set();
        const cantidadAlumnos = 5 + ((k + g) % 3);
        let cursor = (k * 3 + g * 11) % students.length;
        while (alumnos.length < cantidadAlumnos) {
          const alumno = students[cursor % students.length];
          cursor++;
          if (vistos.has(alumno.id)) continue;
          vistos.add(alumno.id);
          alumnos.push(alumno);
        }
        await prisma.groupMember.createMany({
          data: alumnos.map((a) => ({ groupId: group.id, studentId: a.id })),
        });

        if (kitsConUnidades.length && (k + g) % 4 !== 0) {
          const kit = kitsConUnidades[(k + g) % kitsConUnidades.length];
          const unidad = kit.kitUnits[(k + g) % kit.kitUnits.length];
          await prisma.sessionUsage.create({
            data: {
              sessionId: session.id,
              groupId: group.id,
              itemId: kit.id,
              kitUnitId: unidad.id,
              notes: NOTAS_KIT[(k + g) % NOTAS_KIT.length],
            },
          });
        } else if (itemsSimples.length) {
          const simple = itemsSimples[(k + g) % itemsSimples.length];
          await prisma.sessionUsage.create({
            data: {
              sessionId: session.id,
              groupId: group.id,
              itemId: simple.id,
              notes: NOTAS_SIMPLE[(k + g) % NOTAS_SIMPLE.length],
            },
          });
        }
      }
    }

    creadasPorMes.push({ mes: prefijo, objetivo, yaHay, creadas });
  }

  const totalFinal = await prisma.session.count({ where: { organizationId: org.id } });
  console.log(`Rango solicitado: 2026-01-01 a ${hoy}`);
  for (const fila of creadasPorMes) {
    console.log(`  ${fila.mes}: ${fila.yaHay + fila.creadas} sesiones (${fila.creadas} nuevas)`);
  }
  console.log(`Total de sesiones: ${totalFinal}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
