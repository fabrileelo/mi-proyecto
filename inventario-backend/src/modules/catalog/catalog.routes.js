const router = require("express").Router();
const prisma = require("../../config/db");
const { auth, roles } = require("../../middlewares/auth");
const { AppError } = require("../../shared/errors");

router.use(auth);

// Buscar en el padrón del MINEDU (catálogo global de colegios del Perú)
router.get("/schools", async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim();
    const ugel = String(req.query.ugel || "").trim();
    const district = String(req.query.district || "").trim();
    const where = {
      AND: [
        q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { codModular: { startsWith: q } }] } : {},
        ugel ? { ugel: { contains: ugel, mode: "insensitive" } } : {},
        district ? { district: { contains: district, mode: "insensitive" } } : {},
      ],
    };
    const [total, rows] = await Promise.all([
      prisma.catalogSchool.count({ where }),
      prisma.catalogSchool.findMany({ where, take: 30, orderBy: { name: "asc" } }),
    ]);
    res.json({ total, rows });
  } catch (e) { next(e); }
});

// Agregar un colegio del padrón a la lista de la organización
router.post("/schools/:id/add", roles("ADMIN", "ENCARGADO"), async (req, res, next) => {
  try {
    const c = await prisma.catalogSchool.findUnique({ where: { id: Number(req.params.id) } });
    if (!c) throw new AppError("Colegio no encontrado en el padrón", 404);
    const orgId = req.user.organizationId;
    const ya = await prisma.school.findFirst({ where: { organizationId: orgId, codModular: c.codModular } });
    if (ya) throw new AppError("Ese colegio ya está en tu lista", 409);
    res.status(201).json(
      await prisma.school.create({
        data: {
          organizationId: orgId, name: c.name, codModular: c.codModular,
          level: c.level, district: c.district, department: c.department, ugel: c.ugel,
        },
      })
    );
  } catch (e) { next(e); }
});

module.exports = router;
