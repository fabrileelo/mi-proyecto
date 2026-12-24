const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const c = require("./verification.controller");

router.use(auth, roles("ADMIN", "ENCARGADO"));
router.get("/health", c.health);
router.get("/sessions", c.sessions);
router.get("/units/:id/expected", c.expected);
router.post("/analyze", c.analyze);
router.post("/apply", c.apply);
router.post("/confirm", c.confirm);

module.exports = router;
