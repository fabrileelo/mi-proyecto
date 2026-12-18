const { z } = require("zod");
const service = require("./sessions.service");

const schoolSchema = z.object({ name: z.string().min(2) });
const openSchema = z.object({
  schoolId: z.number().int(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usa el formato AAAA-MM-DD"),
});
const groupSchema = z.object({
  name: z.string().min(1),
  students: z.array(z.string().min(2)).min(1),
  level: z.enum(["Inicial", "Primaria", "Secundaria"]).optional(),
  grade: z.string().max(10).optional(),
});
const usageSchema = z.object({
  groupId: z.number().int(),
  itemId: z.number().int(),
  kitUnitId: z.number().int().optional(),
  notes: z.string().optional(),
});

const org = (req) => req.user.organizationId;
const id = (req) => Number(req.params.id);

exports.listSchools = async (req, res, next) => {
  try {
    res.json(await service.listSchools(org(req)));
  } catch (e) {
    next(e);
  }
};
exports.createSchool = async (req, res, next) => {
  try {
    const { name } = schoolSchema.parse(req.body);
    res.status(201).json(await service.createSchool(org(req), name));
  } catch (e) {
    next(e);
  }
};
exports.open = async (req, res, next) => {
  try {
    res
      .status(201)
      .json(
        await service.openSession(
          org(req),
          req.user.id,
          openSchema.parse(req.body),
        ),
      );
  } catch (e) {
    next(e);
  }
};
exports.get = async (req, res, next) => {
  try {
    res.json(await service.getSession(org(req), id(req)));
  } catch (e) {
    next(e);
  }
};
exports.addGroup = async (req, res, next) => {
  try {
    res
      .status(201)
      .json(
        await service.addGroup(org(req), id(req), groupSchema.parse(req.body)),
      );
  } catch (e) {
    next(e);
  }
};
exports.addUsage = async (req, res, next) => {
  try {
    res
      .status(201)
      .json(
        await service.addUsage(org(req), id(req), usageSchema.parse(req.body)),
      );
  } catch (e) {
    next(e);
  }
};
exports.close = async (req, res, next) => {
  try {
    res.json(await service.closeSession(org(req), id(req)));
  } catch (e) {
    next(e);
  }
};
exports.list = async (req, res, next) => {
  try {
    res.json(await service.listSessions(org(req)));
  } catch (e) {
    next(e);
  }
};
exports.remove = async (req, res, next) => {
  try {
    const force = req.query.force === "true";
    res.json(
      await service.deleteSession(org(req), req.user.id, id(req), force),
    );
  } catch (e) {
    next(e);
  }
};
