const prisma = require("../../config/db");
const { AppError } = require("../../shared/errors");
const { consume } = require("../kits/kits.service");

const VISION_URL = (process.env.VISION_SERVICE_URL || "http://127.0.0.1:5001").replace(/\/$/, "");
const DEFAULT_CONFIDENCE = Number(process.env.VISION_CONFIDENCE || 0.4);

const GENERIC_CLASSES = new Set(["pieza", "piezas", "lego", "brick", "lego brick", "object", "objeto"]);

function normalizeName(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanBase64(input) {
  const s = String(input || "");
  const idx = s.indexOf("base64,");
  return idx >= 0 ? s.slice(idx + 7) : s;
}

async function callVision(imageBase64, confidence) {
  let resp;
  try {
    resp = await fetch(`${VISION_URL}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: cleanBase64(imageBase64), confidence }),
      signal: AbortSignal.timeout(120000),
    });
  } catch (e) {
    throw new AppError(
      `No se pudo contactar al servicio de visión (${VISION_URL}). Inícialo con vision/iniciar.bat: ${e.message}`,
      503
    );
  }
  const data = await resp.json().catch(() => null);
  if (!resp.ok || !data?.ok) {
    throw new AppError(`Error del servicio de visión: ${data?.error || resp.statusText}`, 502);
  }
  return data;
}

async function health() {
  try {
    const resp = await fetch(`${VISION_URL}/health`, { signal: AbortSignal.timeout(25000) });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) throw new Error("Respuesta inválida");
    return { ok: true, model: data.model, classes: data.classes, url: VISION_URL };
  } catch {
    return {
      ok: false,
      url: VISION_URL,
      error: "El servicio de visión no responde. Verifica que esté desplegado y activo (en local: inventario-backend\\vision\\iniciar.bat).",
    };
  }
}

function localDayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function pickFallbackUnit(orgId, kitId) {
  return prisma.kitUnit.findFirst({
    where: { organizationId: orgId, kitId },
    orderBy: [{ status: "asc" }, { id: "asc" }],
    include: {
      kit: { select: { id: true, name: true } },
      stocks: { include: { piece: { select: { id: true, name: true } } } },
    },
  });
}

async function sessionsForVerification(orgId, dateStr, showAll) {
  const where = {
    organizationId: orgId,
    usages: { some: { item: { type: "KIT" } } },
  };
  const targetDate = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : showAll ? null : localDayKey();
  if (targetDate) {
    const start = new Date(`${targetDate}T00:00:00.000Z`);
    const end = new Date(start.getTime() + 86400000);
    where.date = { gte: start, lt: end };
  }

  const sessions = await prisma.session.findMany({
    where,
    orderBy: [{ date: "desc" }, { id: "desc" }],
    include: {
      school: { select: { id: true, name: true } },
      createdBy: { select: { id: true, name: true, role: true } },
      usages: {
        where: { item: { type: "KIT" } },
        include: {
          item: { select: { id: true, name: true, type: true } },
          kitUnit: { select: { id: true, code: true, status: true, kitId: true } },
        },
      },
    },
  });

  const fallbackCache = new Map();
  const byDay = new Map();
  for (const s of sessions) {
    const unitMap = new Map();
    for (const u of s.usages) {
      let unit = u.kitUnit;
      let suggested = false;
      if (!unit) {
        if (!fallbackCache.has(u.itemId)) fallbackCache.set(u.itemId, await pickFallbackUnit(orgId, u.itemId));
        unit = fallbackCache.get(u.itemId);
        suggested = true;
      }
      if (!unit || unitMap.has(unit.id)) continue;
      unitMap.set(unit.id, {
        id: unit.id,
        code: unit.code,
        status: unit.status,
        kitId: unit.kitId,
        kitName: u.item?.name || unit.kit?.name || "Kit",
        suggested,
      });
    }
    const kitUnits = Array.from(unitMap.values()).sort((a, b) => a.code.localeCompare(b.code, "es"));
    if (!kitUnits.length) continue;
    const key = s.date.toISOString().slice(0, 10);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push({
      id: s.id,
      date: s.date,
      status: s.status,
      school: s.school,
      createdBy: s.createdBy,
      kitUnits,
    });
  }

  const days = Array.from(byDay.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, daySessions]) => ({
      date,
      sessions: daySessions.sort((a, b) => a.id - b.id),
    }));

  return {
    date: targetDate,
    days,
    totalDays: days.length,
    totalSessions: days.reduce((n, d) => n + d.sessions.length, 0),
  };
}

async function expectedForUnit(orgId, unitId) {
  const unit = await prisma.kitUnit.findFirst({
    where: { id: unitId, organizationId: orgId },
    include: {
      kit: { select: { id: true, name: true } },
      stocks: { include: { piece: { select: { id: true, name: true } } } },
    },
  });
  if (!unit) throw new AppError("Unidad de kit no encontrada", 404);
  return {
    id: unit.id,
    code: unit.code,
    status: unit.status,
    kit: unit.kit,
    stocks: unit.stocks.map((s) => ({
      pieceId: s.pieceId,
      name: s.piece.name,
      expected: s.expected,
      current: s.current,
    })),
  };
}

function tokenize(value) {
  return normalizeName(value).split(" ").filter(Boolean).map((t) =>
    t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t
  );
}

function scoreMatch(pieceName, className) {
  const a = new Set(tokenize(pieceName));
  const b = new Set(tokenize(className));
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const t of b) if (a.has(t)) common++;
  let score = common / Math.max(a.size, b.size);
  const p = normalizeName(pieceName);
  const c = normalizeName(className);
  if (p === c) score = 2;
  else if (p.includes(c) || c.includes(p)) score += 0.25;
  return score;
}

async function buildExpected(orgId, { sessionId, kitUnitId }) {
  if (kitUnitId) {
    const unit = await expectedForUnit(orgId, kitUnitId);
    return {
      unit,
      stocks: unit.stocks,
      session: null,
    };
  }

  const session = await prisma.session.findFirst({
    where: { id: sessionId, organizationId: orgId },
    include: {
      school: { select: { id: true, name: true } },
      usages: {
        where: { item: { type: "KIT" } },
        include: {
          item: { select: { id: true, name: true } },
          kitUnit: {
            select: {
              id: true,
              code: true,
              kit: { select: { id: true, name: true } },
              stocks: { include: { piece: { select: { id: true, name: true } } } },
            },
          },
        },
      },
    },
  });
  if (!session) throw new AppError("Sesión no encontrada", 404);

  const units = [];
  const seen = new Set();
  for (const u of session.usages) {
    const unit = u.kitUnit || (await pickFallbackUnit(orgId, u.itemId));
    if (!unit || seen.has(unit.id)) continue;
    seen.add(unit.id);
    units.push(unit);
  }
  if (units.length === 0) throw new AppError("La sesión no tiene kits registrados", 400);

  const agg = new Map();
  for (const u of units) {
    for (const s of u.stocks) {
      const prev = agg.get(s.pieceId) || {
        pieceId: s.pieceId,
        name: s.piece.name,
        expected: 0,
        current: 0,
      };
      prev.expected += s.expected;
      prev.current += s.current;
      agg.set(s.pieceId, prev);
    }
  }
  const stocks = Array.from(agg.values());

  return {
    unit: {
      id: units.length === 1 ? units[0].id : null,
      code: units.length === 1 ? units[0].code : `${units.length} kits`,
      kit: { name: units.length === 1 ? units[0].kit.name : "Kits de la sesión" },
      multi: units.length > 1,
      units: units.map((u) => ({ id: u.id, code: u.code, kit: u.kit.name })),
      stocks,
    },
    stocks,
    session: { id: session.id, date: session.date, school: session.school },
  };
}

async function analyze(orgId, { sessionId, kitUnitId, imageBase64, confidence }) {
  if (!sessionId && !kitUnitId) {
    throw new AppError("Selecciona una sesión o un kit para comparar", 400);
  }
  const conf = confidence != null ? Math.max(0.05, Math.min(0.95, confidence)) : DEFAULT_CONFIDENCE;
  const [vision, expectedData] = await Promise.all([
    callVision(imageBase64, conf),
    buildExpected(orgId, { sessionId, kitUnitId }),
  ]);

  const predictions = vision.predictions || [];
  const detectedCounts = new Map();
  for (const p of predictions) {
    const cls = String(p.class || "pieza");
    detectedCounts.set(cls, (detectedCounts.get(cls) || 0) + 1);
  }
  const detected = Array.from(detectedCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const stocks = expectedData.stocks;
  const totalExpected = stocks.reduce((a, s) => a + s.expected, 0);
  const totalDetected = predictions.length;

  const classes = Array.from(detectedCounts.keys());
  const isGenericModel =
    classes.length === 0 ||
    classes.every((c) => GENERIC_CLASSES.has(normalizeName(c)));

  let comparisons;
  let unmatchedDetected = [];

  if (isGenericModel) {
    // El modelo detecta "pieza" sin distinguir tipo: se compara el conteo total.
    const missing = Math.max(0, totalExpected - totalDetected);
    const extra = Math.max(0, totalDetected - totalExpected);
    comparisons = [
      {
        pieceId: null,
        name: "Total de piezas del kit",
        expected: totalExpected,
        detected: totalDetected,
        missing,
        extra,
        matchedClass: classes.join(", ") || "—",
        status: missing === 0 && extra === 0 ? "ok" : missing > 0 ? "missing" : "extra",
      },
    ];
  } else {
    const remaining = new Map(detectedCounts);
    comparisons = [];
    for (const s of stocks) {
      const candidates = Array.from(remaining.entries())
        .map(([cls, cnt]) => ({ cls, cnt, score: scoreMatch(s.name, cls) }))
        .filter((c) => c.cnt > 0 && c.score >= 0.34)
        .sort((a, b) => b.score - a.score);

      let detectedQty = 0;
      const matched = [];
      for (const c of candidates) {
        if (detectedQty >= s.expected) break;
        const take = Math.min(s.expected - detectedQty, c.cnt);
        detectedQty += take;
        remaining.set(c.cls, c.cnt - take);
        matched.push(c.cls);
      }
      const missing = Math.max(0, s.expected - detectedQty);
      const extra = Math.max(0, detectedQty - s.expected);
      comparisons.push({
        pieceId: s.pieceId,
        name: s.name,
        expected: s.expected,
        detected: detectedQty,
        missing,
        extra,
        matchedClass: matched.join(", ") || "—",
        status: missing === 0 && extra === 0 ? "ok" : missing > 0 ? "missing" : "extra",
      });
    }
    for (const [name, count] of remaining.entries()) {
      if (count > 0) unmatchedDetected.push({ name, count });
    }
  }

  const missingTotal = comparisons.reduce((a, c) => a + c.missing, 0);
  const extraTotal = comparisons.reduce((a, c) => a + c.extra, 0) + unmatchedDetected.reduce((a, x) => a + x.count, 0);
  const totalDetectedMatched = comparisons.reduce((a, c) => a + Math.min(c.detected, c.expected), 0);

  return {
    ok: true,
    mode: isGenericModel ? "count" : "by-class",
    model: vision.model,
    confidence: vision.confidence,
    image: vision.image,
    session: expectedData.session,
    unit: expectedData.unit,
    expectedStocks: stocks,
    detected,
    predictions,
    comparisons,
    unmatchedDetected,
    summary: {
      totalExpected,
      totalDetected,
      totalDetectedMatched,
      missingTotal,
      extraTotal,
      complete: totalExpected > 0 && missingTotal === 0,
      hasExpected: totalExpected > 0,
    },
  };
}

async function applyVerification(orgId, userId, kitUnitId, adjustments, note) {
  const reason = note || "Faltantes detectados en la verificación por foto";
  for (const a of adjustments) {
    await consume(orgId, userId, kitUnitId, {
      pieceId: a.pieceId,
      quantity: a.quantity,
      type: "PERDIDA",
      reason,
    });
  }
  const unit = await expectedForUnit(orgId, kitUnitId);
  return { ok: true, unit, applied: adjustments };
}

async function confirmComplete(orgId, userId, kitUnitId, note) {
  const unit = await prisma.kitUnit.findFirst({
    where: { id: kitUnitId, kit: { orgId } },
    include: { stocks: { include: { piece: true } }, kit: true },
  });
  if (!unit) throw Object.assign(new Error("Unidad de kit no encontrada"), { status: 404 });

  const activeLoan = await prisma.kitLoan.findFirst({ where: { kitUnitId, status: "ACTIVE" } });
  if (activeLoan) throw Object.assign(new Error("Este kit está prestado. Regístralo como devuelto antes de modificar sus piezas"), { status: 400 });

  const totalExpected = unit.stocks.reduce((a, s) => a + s.expected, 0);
  if (totalExpected <= 0) throw Object.assign(new Error("Este kit no tiene piezas configuradas"), { status: 400 });

  const reason = note || "Verificación por foto: kit completo, devuelto al stock";
  await prisma.$transaction(async (tx) => {
    for (const s of unit.stocks) {
      const diff = s.expected - s.current;
      if (diff !== 0) {
        await tx.kitUnitStock.update({
          where: { kitUnitId_pieceId: { kitUnitId, pieceId: s.pieceId } },
          data: { current: s.expected },
        });
        await tx.stockMovement.create({
          data: {
            kitUnitId,
            pieceId: s.pieceId,
            userId,
            type: "AJUSTE",
            quantity: diff,
            reason,
          },
        });
      }
    }
    await tx.kitUnit.update({ where: { id: kitUnitId }, data: { status: "COMPLETE" } });
  });

  const updated = await expectedForUnit(orgId, kitUnitId);
  return { ok: true, unit: updated };
}

module.exports = {
  health,
  sessionsForVerification,
  expectedForUnit,
  analyze,
  applyVerification,
  confirmComplete,
};
