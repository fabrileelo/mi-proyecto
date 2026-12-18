const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const c = require("./items.controller");

router.use(auth);
router.get("/", c.list);
router.post("/", roles("ADMIN", "ENCARGADO"), c.create);
router.patch("/:id", roles("ADMIN", "ENCARGADO"), c.update);
router.delete("/:id", roles("ADMIN"), c.remove);

module.exports = router;
