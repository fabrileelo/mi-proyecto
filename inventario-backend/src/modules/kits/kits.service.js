const prisma = require("../../config/db");
const { AppError } = require("../../shared/errors");

async function buscarKit(orgId, kitId) {
  const kit = await prisma.item.findFirst({
    where: { id: kitId, organizationId: orgId, type: "KIT" },
  });
  if (!kit) throw new AppError("Kit no encontrado", 404);
  return kit;
}

async function getComponents(orgId, kitId) {
  await buscarKit(orgId, kitId);
  return prisma.kitComponent.findMany({
    where: { kitId },
    include: { piece: { select: { id: true, name: true } } },
  });
}

// Define o reemplaza la receta del kit
async function setComponents(orgId, kitId, components) {
  await buscarKit(orgId, kitId);
  const ids = components.map((c) => c.pieceId);
  if (new Set(ids).size !== ids.length) throw new AppError("Hay piezas repetidas", 400);

  const piezas = await prisma.item.findMany({
    where: { id: { in: ids }, organizationId: orgId, type: "SIMPLE" },
  });
  if (piezas.length !== ids.length) {
    throw new AppError("Alguna pieza no existe o no es de tipo SIMPLE", 400);
  }

  await prisma.$transaction([
    prisma.kitComponent.deleteMany({ where: { kitId } }),
    prisma.kitComponent.createMany({
      data: components.map((c) => ({ kitId, pieceId: c.pieceId, quantity: c.quantity })),
    }),
  ]);
  return getComponents(orgId, kitId);
}

// Lista los kits físicos (unidades) de un tipo de kit
async function listUnits(orgId, kitId) {
  await buscarKit(orgId, kitId);
  return prisma.kitUnit.findMany({
    where: { kitId, organizationId: orgId },
    orderBy: { code: "asc" },
    include: {
      stocks: {
        include: { piece: { select: { id: true, name: true } } },
      },
      loans: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          teacherName: true,
          origin: true,
          loanDate: true,
          dueDate: true,
          school: { select: { id: true, name: true } },
        },
      },
    },
  });
}

// Registra un kit físico y crea su mini inventario según la receta
async function createUnit(orgId, kitId, code) {
  await buscarKit(orgId, kitId);
  const comps = await prisma.kitComponent.findMany({ where: { kitId } });
  if (comps.length === 0) throw new AppError("Define primero la receta del kit", 400);

  try {
    return await prisma.kitUnit.create({
      data: {
        organizationId: orgId,
        kitId,
        code,
        stocks: {
          create: comps.map((c) => ({
            pieceId: c.pieceId,
            expected: c.quantity,
            current: c.quantity,
          })),
        },
      },
      include: { stocks: { include: { piece: { select: { id: true, name: true } } } } },
    });
  } catch (e) {
    if (e.code === "P2002") throw new AppError("Ya existe un kit con ese código", 409);
    throw e;
  }
}

async function getUnitStock(orgId, unitId) {
  const unit = await prisma.kitUnit.findFirst({
    where: { id: unitId, organizationId: orgId },
    include: {
      kit: { select: { id: true, name: true } },
      stocks: { include: { piece: { select: { id: true, name: true } } } },
      movements: {
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          item: { select: { id: true, name: true } },
          user: { select: { name: true } },
        },
      },
      loans: {
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          teacherName: true,
          origin: true,
          loanDate: true,
          dueDate: true,
          status: true,
          returnedAt: true,
          notes: true,
          returnNotes: true,
          school: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
        },
      },
    },
  });
  if (!unit) throw new AppError("Unidad de kit no encontrada", 404);
  return unit;
}

