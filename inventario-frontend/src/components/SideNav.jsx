import { useEffect, useRef } from "react";
import { Link, NavLink } from "react-router-dom";

const ROLES = { ADMIN: "Administrador", ENCARGADO: "Encargado", DOCENTE: "Docente" };

export default function SideNav({ open, setOpen, admin, role, name }) {
  const hoverRef = useRef(false);
  const focusRef = useRef(false);
  const closeTimer = useRef(null);

  const sections = [
    {
      title: "Principal",
      items: [
        admin && { to: "/dashboard", icon: "📊", label: "Estadísticas" },
        { to: "/hoy", icon: "📋", label: "Registro del día" },
        admin && { to: "/sessions", icon: "🗂️", label: "Historial" },
        { to: "/items", icon: "📦", label: "Inventario" },
        (admin || role === "ENCARGADO") && { to: "/verification", icon: "📷", label: "Verificación" },
        !admin && { to: "/reports", icon: "📄", label: "Informes" },
      ].filter(Boolean),
    },
    {
      title: "Administración",
      items: [
        admin && { to: "/loans", icon: "🤝", label: "Préstamos" },
        role !== "DOCENTE" && { to: "/schools", icon: "🏫", label: "Colegios" },
        admin && { to: "/users", icon: "👤", label: "Usuarios" },
      ].filter(Boolean),
    },
  ].filter((section) => section.items.length > 0);

  const openMenu = () => {
    window.clearTimeout(closeTimer.current);
    setOpen(true);
  };

  const scheduleClose = (delay = 650) => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      if (!hoverRef.current && !focusRef.current) setOpen(false);
    }, delay);
  };

  const enter = () => {
    hoverRef.current = true;
    openMenu();
  };

  const leave = () => {
    hoverRef.current = false;
    scheduleClose();
  };

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => {
      if (!hoverRef.current && !focusRef.current) setOpen(false);
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [open, setOpen]);

  useEffect(() => {
    if (open) return;
    hoverRef.current = false;
    focusRef.current = false;
    window.clearTimeout(closeTimer.current);
  }, [open]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e) => {
      if (!e.target.closest("#main-navigation, .side-tab, .menu-btn")) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [setOpen]);

  useEffect(() => {
    if (!open || window.innerWidth > 900) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={`side-tab ${open ? "open" : ""}`}
        onClick={() => setOpen(!open)}
        onMouseEnter={enter}
        onMouseLeave={leave}
        aria-label={open ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
        aria-expanded={open}
        aria-controls="main-navigation"
        title={open ? "Cerrar menú" : "Abrir menú"}
      >
        <span aria-hidden="true">{open ? "◀" : "▶"}</span>
      </button>

      <div
        className="side-hotzone"
        onMouseEnter={() => { openMenu(); scheduleClose(1400); }}
        aria-hidden="true"
      />

      <button
        type="button"
        className={`side-backdrop ${open ? "show" : ""}`}
        onClick={() => setOpen(false)}
        aria-label="Cerrar menú de navegación"
        aria-hidden={!open}
        tabIndex={-1}
      />

      <aside
        id="main-navigation"
        className={`side-nav ${open ? "open" : ""}`}
        aria-label="Navegación principal"
        aria-hidden={!open}
        onMouseEnter={enter}
        onMouseLeave={leave}
        onFocus={() => { focusRef.current = true; openMenu(); }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) {
            focusRef.current = false;
            scheduleClose(350);
          }
        }}
      >
        <div className="side-inner">
          <Link
            to="/"
            className="side-brand"
            tabIndex={open ? 0 : -1}
            onClick={() => setOpen(false)}
          >
            <img src="/logo.png" alt="" />
            <span>
              <b>Pujllay</b>
              <small>Menú principal</small>
            </span>
          </Link>

          <div className="side-user">
            <span className="side-avatar">{(name || ROLES[role] || "P")[0]}</span>
            <span>
              <b>{name || ROLES[role]}</b>
              <small>{name && name !== ROLES[role] ? ROLES[role] : "Sesión activa"}</small>
            </span>
            <span className="side-live" aria-hidden="true" />
          </div>

          <nav className="side-links" aria-label="Secciones">
            {sections.map((section) => (
              <div className="side-group" key={section.title}>
                <span className="side-kicker">{section.title}</span>
                {section.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    tabIndex={open ? 0 : -1}
                    className={({ isActive }) => `side-link ${isActive ? "active" : ""}`}
                    onClick={() => setOpen(false)}
                  >
                    <span className="side-ico" aria-hidden="true">{item.icon}</span>
                    <span className="side-label">{item.label}</span>
                    <span className="side-arrow" aria-hidden="true">›</span>
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>

          <div className="side-foot">
            <span>Pujllay · CID</span>
            <small>Pasa el mouse por el borde izquierdo</small>
          </div>
        </div>
      </aside>
    </>
  );
}
