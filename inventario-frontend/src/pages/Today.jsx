import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useLoad } from "../hooks.js";

const today = () => new Date().toLocaleDateString("en-CA");
const hora = (iso) =>
  new Date(iso).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });

export default function Today() {
  const nav = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const [day] = useState(today);
  const { data: schools } = useLoad(() => api("/schools"), []);
  const { data: todaySessions, error, reload } = useLoad(async () => {
    const list = await api("/sessions");
    const delDia = list
      .filter((s) => s.date.slice(0, 10) === day)
      .sort((a, b) => a.id - b.id);
    return Promise.all(delDia.map((s) => api(`/sessions/${s.id}`)));
  }, [day]);
  const [schoolId, setSchoolId] = useState("");
  const [msg, setMsg] = useState("");

  async function start(e) {
    e.preventDefault();
    setMsg("");
    const existing = (todaySessions || []).find(
      (s) => (s.schoolId ?? s.school?.id) === Number(schoolId)
    );
    if (existing) return nav(`/sessions/${existing.id}`);
    try {
      const s = await api("/sessions", "POST", { schoolId: Number(schoolId), date: day });
      nav(`/sessions/${s.id}`);
    } catch (err) { setMsg(err.message); }
  }

  const totalAlumnos = (s) => s.groups.reduce((n, g) => n + g.members.length, 0);

  return (
    <>
      <h1>Registro del día</h1>
      <p className="hint" style={{ textTransform: "capitalize" }}>
        {new Date().toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
      </p>
      {isAdmin && (
        <p className="hint">
          Vista de consulta: puedes ver los colegios, grupos y actividades del día. Para abrir o continuar una sesión,
          usa una cuenta de docente o encargado.
        </p>
      )}

      <h2 className="section">Sesiones de hoy · {todaySessions?.length || 0}</h2>

      {todaySessions === null && !error && <p className="hint">Cargando sesiones de hoy...</p>}
      {error && <p className="error">{error}</p>}
      {todaySessions?.length === 0 && (
        <p className="empty">Hoy aún no se ha iniciado ninguna sesión.</p>
      )}

      {(todaySessions || []).map((s) => (
        <section className="card" key={s.id}>
          <div className="card-head">
            <h3>🏫 {s.school.name}</h3>
            <span className={`badge ${s.status === "OPEN" ? "green" : "gray"}`}>
              {s.status === "OPEN" ? "Abierta" : "Cerrada"}
            </span>
          </div>
          <p className="hint">Iniciada a las {hora(s.createdAt)}</p>
          <p>
            <b>{s.groups.length}</b> grupo(s) · <b>{totalAlumnos(s)}</b> alumno(s) ·{" "}
            <b>{s.usages.length}</b> actividad(es) registrada(s)
          </p>

          {s.groups.length === 0 && <p className="hint">Aún no hay grupos registrados.</p>}
          {s.groups.map((g) => {
            const usos = s.usages.filter((u) => u.groupId === g.id);
            return (
              <div key={g.id} style={{ marginTop: 10 }}>
                <b>{g.name}</b>
                {(g.level || g.grade) && (
                  <span className="badge gray">{[g.level, g.grade].filter(Boolean).join(" · ")}</span>
                )}
                {usos.length > 0 ? (
                  <ul>
                    {usos.map((u) => (
                      <li key={u.id}>
                        {u.item.name}
                        {u.kitUnit && <> · {u.kitUnit.code}</>}
                        {u.notes && <em> — {u.notes}</em>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="hint">Sin actividades registradas.</p>
                )}
              </div>
            );
          })}

          <div className="row" style={{ marginTop: 12 }}>
            <Link className="btn" to={`/sessions/${s.id}`}>
              {isAdmin ? "Ver detalle" : s.status === "OPEN" ? "Continuar registro" : "Ver sesión"}
            </Link>
            <button type="button" className="ghost" onClick={reload}>Actualizar</button>
          </div>
        </section>
      ))}

      {!isAdmin && (
        <form className="card accent" onSubmit={start}>
          <h2>Empezar o continuar en un colegio</h2>
          <div className="row">
            <select value={schoolId} onChange={(e) => setSchoolId(e.target.value)} required>
              <option value="">¿En qué colegio estás hoy?</option>
              {(schools || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button>Ir al registro</button>
          </div>
          <p className="hint">Si ya hay una sesión de hoy en ese colegio, se abre la misma; si no, se crea una nueva.</p>
          {schools && schools.length === 0 && <p className="hint">Pide al administrador que registre los colegios.</p>}
        </form>
      )}
      {msg && <p className="error">{msg}</p>}
    </>
  );
}
