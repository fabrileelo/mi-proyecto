const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const c = require("./reports.controller");

router.use(auth);
router.get("/daily", roles("ENCARGADO", "DOCENTE"), c.daily);

module.exports = router;