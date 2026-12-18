const { z } = require("zod");
const service = require("./kits.service");

const componentsSchema = z.object({
  components: z.array(
    z.object({ pieceId: z.number().int(), quantity: z.number().int().min(1) })
  ).min(1),
});
const unitSchema = z.object({ code: z.string().min(1) });
const consumeSchema = z.object({
  pieceId: z.number().int(),
  quantity: z.number().int().min(1),
  type: z.enum(["CONSUMO", "DANO", "PERDIDA"]).default("CONSUMO"),
  reason: z.string().optional(),
});

const replenishSchema = z
  .object({
    pieceId: z.number().int().optional(),
    quantity: z.number().int().min(1).optional(),
  })
  .refine((d) => !d.pieceId || d.quantity !== undefined, {
    message: "Indica la cantidad a reponer",
  });

const org = (req) => req.user.organizationId;
const id = (req) => Number(req.params.id);

exports.getComponents = async (req, res, next) => {
  try { res.json(await service.getComponents(org(req), id(req))); } catch (e) { next(e); }
};
exports.setComponents = async (req, res, next) => {
  try {
    const { components } = componentsSchema.parse(req.body);
    res.json(await service.setComponents(org(req), id(req), components));
  } catch (e) { next(e); }
};
exports.getUnits = async (req, res, next) => {
  try { res.json(await service.listUnits(org(req), id(req))); } catch (e) { next(e); }
};
exports.createUnit = async (req, res, next) => {
  try {
    const { code } = unitSchema.parse(req.body);
    res.status(201).json(await service.createUnit(org(req), id(req), code));
  } catch (e) { next(e); }
};
exports.getUnitStock = async (req, res, next) => {
  try { res.json(await service.getUnitStock(org(req), id(req))); } catch (e) { next(e); }
};
exports.consume = async (req, res, next) => {
  try {
    const data = consumeSchema.parse(req.body);
    res.json(await service.consume(org(req), req.user.id, id(req), data));
  } catch (e) { next(e); }
};

exports.replenish = async (req, res, next) => {
  try {
    const data = replenishSchema.parse(req.body || {});
    res.json(await service.replenish(org(req), req.user.id, id(req), data));
  } catch (e) { next(e); }
};