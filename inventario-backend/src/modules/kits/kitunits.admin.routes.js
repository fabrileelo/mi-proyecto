const router = require("express").Router();
const prisma = require("../../config/db");
const { auth, roles } = require("../../middlewares/auth");
const { AppError } = require("../../shared/errors");

// Eliminar un kit físico (solo ADMIN)
router.delete("/:id", auth, roles("ADMIN"), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const orgId = req.user.organizationId;
    const unit = await prisma.kitUnit.findFirst({ where: { id, organizationId: orgId } });
    if (!unit) throw new AppError("Unidad de kit no encontrada", 404);

    const [usages, movements, activeLoans, loans] = await Promise.all([
      prisma.sessionUsage.count({ where: { kitUnitId: id } }),
      prisma.stockMovement.count({ where: { kitUnitId: id } }),
      prisma.kitLoan.count({ where: { kitUnitId: id, status: "ACTIVE" } }),
      prisma.kitLoan.count({ where: { kitUnitId: id } }),
    ]);
    if (activeLoans) {
      throw new AppError(
        `"${unit.code}" está prestado. Registra primero su devolución antes de eliminarlo.`,
        409
      );
    }
    if ((usages || movements || loans) && req.query.force !== "true") {
      throw new AppError(
        `"${unit.code}" tiene historial (${usages} uso(s), ${movements} movimiento(s) y ${loans} préstamo(s)). ` +
          `Si la eliminas, ese historial también se borra y cambiarán los informes.`,
        409
      );
    }

    await prisma.$transaction([
      prisma.kitLoan.deleteMany({ where: { kitUnitId: id } }),
      prisma.sessionUsage.deleteMany({ where: { kitUnitId: id } }),
      prisma.stockMovement.deleteMany({ where: { kitUnitId: id } }),
      prisma.kitUnitStock.deleteMany({ where: { kitUnitId: id } }),
      prisma.kitUnit.delete({ where: { id } }),
    ]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
