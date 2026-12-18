import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, deleteConfirm } from "../api.js";
import { useLoad } from "../hooks.js";

const sid = (s) => s.schoolId ?? s.school?.id;
const normalizeText = (value) =>
  String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export default function Sessions() {
  const [params, setParams] = useSearchParams();
  const schoolParam = params.get("schoolId") || "";
  const { data: schools } = useLoad(() => api("/schools"), []);
  const { data: sessions, error, reload } = useLoad(() => api("/sessions"), []);
  const [search, setSearch] = useState("");
  const [f, setF] = useState({ school: schoolParam, from: "", to: "" });
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setF((prev) => {
      const nextSchool = schoolParam || "";
      return prev.school === nextSchool ? prev : { ...prev, school: nextSchool };
    });
    if (!schoolParam) return;
    const t = setTimeout(() => {
      document.getElementById("sesiones")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 300);
    return () => clearTimeout(t);
  }, [schoolParam]);

  async function remove(s) {
    setMsg("");
    try {
      if (await deleteConfirm(`/sessions/${s.id}`, `la sesión de ${s.school.name} (${s.date.slice(0, 10)})`)) reload();
    } catch (err) { setMsg(err.message); }
  }

  const porColegio = useMemo(() => {
    const m = new Map();
    (sessions || []).forEach((s) => {
      const id = sid(s);
      const d = s.date.slice(0, 10);
      const r = m.get(id) || { count: 0, last: "" };
      r.count++;
      if (d > r.last) r.last = d;
      m.set(id, r);
    });
    return m;
  }, [sessions]);

  const colegios = useMemo(() => {
    return (schools || []).map((s) => {
      const r = porColegio.get(s.id) || { count: 0, last: "" };
      return { ...s, count: r.count, last: r.last };
    });
  }, [schools, porColegio]);

  const q = normalizeText(search.trim());
  const coincide = (...valores) => valores.some((v) => normalizeText(v).includes(q));
  const colegiosFiltrados = (q
    ? colegios.filter((c) => coincide(c.name, c.codModular, c.district, c.ugel))
    : colegios
  ).sort((a, b) => {
    if (a.last && b.last) return b.last.localeCompare(a.last);
    if (a.last) return -1;
    if (b.last) return 1;
    return a.name.localeCompare(b.name);
  });

  const colegioSeleccionado = (schools || []).find((s) => s.id === Number(f.school));

  const filtradas = (sessions || [])
    .filter((s) => !f.school || sid(s) === Number(f.school))
    .filter((s) => !f.from || s.date.slice(0, 10) >= f.from)
    .filter((s) => !f.to || s.date.slice(0, 10) <= f.to)
    .sort((a, b) => b.date.localeCompare(a.date));

  function verSesiones(id) {
    setF((prev) => ({ ...prev, school: String(id) }));
    setParams({ schoolId: String(id) }, { replace: true });
    setMsg("");
    requestAnimationFrame(() => {
      document.getElementById("sesiones")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function quitarColegio() {
    setF((prev) => ({ ...prev, school: "" }));
    setParams({}, { replace: true });
  }

  function limpiarFiltros() {
    setF({ school: "", from: "", to: "" });
    setParams({}, { replace: true });
  }

  return (
    <>
      <h1>Historial de sesiones</h1>
      <p className="hint">
        Desde el historial no se crean sesiones nuevas. Las sesiones las abren los docentes y encargados desde{" "}
        <Link to="/hoy">Registro del día</Link>.
      </p>

      <section className="card">
        <h2>🔎 Buscar colegio</h2>
        <div className="search">
          <input
            type="search"
            placeholder="Nombre, código modular, distrito o UGEL…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="ghost" onClick={() => setSearch("")}>
              Limpiar
            </button>
          )}
        </div>
        <p className="hint">
          {q
            ? `${colegiosFiltrados.length} colegio(s) encontrado(s). Pulsa “Ver sesiones”.`
            : `${colegios.length} colegio(s) registrado(s). Selecciona uno para ver su historial.`}
        </p>
      </section>

      {(msg || error) && <p className="error">{msg || error}</p>}

      <h2 className="section">Colegios</h2>
      <table>
        <thead><tr><th>Colegio</th><th>Código</th><th>Sesiones</th><th>Última sesión</th><th></th></tr></thead>
        <tbody>
          {colegiosFiltrados.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td>{c.codModular || "—"}</td>
              <td>{c.count}</td>
              <td>{c.last || "Sin sesiones"}</td>
              <td>
                {f.school === String(c.id) && <span className="badge green">Seleccionado</span>}
                {c.count > 0 ? (
                  <button className="ghost sm" onClick={() => verSesiones(c.id)}>Ver sesiones</button>
                ) : (
                  <span className="hint">Sin sesiones</span>
                )}
              </td>
            </tr>
          ))}
          {schools && colegiosFiltrados.length === 0 && (
            <tr>
              <td colSpan="5">
                {q ? "No hay colegios que coincidan con la búsqueda." : "Aún no hay colegios registrados."}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <h2 className="section" id="sesiones" style={{ scrollMarginTop: 90 }}>
        {colegioSeleccionado ? `Sesiones de ${colegioSeleccionado.name}` : "Todas las sesiones"} · {filtradas.length}
      </h2>

      <div className="card">
        <div className="row">
          {colegioSeleccionado && (
            <>
              <span className="badge green">Colegio: {colegioSeleccionado.name}</span>
              <button type="button" className="ghost sm" onClick={quitarColegio}>Ver todos los colegios</button>
            </>
          )}
          <label className="inline">Desde
            <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
          </label>
          <label className="inline">Hasta
            <input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
          </label>
          {(f.school || f.from || f.to) && (
            <button type="button" className="ghost" onClick={limpiarFiltros}>Limpiar filtros</button>
          )}
        </div>
        {!colegioSeleccionado && (
          <p className="hint">Busca un colegio arriba y pulsa “Ver sesiones” para ver solo su historial.</p>
        )}
      </div>

      <table>
        <thead><tr><th>Fecha</th><th>Colegio</th><th>Grupos</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {filtradas.map((s) => (
            <tr key={s.id}>
              <td>{s.date.slice(0, 10)}</td>
              <td>{s.school.name}</td>
              <td>{s._count.groups}</td>
              <td><span className={`badge ${s.status === "OPEN" ? "green" : "gray"}`}>{s.status === "OPEN" ? "Abierta" : "Cerrada"}</span></td>
              <td>
                <Link to={`/sessions/${s.id}`}>Ver detalle →</Link>{" "}
                <button className="ghost danger sm" onClick={() => remove(s)}>🗑 Eliminar</button>
              </td>
            </tr>
          ))}
          {sessions && filtradas.length === 0 && (
            <tr><td colSpan="5">No hay sesiones con ese filtro.</td></tr>
          )}
        </tbody>
      </table>
    </>
  );
}
