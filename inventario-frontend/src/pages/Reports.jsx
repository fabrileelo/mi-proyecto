import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { useLoad } from "../hooks.js";

const fechaLarga = (d) =>
  new Date(d + "T12:00:00").toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export default function Reports() {
  const [params] = useSearchParams();
  const { data: schools } = useLoad(() => api("/schools"), []);
  const [schoolId, setSchoolId] = useState(params.get("schoolId") || "");
  const [date, setDate] = useState(params.get("date") || new Date().toLocaleDateString("en-CA"));
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function generate(e) {
    e?.preventDefault();
    setError(""); setReport(null); setLoading(true);
    try {
      const list = await api("/sessions");
      const del_dia = list
        .filter((s) => (s.schoolId ?? s.school?.id) === Number(schoolId) && s.date.slice(0, 10) === date)
        .sort((a, b) => a.id - b.id);
      if (del_dia.length === 0) throw new Error("No hay sesiones de ese colegio en esa fecha.");
      const detalles = await Promise.all(del_dia.map((s) => api(`/sessions/${s.id}`)));
      setReport({ school: detalles[0].school.name, date, sessions: detalles });
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    if (params.get("schoolId") && params.get("date")) generate();
    // eslint-disable-next-line
  }, []);

  const totals = report && {
    sesiones: report.sessions.length,
    grupos: report.sessions.reduce((n, s) => n + s.groups.length, 0),
    alumnos: report.sessions.reduce((n, s) => n + s.groups.reduce((m, g) => m + g.members.length, 0), 0),
  };

  return (
    <>
      <div className="no-print">
        <h1>Informe diario</h1>
        <form className="card row" onSubmit={generate}>
          <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} required>
            <option value="">Colegio...</option>
            {(schools || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          <button disabled={loading}>{loading ? "Generando..." : "Generar informe"}</button>
          {report && <button type="button" className="ghost" onClick={() => window.print()}>🖨 Imprimir / Guardar PDF</button>}
        </form>
        {error && <p className="error">{error}</p>}
      </div>

      {report && (
        <article className="report">
          <header>
            <img src="/logo.png" alt="" />
            <div>
              <h1>Informe diario de actividades</h1>
              <p className="sub">{report.school}</p>
              <p className="sub light">{fechaLarga(report.date)}</p>
            </div>
          </header>

          <div className="rstats">
            <div><b>{totals.sesiones}</b><span>Sesiones</span></div>
            <div><b>{totals.grupos}</b><span>Grupos</span></div>
            <div><b>{totals.alumnos}</b><span>Alumnos</span></div>
          </div>

          {report.sessions.map((s, i) => (
            <section key={s.id}>
              <h2>Sesión {i + 1} <small>{s.status === "OPEN" ? "(abierta)" : "(cerrada)"}</small></h2>
              {s.groups.length === 0 && <p className="hint">Sin grupos registrados.</p>}
              {s.groups.map((g) => {
                const usos = s.usages.filter((x) => x.groupId === g.id);
                return (
                  <div className="rgroup" key={g.id}>
                    <div className="rhead">
                      <b>{g.name}</b>
                      {(g.level || g.grade) && <span className="rtag">{[g.level, g.grade].filter(Boolean).join(" · ")}</span>}
                    </div>
                    <p><span className="lbl">Alumnos ({g.members.length}):</span> {g.members.map((m) => m.student.fullName).join(", ") || "—"}</p>
                    <p><span className="lbl">Usó:</span> {usos.length ? usos.map((x) => x.item.name + (x.notes ? ` (${x.notes})` : "")).join(" · ") : "Nada registrado"}</p>
                  </div>
                );
              })}
            </section>
          ))}
          <footer>Generado el {new Date().toLocaleDateString("es-PE")}</footer>
        </article>
      )}
    </>
  );
}
