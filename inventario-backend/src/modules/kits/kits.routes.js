const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const c = require("./kits.controller");

router.use(auth);
router.get("/:id/components", c.getComponents);
router.put("/:id/components", roles("ADMIN", "ENCARGADO"), c.setComponents);
router.get("/:id/units", c.getUnits);
router.post("/:id/units", roles("ADMIN", "ENCARGADO"), c.createUnit);

module.exports = router;