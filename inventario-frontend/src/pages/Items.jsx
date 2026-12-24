import { useState } from "react";
import { Link } from "react-router-dom";
import { api, deleteConfirm } from "../api.js";
import { useLoad } from "../hooks.js";
import { useAuth } from "../auth.jsx";
import Modal from "../components/Modal.jsx";

const ST = { COMPLETE: "completa", INCOMPLETE: "incompleta", REPAIR: "en reparación" };
const newRow = () => ({ sel: "", newName: "", quantity: 1 });
const normalizeText = (value) =>
  String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export default function Items() {
  const { canEdit, user } = useAuth();
  const isAdmin = user.role === "ADMIN";
  const { data: items, error, reload } = useLoad(() => api("/items"), []);
  const [f, setF] = useState({ name: "", sku: "", type: "SIMPLE", stock: 1, minStock: 0 });
  const [rows, setRows] = useState([]);
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
  const [search, setSearch] = useState("");

  const kits = (items || []).filter((i) => i.type === "KIT");
  const simples = (items || []).filter((i) => i.type === "SIMPLE");
  const low = (i) => i.minStock > 0 && i.stock <= i.minStock;
  const setRow = (idx, patch) => setRows(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const q = normalizeText(search.trim());
  const coincide = (...valores) => valores.some((v) => normalizeText(v).includes(q));
  const kitsFiltrados = q
    ? kits.filter((k) =>
        coincide(k.name, k.sku) ||
        (k.components || []).some((c) => coincide(c.piece?.name)) ||
        (k.kitUnits || []).some((u) => coincide(u.code))
      )
    : kits;
  const simplesFiltrados = q
    ? simples.filter((i) => coincide(i.name, i.sku))
    : simples;
  const resultados = kitsFiltrados.length + simplesFiltrados.length;

  async function submit(e) {
    e.preventDefault();
    setMsg(""); setOk("");
    const isKit = f.type === "KIT";
    const comps = isKit
      ? rows.filter((r) => r.sel).map((r) =>
          r.sel === "__new"
            ? { newName: r.newName.trim(), quantity: Number(r.quantity) }
            : { pieceId: Number(r.sel), quantity: Number(r.quantity) })
      : undefined;
    if (comps?.some((c) => "newName" in c && c.newName.length < 2)) return setMsg("Escribe el nombre de la pieza nueva");
    try {
      await api("/items", "POST", {
        name: f.name,
        ...(f.sku && { sku: f.sku }),
        type: f.type,
        stock: isKit ? 0 : Number(f.stock),
        minStock: isKit ? 0 : Number(f.minStock),
        ...(comps?.length && { components: comps }),
      });
      const nuevas = comps?.filter((c) => c.newName).length;
      setOk(isKit ? `Kit creado${nuevas ? `. Las ${nuevas} pieza(s) nuevas empiezan con cantidad 0: edítalas para indicar cuántas hay.` : "."}` : "Agregado al inventario.");
      setF({ ...f, name: "", sku: "" });
      setRows([]);
      reload();
    } catch (err) { setMsg(err.message); }
  }

  async function saveEdit(e) {
    e.preventDefault();
    setMsg(""); setOk("");
    try {
      await api(`/items/${edit.id}`, "PATCH", {
        name: edit.name,
        sku: edit.sku?.trim() ? edit.sku.trim() : null,
        ...(edit.type === "SIMPLE" && { stock: Number(edit.stock), minStock: Number(edit.minStock) }),
      });
      setEdit(null);
      reload();
    } catch (err) { setMsg(err.message); setEdit(null); }
  }

  async function onDelete(i) {
    setMsg(""); setOk("");
    try { if (await deleteConfirm(`/items/${i.id}`, i.name)) { setOk(`"${i.name}" eliminado.`); reload(); } }
    catch (err) { setMsg(err.message); }
  }

  function unitsSummary(units) {
    if (units.length === 0) return "Sin unidades físicas";
    const c = {};
    units.forEach((u) => { c[u.status] = (c[u.status] || 0) + 1; });
    const prestados = units.filter((u) => u.loans?.length).length;
    const status = Object.entries(c).map(([s, n]) => `${n} ${ST[s]}`).join(", ");
    return `${units.length} unidad(es): ${status}${prestados ? ` · ${prestados} en préstamo` : ""}`;
  }

  return (
    <>
      <h1>📦 Inventario</h1>

      <section className="card">
        <h2>🔎 Buscar en el inventario</h2>
        <div className="search">
          <input
            type="search"
            placeholder="Buscar por nombre, código, pieza o unidad…"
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
            ? `${resultados} resultado(s) para “${search.trim()}”.`
            : `${items?.length || 0} objetos registrados en total.`}
        </p>
      </section>

      {canEdit && (
        <form className="card accent" onSubmit={submit}>
          <h2>➕ Agregar al inventario</h2>
          <div className="row">
            <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              <option value="SIMPLE">Producto (teléfonos, tablets, impresoras 3D)</option>
              <option value="KIT">Kit (lleva piezas dentro)</option>
            </select>
            <input placeholder="Nombre" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
            <input placeholder="Código (opcional)" value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} />
            {f.type === "SIMPLE" && (
              <>
                <label className="inline">Cantidad
                  <input type="number" min="0" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} />
                </label>
                <label className="inline">Mínimo
                  <input type="number" min="0" value={f.minStock} onChange={(e) => setF({ ...f, minStock: e.target.value })} />
                </label>
              </>
            )}
          </div>

          {f.type === "KIT" && (
            <div className="recipe">
              <strong>¿Qué lleva dentro este kit?</strong>{" "}
              <span className="hint">Opcional: también puedes definirlo después.</span>
              {rows.map((r, idx) => (
                <div className="row" key={idx}>
                  <select value={r.sel} onChange={(e) => setRow(idx, { sel: e.target.value })}>
                    <option value="">Elegir pieza...</option>
                    {simples.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    <option value="__new">➕ Pieza nueva (escribir nombre)</option>
                  </select>
                  {r.sel === "__new" && (
                    <input placeholder="Nombre de la pieza nueva" value={r.newName} onChange={(e) => setRow(idx, { newName: e.target.value })} />
                  )}
                  <label className="inline">Cantidad
                    <input type="number" min="1" value={r.quantity} onChange={(e) => setRow(idx, { quantity: e.target.value })} />
                  </label>
                  <button type="button" className="ghost sm" onClick={() => setRows(rows.filter((_, i) => i !== idx))}>✕</button>
                </div>
              ))}
              <button type="button" className="ghost" onClick={() => setRows([...rows, newRow()])}>+ Agregar pieza</button>
            </div>
          )}

          <div className="row" style={{ marginTop: 12 }}>
            <button>{f.type === "KIT" ? "Crear kit" : "Agregar"}</button>
          </div>
          <p className="hint">
            {f.type === "KIT"
              ? "Un kit no lleva cantidad propia: se cuentan sus unidades físicas, que registras desde “Receta y unidades”."
              : "Una mesa, una silla o cualquier cosa que no lleva piezas se registra solo con su nombre y cantidad."}
          </p>
        </form>
      )}
      {msg && <p className="error">{msg}</p>}
      {ok && <p className="okmsg">{ok}</p>}
      {error && <p className="error">{error}</p>}

      <h2 className="section">Kits · {kitsFiltrados.length}</h2>
      <div className="grid">
        {kitsFiltrados.map((k) => (
          <div className="card kit" key={k.id}>
            <div className="card-head">
              <h3>🧩 {k.name}</h3>
              {canEdit && (
                <span className="actions">
                  <button className="ghost sm" title="Editar" onClick={() => setEdit({ ...k })}>✏️</button>
                  {isAdmin && <button className="ghost sm" title="Eliminar" onClick={() => onDelete(k)}>🗑️</button>}
                </span>
              )}
            </div>
            <strong>Contiene:</strong>
            {k.components.length === 0 && <p className="hint">Aún sin receta</p>}
            <ul>{k.components.map((c) => <li key={c.id}>{c.quantity}× {c.piece.name}</li>)}</ul>
            <p className="hint">{unitsSummary(k.kitUnits)}</p>
            {k.kitUnits.length > 0 && (
              <p>{k.kitUnits.map((u) => <Link key={u.id} className="chip" to={`/units/${u.id}`}>{u.code}</Link>)}</p>
            )}
            <Link to={`/kits/${k.id}`}>{canEdit ? "Receta y unidades →" : "Ver detalle →"}</Link>
          </div>
        ))}
        {kitsFiltrados.length === 0 && (
          <p className="empty">{q ? "🧩 No hay kits que coincidan con la búsqueda." : "🧩 Aún no hay kits."}</p>
        )}
      </div>

      <h2 className="section">Productos y piezas sueltas · {simplesFiltrados.length}</h2>
      <table>
        <thead><tr><th>Nombre</th><th>Código</th><th>Cantidad</th><th>Mínimo</th>{canEdit && <th></th>}</tr></thead>
        <tbody>
          {simplesFiltrados.map((i) => (
            <tr key={i.id} className={low(i) ? "warn" : ""}>
              <td>{i.name}{low(i) && <span className="badge red">Stock bajo</span>}</td>
              <td>{i.sku || "—"}</td><td>{i.stock}</td><td>{i.minStock || "—"}</td>
              {canEdit && (
                <td className="actions">
                  <button className="ghost sm" onClick={() => setEdit({ ...i })}>✏️ Editar</button>
                  {isAdmin && <button className="ghost sm" onClick={() => onDelete(i)}>🗑️</button>}
                </td>
              )}
            </tr>
          ))}
          {simplesFiltrados.length === 0 && (
            <tr><td colSpan="5">{q ? "No hay productos que coincidan con la búsqueda." : "Aún no hay productos."}</td></tr>
          )}
        </tbody>
      </table>

      {edit && (
        <Modal title={`Editar ${edit.type === "KIT" ? "kit" : "producto"}`} onClose={() => setEdit(null)}>
          <form onSubmit={saveEdit}>
            <label>Nombre<input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></label>
            <label>Código<input value={edit.sku || ""} onChange={(e) => setEdit({ ...edit, sku: e.target.value })} /></label>
            {edit.type === "SIMPLE" && (
              <div className="row">
                <label className="inline">Cantidad<input type="number" min="0" value={edit.stock} onChange={(e) => setEdit({ ...edit, stock: e.target.value })} /></label>
                <label className="inline">Mínimo<input type="number" min="0" value={edit.minStock} onChange={(e) => setEdit({ ...edit, minStock: e.target.value })} /></label>
              </div>
            )}
            {edit.type === "KIT" && <p className="hint">Para cambiar qué piezas lleva, entra a “Receta y unidades”.</p>}
            <div className="row">
              <button>Guardar</button>
              <button type="button" className="ghost" onClick={() => setEdit(null)}>Cancelar</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
