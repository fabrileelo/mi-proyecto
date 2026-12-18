const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const c = require("./sessions.controller");

router.use(auth);
router.get("/", c.listSchools);
router.post("/", roles("ADMIN", "ENCARGADO"), c.createSchool);

module.exports = router;