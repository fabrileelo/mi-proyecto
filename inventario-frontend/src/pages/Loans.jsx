import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { useLoad } from "../hooks.js";
import Modal from "../components/Modal.jsx";

const today = () => new Date().toLocaleDateString("en-CA");
const addDays = (value, days) => {
  const d = new Date(`${value || today()}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString("en-CA");
};
const fmtDate = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" }) : "—";
const normalizeText = (value) =>
  String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function initialForm() {
  const start = today();
  return {
    kitUnitId: "",
    teacherName: "",
    teacherPhone: "",
    origin: "",
    loanDate: start,
    dueDate: addDays(start, 7),
    notes: "",
  };
}

function estado(l) {
  if (l.status === "RETURNED") return { label: "Devuelto", cls: "gray" };
  if (l.overdue) return { label: "Vencido", cls: "red" };
  return { label: "Activo", cls: "green" };
}

function vencimiento(l) {
  if (l.status === "RETURNED") {
    return { text: `Devuelto el ${fmtDateTime(l.returnedAt)}`, cls: "ok" };
  }
  if (l.daysLeft === 0) return { text: "Vence hoy", cls: "today" };
  if (l.daysLeft === 1) return { text: "Vence mañana", cls: "ok" };
  if (l.daysLeft > 1) return { text: `Quedan ${l.daysLeft} días`, cls: "ok" };
  const atraso = Math.abs(l.daysLeft);
  return { text: `Vencido hace ${atraso} ${atraso === 1 ? "día" : "días"}`, cls: "overdue" };
}

export default function Loans() {
  const [params] = useSearchParams();
  const { data: loans, error, reload } = useLoad(() => api("/loans"), []);
  const { data: units, reload: reloadUnits } = useLoad(() => api("/loans/units"), []);
  const { data: schools } = useLoad(() => api("/schools"), []);
  const [search, setSearch] = useState(() => params.get("search") || "");
  const [filter, setFilter] = useState(() => {
    const initial = params.get("filter");
    return ["active", "overdue", "returned", "all"].includes(initial) ? initial : "active";
  });
  const [form, setForm] = useState(initialForm);
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
  const [saving, setSaving] = useState(false);
  const [returning, setReturning] = useState(null);
  const [returnNotes, setReturnNotes] = useState("");
  const [modalMsg, setModalMsg] = useState("");

  const disponibles = useMemo(
    () => (units || []).filter((u) => u.available),
    [units]
  );

  const grupos = useMemo(() => {
    const map = new Map();
    for (const unit of disponibles) {
      let group = map.get(unit.kit.id);
      if (!group) {
        group = { ...unit.kit, units: [] };
        map.set(unit.kit.id, group);
      }
      group.units.push(unit);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [disponibles]);

  const activos = (loans || []).filter((l) => l.status === "ACTIVE");
  const vencidos = activos.filter((l) => l.overdue);
  const devueltos = (loans || []).filter((l) => l.status === "RETURNED");

  const q = normalizeText(search.trim());
  const coincide = (...values) => values.some((v) => normalizeText(v).includes(q));

  const filtrados = useMemo(() => {
    let list = loans || [];
    if (filter === "active") list = list.filter((l) => l.status === "ACTIVE");
    if (filter === "overdue") list = list.filter((l) => l.status === "ACTIVE" && l.overdue);
    if (filter === "returned") list = list.filter((l) => l.status === "RETURNED");
    if (q) {
      list = list.filter((l) =>
        coincide(
          l.teacherName,
          l.teacherPhone,
          l.origin,
          l.notes,
          l.returnNotes,
          l.kitUnit?.code,
          l.kitUnit?.kit?.name,
          l.school?.name
        )
      );
    }
    return [...list].sort((a, b) => {
      if (filter === "returned" || (a.status === "RETURNED" && b.status === "RETURNED")) {
        return String(b.returnedAt || "").localeCompare(String(a.returnedAt || ""));
      }
      if (a.status !== b.status) return a.status === "ACTIVE" ? -1 : 1;
      return String(a.dueDate).localeCompare(String(b.dueDate));
    });
  }, [loans, filter, q]);

  async function crear(e) {
    e.preventDefault();
    setMsg("");
    setOk("");
    if (!form.kitUnitId) return setMsg("Elige un kit disponible para prestar.");
    if (form.dueDate < form.loanDate) {
      return setMsg("La fecha de devolución no puede ser anterior a la fecha de préstamo.");
    }
    setSaving(true);
    try {
      const creado = await api("/loans", "POST", {
        kitUnitId: Number(form.kitUnitId),
        teacherName: form.teacherName.trim(),
        ...(form.teacherPhone.trim() && { teacherPhone: form.teacherPhone.trim() }),
        ...(form.origin.trim() && { origin: form.origin.trim() }),
        loanDate: form.loanDate,
        dueDate: form.dueDate,
        ...(form.notes.trim() && { notes: form.notes.trim() }),
      });
      setOk(
        `Préstamo registrado: ${creado.kitUnit.kit.name} (${creado.kitUnit.code}) para ${creado.teacherName}.`
      );
      setForm(initialForm());
      setFilter("active");
      reload();
      reloadUnits();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  function abrirDevolucion(loan) {
    setReturning(loan);
    setReturnNotes("");
    setModalMsg("");
    setMsg("");
    setOk("");
  }

  async function confirmarDevolucion(e) {
    e.preventDefault();
    if (!returning) return;
    setSaving(true);
    setModalMsg("");
    try {
      await api(`/loans/${returning.id}/return`, "POST", {
        ...(returnNotes.trim() && { returnNotes: returnNotes.trim() }),
      });
      setOk(`Devolución registrada: ${returning.kitUnit.code} · ${returning.teacherName}.`);
      setReturning(null);
      setReturnNotes("");
      reload();
      reloadUnits();
    } catch (err) {
      setModalMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  const tabs = [
    { key: "active", label: `Activos (${activos.length})` },
    { key: "overdue", label: `Vencidos (${vencidos.length})` },
    { key: "returned", label: `Devueltos (${devueltos.length})` },
    { key: "all", label: `Todos (${(loans || []).length})` },
  ];

  return (
    <>
      <h1>🤝 Préstamos de kits</h1>
      <p className="hint">
        Registra la salida de un kit con el docente que lo solicita y la fecha en que debe devolverlo.
        Mientras un kit está prestado no se pueden consumir ni reponer sus piezas.
      </p>

      {msg && <p className="error">{msg}</p>}
      {ok && <p className="okmsg">{ok}</p>}
      {error && <p className="error">{error}</p>}

      <div className="stats">
        <div className="stat">
          <b>{loans === null ? "…" : activos.length}</b>
          <span>{activos.length === 1 ? "Préstamo activo" : "Préstamos activos"}</span>
        </div>
        <div className="stat">
          <b>{loans === null ? "…" : vencidos.length}</b>
          <span>{vencidos.length === 1 ? "Préstamo vencido" : "Préstamos vencidos"}</span>
        </div>
        <div className="stat">
          <b>{loans === null ? "…" : devueltos.length}</b>
          <span>{devueltos.length === 1 ? "Préstamo devuelto" : "Préstamos devueltos"}</span>
        </div>
        <div className="stat">
          <b>{units === null ? "…" : disponibles.length}</b>
          <span>{disponibles.length === 1 ? "Kit disponible" : "Kits disponibles"}</span>
        </div>
      </div>

      <form className="card accent" onSubmit={crear}>
        <h2>➕ Registrar préstamo</h2>
        <div className="form-grid">
          <label>Kit disponible
            <select
              value={form.kitUnitId}
              onChange={(e) => setForm({ ...form, kitUnitId: e.target.value })}
              required
            >
              <option value="">Elegir kit...</option>
              {grupos.map((group) => (
                <optgroup key={group.id} label={group.name}>
                  {group.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>{unit.code}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>Docente que recibe
            <input
              value={form.teacherName}
              onChange={(e) => setForm({ ...form, teacherName: e.target.value })}
              placeholder="Nombre completo"
              minLength={2}
              maxLength={120}
              required
            />
          </label>
          <label>Teléfono (opcional)
            <input
              value={form.teacherPhone}
              onChange={(e) => setForm({ ...form, teacherPhone: e.target.value })}
              placeholder="Celular o anexo"
              maxLength={40}
            />
          </label>
          <label>¿De dónde viene? (opcional)
            <input
              list="loan-school-options"
              value={form.origin}
              onChange={(e) => setForm({ ...form, origin: e.target.value })}
              placeholder="Escribe el colegio o institución"
              maxLength={160}
            />
            <datalist id="loan-school-options">
              {(schools || []).map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </label>
          <label>Fecha de préstamo
            <input
              type="date"
              max={today()}
              value={form.loanDate}
              onChange={(e) => setForm({ ...form, loanDate: e.target.value })}
              required
            />
          </label>
          <label>Fecha de devolución
            <input
              type="date"
              min={form.loanDate}
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              required
            />
          </label>
        </div>

        <div className="row" style={{ marginTop: 2 }}>
          <span className="hint">Lapso rápido:</span>
          {[
            [1, "1 día"],
            [2, "2 días"],
            [3, "3 días"],
            [5, "5 días"],
            [7, "1 semana"],
            [14, "2 semanas"],
          ].map(([days, label]) => (
            <button
              key={days}
              type="button"
              className="ghost sm"
              onClick={() => setForm({ ...form, dueDate: addDays(form.loanDate, days) })}
            >
              {label}
            </button>
          ))}
        </div>

        <label>Notas del préstamo (opcional)
          <textarea
            rows="2"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Ej. se entrega con maletín y cargador"
            maxLength={600}
          />
        </label>

        <p className="hint">
          {units === null
            ? "Cargando kits disponibles..."
            : disponibles.length === 0
              ? "No hay kits completos y libres. Repón un kit o registra una devolución para liberar uno."
              : `${disponibles.length} ${disponibles.length === 1 ? "kit completo y libre" : "kits completos y libres"} para prestar.`}
        </p>

        <div className="row">
          <button disabled={saving || disponibles.length === 0}>
            {saving ? "Guardando..." : "Registrar préstamo"}
          </button>
          <Link to="/items">Ver inventario de kits →</Link>
        </div>
      </form>

      <section className="card">
        <h2>🔎 Buscar y filtrar préstamos</h2>
        <div className="search">
          <input
            type="search"
            placeholder="Docente, kit, código, procedencia o teléfono…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="ghost" onClick={() => setSearch("")}>Limpiar</button>
          )}
        </div>
        <div className="row" style={{ marginTop: 10, marginBottom: 0 }}>
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={filter === tab.key ? "sm" : "ghost sm"}
              onClick={() => setFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <p className="hint" style={{ marginBottom: 0 }}>
          {q
            ? `${filtrados.length} ${filtrados.length === 1 ? "préstamo encontrado" : "préstamos encontrados"}.`
            : `${filtrados.length} ${filtrados.length === 1 ? "préstamo" : "préstamos"} en esta vista.`}
        </p>
      </section>

      <h2 className="section">
        {filter === "active" ? "Préstamos activos" : filter === "overdue" ? "Préstamos vencidos" : filter === "returned" ? "Préstamos devueltos" : "Todos los préstamos"} · {filtrados.length}
      </h2>

      {loans === null && !error && <p className="hint">Cargando préstamos...</p>}
      {loans && filtrados.length === 0 && (
        <p className="empty">
          {q
            ? "No hay préstamos que coincidan con la búsqueda."
            : filter === "active"
              ? "No hay préstamos activos en este momento."
              : filter === "overdue"
                ? "No hay préstamos vencidos. ¡Todo al día!"
                : filter === "returned"
                  ? "Aún no hay devoluciones registradas."
                  : "Aún no hay préstamos registrados."}
        </p>
      )}

      <div className="grid">
        {filtrados.map((loan) => {
          const st = estado(loan);
          const due = vencimiento(loan);
          return (
            <article className={`card loan-card ${loan.status === "RETURNED" ? "returned" : loan.overdue ? "overdue" : ""}`} key={loan.id}>
              <div className="card-head">
                <div>
                  <h3>🧩 {loan.kitUnit.kit.name}</h3>
                  <p className="hint" style={{ margin: 0 }}>Código: <b>{loan.kitUnit.code}</b></p>
                </div>
                <span className={`badge ${st.cls}`}>{st.label}</span>
              </div>

              <div className="loan-meta">
                <p>👤 <b>{loan.teacherName}</b></p>
                {loan.teacherPhone && <p>📞 {loan.teacherPhone}</p>}
                <p>🏫 {loan.origin || loan.school?.name || "Sin procedencia registrada"}</p>
                <p>📅 {fmtDate(loan.loanDate)} → {fmtDate(loan.dueDate)}</p>
                <p className={`loan-due ${due.cls}`}>{due.text}</p>
                {loan.notes && <p className="hint">📝 {loan.notes}</p>}
                {loan.returnNotes && <p className="hint">↩ {loan.returnNotes}</p>}
                {loan.createdBy?.name && <p className="hint">Registrado por {loan.createdBy.name}</p>}
              </div>

              <div className="loan-actions">
                {loan.status === "ACTIVE" ? (
                  <button className="sm" onClick={() => abrirDevolucion(loan)}>↩ Registrar devolución</button>
                ) : null}
                <Link to={`/units/${loan.kitUnit.id}`}>Ver piezas →</Link>
              </div>
            </article>
          );
        })}
      </div>

      {returning && (
        <Modal
          title="Registrar devolución"
          onClose={() => { if (!saving) { setReturning(null); setModalMsg(""); } }}
        >
          <p style={{ marginTop: 0 }}>
            <b>{returning.kitUnit.kit.name}</b> · {returning.kitUnit.code}
          </p>
          <p className="hint">
            Docente: {returning.teacherName}
            {returning.origin || returning.school?.name ? ` · ${returning.origin || returning.school.name}` : ""}<br />
            Fecha límite: {fmtDate(returning.dueDate)}
          </p>
          {returning.overdue && (
            <p className="hint"><b>Este préstamo figura como vencido.</b> Puedes registrar la devolución igualmente.</p>
          )}
          <form onSubmit={confirmarDevolucion}>
            <label>Observaciones de la devolución (opcional)
              <textarea
                rows="3"
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder="Ej. volvió completo, falta una pieza, se entregó con cargador…"
                maxLength={600}
              />
            </label>
            {modalMsg && <p className="error">{modalMsg}</p>}
            <div className="row" style={{ marginTop: 12 }}>
              <button type="button" className="ghost" onClick={() => setReturning(null)} disabled={saving}>
                Cancelar
              </button>
              <button disabled={saving}>{saving ? "Guardando..." : "Confirmar devolución"}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
