const { z } = require("zod");
const PDFDocument = require("pdfkit");
const service = require("./reports.service");

const querySchema = z.object({
  schoolId: z.coerce.number().int(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usa el formato AAAA-MM-DD"),
});

const TIPOS = { CONSUMO: "Consumo", DANO: "Daño", PERDIDA: "Pérdida" };

exports.daily = async (req, res, next) => {
  try {
    const { schoolId, date } = querySchema.parse(req.query);
    const data = await service.getDailyData(req.user.organizationId, schoolId, date);

    const doc = new PDFDocument({ margin: 50, size: "A4" });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="informe-${date}.pdf"`);
    doc.pipe(res);

    doc.fontSize(20).text("Informe diario de actividades", { align: "center" });
    doc.moveDown(0.5);
    doc.fontSize(12).text(`Colegio: ${data.school.name}`);
    doc.text(`Fecha: ${date}`);
    doc.moveDown();

    data.sessions.forEach((s, i) => {
      doc.fontSize(15).fillColor("#1d4ed8")
        .text(`Sesión ${i + 1} (${s.status === "CLOSED" ? "cerrada" : "abierta"})`);
      doc.fillColor("black").moveDown(0.3);

      s.groups.forEach((g) => {
        doc.fontSize(13).text(g.name, { underline: true });
        doc.fontSize(11).text(
          "Alumnos: " + (g.members.map((m) => m.student.fullName).join(", ") || "—")
        );

        const usos = s.usages.filter((u) => u.groupId === g.id);
        if (usos.length === 0) doc.text("Usó: nada registrado");
        usos.forEach((u) => {
          const unidad = u.kitUnit ? ` (${u.kitUnit.code}, ${u.kitUnit.status})` : "";
          doc.text(`Usó: ${u.item.name}${unidad}`);
          if (u.notes) doc.text(`   Notas: ${u.notes}`);

          const gastos = data.movements.filter((m) => m.kitUnitId === u.kitUnitId);
          gastos.forEach((m) => {
            const motivo = m.reason ? ` - ${m.reason}` : "";
            doc.text(`   Pieza: ${m.item.name} x${m.quantity} [${TIPOS[m.type] || m.type}]${motivo}`);
          });
        });
        doc.moveDown(0.6);
      });
      doc.moveDown();
    });

    doc.end();
  } catch (e) { next(e); }
};