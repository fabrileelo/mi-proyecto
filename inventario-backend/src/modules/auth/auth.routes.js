const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const c = require("./auth.controller");

router.post("/login", c.login);
router.post("/refresh", c.refresh);
// Solo un ADMIN logueado puede crear usuarios (para su propia organización)
router.post("/register", auth, roles("ADMIN"), c.register);

module.exports = router;
