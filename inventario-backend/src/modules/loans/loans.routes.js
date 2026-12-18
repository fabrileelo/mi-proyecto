const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const c = require("./loans.controller");

router.use(auth, roles("ADMIN"));

router.get("/units", c.listUnits);
router.get("/", c.list);
router.post("/", c.create);
router.post("/:id/return", c.returnLoan);

module.exports = router;
