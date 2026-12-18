const router = require("express").Router();
const prisma = require("../../config/db");
const { auth, roles } = require("../../middlewares/auth");
const { AppError } = require("../../shared/errors");

router.use(auth, roles("ADMIN"));

router.get("/", async (req, res, next) => {
  try {
    res.json(
      await prisma.user.findMany({
        where: { organizationId: req.user.organizationId },
        select: { id: true, name: true, email: true, role: true, active: true },
        orderBy: { name: "asc" },
      })
    );
  } catch (e) { next(e); }
});

// Activar o desactivar un usuario
router.patch("/:id/active", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (id === req.user.id) throw new AppError("No puedes desactivarte a ti mismo", 400);
    const r = await prisma.user.updateMany({
      where: { id, organizationId: req.user.organizationId },
      data: { active: !!req.body.active },
    });
    if (r.count === 0) throw new AppError("Usuario no encontrado", 404);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
