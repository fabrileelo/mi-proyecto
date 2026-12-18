import { useState } from "react";
import { api } from "../api.js";
import { useLoad } from "../hooks.js";
import { useAuth } from "../auth.jsx";

const ROLES = { ADMIN: "Administrador", ENCARGADO: "Encargado", DOCENTE: "Docente" };

export default function Users() {
  const { user } = useAuth();
  const { data: users, error, reload } = useLoad(() => api("/users"), []);
  const [f, setF] = useState({ name: "", email: "", password: "", role: "DOCENTE" });
  const [msg, setMsg] = useState("");

  async function submit(e) {
    e.preventDefault();
    setMsg("");
    try {
      await api("/auth/register", "POST", f);
      setF({ name: "", email: "", password: "", role: "DOCENTE" });
      reload();
    } catch (err) { setMsg(err.message); }
  }

  async function toggle(u) {
    setMsg("");
    try { await api(`/users/${u.id}/active`, "PATCH", { active: !u.active }); reload(); }
    catch (err) { setMsg(err.message); }
  }

  return (
    <>
      <h1>Usuarios</h1>
      <form className="card row" onSubmit={submit}>
        <input placeholder="Nombre" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required />
        <input type="email" placeholder="Correo" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required />
        <input type="password" placeholder="Contraseña (mín. 6)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={6} />
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
          <option value="DOCENTE">Docente (solo registro del día)</option>
          <option value="ENCARGADO">Encargado (registro + inventario)</option>
          <option value="ADMIN">Administrador</option>
        </select>
        <button>Crear usuario</button>
      </form>
      {(msg || error) && <p className="error">{msg || error}</p>}
      <table>
        <thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {(users || []).map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td><td>{u.email}</td><td>{ROLES[u.role]}</td>
              <td><span className={`badge ${u.active ? "green" : "gray"}`}>{u.active ? "Activo" : "Inactivo"}</span></td>
              <td>{u.id !== user.id && <button className="ghost" onClick={() => toggle(u)}>{u.active ? "Desactivar" : "Activar"}</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
