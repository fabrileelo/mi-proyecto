import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import Mascot from "../components/Mascot.jsx";

export default function Login() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(email, password);
      nav("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login">
      <span className="blob b1" /><span className="blob b2" /><span className="blob b3" />
      <span className="bee e1">🐝</span><span className="bee e2">🤖</span><span className="bee e3">🐝</span>
      <form className="card login-card" onSubmit={submit}>
        <img className="login-logo" src="/logo.png" alt="Pujllay" />
        <h2>Sistema de Inventario</h2>
        <p className="hint center">Ingresa con tu cuenta para continuar</p>
        <label>Correo<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
        <label>Contraseña<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <p className="error">{error}</p>}
        <button className="wide" disabled={loading}>{loading ? "Entrando..." : "Entrar"}</button>
      </form>
      <Mascot />
    </div>
  );
}
