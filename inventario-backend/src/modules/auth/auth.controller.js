const { z } = require("zod");
const service = require("./auth.service");

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(["ADMIN", "ENCARGADO", "DOCENTE"]).default("DOCENTE"),
});

exports.login = async (req, res, next) => {
  try {
    res.json(await service.login(loginSchema.parse(req.body)));
  } catch (e) { next(e); }
};

exports.register = async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    res.status(201).json(
      await service.register({ ...data, organizationId: req.user.organizationId })
    );
  } catch (e) { next(e); }
};

exports.refresh = async (req, res, next) => {
  try {
    res.json(await service.refresh(req.body.refreshToken));
  } catch (e) { next(e); }
};
