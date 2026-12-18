import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { useLoad } from "../hooks.js";
import { useAuth } from "../auth.jsx";

const normalizeText = (value) =>
  String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export default function Schools() {
  const { canEdit, user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const { data: schools, error, reload } = useLoad(() => api("/schools"), []);
  const { data: sessions } = useLoad(() => api("/sessions"), []);
  const [name, setName] = useState("");
  const [q, setQ] = useState({ q: "", ugel: "", district: "" });
  const [schoolSearch, setSchoolSearch] = useState("");
  const [res, setRes] = useState(null);
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");

  const mine = new Set((schools || []).map((s) => s.codModular).filter(Boolean));

  const conteoSesiones = useMemo(() => {
    const m = new Map();
    (sessions || []).forEach((s) => {
      const id = s.schoolId ?? s.school?.id;
      m.set(id, (m.get(id) || 0) + 1);
    });
    return m;
  }, [sessions]);

  const filtroColegios = normalizeText(schoolSearch.trim());
  const misColegios = filtroColegios
    ? (schools || []).filter((s) =>
        [s.name, s.codModular, s.district, s.ugel, s.level]
          .some((v) => normalizeText(v).includes(filtroColegios))
      )
    : (schools || []);

  async function addManual(e) {
    e.preventDefault();
    setMsg(""); setOk("");
    try { await api("/schools", "POST", { name }); setName(""); reload(); }
    catch (err) { setMsg(err.message); }
  }

  async function search(e) {
    e.preventDefault();
    setMsg(""); setOk("");
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v.trim()));
    try { setRes(await api(`/catalog/schools?${p}`)); } catch (err) { setMsg(err.message); }
  }

  async function addFromCatalog(c) {
    setMsg(""); setOk("");
    try { await api(`/catalog/schools/${c.id}/add`, "POST"); setOk(`Agregado: ${c.name}`); reload(); }
    catch (err) { setMsg(err.message); }
  }

  return (
    <>
      <h1>🏫 Colegios</h1>

      {canEdit && (
        <>
          <form className="card accent" onSubmit={search}>
            <h2>🔎 Buscar en el padrón del MINEDU</h2>
            <div className="row">
              <input placeholder="Nombre o código modular" value={q.q} onChange={(e) => setQ({ ...q, q: e.target.value })} />
              <input placeholder="UGEL (ej. Arequipa Sur)" value={q.ugel} onChange={(e) => setQ({ ...q, ugel: e.target.value })} />
              <input placeholder="Distrito" value={q.district} onChange={(e) => setQ({ ...q, district: e.target.value })} />
              <button>Buscar</button>
              {(q.q || q.ugel || q.district) && (
                <button type="button" className="ghost" onClick={() => { setQ({ q: "", ugel: "", district: "" }); setRes(null); }}>
                  Limpiar
                </button>
              )}
            </div>
            {res && (
              <>
                <p className="hint">{res.total} resultado(s){res.total > res.rows.length ? `, mostrando los primeros ${res.rows.length}. Afina la búsqueda.` : "."}</p>
                {res.total === 0 && <p className="hint">Si aún no cargaste el padrón, hazlo con el script <b>import-colegios.js</b>.</p>}
                {res.rows.length > 0 && (
                  <table>
                    <thead><tr><th>Colegio</th><th>Nivel</th><th>Distrito</th><th>UGEL</th><th></th></tr></thead>
                    <tbody>
                      {res.rows.map((c) => (
                        <tr key={c.id}>
                          <td>{c.name}<br /><span className="hint">{c.codModular}</span></td>
                          <td>{c.level || "—"}</td><td>{c.district || "—"}</td><td>{c.ugel || "—"}</td>
                          <td>{mine.has(c.codModular) ? <span className="badge green">✔ Agregado</span> : <button className="sm" onClick={() => addFromCatalog(c)}>Agregar</button>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )}
          </form>

          <form className="card row" onSubmit={addManual}>
            <input placeholder="O escribe el nombre de un colegio a mano" value={name} onChange={(e) => setName(e.target.value)} required />
            <button className="ghost">Agregar manualmente</button>
          </form>
        </>
      )}

      {msg && <p className="error">{msg}</p>}
      {ok && <p className="okmsg">{ok}</p>}
      {error && <p className="error">{error}</p>}

      <section className="card">
        <h2>🔎 Buscar en mis colegios</h2>
        <div className="search">
          <input
            type="search"
            placeholder="Nombre, código, distrito o UGEL…"
            value={schoolSearch}
            onChange={(e) => setSchoolSearch(e.target.value)}
          />
          {schoolSearch && (
            <button type="button" className="ghost" onClick={() => setSchoolSearch("")}>
              Limpiar
            </button>
          )}
        </div>
        <p className="hint">
          {filtroColegios
            ? `${misColegios.length} colegio(s) encontrado(s).`
            : `${schools?.length || 0} colegio(s) registrado(s).`}
        </p>
      </section>

      <h2 className="section">Mis colegios · {misColegios.length}</h2>
      <table>
        <thead><tr><th>Nombre</th><th>Código</th><th>Nivel</th><th>Distrito</th><th>UGEL</th>{isAdmin && <th>Historial</th>}</tr></thead>
        <tbody>
          {misColegios.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td><td>{s.codModular || "—"}</td><td>{s.level || "—"}</td><td>{s.district || "—"}</td><td>{s.ugel || "—"}</td>
              {isAdmin && (
                <td>
                  <Link to={`/sessions?schoolId=${s.id}`}>
                    Ver historial ({conteoSesiones.get(s.id) || 0})
                  </Link>
                </td>
              )}
            </tr>
          ))}
          {misColegios.length === 0 && (
            <tr>
              <td colSpan={isAdmin ? 6 : 5}>
                {filtroColegios ? "No hay colegios que coincidan con la búsqueda." : "Aún no hay colegios."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}