// Gasta piezas de un kit (consumo, daño o pérdida)
async function consume(orgId, userId, unitId, { pieceId, quantity, type, reason }) {
  await prisma.$transaction(async (tx) => {
    const unit = await tx.kitUnit.findFirst({
      where: { id: unitId, organizationId: orgId },
    });
    if (!unit) throw new AppError("Unidad de kit no encontrada", 404);
    const activeLoan = await tx.kitLoan.findFirst({
      where: { kitUnitId: unitId, status: "ACTIVE" },
      select: { id: true },
    });
    if (activeLoan) {
      throw new AppError(
        "Este kit está prestado. Regístralo como devuelto antes de modificar sus piezas",
        409
      );
    }

    // El descuento solo ocurre si alcanza la cantidad (seguro ante peticiones simultáneas)
    const r = await tx.kitUnitStock.updateMany({
      where: { kitUnitId: unitId, pieceId, current: { gte: quantity } },
      data: { current: { decrement: quantity } },
    });
    if (r.count === 0) {
      throw new AppError("La pieza no está en el kit o no hay suficientes", 400);
    }

    await tx.stockMovement.create({
      data: { organizationId: orgId, itemId: pieceId, kitUnitId: unitId, userId, type, quantity, reason },
    });

    const stocks = await tx.kitUnitStock.findMany({ where: { kitUnitId: unitId } });
    const incompleto = stocks.some((s) => s.current < s.expected);
    if (unit.status !== "REPAIR") {
      await tx.kitUnit.update({
        where: { id: unitId },
        data: { status: incompleto ? "INCOMPLETE" : "COMPLETE" },
      });
    }
  });
  return getUnitStock(orgId, unitId);
}

// Repone piezas de un kit incompleto. Sin pieceId completa todo lo que falta.
async function replenish(orgId, userId, unitId, { pieceId, quantity }) {
  await prisma.$transaction(async (tx) => {
    const unit = await tx.kitUnit.findFirst({
      where: { id: unitId, organizationId: orgId },
      include: { stocks: true },
    });
    if (!unit) throw new AppError("Unidad de kit no encontrada", 404);
    const activeLoan = await tx.kitLoan.findFirst({
      where: { kitUnitId: unitId, status: "ACTIVE" },
      select: { id: true },
    });
    if (activeLoan) {
      throw new AppError(
        "Este kit está prestado. Regístralo como devuelto antes de reponer sus piezas",
        409
      );
    }

    const reponer = async (stock, cantidad, motivo) => {
      await tx.kitUnitStock.update({
        where: { id: stock.id },
        data: { current: { increment: cantidad } },
      });
      await tx.stockMovement.create({
        data: {
          organizationId: orgId,
          itemId: stock.pieceId,
          kitUnitId: unitId,
          userId,
          type: "AJUSTE",
          quantity: cantidad,
          reason: motivo,
        },
      });
    };

    if (pieceId) {
      const stock = unit.stocks.find((s) => s.pieceId === pieceId);
      if (!stock) throw new AppError("Esa pieza no pertenece al kit", 400);

      const falta = stock.expected - stock.current;
      if (falta <= 0) throw new AppError("Esa pieza ya está completa", 400);
      if (quantity > falta) {
        throw new AppError(`Solo faltan ${falta} unidad(es) de esa pieza`, 400);
      }
      await reponer(stock, quantity, "Reposición de pieza de kit");
    } else {
      const faltantes = unit.stocks.filter((s) => s.current < s.expected);
      if (faltantes.length === 0) throw new AppError("El kit ya está completo", 400);

      for (const stock of faltantes) {
        await reponer(
          stock,
          stock.expected - stock.current,
          "Reposición de piezas del kit"
        );
      }
    }

    const stocks = await tx.kitUnitStock.findMany({ where: { kitUnitId: unitId } });
    const completo = stocks.every((s) => s.current >= s.expected);
    if (unit.status !== "REPAIR") {
      await tx.kitUnit.update({
        where: { id: unitId },
        data: { status: completo ? "COMPLETE" : "INCOMPLETE" },
      });
    }
  });
  return getUnitStock(orgId, unitId);
}

module.exports = {
  getComponents,
  setComponents,
  listUnits,
  createUnit,
  getUnitStock,
  consume,
  replenish,
};