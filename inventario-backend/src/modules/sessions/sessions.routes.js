const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const c = require("./sessions.controller");

router.use(auth);
const staff = roles("ENCARGADO", "DOCENTE");
router.post("/", staff, c.open);
router.get("/:id", c.get);
router.post("/:id/groups", staff, c.addGroup);
router.post("/:id/usages", staff, c.addUsage);
router.post("/:id/close", staff, c.close);
router.delete("/:id", roles("ADMIN"), c.remove);
router.get("/", c.list);

module.exports = router;
