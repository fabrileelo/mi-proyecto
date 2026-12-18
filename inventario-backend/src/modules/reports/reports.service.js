const prisma = require("../../config/db");
const { AppError } = require("../../shared/errors");

async function getDailyData(orgId, schoolId, date) {
  const school = await prisma.school.findFirst({
    where: { id: schoolId, organizationId: orgId },
  });
  if (!school) throw new AppError("Colegio no encontrado", 404);

  const sessions = await prisma.session.findMany({
    where: { organizationId: orgId, schoolId, date: new Date(date) },
    orderBy: { id: "asc" },
    include: {
      groups: { include: { members: { include: { student: true } } } },
      usages: {
        include: {
          item: { select: { name: true } },
          kitUnit: { select: { id: true, code: true, status: true } },
        },
      },
    },
  });
  if (sessions.length === 0) {
    throw new AppError("No hay sesiones de ese colegio en esa fecha", 404);
  }

  // Día completo en hora de Perú (UTC-5)
  const start = new Date(`${date}T00:00:00-05:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  const unitIds = [
    ...new Set(sessions.flatMap((s) => s.usages.map((u) => u.kitUnitId).filter(Boolean))),
  ];
  const movements = unitIds.length
    ? await prisma.stockMovement.findMany({
        where: { organizationId: orgId, kitUnitId: { in: unitIds }, createdAt: { gte: start, lt: end } },
        include: { item: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      })
    : [];

  return { school, date, sessions, movements };
}

module.exports = { getDailyData };