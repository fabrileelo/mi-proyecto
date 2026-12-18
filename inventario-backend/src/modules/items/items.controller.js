const { z } = require("zod");
const service = require("./items.service");

const compSchema = z
  .object({
    pieceId: z.number().int().optional(),
    newName: z.string().trim().min(2).optional(),
    quantity: z.number().int().min(1),
  })
  .refine((c) => c.pieceId || c.newName, { message: "Elige una pieza o escribe un nombre" });

const createSchema = z.object({
  name: z.string().trim().min(2),
  sku: z.string().optional(),
  type: z.enum(["SIMPLE", "KIT"]).default("SIMPLE"),
  stock: z.number().int().min(0).default(0),
  minStock: z.number().int().min(0).default(0),
  components: z.array(compSchema).optional(),
});

const updateSchema = z.object({
  name: z.string().trim().min(2).optional(),
  sku: z.string().nullable().optional(),
  stock: z.number().int().min(0).optional(),
  minStock: z.number().int().min(0).optional(),
});

const org = (req) => req.user.organizationId;
const id = (req) => Number(req.params.id);

exports.list = async (req, res, next) => {
  try {
    const type = ["SIMPLE", "KIT"].includes(req.query.type) ? req.query.type : undefined;
    res.json(await service.list(org(req), type));
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    res.status(201).json(await service.create(org(req), createSchema.parse(req.body)));
  } catch (e) { next(e); }
};

exports.update = async (req, res, next) => {
  try {
    res.json(await service.update(org(req), id(req), updateSchema.parse(req.body)));
  } catch (e) { next(e); }
};

exports.remove = async (req, res, next) => {
  try {
    await service.remove(org(req), id(req), req.query.force === "true");
    res.json({ ok: true });
  } catch (e) { next(e); }
};
