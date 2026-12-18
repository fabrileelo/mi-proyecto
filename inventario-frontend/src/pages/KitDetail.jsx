import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, deleteConfirm } from "../api.js";
import { useLoad } from "../hooks.js";
import { useAuth } from "../auth.jsx";

export const STATUS = { COMPLETE: "Completo", INCOMPLETE: "Incompleto", REPAIR: "En reparación" };

const fechaCorta = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

export default function KitDetail() {
  const { id } = useParams();
  const { canEdit, user } = useAuth();
  const { data: items } = useLoad(() => api("/items"), []);
  const { data: comps, reload: reloadComps } = useLoad(() => api(`/kits/${id}/components`), [id]);
  const { data: units, reload: reloadUnits } = useLoad(() => api(`/kits/${id}/units`), [id]);
  const [rows, setRows] = useState([]);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");

  useEffect(() => {
    if (comps) setRows(comps.map((c) => ({ pieceId: c.pieceId, quantity: c.quantity })));
  }, [comps]);

  const kit = items?.find((i) => i.id === Number(id));
  const pieces = (items || []).filter((i) => i.type === "SIMPLE");

  const setRow = (idx, patch) => setRows(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  async function saveRecipe() {
    setMsg(""); setOk("");
    try {
      await api(`/kits/${id}/components`, "PUT", {
        components: rows.map((r) => ({ pieceId: Number(r.pieceId), quantity: Number(r.quantity) })),
      });
      setOk("Receta guardada");
      reloadComps();
    } catch (e) { setMsg(e.message); }
  }

  async function addUnit(e) {
    e.preventDefault();
    setMsg(""); setOk("");
    try {
      await api(`/kits/${id}/units`, "POST", { code });
      setCode("");
      reloadUnits();
    } catch (e) { setMsg(e.message); }
  }

  async function removeUnit(u) {
    setMsg(""); setOk("");
    try { if (await deleteConfirm(`/kit-units/${u.id}`, u.code)) { setOk(`${u.code} eliminada`); reloadUnits(); } }
    catch (e) { setMsg(e.message); }
  }

  return (
    <>
      <p><Link to="/items">← Inventario</Link></p>
      <h1>{kit ? kit.name : "Kit"}</h1>
      {msg && <p className="error">{msg}</p>}
      {ok && <p className="okmsg">{ok}</p>}

      <section className="card">
        <h2>Receta (piezas que lleva)</h2>
        {rows.map((r, idx) => (
          <div className="row" key={idx}>
            <select disabled={!canEdit} value={r.pieceId} onChange={(e) => setRow(idx, { pieceId: e.target.value })}>
              <option value="">Elegir pieza...</option>
              {pieces.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input disabled={!canEdit} type="number" min="1" value={r.quantity} onChange={(e) => setRow(idx, { quantity: e.target.value })} />
            {canEdit && <button className="ghost" onClick={() => setRows(rows.filter((_, i) => i !== idx))}>Quitar</button>}
          </div>
        ))}
        {canEdit && (
          <div className="row">
            <button className="ghost" onClick={() => setRows([...rows, { pieceId: "", quantity: 1 }])}>+ Agregar pieza</button>
            <button onClick={saveRecipe} disabled={rows.length === 0 || rows.some((r) => !r.pieceId)}>Guardar receta</button>
          </div>
        )}
        <p className="hint">Al cambiar la receta, los kits físicos ya creados mantienen su inventario anterior.</p>
      </section>

      <section className="card">
        <h2>Kits físicos</h2>
        <p className="hint">Los kits prestados se marcan aquí y no se pueden consumir, reponer ni eliminar hasta registrar su devolución.</p>
        {canEdit && (
          <form className="row" onSubmit={addUnit}>
            <input placeholder="Código (ej. LUDIO2-002)" value={code} onChange={(e) => setCode(e.target.value)} required />
            <button>Registrar unidad</button>
          </form>
        )}
        <table>
          <thead><tr><th>Código</th><th>Estado</th><th>Préstamo</th><th></th></tr></thead>
          <tbody>
            {(units || []).map((u) => {
              const activeLoan = (u.loans || []).find((l) => l.status === "ACTIVE");
              return (
                <tr key={u.id}>
                  <td>{u.code}</td>
                  <td><span className={`badge ${u.status === "COMPLETE" ? "green" : u.status === "REPAIR" ? "gray" : "red"}`}>{STATUS[u.status]}</span></td>
                  <td>
                    {activeLoan ? (
                      <span className="badge orange" title={`Prestado hasta ${fechaCorta(activeLoan.dueDate)}`}>
                        Prestado a {activeLoan.teacherName}
                      </span>
                    ) : u.status === "COMPLETE" ? (
                      <span className="badge green">Disponible</span>
                    ) : (
                      <span className="badge gray">No disponible</span>
                    )}
                  </td>
                  <td className="actions">
                    <Link to={`/units/${u.id}`}>Ver piezas →</Link>
                    {activeLoan && user.role === "ADMIN" && <Link to={`/loans?search=${encodeURIComponent(u.code)}`}>Ver préstamo →</Link>}
                    {user.role === "ADMIN" && (
                      <button
                        className="ghost sm"
                        onClick={() => removeUnit(u)}
                        disabled={!!activeLoan}
                        title={activeLoan ? "Registra la devolución antes de eliminar esta unidad" : "Eliminar unidad"}
                      >
                        🗑️
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {units && units.length === 0 && <tr><td colSpan="4">Aún no hay unidades.</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}
