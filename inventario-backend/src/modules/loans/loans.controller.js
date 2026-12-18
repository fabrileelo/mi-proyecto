const { z } = require("zod");
const service = require("./loans.service");

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usa el formato AAAA-MM-DD");

const createSchema = z.object({
  kitUnitId: z.number().int().positive(),
  teacherName: z.string().trim().min(2, "Escribe el nombre del docente").max(120),
  teacherPhone: z.string().trim().max(40).optional(),
  origin: z.string().trim().max(160).optional(),
  schoolId: z.number().int().positive().optional().nullable(),
  loanDate: dateOnly,
  dueDate: dateOnly,
  notes: z.string().trim().max(600).optional(),
});

const returnSchema = z.object({
  returnNotes: z.string().trim().max(600).optional(),
});

const org = (req) => req.user.organizationId;
const id = (req) => Number(req.params.id);

exports.list = async (req, res, next) => {
  try {
    res.json(await service.list(org(req), req.query));
  } catch (e) { next(e); }
};

exports.listUnits = async (req, res, next) => {
  try {
    res.json(await service.listUnits(org(req)));
  } catch (e) { next(e); }
};

exports.create = async (req, res, next) => {
  try {
    const data = createSchema.parse(req.body);
    res.status(201).json(await service.create(org(req), req.user.id, data));
  } catch (e) { next(e); }
};

exports.returnLoan = async (req, res, next) => {
  try {
    const data = returnSchema.parse(req.body || {});
    res.json(await service.returnLoan(org(req), id(req), data));
  } catch (e) { next(e); }
};
