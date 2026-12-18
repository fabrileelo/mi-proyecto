const prisma = require("../../config/db");
const { AppError } = require("../../shared/errors");

async function list(orgId, type) {
  return prisma.item.findMany({
    where: { organizationId: orgId, ...(type && { type }) },
    orderBy: { name: "asc" },
    include: {
      components: { include: { piece: { select: { id: true, name: true } } } },
      kitUnits: {
        select: {
          id: true,
          code: true,
          status: true,
          loans: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 },
        },
      },
    },
  });
}

// Crea un ítem. Si es KIT puede traer su receta: piezas existentes o nuevas (por nombre)
async function create(orgId, { components, ...data }) {
  try {
    return await prisma.$transaction(async (tx) => {
      const item = await tx.item.create({ data: { ...data, organizationId: orgId } });

      if (data.type === "KIT" && components?.length) {
        const rows = [];
        for (const c of components) {
          let pieceId = c.pieceId;
          if (pieceId) {
            const p = await tx.item.findFirst({ where: { id: pieceId, organizationId: orgId, type: "SIMPLE" } });
            if (!p) throw new AppError("Alguna pieza no existe o no es de tipo SIMPLE", 400);
          } else {
            const name = c.newName.trim();
            let p = await tx.item.findFirst({ where: { organizationId: orgId, name } });
            if (p && p.type !== "SIMPLE") throw new AppError(`"${name}" ya existe y es un kit`, 400);
            if (!p) p = await tx.item.create({ data: { organizationId: orgId, name, type: "SIMPLE", stock: 0 } });
            pieceId = p.id;
          }
          rows.push({ kitId: item.id, pieceId, quantity: c.quantity });
        }
        const ids = rows.map((r) => r.pieceId);
        if (new Set(ids).size !== ids.length) throw new AppError("Hay piezas repetidas en la receta", 400);
        await tx.kitComponent.createMany({ data: rows });
      }
      return item;
    });
  } catch (e) {
    if (e.code === "P2002") throw new AppError("Ya existe un ítem con ese nombre", 409);
    throw e;
  }
}

async function update(orgId, id, data) {
  const item = await prisma.item.findFirst({ where: { id, organizationId: orgId } });
  if (!item) throw new AppError("Ítem no encontrado", 404);
  try {
    return await prisma.item.update({ where: { id }, data });
  } catch (e) {
    if (e.code === "P2002") throw new AppError("Ya existe un ítem con ese nombre", 409);
    throw e;
  }
}

async function remove(orgId, id, force) {
  const item = await prisma.item.findFirst({ where: { id, organizationId: orgId } });
  if (!item) throw new AppError("Ítem no encontrado", 404);

  // Una pieza que forma parte de la receta de un kit no se borra directamente
  if (item.type === "SIMPLE") {
    const recetas = await prisma.kitComponent.findMany({
      where: { pieceId: id },
      include: { kit: { select: { name: true } } },
    });
    if (recetas.length) {
      throw new AppError(
        `"${item.name}" es parte de la receta de: ${recetas.map((r) => r.kit.name).join(", ")}. Quítala de esa receta primero.`,
        400
      );
    }
  }

  const unitIds =
    item.type === "KIT"
      ? (await prisma.kitUnit.findMany({ where: { kitId: id }, select: { id: true } })).map((u) => u.id)
      : [];
  const porUnidad = unitIds.length ? [{ kitUnitId: { in: unitIds } }] : [];
  const whereUsage = { OR: [{ itemId: id }, ...porUnidad] };
  const whereMov = { OR: [{ itemId: id }, ...porUnidad] };
  const whereStock = { OR: [{ pieceId: id }, ...porUnidad] };

  const [usages, movements, stocks] = await Promise.all([
    prisma.sessionUsage.count({ where: whereUsage }),
    prisma.stockMovement.count({ where: whereMov }),
    prisma.kitUnitStock.count({ where: { pieceId: id } }),
  ]);
  const historial = usages + movements + (item.type === "SIMPLE" ? stocks : 0);

  if (historial > 0 && !force) {
    throw new AppError(
      `"${item.name}" tiene historial (${usages} uso(s) en sesiones y ${movements} movimiento(s) de piezas). ` +
        `Si lo eliminas, ese historial también se borra y cambiarán los informes.`,
      409
    );
  }

  await prisma.$transaction([
    prisma.sessionUsage.deleteMany({ where: whereUsage }),
    prisma.stockMovement.deleteMany({ where: whereMov }),
    prisma.kitUnitStock.deleteMany({ where: whereStock }),
    prisma.kitUnit.deleteMany({ where: { kitId: id } }),
    prisma.kitComponent.deleteMany({ where: { kitId: id } }),
    prisma.item.delete({ where: { id } }),
  ]);
}

module.exports = { list, create, update, remove };
