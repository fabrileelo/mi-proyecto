import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useLoad } from "../hooks.js";
import { useAuth } from "../auth.jsx";
import { STATUS } from "./KitDetail.jsx";

const MOVEMENT = {
  INGRESO: "Ingreso",
  SALIDA: "Salida",
  CONSUMO: "Consumo",
  DANO: "Daño",
  PERDIDA: "Pérdida",
  AJUSTE: "Ajuste",
};
const ENTRADAS = new Set(["INGRESO", "AJUSTE"]);

function mensajeReposicion(status) {
  if (status === "COMPLETE") return "Kit completado. Ahora figura como Completo.";
  if (status === "REPAIR") return "Piezas repuestas. El kit sigue en reparación.";
  return "Pieza repuesta. Aún faltan otras piezas por completar.";
}

function fechaMovimiento(iso) {
  return new Date(iso).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
}

function fechaCorta(iso) {
  return iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—";
}

export default function UnitDetail() {
  const { id } = useParams();
  const { canEdit, user } = useAuth();
  const { data: unit, error, reload } = useLoad(() => api(`/kit-units/${id}/stock`), [id]);
  const [f, setF] = useState({ pieceId: "", quantity: 1, type: "CONSUMO", reason: "" });
  const [r, setR] = useState({ pieceId: "", quantity: 1 });
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");

  const faltantes = (unit?.stocks || []).filter((s) => s.current < s.expected);
  const seleccionada = faltantes.find((s) => s.pieceId === Number(r.pieceId));
  const maxReponer = seleccionada ? seleccionada.expected - seleccionada.current : 1;
  const activeLoan = (unit?.loans || []).find((l) => l.status === "ACTIVE");
  const hoy = new Date().toLocaleDateString("en-CA");

  async function consume(e) {
    e.preventDefault();
    setMsg("");
    setOk("");
    try {
      await api(`/kit-units/${id}/consume`, "POST", {
        pieceId: Number(f.pieceId),
        quantity: Number(f.quantity),
        type: f.type,
        ...(f.reason && { reason: f.reason }),
      });
      setF({ ...f, quantity: 1, reason: "" });
      reload();
    } catch (err) { setMsg(err.message); }
  }

  async function reponerTodo() {
    if (!window.confirm("¿Reponer todas las piezas faltantes de este kit?")) return;
    setMsg("");
    setOk("");
    try {
      const actualizado = await api(`/kit-units/${id}/replenish`, "POST", {});
      setOk(mensajeReposicion(actualizado.status));
      reload();
    } catch (err) { setMsg(err.message); }
  }

  async function reponerPieza(e) {
    e.preventDefault();
    setMsg("");
    setOk("");
    try {
      const actualizado = await api(`/kit-units/${id}/replenish`, "POST", {
        pieceId: Number(r.pieceId),
        quantity: Number(r.quantity),
      });
      setOk(mensajeReposicion(actualizado.status));
      setR({ pieceId: "", quantity: 1 });
      reload();
    } catch (err) { setMsg(err.message); }
  }

  if (error) return <p className="error">{error}</p>;
  if (!unit) return <p>Cargando...</p>;

  return (
    <>
      <p><Link to={`/kits/${unit.kitId}`}>← {unit.kit.name}</Link></p>
      <h1>{unit.kit.name} · {unit.code}</h1>
      <p>Estado: <span className={`badge ${unit.status === "COMPLETE" ? "green" : unit.status === "REPAIR" ? "gray" : "red"}`}>{STATUS[unit.status]}</span></p>
      {(user.role === "ADMIN" || user.role === "ENCARGADO") && (
        <p><Link className="btn" to={`/verification?unitId=${unit.id}`}>📷 Verificar piezas por foto</Link></p>
      )}

      {activeLoan && (
        <section className="card loan-card">
          <div className="card-head">
            <h2 style={{ margin: 0 }}>🤝 Kit prestado</h2>
            <span className="badge orange">Prestado</span>
          </div>
          <div className="loan-meta">
            <p>👤 <b>{activeLoan.teacherName}</b>{activeLoan.teacherPhone ? ` · ${activeLoan.teacherPhone}` : ""}</p>
            <p>🏫 {activeLoan.origin || activeLoan.school?.name || "Sin procedencia registrada"}</p>
            <p>📅 {fechaCorta(activeLoan.loanDate)} → {fechaCorta(activeLoan.dueDate)}</p>
            {activeLoan.notes && <p className="hint">📝 {activeLoan.notes}</p>}
          </div>
          {user.role === "ADMIN" ? (
            <Link to={`/loans?search=${encodeURIComponent(unit.code)}`}>Gestionar devolución en Préstamos →</Link>
          ) : (
            <p className="hint">Un administrador debe registrar la devolución para volver a modificar las piezas.</p>
          )}
        </section>
      )}

      {msg && <p className="error">{msg}</p>}
      {ok && <p className="okmsg">{ok}</p>}

      <table>
        <thead><tr><th>Pieza</th><th>Debe tener</th><th>Tiene ahora</th></tr></thead>
        <tbody>
          {unit.stocks.map((s) => (
            <tr key={s.id} className={s.current < s.expected ? "warn" : ""}>
              <td>{s.piece.name}</td><td>{s.expected}</td><td>{s.current}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {activeLoan && (
        <p className="hint">
          Las piezas no se pueden consumir ni reponer mientras el kit esté prestado.
          Registra primero la devolución en <Link to="/loans">Préstamos</Link>.
        </p>
      )}

      {!activeLoan && (
        <>
          {canEdit && faltantes.length > 0 && (
            <section className="card accent">
              <h2>Reponer piezas</h2>
              <p className="hint">
                Como administrador o encargado puedes reponer las piezas que faltan.
                El sistema registra un ajuste en el historial y actualiza el estado del kit.
              </p>

              <div className="row">
                <button type="button" onClick={reponerTodo}>Completar todas las piezas faltantes</button>
              </div>

              <form onSubmit={reponerPieza}>
                <div className="row">
                  <select
                    value={r.pieceId}
                    onChange={(e) => setR({ pieceId: e.target.value, quantity: 1 })}
                    required
                  >
                    <option value="">Pieza que falta...</option>
                    {faltantes.map((s) => (
                      <option key={s.pieceId} value={s.pieceId}>
                        {s.piece.name} (faltan {s.expected - s.current})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    max={maxReponer}
                    step="1"
                    required
                    value={r.quantity}
                    onChange={(e) => setR({ ...r, quantity: e.target.value })}
                  />
                  <button disabled={!r.pieceId}>Reponer pieza</button>
                </div>
              </form>
            </section>
          )}

          <form className="card" onSubmit={consume}>
            <h2>Registrar gasto de piezas</h2>
            <div className="row">
              <select value={f.pieceId} onChange={(e) => setF({ ...f, pieceId: e.target.value })} required>
                <option value="">Pieza...</option>
                {unit.stocks.map((s) => <option key={s.pieceId} value={s.pieceId}>{s.piece.name} (hay {s.current})</option>)}
              </select>
              <input type="number" min="1" step="1" required value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} />
              <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
                <option value="CONSUMO">Consumo</option>
                <option value="DANO">Daño</option>
                <option value="PERDIDA">Pérdida</option>
              </select>
              <input placeholder="Motivo (opcional)" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
              <button>Registrar</button>
            </div>
          </form>
        </>
      )}

      <section className="card">
        <h2>Historial de movimientos</h2>
        <p className="hint">
          Los consumos, daños, pérdidas y reposiciones se guardan automáticamente.
          Aquí se muestran los últimos 100 movimientos de esta unidad.
        </p>
        <table>
          <thead>
            <tr><th>Fecha</th><th>Movimiento</th><th>Pieza</th><th>Cantidad</th><th>Usuario</th><th>Motivo</th></tr>
          </thead>
          <tbody>
            {(unit.movements || []).map((m) => (
              <tr key={m.id}>
                <td>{fechaMovimiento(m.createdAt)}</td>
                <td>{MOVEMENT[m.type] || m.type}</td>
                <td>{m.item?.name || "—"}</td>
                <td>{ENTRADAS.has(m.type) ? "+" : "−"}{m.quantity}</td>
                <td>{m.user?.name || "Sistema"}</td>
                <td>{m.reason || "—"}</td>
              </tr>
            ))}
            {(!unit.movements || unit.movements.length === 0) && (
              <tr><td colSpan="6">Sin movimientos registrados.</td></tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Préstamos de esta unidad</h2>
        <p className="hint">
          Aquí aparecen los últimos préstamos del kit. Las devoluciones se registran desde{" "}
          <Link to="/loans">Préstamos</Link>.
        </p>
        <table>
          <thead>
            <tr><th>Docente</th><th>Procedencia</th><th>Desde</th><th>Hasta</th><th>Estado</th><th>Devuelto</th></tr>
          </thead>
          <tbody>
            {(unit.loans || []).map((loan) => {
              const vencido = loan.status === "ACTIVE" && loan.dueDate.slice(0, 10) < hoy;
              return (
                <tr key={loan.id}>
                  <td>{loan.teacherName}</td>
                  <td>{loan.origin || loan.school?.name || "—"}</td>
                  <td>{fechaCorta(loan.loanDate)}</td>
                  <td>{fechaCorta(loan.dueDate)}</td>
                  <td>
                    <span className={`badge ${loan.status === "RETURNED" ? "gray" : vencido ? "red" : "green"}`}>
                      {loan.status === "RETURNED" ? "Devuelto" : vencido ? "Vencido" : "Activo"}
                    </span>
                  </td>
                  <td>{loan.returnedAt ? fechaMovimiento(loan.returnedAt) : "—"}</td>
                </tr>
              );
            })}
            {(!unit.loans || unit.loans.length === 0) && (
              <tr><td colSpan="6">Sin préstamos registrados.</td></tr>
            )}
          </tbody>
        </table>
      </section>
    </>
  );
}
