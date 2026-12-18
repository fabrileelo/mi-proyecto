const prisma = require("../../config/db");

const DAY = 24 * 60 * 60 * 1000;
const dayKey = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
const dayNumber = (date) =>
  Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY);

async function nombres(ids) {
  if (!ids.length) return {};
  const rows = await prisma.item.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  return Object.fromEntries(rows.map((r) => [r.id, r.name]));
}

async function summary(orgId) {
  const where = { organizationId: orgId };
  const now = new Date();
  const todayKey = dayKey(now.getTime());
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const days = Array.from({ length: 14 }, (_, i) => dayKey(now.getTime() - (13 - i) * DAY));
  const start = new Date(`${days[0]}T00:00:00-05:00`);

  const [
    simples,
    kits,
    unitsRaw,
    sessionsTotal,
    groupsTotal,
    students,
    schoolsTotal,
    openSessions,
    recent,
    usedRaw,
    movRaw,
    losses,
    loansRaw,
    overdueCount,
    overdueRows,
    unitsAvailable,
  ] = await Promise.all([
    prisma.item.findMany({ where: { ...where, type: "SIMPLE" }, select: { id: true, name: true, stock: true, minStock: true } }),
    prisma.item.count({ where: { ...where, type: "KIT" } }),
    prisma.kitUnit.groupBy({ by: ["status"], where, _count: { _all: true } }),
    prisma.session.count({ where }),
    prisma.group.count({ where: { session: where } }),
    prisma.student.count({ where }),
    prisma.school.count({ where }),
    prisma.session.count({ where: { ...where, status: "OPEN" } }),
    prisma.session.findMany({
      where: { ...where, date: { gte: start } },
      select: { date: true, school: { select: { name: true } } },
    }),
    prisma.sessionUsage.groupBy({
      by: ["itemId"],
      where: { session: where },
      _count: { _all: true },
      orderBy: { _count: { itemId: "desc" } },
      take: 5,
    }),
    prisma.stockMovement.groupBy({
      by: ["itemId", "type"],
      where: { ...where, type: { in: ["CONSUMO", "DANO", "PERDIDA"] } },
      _sum: { quantity: true },
    }),
    prisma.stockMovement.findMany({
      where: { ...where, type: { in: ["DANO", "PERDIDA"] } },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        item: { select: { name: true } },
        kitUnit: { select: { code: true } },
        user: { select: { name: true } },
      },
    }),
    prisma.kitLoan.groupBy({ by: ["status"], where, _count: { _all: true } }),
    prisma.kitLoan.count({
      where: { ...where, status: "ACTIVE", dueDate: { lt: todayStart } },
    }),
    prisma.kitLoan.findMany({
      where: { ...where, status: "ACTIVE", dueDate: { lt: todayStart } },
      orderBy: { dueDate: "asc" },
      take: 5,
      select: {
        id: true,
        teacherName: true,
        origin: true,
        dueDate: true,
        kitUnit: { select: { code: true, kit: { select: { name: true } } } },
        school: { select: { name: true } },
      },
    }),
    prisma.kitUnit.count({
      where: { ...where, status: "COMPLETE", loans: { none: { status: "ACTIVE" } } },
    }),
  ]);

  // Kits físicos por estado
  const unitsByStatus = { COMPLETE: 0, INCOMPLETE: 0, REPAIR: 0 };
  unitsRaw.forEach((u) => { unitsByStatus[u.status] = u._count._all; });

  // Sesiones por día (últimos 14 días) y por colegio
  const perDay = Object.fromEntries(days.map((d) => [d, 0]));
  const perSchool = {};
  recent.forEach((s) => {
    const k = dayKey(s.date.getTime());
    if (k in perDay) perDay[k] += 1;
    perSchool[s.school.name] = (perSchool[s.school.name] || 0) + 1;
  });

  // Piezas más gastadas
  const acc = {};
  const campo = { CONSUMO: "consumo", DANO: "dano", PERDIDA: "perdida" };
  const movementTotals = { consumo: 0, dano: 0, perdida: 0 };
  movRaw.forEach((m) => {
    const a = (acc[m.itemId] ||= { itemId: m.itemId, consumo: 0, dano: 0, perdida: 0, total: 0 });
    const q = m._sum.quantity || 0;
    a[campo[m.type]] += q;
    a.total += q;
    movementTotals[campo[m.type]] += q;
  });
  const topConsumedRaw = Object.values(acc).sort((a, b) => b.total - a.total).slice(0, 5);

  const names = await nombres([...new Set([...usedRaw.map((u) => u.itemId), ...topConsumedRaw.map((u) => u.itemId)])]);

  const loanStatus = { ACTIVE: 0, RETURNED: 0 };
  loansRaw.forEach((l) => { loanStatus[l.status] = l._count._all; });
  const loans = {
    active: loanStatus.ACTIVE,
    returned: loanStatus.RETURNED,
    total: loanStatus.ACTIVE + loanStatus.RETURNED,
    overdue: overdueCount,
    onTime: Math.max(0, loanStatus.ACTIVE - overdueCount),
  };

  const lowStock = simples
    .filter((i) => i.minStock > 0 && i.stock <= i.minStock)
    .sort((a, b) => (a.stock - a.minStock) - (b.stock - b.minStock));
  const outOfStock = simples.filter((i) => i.stock <= 0);
  const lowStockOnly = lowStock.filter((i) => i.stock > 0);

  // Estado del stock de productos simples (categorías excluyentes).
  const stockHealth = { normal: 0, low: 0, out: 0 };
  simples.forEach((i) => {
    if (i.stock <= 0) stockHealth.out += 1;
    else if (i.minStock > 0 && i.stock <= i.minStock) stockHealth.low += 1;
    else stockHealth.normal += 1;
  });
  const overdue = overdueRows.map((loan) => {
    const daysLeft = dayNumber(loan.dueDate) - dayNumber(now);
    return {
      id: loan.id,
      teacherName: loan.teacherName,
      origin: loan.origin || loan.school?.name || "Sin procedencia",
      kit: loan.kitUnit?.kit?.name || "Kit",
      code: loan.kitUnit?.code || "",
      dueDate: loan.dueDate,
      daysLeft,
    };
  });

  const alerts = [];

  if (loans.overdue > 0) {
    const first = overdue.slice(0, 2).map((l) => `${l.code} · ${l.teacherName} (${Math.abs(l.daysLeft)} d)`);
    alerts.push({
      id: "overdue-loans",
      tone: "danger",
      icon: "⏰",
      title: `${loans.overdue} préstamo${loans.overdue === 1 ? "" : "s"} vencido${loans.overdue === 1 ? "" : "s"}`,
      detail: `${first.join(" · ")}${loans.overdue > 2 ? ` y ${loans.overdue - 2} más` : ""}`,
      to: "/loans?filter=overdue",
      action: "Ver vencidos",
    });
  }

  if (outOfStock.length > 0) {
    alerts.push({
      id: "out-of-stock",
      tone: "danger",
      icon: "🚨",
      title: `${outOfStock.length} producto${outOfStock.length === 1 ? "" : "s"} sin stock`,
      detail: outOfStock.slice(0, 3).map((i) => i.name).join(" · "),
      to: "/items",
      action: "Revisar inventario",
    });
  }

  if (lowStockOnly.length > 0) {
    alerts.push({
      id: "low-stock",
      tone: "warn",
      icon: "📦",
      title: `${lowStockOnly.length} producto${lowStockOnly.length === 1 ? "" : "s"} con stock bajo`,
      detail: lowStockOnly.slice(0, 3).map((i) => `${i.name} (${i.stock}/${i.minStock})`).join(" · "),
      to: "/items",
      action: "Ver productos",
    });
  }

  const attentionUnits = unitsByStatus.INCOMPLETE + unitsByStatus.REPAIR;
  if (attentionUnits > 0) {
    alerts.push({
      id: "kit-attention",
      tone: "warn",
      icon: "🧰",
      title: `${attentionUnits} kit${attentionUnits === 1 ? "" : "s"} necesitan atención`,
      detail: `${unitsByStatus.INCOMPLETE} incompleto${unitsByStatus.INCOMPLETE === 1 ? "" : "s"} · ${unitsByStatus.REPAIR} en reparación`,
      to: "/items",
      action: "Ver kits",
    });
  }

  const totalKitUnits = Object.values(unitsByStatus).reduce((a, b) => a + b, 0);

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      pieces: simples.length,
      kits,
      kitUnits: totalKitUnits,
      sessions: sessionsTotal,
      groups: groupsTotal,
      students,
      schools: schoolsTotal,
      openSessions,
      attentionUnits,
    },
    unitsByStatus,
    unitsAvailable,
    loans,
    overdueLoans: overdue,
    lowStock,
    outOfStockCount: outOfStock.length,
    stockHealth,
    movementTotals,
    sessionsToday: perDay[todayKey] || 0,
    sessionsLast7: days.slice(-7).reduce((sum, d) => sum + perDay[d], 0),
    alerts,
    topUsed: usedRaw.map((u) => ({ name: names[u.itemId] || "?", count: u._count._all })),
    topConsumed: topConsumedRaw.map((u) => ({ ...u, name: names[u.itemId] || "?" })),
    sessionsPerDay: days.map((d) => ({ date: d, count: perDay[d] })),
    bySchool: Object.entries(perSchool).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    recentLosses: losses.map((m) => ({
      id: m.id, date: m.createdAt, piece: m.item.name, quantity: m.quantity, type: m.type,
      kit: m.kitUnit?.code || null, reason: m.reason, user: m.user?.name || null,
    })),
  };
}

module.exports = { summary };
