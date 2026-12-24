const { z } = require("zod");
const service = require("./verification.service");

const org = (req) => req.user.organizationId;
const id = (req) => Number(req.params.id);

const analyzeSchema = z.object({
  sessionId: z.number().int().optional(),
  kitUnitId: z.number().int().optional(),
  imageBase64: z.string().min(100),
  confidence: z.number().min(0.05).max(0.95).optional(),
});

exports.health = async (req, res, next) => {
  try { res.json(await service.health()); } catch (e) { next(e); }
};

exports.sessions = async (req, res, next) => {
  try { res.json(await service.sessionsForVerification(org(req), req.query.date, req.query.all === "1")); } catch (e) { next(e); }
};

exports.expected = async (req, res, next) => {
  try { res.json(await service.expectedForUnit(org(req), id(req))); } catch (e) { next(e); }
};

exports.analyze = async (req, res, next) => {
  try {
    res.json(await service.analyze(org(req), analyzeSchema.parse(req.body)));
  } catch (e) { next(e); }
};

const applySchema = z.object({
  kitUnitId: z.number().int(),
  adjustments: z.array(z.object({
    pieceId: z.number().int(),
    quantity: z.number().int().min(1),
  })).min(1),
  note: z.string().max(300).optional(),
});

exports.apply = async (req, res, next) => {
  try {
    const { kitUnitId, adjustments, note } = applySchema.parse(req.body);
    res.json(await service.applyVerification(org(req), req.user.id, kitUnitId, adjustments, note));
  } catch (e) { next(e); }
};

const confirmSchema = z.object({
  kitUnitId: z.number().int(),
  note: z.string().max(300).optional(),
});

exports.confirm = async (req, res, next) => {
  try {
    const { kitUnitId, note } = confirmSchema.parse(req.body);
    res.json(await service.confirmComplete(org(req), req.user.id, kitUnitId, note));
  } catch (e) { next(e); }
};
