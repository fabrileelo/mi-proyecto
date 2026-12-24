require("dotenv").config();
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const ORG_NAME = "Cid Pujllay";
const MESES = [38, 35, 40, 37, 36, 39, 35, 40, 38, 36, 37, 39];

const NOMBRES = [
  "Ana Lucía", "Luis Fernando", "María José", "Diego Alonso", "Camila Fernanda",
  "Sebastián Rodrigo", "Valeria Nicole", "Mateo Alejandro", "Luciana Sofía",
  "Joaquín Andrés", "Ariana Belén", "Gabriel Ignacio", "Daniela Alejandra",
  "Adrián Nicolás", "Isabella Rocío", "Renato Fabricio", "Fernanda Ximena",
  "Emilio Sebastián", "Paula Andrea", "Santiago Alonso", "Mariana Lucía",
];

const APELLIDOS = [
  "Quispe", "Mamani", "Cárdenas", "Ticona", "Huanca", "Medina", "Chávez",
  "Vargas", "Paredes", "Zeballos", "Cáceres", "Ramos", "Sotomayor", "Valdivia",
  "Gálvez", "Díaz", "Rojas", "Lazo", "Begazo", "Núñez", "Zegarra", "Ortiz",
];

const ORIGENES = [
  "Oficina CID Pujllay", "Sala de innovación", "Coordinación pedagógica",
  "Depósito central", "Laboratorio de robótica",
];

const NOTAS = [
  "Préstamo para taller de robótica",
  "Uso en clase de programación",
  "Actividad de ciencias",
  "Práctica de impresión 3D",
  "Trabajo de proyecto interno",
  "Refuerzo con material manipulativo",
];

function fecha(iso, hora = 9) {
  return new Date(`${iso}T${String(hora).padStart(2, "0")}:00:00.000Z`);
}

function sumarDias(iso, dias) {
  const d = fecha(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

async function main() {
  const hoy = new Date().toISOString().slice(0, 10);
  const anio = Number(hoy.slice(0, 4));
  const mesActual = Number(hoy.slice(5, 7)) - 1;

  const org = await prisma.organization.findUnique({ where: { name: ORG_NAME } });
  if (!org) throw new Error(`No existe la organización ${ORG_NAME}`);

  const [prestamos, unidadesTodas, schools, users] = await Promise.all([
    prisma.kitLoan.findMany({
      where: { organizationId: org.id },
      select: { loanDate: true, kitUnitId: true, teacherName: true },
    }),
    prisma.kitUnit.findMany({ where: { organizationId: org.id }, orderBy: { id: "asc" } }),
    prisma.school.findMany({ where: { organizationId: org.id }, orderBy: { id: "asc" } }),
    prisma.user.findMany({ where: { organizationId: org.id }, orderBy: { id: "asc" } }),
  ]);

  const unidadesCompletas = unidadesTodas.filter((u) => u.status === "COMPLETE");
  const unidades = unidadesCompletas.length ? unidadesCompletas : unidadesTodas;
  if (!unidades.length || !schools.length || !users.length) {
    throw new Error("Faltan kits, colegios o usuarios para generar préstamos");
  }

  const existentes = new Set(
    prestamos.map((p) => `${p.loanDate.toISOString().slice(0, 10)}|${p.kitUnitId}|${p.teacherName}`)
  );
  const unidadesActivas = new Set();
  const creadosPorMes = [];

  for (let mes = 0; mes <= mesActual; mes++) {
    const objetivo = MESES[mes];
    const prefijo = `${anio}-${String(mes + 1).padStart(2, "0")}`;
    const yaHay = prestamos.filter((p) => p.loanDate.toISOString().startsWith(prefijo)).length;
    const diasMes = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
    const diasValidos = mes === mesActual ? Number(hoy.slice(8, 10)) : diasMes;
    const faltan = Math.max(0, objetivo - yaHay);
    let creados = 0;
    let intentos = 0;

    while (creados < faltan && intentos < objetivo * 20) {
      const k = intentos++;
      let dia = 1 + Math.floor((k % objetivo) * diasValidos / objetivo);
      let iso = `${prefijo}-${String(dia).padStart(2, "0")}`;
      if (new Date(`${iso}T00:00:00.000Z`).getUTCDay() === 0) {
        dia = 1 + (dia % diasValidos);
        iso = `${prefijo}-${String(dia).padStart(2, "0")}`;
      }

      const unidad = unidades[(k * 7 + mes) % unidades.length];
      const teacherName = `${NOMBRES[(k + mes) % NOMBRES.length]} ${APELLIDOS[(k * 3 + mes) % APELLIDOS.length]}`;
      const clave = `${iso}|${unidad.id}|${teacherName}`;
      if (existentes.has(clave)) continue;

      const activo = mes === mesActual && k >= objetivo - 6 && !unidadesActivas.has(unidad.id);
      const diasPrestamo = activo && k >= objetivo - 3 ? 1 + (k % 5) : 7;
      const vence = sumarDias(iso, diasPrestamo);
      const devuelto = sumarDias(iso, Math.min(5, diasValidos - dia));
      const school = schools[(k * 11 + mes) % schools.length];
      const creador = users[(k + mes) % users.length];

      await prisma.kitLoan.create({
        data: {
          organizationId: org.id,
          kitUnitId: unidad.id,
          schoolId: school.id,
          createdById: creador.id,
          teacherName,
          teacherPhone: `9${String(10000000 + ((k * 137 + mes * 911) % 89999999)).padStart(8, "0")}`,
          origin: ORIGENES[(k + mes) % ORIGENES.length],
          loanDate: fecha(iso, 9),
          dueDate: fecha(vence, 17),
          status: activo ? "ACTIVE" : "RETURNED",
          returnedAt: activo ? null : fecha(devuelto, 16),
          notes: NOTAS[(k + mes) % NOTAS.length],
          returnNotes: activo ? null : "Kit devuelto en buen estado",
          createdAt: fecha(iso, 10),
        },
      });

      if (activo) unidadesActivas.add(unidad.id);
      existentes.add(clave);
      creados++;
    }

    creadosPorMes.push({ mes: prefijo, objetivo, yaHay, creados });
  }

  const [total, activos, devueltos] = await Promise.all([
    prisma.kitLoan.count({ where: { organizationId: org.id } }),
    prisma.kitLoan.count({ where: { organizationId: org.id, status: "ACTIVE" } }),
    prisma.kitLoan.count({ where: { organizationId: org.id, status: "RETURNED" } }),
  ]);

  console.log(`Rango solicitado: ${anio}-01-01 a ${hoy}`);
  for (const fila of creadosPorMes) {
    console.log(`  ${fila.mes}: ${fila.yaHay + fila.creados} préstamos (${fila.creados} nuevos)`);
  }
  console.log(`Total de préstamos: ${total} (${activos} activos, ${devueltos} devueltos)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
