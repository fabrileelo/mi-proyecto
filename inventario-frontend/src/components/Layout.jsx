import { useState } from "react";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import Ambient from "./Ambient.jsx";
import Mascot from "./Mascot.jsx";
import SideNav from "./SideNav.jsx";

const ROLES = { ADMIN: "Administrador", ENCARGADO: "Encargado", DOCENTE: "Docente" };

export default function Layout() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [navOpen, setNavOpen] = useState(false);
  const admin = user.role === "ADMIN";
  return (
    <>
      <Ambient />
      <header className="top">
        <Link to="/" className="brand">
          <img src="/logo.png" alt="Pujllay" />
          <span><b>Pujllay</b><small>Centro de Investigación y Desarrollo</small></span>
        </Link>
        <div className="top-actions">
          <button
            type="button"
            className={`menu-btn ${navOpen ? "is-open" : ""}`}
            onClick={() => setNavOpen((value) => !value)}
            aria-label={navOpen ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
            aria-expanded={navOpen}
            aria-controls="main-navigation"
          >
            <span className="menu-bars" aria-hidden="true"><i /><i /><i /></span>
            <span className="menu-label">{navOpen ? "Cerrar" : "Menú"}</span>
          </button>
          <span className="user">
            <span className="avatar">{user.name[0]}</span>
            <span className="uname">{user.name}<small>{ROLES[user.role]}</small></span>
            <button className="ghost sm" onClick={() => { logout(); nav("/login"); }}>Salir</button>
          </span>
        </div>
      </header>
      <SideNav open={navOpen} setOpen={setNavOpen} admin={admin} role={user.role} name={user.name} />
      <main><Outlet /></main>
      <Mascot />
    </>
  );
}
