const prisma = require("../../config/db");
const { AppError } = require("../../shared/errors");

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDateOnly(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) {
    throw new AppError(`${label} no es válida`, 400);
  }
  const date = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(`${label} no es válida`, 400);
  }
  return date;
}

// Diferencia en días calendario, sin depender de la hora ni la zona horaria.
function dayNumber(date) {
  return Math.floor(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY_MS
  );
}

function addLoanState(loan, today = new Date()) {
  const daysLeft = dayNumber(loan.dueDate) - dayNumber(today);
  return {
    ...loan,
    daysLeft,
    overdue: loan.status === "ACTIVE" && daysLeft < 0,
  };
}

const loanInclude = {
  kitUnit: {
    select: {
      id: true,
      code: true,
      status: true,
      kit: { select: { id: true, name: true } },
    },
  },
  school: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
};

async function list(orgId, { status, search } = {}) {
  const today = new Date();
  const where = { organizationId: orgId };
  const normalizedStatus = String(status || "").toUpperCase();
  const q = String(search || "").trim();

  if (normalizedStatus === "ACTIVE") where.status = "ACTIVE";
  if (normalizedStatus === "RETURNED") where.status = "RETURNED";
  if (normalizedStatus === "OVERDUE") {
    where.status = "ACTIVE";
    where.dueDate = { lt: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) };
  }

  if (q) {
    where.OR = [
      { teacherName: { contains: q, mode: "insensitive" } },
      { teacherPhone: { contains: q, mode: "insensitive" } },
      { origin: { contains: q, mode: "insensitive" } },
      { notes: { contains: q, mode: "insensitive" } },
      { kitUnit: { is: { code: { contains: q, mode: "insensitive" } } } },
      { kitUnit: { is: { kit: { name: { contains: q, mode: "insensitive" } } } } },
      { school: { is: { name: { contains: q, mode: "insensitive" } } } },
    ];
  }

  const loans = await prisma.kitLoan.findMany({
    where,
    include: loanInclude,
    orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
    take: 500,
  });

  return loans.map((loan) => addLoanState(loan, today));
}

async function listUnits(orgId) {
  const units = await prisma.kitUnit.findMany({
    where: { organizationId: orgId },
    include: {
      kit: { select: { id: true, name: true } },
      loans: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          school: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
        },
      },
    },
  });

  return units
    .map(({ loans, ...unit }) => ({
      ...unit,
      activeLoan: loans[0] || null,
      available: unit.status === "COMPLETE" && loans.length === 0,
    }))
    .sort((a, b) => {
      const kitOrder = a.kit.name.localeCompare(b.kit.name, "es");
      return kitOrder || a.code.localeCompare(b.code, "es");
    });
}

async function create(orgId, userId, data) {
  const loanDate = parseDateOnly(data.loanDate, "La fecha de préstamo");
  const dueDate = parseDateOnly(data.dueDate, "La fecha de devolución");
  if (dayNumber(loanDate) > dayNumber(new Date())) {
    throw new AppError("La fecha de préstamo no puede ser futura", 400);
  }
  if (dueDate < loanDate) {
    throw new AppError("La fecha de devolución no puede ser anterior a la fecha de préstamo", 400);
  }

  const loan = await prisma.$transaction(async (tx) => {
    const unit = await tx.kitUnit.findFirst({
      where: { id: data.kitUnitId, organizationId: orgId },
      include: {
        kit: { select: { id: true, name: true } },
        loans: {
          where: { status: "ACTIVE" },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!unit) throw new AppError("Kit no encontrado", 404);
    if (unit.loans.length > 0) {
      throw new AppError(`El kit ${unit.code} ya está prestado`, 409);
    }
    if (unit.status === "REPAIR") {
      throw new AppError("Ese kit está en reparación y no se puede prestar", 400);
    }
    if (unit.status !== "COMPLETE") {
      throw new AppError("Ese kit está incompleto. Repón sus piezas antes de prestarlo", 400);
    }

    if (data.schoolId) {
      const school = await tx.school.findFirst({
        where: { id: data.schoolId, organizationId: orgId },
        select: { id: true },
      });
      if (!school) throw new AppError("Colegio no encontrado", 404);
    }

    return tx.kitLoan.create({
      data: {
        organizationId: orgId,
        kitUnitId: unit.id,
        schoolId: data.schoolId || null,
        createdById: userId,
        teacherName: data.teacherName.trim(),
        teacherPhone: data.teacherPhone?.trim() || null,
        origin: data.origin?.trim() || null,
        loanDate,
        dueDate,
        notes: data.notes?.trim() || null,
      },
      include: loanInclude,
    });
  });

  return addLoanState(loan);
}

async function returnLoan(orgId, loanId, data = {}) {
  const loan = await prisma.kitLoan.findFirst({
    where: { id: loanId, organizationId: orgId },
  });
  if (!loan) throw new AppError("Préstamo no encontrado", 404);
  if (loan.status !== "ACTIVE") throw new AppError("Este préstamo ya fue devuelto", 400);

  const updated = await prisma.kitLoan.update({
    where: { id: loan.id },
    data: {
      status: "RETURNED",
      returnedAt: new Date(),
      returnNotes: data.returnNotes?.trim() || null,
    },
    include: loanInclude,
  });

  return addLoanState(updated);
}

module.exports = {
  list,
  listUnits,
  create,
  returnLoan,
};
