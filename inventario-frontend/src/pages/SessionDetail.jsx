import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useLoad } from "../hooks.js";

function UnitPieces({ unitId, editable }) {
  const { data: unit, reload } = useLoad(() => api(`/kit-units/${unitId}/stock`), [unitId]);
  const [f, setF] = useState({ pieceId: "", quantity: 1, type: "CONSUMO", reason: "" });
  const [msg, setMsg] = useState("");
  if (!unit) return null;
  const activeLoan = (unit.loans || []).find((l) => l.status === "ACTIVE");

  async function use(e) {
    e.preventDefault();
    setMsg("");
    try {
      await api(`/kit-units/${unitId}/consume`, "POST", {
        pieceId: Number(f.pieceId), quantity: Number(f.quantity), type: f.type,
        ...(f.reason && { reason: f.reason }),
      });
      setF({ ...f, quantity: 1, reason: "" });
      reload();
    } catch (err) { setMsg(err.message); }
  }

  return (
    <details className="pieces">
      <summary>Piezas del kit {unit.status !== "COMPLETE" && <span className="badge red">Incompleto</span>}{activeLoan && <span className="badge orange">Prestado</span>}</summary>
      <table>
        <thead><tr><th>Pieza</th><th>Debe tener</th><th>Tiene</th></tr></thead>
        <tbody>
          {unit.stocks.map((x) => (
            <tr key={x.id} className={x.current < x.expected ? "warn" : ""}>
              <td>{x.piece.name}</td><td>{x.expected}</td><td>{x.current}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {editable && !activeLoan && (
        <form className="row" onSubmit={use}>
          <select value={f.pieceId} onChange={(e) => setF({ ...f, pieceId: e.target.value })} required>
            <option value="">Pieza gastada...</option>
            {unit.stocks.map((x) => <option key={x.pieceId} value={x.pieceId}>{x.piece.name} (hay {x.current})</option>)}
          </select>
          <input type="number" min="1" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} />
          <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            <option value="CONSUMO">Consumo</option>
            <option value="DANO">Daño</option>
            <option value="PERDIDA">Pérdida</option>
          </select>
          <input placeholder="Motivo (opcional)" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          <button>Marcar gasto</button>
        </form>
      )}
      {activeLoan && (
        <p className="hint">Este kit está prestado; registra la devolución antes de modificar sus piezas.</p>
      )}
      {msg && <p className="error">{msg}</p>}
    </details>
  );
}

const LEVELS = ["Inicial", "Primaria", "Secundaria"];
const GRADES = ["1°", "2°", "3°", "4°", "5°", "6°"];

export default function SessionDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const { data: s, error, reload } = useLoad(() => api(`/sessions/${id}`), [id]);
  const { data: items } = useLoad(() => api("/items"), []);
  const [msg, setMsg] = useState("");

  const [gName, setGName] = useState("");
  const [gStudents, setGStudents] = useState("");
  const [gLevel, setGLevel] = useState("");
  const [gGrade, setGGrade] = useState("");

  const [u, setU] = useState({ groupId: "", itemId: "", kitUnitId: "", notes: "" });
  const [units, setUnits] = useState([]);

  const kits = (items || []).filter((i) => i.type === "KIT");
  const unidadesLibres = units.filter((x) => !(x.loans || []).length);
  const open = s?.status === "OPEN";
  const canEdit = open && !isAdmin;

  useEffect(() => {
    setUnits([]);
    if (!u.itemId) return;
    const item = items?.find((i) => i.id === Number(u.itemId));
    if (item?.type === "KIT") api(`/kits/${u.itemId}/units`).then(setUnits).catch(() => {});
  }, [u.itemId, items]);

  async function addGroup(e) {
    e.preventDefault();
    setMsg("");
    try {
      const students = gStudents.split("\n").map((x) => x.trim()).filter(Boolean);
      await api(`/sessions/${id}/groups`, "POST", {
        name: gName, students,
        ...(gLevel && { level: gLevel }),
        ...(gGrade && { grade: gGrade }),
      });
      setGName(""); setGStudents("");
      reload();
    } catch (err) { setMsg(err.message); }
  }

  async function addUsage(e) {
    e.preventDefault();
    setMsg("");
    const item = kits.find((i) => String(i.id) === String(u.itemId));
    if (item?.type === "KIT" && !u.kitUnitId) {
      return setMsg("Elige la unidad física del kit (ej. LUDIO-001) para poder verificar sus piezas después.");
    }
    try {
      await api(`/sessions/${id}/usages`, "POST", {
        groupId: Number(u.groupId),
        itemId: Number(u.itemId),
        ...(u.kitUnitId && { kitUnitId: Number(u.kitUnitId) }),
        ...(u.notes && { notes: u.notes }),
      });
      setU({ groupId: "", itemId: "", kitUnitId: "", notes: "" });
      reload();
    } catch (err) { setMsg(err.message); }
  }

  async function close() {
    if (!window.confirm("¿Cerrar la sesión? Ya no se podrán agregar grupos ni usos.")) return;
    setMsg("");
    try { await api(`/sessions/${id}/close`, "POST"); reload(); } catch (err) { setMsg(err.message); }
  }

  if (error) return <p className="error">{error}</p>;
  if (!s) return <p>Cargando...</p>;

  const date = s.date.slice(0, 10);

  return (
    <>
      <p>
        <Link to={isAdmin ? `/sessions?schoolId=${s.schoolId ?? s.school?.id}` : "/hoy"}>
          ← {isAdmin ? "Historial" : "Registro del día"}
        </Link>
      </p>
      <h1>{s.school.name} · {date}</h1>
      <div className="row">
        <span className={`badge ${open ? "green" : "gray"}`}>{open ? "Abierta" : "Cerrada"}</span>
        {!isAdmin && <Link className="btn" to={`/reports?schoolId=${s.schoolId}&date=${date}`}>Ver informe PDF</Link>}
        {(isAdmin || user?.role === "ENCARGADO") && (
          <Link className="btn" to={`/verification?sessionId=${s.id}`}>📷 Verificar piezas por foto</Link>
        )}
        {canEdit && <button className="danger" onClick={close}>Cerrar sesión</button>}
      </div>
      {isAdmin && <p className="hint">Vista de consulta. El registro de grupos, actividades y cierre lo realizan docentes y encargados.</p>}
      {msg && <p className="error">{msg}</p>}

      <h2>Grupos</h2>
      <div className="grid">
        {s.groups.map((g) => {
          const usos = s.usages.filter((x) => x.groupId === g.id);
          return (
            <div className="card" key={g.id}>
              <h3>{g.name}</h3>
              {(g.level || g.grade) && <span className="badge gray">{[g.level, g.grade].filter(Boolean).join(" · ")}</span>}
              <ul>{g.members.map((m) => <li key={m.id}>{m.student.fullName}</li>)}</ul>
              <strong>Usó:</strong>
              {usos.length === 0 && <p className="hint">Nada registrado</p>}
              <ul>
                {usos.map((x) => (
                  <li key={x.id}>
                    {x.item.name}
                    {x.kitUnit && <> · <Link to={`/units/${x.kitUnit.id}`}>{x.kitUnit.code}</Link></>}
                    {x.notes && <em> — {x.notes}</em>}
                    {x.kitUnit && <UnitPieces unitId={x.kitUnit.id} editable={canEdit} />}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {s.groups.length === 0 && <p className="hint">Aún no hay grupos.</p>}
      </div>

      {canEdit && (
        <>
          <form className="card" onSubmit={addGroup}>
            <h2>Nuevo grupo</h2>
            <input placeholder="Nombre del grupo (ej. Grupo 1)" value={gName} onChange={(e) => setGName(e.target.value)} required />
            <div className="row">
              <select value={gLevel} onChange={(e) => setGLevel(e.target.value)}>
                <option value="">Nivel...</option>
                {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <select value={gGrade} onChange={(e) => setGGrade(e.target.value)}>
                <option value="">Grado (opcional)...</option>
                {GRADES.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <textarea rows="4" placeholder={"Un alumno por línea:\nAna Quispe\nLuis Mamani"} value={gStudents} onChange={(e) => setGStudents(e.target.value)} required />
            <button>Crear grupo</button>
          </form>

          <form className="card" onSubmit={addUsage}>
            <h2>Registrar qué usó un grupo</h2>
            <div className="row">
              <select value={u.groupId} onChange={(e) => setU({ ...u, groupId: e.target.value })} required>
                <option value="">Grupo...</option>
                {s.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
              <select value={u.itemId} onChange={(e) => setU({ ...u, itemId: e.target.value, kitUnitId: "" })} required>
                <option value="">Kit...</option>
                {kits.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
              {u.itemId && (
                <select value={u.kitUnitId} onChange={(e) => setU({ ...u, kitUnitId: e.target.value })} required>
                  <option value="">Unidad física...</option>
                  {unidadesLibres.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
                </select>
              )}
              <input placeholder="Notas (opcional)" value={u.notes} onChange={(e) => setU({ ...u, notes: e.target.value })} />
              <button disabled={s.groups.length === 0}>Registrar</button>
            </div>
            {u.itemId && unidadesLibres.length === 0 && (
              <p className="hint">No hay unidades disponibles de este kit. Créalas en la ficha del kit o devuelve las prestadas.</p>
            )}
            {units.length > unidadesLibres.length && (
              <p className="hint">Hay kits prestados que no aparecen en la lista de unidades disponibles.</p>
            )}
            {kits.length === 0 && <p className="hint">Aún no hay kits en el inventario.</p>}
            <p className="hint">Si el grupo gastó piezas de un kit, ábrelo en la tarjeta del grupo («Piezas del kit») y márcolas ahí.</p>
          </form>
        </>
      )}
    </>
  );
}
