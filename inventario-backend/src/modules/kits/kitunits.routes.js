const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const c = require("./kits.controller");

router.use(auth);
router.get("/:id/stock", c.getUnitStock);
router.post("/:id/consume", c.consume);
router.post("/:id/replenish", roles("ADMIN", "ENCARGADO"), c.replenish);

module.exports = router;