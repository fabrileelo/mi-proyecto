const prisma = require("../../config/db");
const { AppError } = require("../../shared/errors");

// ---------- Colegios ----------
const listSchools = (orgId) =>
  prisma.school.findMany({
    where: { organizationId: orgId },
    orderBy: { name: "asc" },
  });

const createSchool = (orgId, name) =>
  prisma.school.create({ data: { organizationId: orgId, name } });

// ---------- Sesiones ----------
async function getSession(orgId, id) {
  const s = await prisma.session.findFirst({
    where: { id, organizationId: orgId },
    include: {
      school: true,
      groups: { include: { members: { include: { student: true } } } },
      usages: {
        include: {
          group: { select: { id: true, name: true } },
          item: { select: { id: true, name: true } },
          kitUnit: { select: { id: true, code: true, status: true } },
        },
      },
    },
  });
  if (!s) throw new AppError("Sesión no encontrada", 404);
  return s;
}

async function openSession(orgId, userId, { schoolId, date }) {
  const school = await prisma.school.findFirst({
    where: { id: schoolId, organizationId: orgId },
  });
  if (!school) throw new AppError("Colegio no encontrado", 404);
  const s = await prisma.session.create({
    data: {
      organizationId: orgId,
      schoolId,
      createdById: userId,
      date: new Date(date),
    },
  });
  return getSession(orgId, s.id);
}

async function buscarAbierta(orgId, id) {
  const s = await prisma.session.findFirst({
    where: { id, organizationId: orgId },
  });
  if (!s) throw new AppError("Sesión no encontrada", 404);
  if (s.status === "CLOSED")
    throw new AppError("La sesión ya está cerrada", 400);
  return s;
}

async function addGroup(orgId, sessionId, { name, students, level, grade }) {
  await buscarAbierta(orgId, sessionId);
  const nombres = [...new Set(students.map((n) => n.trim()).filter(Boolean))];

  await prisma.$transaction(async (tx) => {
    const group = await tx.group.create({
      data: {
        sessionId,
        name,
        ...(level && { level }),
        ...(grade && { grade }),
      },
    });
    for (const fullName of nombres) {
      let st = await tx.student.findFirst({
        where: { organizationId: orgId, fullName },
      });
      if (!st)
        st = await tx.student.create({
          data: { organizationId: orgId, fullName },
        });

      const yaEnSesion = await tx.groupMember.findFirst({
        where: { studentId: st.id, group: { sessionId } },
      });
      if (yaEnSesion)
        throw new AppError(
          `${fullName} ya está en otro grupo de esta sesión`,
          400,
        );

      await tx.groupMember.create({
        data: { groupId: group.id, studentId: st.id },
      });
    }
  });
  return getSession(orgId, sessionId);
}

async function addUsage(
  orgId,
  sessionId,
  { groupId, itemId, kitUnitId, notes },
) {
  await buscarAbierta(orgId, sessionId);

  const group = await prisma.group.findFirst({
    where: { id: groupId, sessionId },
  });
  if (!group) throw new AppError("Ese grupo no pertenece a la sesión", 400);

  const item = await prisma.item.findFirst({
    where: { id: itemId, organizationId: orgId },
  });
  if (!item) throw new AppError("Ítem no encontrado", 404);

  if (kitUnitId) {
    const unit = await prisma.kitUnit.findFirst({
      where: { id: kitUnitId, organizationId: orgId },
      include: { loans: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 } },
    });
    if (!unit) throw new AppError("Unidad de kit no encontrada", 404);
    if (unit.kitId !== itemId)
      throw new AppError("Esa unidad no corresponde a ese kit", 400);
    if (unit.loans.length)
      throw new AppError("Ese kit está prestado y no se puede usar en la sesión", 409);
  }

  await prisma.sessionUsage.create({
    data: { sessionId, groupId, itemId, kitUnitId, notes },
  });
  return getSession(orgId, sessionId);
}

async function closeSession(orgId, sessionId) {
  await buscarAbierta(orgId, sessionId);
  await prisma.session.update({
    where: { id: sessionId },
    data: { status: "CLOSED" },
  });
  return getSession(orgId, sessionId);
}

const listSessions = (orgId) =>
  prisma.session.findMany({
    where: { organizationId: orgId },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    include: {
      school: { select: { id: true, name: true } },
      _count: { select: { groups: true } },
    },
  });

// Elimina una sesión. Si tiene grupos o usos, exige force=true (el frontend pregunta antes).
// El stock de piezas NO se modifica: los movimientos se conservan, solo se desvinculan de la sesión.
async function deleteSession(orgId, userId, sessionId, force = false) {
  const s = await prisma.session.findFirst({
    where: { id: sessionId, organizationId: orgId },
    include: {
      school: { select: { name: true } },
      _count: { select: { groups: true, usages: true } },
    },
  });
  if (!s) throw new AppError("Sesión no encontrada", 404);

  const { groups, usages } = s._count;
  if ((groups > 0 || usages > 0) && !force) {
    throw new AppError(
      `Esta sesión tiene ${groups} grupo(s) y ${usages} registro(s) de uso.`,
      409,
    );
  }

  await prisma.$transaction([
    prisma.stockMovement.updateMany({
      where: { sessionId },
      data: { sessionId: null },
    }),
    prisma.sessionUsage.deleteMany({ where: { sessionId } }),
    prisma.groupMember.deleteMany({ where: { group: { sessionId } } }),
    prisma.group.deleteMany({ where: { sessionId } }),
    prisma.dailyReport.deleteMany({ where: { sessionId } }),
    prisma.session.delete({ where: { id: sessionId } }),
    prisma.auditLog.create({
      data: {
        organizationId: orgId,
        userId,
        action: "DELETE",
        entity: "Session",
        entityId: sessionId,
        data: { school: s.school.name, date: s.date, groups, usages },
      },
    }),
  ]);
  return { ok: true };
}

module.exports = {
  listSchools,
  createSchool,
  getSession,
  openSession,
  addGroup,
  addUsage,
  closeSession,
  listSessions,
  deleteSession,
};
