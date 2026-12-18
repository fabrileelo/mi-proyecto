import { useCallback, useEffect, useRef, useState } from "react";

const IDLE_MESSAGES = [
  "¡Hola! ¿Qué vamos a crear hoy?",
  "¡Todo listo para aprender!",
  "Recuerda revisar el stock 👀",
  "Los kits completos brillan más ✨",
  "¿Ya registraste la devolución?",
];

const CLICK_MESSAGES = [
  "¡Hola! Soy Pujllay 👋",
  "¡Vamos con ese inventario! 🚀",
  "¡Recuerda devolver los kits! 🤝",
  "¡Todo en orden por aquí! ✅",
  "¡Me encanta cuando organizas todo! 💙",
  "¡Otro clic y hago una pirueta! 🤖",
];

const BURST = ["✨", "⭐", "💙", "🌟", "💛", "✨"];

export default function Mascot() {
  const mascotRef = useRef(null);
  const hideTimer = useRef(null);
  const partyTimer = useRef(null);
  const [bubble, setBubble] = useState(IDLE_MESSAGES[0]);
  const [bubbleOpen, setBubbleOpen] = useState(false);
  const [party, setParty] = useState(false);

  const showBubble = useCallback((text, ms = 4200) => {
    setBubble(text);
    setBubbleOpen(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setBubbleOpen(false), ms);
  }, []);

  // Saludo inicial y mensajes ocasionales. En móvil la burbuja está oculta,
  // pero el movimiento y las chispas del clic siguen funcionando.
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // En móvil no mostramos mensajes automáticos para no tapar el contenido.
    // La burbuja sí aparece cuando la persona toca la mascota.
    if (reduced || window.innerWidth <= 700) return;
    const first = window.setTimeout(() => showBubble(IDLE_MESSAGES[0]), 900);
    const loop = window.setInterval(() => {
      const text = IDLE_MESSAGES[Math.floor(Math.random() * IDLE_MESSAGES.length)];
      showBubble(text);
    }, 26000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(loop);
      window.clearTimeout(hideTimer.current);
    };
  }, [showBubble]);

  // Los ojos siguen al cursor. Se actualizan variables CSS para no re-renderizar
  // el componente en cada movimiento del mouse.
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    let raf = 0;
    const onMove = (e) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = mascotRef.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height * 0.45;
        const dx = Math.max(-1, Math.min(1, (e.clientX - cx) / 220));
        const dy = Math.max(-1, Math.min(1, (e.clientY - cy) / 180));
        el.style.setProperty("--look-x", `${(dx * 2.6).toFixed(2)}px`);
        el.style.setProperty("--look-y", `${(dy * 2.1).toFixed(2)}px`);
      });
    };
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(
    () => () => {
      window.clearTimeout(hideTimer.current);
      window.clearTimeout(partyTimer.current);
    },
    []
  );

  function celebrate() {
    showBubble(CLICK_MESSAGES[Math.floor(Math.random() * CLICK_MESSAGES.length)], 3800);
    window.clearTimeout(partyTimer.current);
    if (party) {
      // Reinicia la animación si se hace clic otra vez mientras salta.
      setParty(false);
      requestAnimationFrame(() => setParty(true));
    } else {
      setParty(true);
    }
    partyTimer.current = window.setTimeout(() => setParty(false), 950);
  }

  function onKeyDown(e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      celebrate();
    }
  }

  return (
    <div
      ref={mascotRef}
      className={`mascot ${party ? "celebrate" : ""}`}
      role="button"
      tabIndex={0}
      title="¡Haz clic para saludar!"
      aria-label="Mascota Pujllay. Haz clic para interactuar."
      onClick={celebrate}
      onKeyDown={onKeyDown}
    >
      {party && (
        <div className="mascot-burst" aria-hidden="true">
          {BURST.map((emoji, i) => (
            <span
              key={i}
              style={{
                "--tx": `${[-38, -24, -8, 10, 28, 42][i]}px`,
                "--ty": `${[-44, -56, -50, -58, -45, -38][i]}px`,
                animationDelay: `${i * 0.035}s`,
              }}
            >
              {emoji}
            </span>
          ))}
        </div>
      )}

      <div className={`mascot-bubble ${bubbleOpen ? "open" : ""}`} aria-live="polite">
        {bubble}
      </div>

      <svg viewBox="0 0 120 132" role="presentation" focusable="false">
        <defs>
          <linearGradient id="mascotBody" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#5b8cff" />
            <stop offset=".55" stopColor="#1d3fb5" />
            <stop offset="1" stopColor="#12296f" />
          </linearGradient>
          <linearGradient id="mascotBelly" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fef3c7" />
            <stop offset="1" stopColor="#fbbf24" />
          </linearGradient>
        </defs>

        <ellipse className="mascot-shadow" cx="60" cy="122" rx="30" ry="6" fill="#1d3fb5" />

        <g className="mascot-float">
          <line x1="60" y1="19" x2="60" y2="31" stroke="#12296f" strokeWidth="3" strokeLinecap="round" />
          <circle className="mascot-antenna" cx="60" cy="13" r="6.5" fill="#fcd34d" stroke="#f59e0b" strokeWidth="2" />

          <g className="mascot-star star-one">
            <path d="M22 24l1.8 4.1 4.2.6-3.1 3 .8 4.3-3.7-2-3.7 2 .8-4.3-3.1-3 4.2-.6z" fill="#f59e0b" />
          </g>
          <g className="mascot-star star-two">
            <path d="M99 20l1.3 3 3.2.4-2.3 2.2.6 3.2-2.8-1.5-2.8 1.5.6-3.2-2.3-2.2 3.2-.4z" fill="#38bdf8" />
          </g>

          <rect x="18" y="30" width="84" height="63" rx="22" fill="url(#mascotBody)" stroke="#12296f" strokeWidth="2" />
          <rect x="27" y="40" width="66" height="41" rx="15" fill="#eef4ff" opacity=".97" />

          <g className="mascot-eyes">
            <circle cx="46" cy="58" r="8" fill="#fff" stroke="#12296f" strokeWidth="1.5" />
            <circle cx="74" cy="58" r="8" fill="#fff" stroke="#12296f" strokeWidth="1.5" />
            <g className="mascot-pupils">
              <circle cx="48" cy="59" r="3.5" fill="#18223d" />
              <circle cx="76" cy="59" r="3.5" fill="#18223d" />
              <circle cx="49" cy="57.5" r="1.2" fill="#fff" />
              <circle cx="77" cy="57.5" r="1.2" fill="#fff" />
            </g>
          </g>

          <path d="M52 69 Q60 77 68 69" fill="none" stroke="#18223d" strokeWidth="2.5" strokeLinecap="round" />

          <rect x="30" y="92" width="60" height="24" rx="12" fill="url(#mascotBody)" stroke="#12296f" strokeWidth="2" />
          <circle cx="60" cy="104" r="10" fill="url(#mascotBelly)" stroke="#f59e0b" strokeWidth="2" />
          <path d="M60 98l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.5-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z" fill="#fff" opacity=".92" />

          <g className="mascot-arm">
            <path d="M18 50 Q4 44 8 32" fill="none" stroke="#12296f" strokeWidth="5" strokeLinecap="round" />
            <circle cx="8" cy="29" r="7" fill="#fcd34d" stroke="#f59e0b" strokeWidth="2" />
          </g>

          <path d="M102 50 Q114 56 110 68" fill="none" stroke="#12296f" strokeWidth="5" strokeLinecap="round" />
          <circle cx="109" cy="72" r="7" fill="#7dd3fc" stroke="#0ea5e9" strokeWidth="2" />

          <rect x="35" y="115" width="16" height="7" rx="3.5" fill="#f59e0b" />
          <rect x="69" y="115" width="16" height="7" rx="3.5" fill="#f59e0b" />
        </g>
      </svg>
    </div>
  );
}
