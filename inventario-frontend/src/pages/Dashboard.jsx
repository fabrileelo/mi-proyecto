import { Link } from "react-router-dom";
import { api } from "../api.js";
import { useLoad } from "../hooks.js";
import CountUp from "../components/CountUp.jsx";

const fmt = (value) => Number(value || 0).toLocaleString("es-PE");
const pct = (value, total) =>
  total > 0 ? Number(((Number(value || 0) / total) * 100).toFixed(1)) : 0;
const pctText = (value, total) => `${pct(value, total)}%`;
const countLabel = (value, singular, plural) => `${fmt(value)} ${value === 1 ? singular : plural}`;
const fmtDate = (iso) => {
  if (!iso) return "—";
  const raw = String(iso);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T12:00:00`) : new Date(raw);
  return date.toLocaleDateString("es-PE", { day: "2-digit", month: "short" });
};

function Bars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (rows.length === 0) return <p className="hint">Sin datos todavía</p>;
  return rows.map((r) => (
    <div className="bar" key={r.name}>
      <span className="bl" title={r.name}>{r.name}</span>
      <div className="bt"><div className="bf" style={{ width: `${(r.count / max) * 100}%` }} /></div>
      <span className="bv">{r.count}</span>
    </div>
  ));
}

function Stat({ icon, value, label, note, tone = "blue" }) {
  return (
    <div className={`stat dash-stat ${tone}`}>
      <span className="stat-ico">{icon}</span>
      <b><CountUp value={Number(value) || 0} /></b>
      <span>{label}</span>
      {note && <small>{note}</small>}
    </div>
  );
}

function Donut({ data, centerLabel }) {
  const total = data.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  let cursor = 0;

  return (
    <div className="donut-wrap">
      <div className="donut">
        <svg
          viewBox="0 0 120 120"
          role="img"
          aria-label={`${centerLabel}: ${data
            .map((item) => `${item.label} ${item.value} (${pctText(item.value, total)})`)
            .join(", ")}`}
        >
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#edf1fb" strokeWidth="16" />
          {data.map((item) => {
            const value = Number(item.value) || 0;
            const length = total > 0 ? (value / total) * circumference : 0;
            const segment = value > 0 ? (
              <circle
                key={item.label}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth="16"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-cursor}
                transform="rotate(-90 60 60)"
              >
                <title>{`${item.label}: ${fmt(value)}`}</title>
              </circle>
            ) : null;
            cursor += length;
            return segment;
          })}
          <text x="60" y="57" textAnchor="middle" className="donut-value">{fmt(total)}</text>
          <text x="60" y="72" textAnchor="middle" className="donut-label">{centerLabel}</text>
        </svg>
      </div>
      <div className="donut-legend">
        {data.map((item) => {
          const value = Number(item.value) || 0;
          return (
            <div className="legend-row" key={item.label}>
              <span className="legend-dot" style={{ background: item.color }} />
              <span className="legend-name">{item.label}</span>
              <b>{fmt(value)}</b>
              <span className="legend-pct">{pctText(value, total)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DonutCard({ title, subtitle, icon, data, centerLabel, highlight, note, to, linkLabel }) {
  return (
    <article className="card donut-card">
      <div className="donut-head">
        <div>
          <h2>{title}</h2>
          <p className="hint">{subtitle}</p>
        </div>
        <span className="chart-icon">{icon}</span>
      </div>
      <Donut data={data} centerLabel={centerLabel} />
      <div className="donut-highlight" style={{ "--highlight": highlight.color }}>
        <div className="highlight-top">
          <b>{highlight.value}%</b>
          <span>{highlight.label}</span>
        </div>
        <div className="highlight-meter" aria-hidden="true">
          <i style={{ width: `${Math.max(0, Math.min(100, highlight.value))}%` }} />
        </div>
        <small>{note}</small>
      </div>
      <Link className="chart-link" to={to}>{linkLabel} →</Link>
    </article>
  );
}

function AlertCard({ alert }) {
  return (
    <Link className={`alert-card ${alert.tone}`} to={alert.to}>
      <span className="alert-ico">{alert.icon}</span>
      <span className="alert-copy">
        <b>{alert.title}</b>
        <small>{alert.detail}</small>
      </span>
      <span className="alert-go">{alert.action} →</span>
    </Link>
  );
}

const TIPO = { DANO: "Daño", PERDIDA: "Pérdida" };

export default function Dashboard() {
  const { data: d, error, reload } = useLoad(() => api("/stats/summary"), []);

  if (error) return <p className="error">{error}</p>;
  if (!d) return <p className="hint">Cargando estadísticas…</p>;

  const t = d.totals;
  const alerts = d.alerts || [];
  const maxDay = Math.max(1, ...d.sessionsPerDay.map((x) => x.count));
  const movementTotal = d.movementTotals.consumo + d.movementTotals.dano + d.movementTotals.perdida;
  const kitTotal = Object.values(d.unitsByStatus).reduce((sum, value) => sum + value, 0);
  const attentionUnits = t.attentionUnits ?? (d.unitsByStatus.INCOMPLETE + d.unitsByStatus.REPAIR);
  const loanTotal = d.loans.total ?? (d.loans.active + d.loans.returned);
  const openSessions = t.openSessions || 0;
  const closedSessions = Math.max(0, t.sessions - openSessions);
  const stockHealth = d.stockHealth || {
    normal: Math.max(0, t.pieces - d.lowStock.length),
    low: Math.max(0, d.lowStock.length - (d.outOfStockCount || 0)),
    out: d.outOfStockCount || 0,
  };

  const kitCompleteRate = pct(d.unitsByStatus.COMPLETE, kitTotal);
  const kitAvailabilityRate = pct(d.unitsAvailable, kitTotal);
  const overdueRate = pct(d.loans.overdue, loanTotal);
  const returnedRate = pct(d.loans.returned, loanTotal);
  const consumptionRate = pct(d.movementTotals.consumo, movementTotal);
  const openRate = pct(openSessions, t.sessions);
  const stockTotal = stockHealth.normal + stockHealth.low + stockHealth.out || t.pieces;
  const avgPerDay = d.sessionsPerDay.length
    ? (d.sessionsPerDay.reduce((sum, item) => sum + item.count, 0) / d.sessionsPerDay.length).toFixed(1)
    : "0.0";

  const dateLabel = new Date().toLocaleDateString("es-PE", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const updatedLabel = d.generatedAt
    ? new Date(d.generatedAt).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })
    : "";

  const kitsData = [
    { label: "Completos", value: d.unitsByStatus.COMPLETE, color: "#16a34a" },
    { label: "Incompletos", value: d.unitsByStatus.INCOMPLETE, color: "#e11d48" },
    { label: "En reparación", value: d.unitsByStatus.REPAIR, color: "#f59e0b" },
  ];
  const loansData = [
    { label: "Al día", value: d.loans.onTime, color: "#1d3fb5" },
    { label: "Vencidos", value: d.loans.overdue, color: "#e11d48" },
    { label: "Devueltos", value: d.loans.returned, color: "#94a3b8" },
  ];
  const movementData = [
    { label: "Consumo", value: d.movementTotals.consumo, color: "#38bdf8" },
    { label: "Daños", value: d.movementTotals.dano, color: "#f59e0b" },
    { label: "Pérdidas", value: d.movementTotals.perdida, color: "#e11d48" },
  ];
  const sessionsData = [
    { label: "Abiertas", value: openSessions, color: "#38bdf8" },
    { label: "Finalizadas", value: closedSessions, color: "#1d3fb5" },
  ];

  return (
    <div className="dashboard">
      <section className="dash-hero">
        <div className="dash-hero-copy">
          <span className="dash-eyebrow">Panel de control</span>
          <h1>Estadísticas</h1>
          <p>Inventario, préstamos y sesiones en un solo vistazo.</p>
          <div className="hero-chips">
            <span>📦 <b>{fmt(t.pieces)}</b> productos</span>
            <span>🧰 <b>{fmt(t.kitUnits)}</b> kits</span>
            <span>🏫 <b>{fmt(t.schools)}</b> colegios</span>
          </div>
        </div>
        <div className="dash-hero-side">
          <span className="live-pill"><i /> Datos reales</span>
          <span className="hero-date">{dateLabel}</span>
          <button type="button" className="ghost sm hero-refresh" onClick={reload}>↻ Actualizar</button>
          {updatedLabel && <small className="hero-updated">Actualizado a las {updatedLabel}</small>}
        </div>
      </section>

      <section className="dash-section charts-first">
        <div className="section-head">
          <div>
            <span className="section-kicker">Visualización</span>
            <h2>Distribución porcentual</h2>
          </div>
          <span className="hint">Porcentajes calculados en tiempo real</span>
        </div>
        <div className="chart-grid chart-grid-top">
          <DonutCard
            title="Estado de los kits"
            subtitle="Kits físicos por estado"
            icon="🧰"
            data={kitsData}
            centerLabel="kits"
            highlight={{ value: kitCompleteRate, label: "completos", color: "#16a34a" }}
            note={`${countLabel(attentionUnits, "requiere", "requieren")} atención · ${kitAvailabilityRate}% disponibles`}
            to="/items"
            linkLabel="Ver inventario"
          />
          <DonutCard
            title="Préstamos"
            subtitle="Al día, vencidos y devueltos"
            icon="🤝"
            data={loansData}
            centerLabel="préstamos"
            highlight={{ value: overdueRate, label: "vencidos", color: "#e11d48" }}
            note={`${d.loans.active} activos · ${returnedRate}% devueltos`}
            to="/loans"
            linkLabel="Ver préstamos"
          />
          <DonutCard
            title="Movimientos de piezas"
            subtitle="Consumo, daños y pérdidas"
            icon="📊"
            data={movementData}
            centerLabel="piezas"
            highlight={{ value: consumptionRate, label: "es consumo", color: "#38bdf8" }}
            note={`${fmt(movementTotal)} piezas registradas en total`}
            to="/sessions"
            linkLabel="Ver historial"
          />
          <DonutCard
            title="Sesiones"
            subtitle="Abiertas y finalizadas"
            icon="📅"
            data={sessionsData}
            centerLabel="sesiones"
            highlight={{ value: openRate, label: "abiertas", color: "#38bdf8" }}
            note={`${countLabel(openSessions, "abierta", "abiertas")} · ${countLabel(closedSessions, "finalizada", "finalizadas")}`}
            to="/sessions"
            linkLabel="Ver historial"
          />
        </div>
      </section>

      <section className="dash-section">
        <div className="section-head">
          <div>
            <span className="section-kicker">Resumen</span>
            <h2>Indicadores generales</h2>
          </div>
          <span className="hint">8 datos clave de la operación</span>
        </div>
        <div className="stats dash-stats">
          <Stat
            icon="📅"
            label="Sesiones hoy"
            value={d.sessionsToday}
            note={`${fmt(t.sessions)} en total · ${countLabel(openSessions, "abierta", "abiertas")}`}
            tone="blue"
          />
          <Stat
            icon="🤝"
            label="Préstamos activos"
            value={d.loans.active}
            note={`${countLabel(d.loans.overdue, "vencido", "vencidos")} · ${countLabel(d.loans.returned, "devuelto", "devueltos")}`}
            tone={d.loans.overdue ? "red" : "blue"}
          />
          <Stat
            icon="✅"
            label="Kits disponibles"
            value={d.unitsAvailable}
            note={`${kitAvailabilityRate}% de ${fmt(kitTotal)} kits`}
            tone="green"
          />
          <Stat
            icon="⚠️"
            label="Alertas activas"
            value={alerts.length}
            note={alerts.length ? "Requieren revisión" : "Todo en orden"}
            tone={alerts.length ? "red" : "green"}
          />
          <Stat
            icon="🎒"
            label="Alumnos"
            value={t.students}
            note={`${fmt(t.groups)} grupos registrados`}
            tone="violet"
          />
          <Stat
            icon="📦"
            label="Productos"
            value={t.pieces}
            note={`${fmt(t.kits)} tipos de kit`}
            tone="orange"
          />
          <Stat
            icon="📉"
            label="Stock bajo"
            value={d.lowStock.length}
            note={`${pctText(stockHealth.normal, stockTotal)} saludable · ${countLabel(stockHealth.out, "agotado", "agotados")}`}
            tone={stockHealth.out ? "red" : "orange"}
          />
          <Stat
            icon="📈"
            label="Movimientos"
            value={movementTotal}
            note={movementTotal ? `${consumptionRate}% son consumo` : "Sin movimientos registrados"}
            tone="violet"
          />
        </div>
      </section>

      <section className="dash-section">
        <div className="section-head">
          <div>
            <span className="section-kicker">Atención</span>
            <h2>Alertas del sistema</h2>
          </div>
          <span className={`badge ${alerts.length ? "red" : "green"}`}>
            {alerts.length ? `${alerts.length} activa${alerts.length === 1 ? "" : "s"}` : "Sin alertas"}
          </span>
        </div>
        {alerts.length > 0 ? (
          <div className="alert-grid">
            {alerts.map((alert) => <AlertCard key={alert.id} alert={alert} />)}
          </div>
        ) : (
          <div className="alert-card ok">
            <span className="alert-ico">✅</span>
            <span className="alert-copy">
              <b>Todo está en orden</b>
              <small>No hay préstamos vencidos, productos sin stock ni kits incompletos.</small>
            </span>
          </div>
        )}
      </section>

      <div className="dash-three">
        <section className="card activity-card">
          <div className="card-head">
            <div>
              <h2>Sesiones por día</h2>
              <p className="hint">Últimos 14 días</p>
            </div>
            <span className="badge green">{fmt(d.sessionsLast7)} en 7 días</span>
          </div>
          <div className="cols">
            {d.sessionsPerDay.map((x, index) => (
              <div className="col" key={x.date} title={`${fmtDate(x.date)}: ${x.count} sesión${x.count === 1 ? "" : "es"}`}>
                <span className="cv">{x.count || ""}</span>
                <div
                  className={`cf ${index === d.sessionsPerDay.length - 1 ? "today" : ""}`}
                  style={{ height: `${(x.count / maxDay) * 100}%` }}
                />
                <span className="cl">{x.date.slice(8)}</span>
              </div>
            ))}
          </div>
          <div className="chart-foot">
            <span>Hoy: <b>{fmt(d.sessionsToday)}</b></span>
            <span>Total: <b>{fmt(t.sessions)}</b></span>
            <span>Abiertas: <b>{fmt(t.openSessions)}</b></span>
            <span>Promedio: <b>{avgPerDay}</b>/día</span>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Más usados</h2>
              <p className="hint">Kits y productos</p>
            </div>
            <span className="chart-icon small">⭐</span>
          </div>
          <Bars rows={d.topUsed} />
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h2>Por colegio</h2>
              <p className="hint">Sesiones en 14 días</p>
            </div>
            <span className="chart-icon small">🏫</span>
          </div>
          <Bars rows={d.bySchool} />
        </section>
      </div>

      <div className="dash-two lower">
        <section className="card table-card">
          <div className="card-head">
            <div>
              <h2>Stock bajo</h2>
              <p className="hint">Productos en su mínimo o por debajo</p>
            </div>
            <span className={`badge ${d.lowStock.length ? "red" : "green"}`}>{d.lowStock.length}</span>
          </div>
          {d.lowStock.length > 0 ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Pieza</th><th>Stock</th><th>Mínimo</th><th>Falta</th></tr></thead>
                <tbody>
                  {d.lowStock.map((i) => (
                    <tr key={i.id} className={i.stock <= 0 ? "stock-out" : "warn"}>
                      <td>{i.name}</td>
                      <td><b>{i.stock}</b></td>
                      <td>{i.minStock}</td>
                      <td>{Math.max(0, i.minStock - i.stock)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-state">✅ No hay productos con stock bajo.</p>
          )}
        </section>

        <section className="card table-card">
          <div className="card-head">
            <div>
              <h2>Piezas que más se gastan</h2>
              <p className="hint">Consumo, daños y pérdidas acumulados</p>
            </div>
            <span className="chart-icon small">🔎</span>
          </div>
          {d.topConsumed.length > 0 ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Pieza</th><th>Consumo</th><th>Daño</th><th>Pérdida</th><th>Total</th></tr></thead>
                <tbody>
                  {d.topConsumed.map((p) => (
                    <tr key={p.itemId}>
                      <td>{p.name}</td>
                      <td>{p.consumo}</td>
                      <td>{p.dano}</td>
                      <td>{p.perdida}</td>
                      <td><b>{p.total}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty-state">Aún no se han registrado gastos.</p>
          )}
        </section>
      </div>

      <section className="card table-card">
        <div className="card-head">
          <div>
            <h2>Últimos daños y pérdidas</h2>
            <p className="hint">Los 10 registros más recientes</p>
          </div>
          <span className={`badge ${d.recentLosses.length ? "orange" : "green"}`}>{d.recentLosses.length}</span>
        </div>
        {d.recentLosses.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Fecha</th><th>Pieza</th><th>Cant.</th><th>Tipo</th><th>Kit</th><th>Motivo</th><th>Registró</th></tr></thead>
              <tbody>
                {d.recentLosses.map((m) => (
                  <tr key={m.id}>
                    <td>{fmtDate(m.date)}</td>
                    <td>{m.piece}</td>
                    <td>{m.quantity}</td>
                    <td>{TIPO[m.type]}</td>
                    <td>{m.kit || "—"}</td>
                    <td>{m.reason || "—"}</td>
                    <td>{m.user || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-state">Sin daños ni pérdidas registrados.</p>
        )}
      </section>

      <p className="hint dashboard-note">
        Los informes diarios los generan los docentes y encargados desde su registro del día.
      </p>
    </div>
  );
}
