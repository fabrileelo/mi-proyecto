const router = require("express").Router();
const { auth, roles } = require("../../middlewares/auth");
const service = require("./stats.service");

router.use(auth, roles("ADMIN"));
router.get("/summary", async (req, res, next) => {
  try { res.json(await service.summary(req.user.organizationId)); } catch (e) { next(e); }
});

module.exports = router;
