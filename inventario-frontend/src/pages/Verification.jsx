import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { useLoad } from "../hooks.js";

function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayLabel(key) {
  const today = dayKey();
  const d = new Date(`${key}T12:00:00`);
  const fmt = d.toLocaleDateString("es-PE", { weekday: "short", day: "2-digit", month: "short" });
  if (key === today) return `Hoy · ${fmt}`;
  const yesterday = dayKey(new Date(Date.now() - 86400000));
  if (key === yesterday) return `Ayer · ${fmt}`;
  return fmt;
}

function longDate(key) {
  return new Date(`${key}T12:00:00`).toLocaleDateString("es-PE", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric",
  });
}

export default function Verification() {
  const [params] = useSearchParams();
  const [showHistory, setShowHistory] = useState(false);
  const { data, error, reload } = useLoad(
    () => api(showHistory ? "/verification/sessions?all=1" : "/verification/sessions"),
    [showHistory]
  );
  const days = data?.days || [];
  const [selectedDay, setSelectedDay] = useState("");
  const [maxDayButtons, setMaxDayButtons] = useState(14);
  const [sessionId, setSessionId] = useState("");
  const [kitUnitId, setKitUnitId] = useState(params.get("unitId") || "");
  const [expected, setExpected] = useState(null);
  const [imageData, setImageData] = useState(null);
  const [imageName, setImageName] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [result, setResult] = useState(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustments, setAdjustments] = useState({});
  const [applying, setApplying] = useState(false);
  const [applyMsg, setApplyMsg] = useState("");
  const [confirming, setConfirming] = useState(false);
  const imgRef = useRef(null);
  const [imgSize, setImgSize] = useState({ w: 0, h: 0, nw: 0, nh: 0 });
  const [visionHealth, setVisionHealth] = useState(null);
  const [camOn, setCamOn] = useState(false);
  const [camLive, setCamLive] = useState(false);
  const [camMsg, setCamMsg] = useState("");
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const busyRef = useRef(false);

  const daySessions = useMemo(
    () => days.find((d) => d.date === selectedDay)?.sessions || [],
    [days, selectedDay]
  );
  const selectedSession = useMemo(
    () => daySessions.find((s) => String(s.id) === String(sessionId)) || null,
    [daySessions, sessionId]
  );

  useEffect(() => {
    if (!days.length) return;
    const qSession = params.get("sessionId");
    if (qSession) {
      const found = days.find((d) => d.sessions.some((s) => String(s.id) === String(qSession)));
      if (found) {
        const idx = days.indexOf(found);
        setMaxDayButtons((n) => Math.max(n, idx + 1));
        setSelectedDay(found.date);
        setSessionId(qSession);
        const sess = found.sessions.find((s) => String(s.id) === String(qSession));
        if (sess?.kitUnits.length === 1) setKitUnitId(String(sess.kitUnits[0].id));
        return;
      }
    }
    setSelectedDay((prev) => (days.some((d) => d.date === prev) ? prev : days[0].date));
  }, [days]);

  useEffect(() => {
    if (!sessionId) return;
    if (selectedSession?.kitUnits.length === 1) {
      setKitUnitId(String(selectedSession.kitUnits[0].id));
    } else if (!selectedSession || selectedSession.kitUnits.length > 1) {
      setKitUnitId("");
    }
    setResult(null);
    setApplyMsg("");
  }, [sessionId, selectedSession]);

  function resetSelection(key) {
    const idx = days.findIndex((d) => d.date === key);
    if (idx >= 0) setMaxDayButtons((n) => Math.max(n, idx + 1));
    setSelectedDay(key);
    setSessionId("");
    setKitUnitId("");
    setExpected(null);
    setResult(null);
    setMsg("");
    setApplyMsg("");
  }

  useEffect(() => {
    api("/verification/health")
      .then(setVisionHealth)
      .catch(() => setVisionHealth({ ok: false }));
  }, []);

  useEffect(() => {
    if (!kitUnitId) { setExpected(null); return; }
    let alive = true;
    api(`/verification/units/${kitUnitId}/expected`)
      .then((d) => { if (alive) setExpected(d); })
      .catch((e) => { if (alive) setMsg(e.message); });
    return () => { alive = false; };
  }, [kitUnitId]);

  function prepareAdjustments(r) {
    const initial = {};
    for (const s of r.expectedStocks || []) initial[s.pieceId] = 0;
    if (r.mode === "by-class") {
      for (const c of r.comparisons || []) {
        if (c.pieceId != null && c.missing > 0) initial[c.pieceId] = c.missing;
      }
    }
    setAdjustments(initial);
    setAdjustOpen(false);
    setApplyMsg("");
  }

  function showResult(r) {
    setResult(r);
    setMsg("");
    setCamMsg("");
    prepareAdjustments(r);
  }

  function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { setMsg("Selecciona un archivo de imagen válido."); return; }
    if (file.size > 10 * 1024 * 1024) { setMsg("La imagen supera los 10 MB."); return; }
    setMsg("");
    setResult(null);
    setApplyMsg("");
    setImageName(file.name);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    const reader = new FileReader();
    reader.onload = () => setImageData(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  async function analyze(e) {
    e.preventDefault();
    setMsg("");
    if (!imageData) return setMsg("Sube una foto para analizarla.");
    if (!sessionId && !kitUnitId) return setMsg("Elige primero una sesión y el kit usado.");
    setLoading(true);
    try {
      const body = { imageBase64: imageData };
      if (sessionId) body.sessionId = Number(sessionId);
      if (kitUnitId) body.kitUnitId = Number(kitUnitId);
      showResult(await api("/verification/analyze", "POST", body));
    } catch (err) {
      setMsg(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function applyMissing() {
    const targetUnitId = result?.unit?.id ? Number(result.unit.id) : Number(kitUnitId);
    if (!targetUnitId) return setApplyMsg("No se identificó la unidad del kit para actualizar.");
    const list = Object.entries(adjustments)
      .filter(([, q]) => Number(q) > 0)
      .map(([pieceId, quantity]) => ({ pieceId: Number(pieceId), quantity: Number(quantity) }));
    if (!list.length) return setApplyMsg("Marca cuántas piezas faltan antes de actualizar el kit.");
    setApplying(true);
    setApplyMsg("");
    try {
      await api("/verification/apply", "POST", {
        kitUnitId: targetUnitId,
        adjustments: list,
        note: `Faltantes detectados en la verificación de la sesión #${result?.session?.id || sessionId || "?"}`,
      });
      setApplyMsg("Kit actualizado correctamente. El inventario ya refleja las piezas faltantes.");
      setAdjustOpen(false);
      const updated = await api(`/verification/units/${targetUnitId}/expected`);
      setExpected(updated);
    } catch (err) {
      setApplyMsg(err.message);
    } finally {
      setApplying(false);
    }
  }

  async function confirmComplete() {
    const targetUnitId = result?.unit?.id ? Number(result.unit.id) : Number(kitUnitId);
    if (!targetUnitId) return setApplyMsg("No se identificó la unidad del kit para actualizar.");
    setConfirming(true);
    setApplyMsg("");
    try {
      await api("/verification/confirm", "POST", {
        kitUnitId: targetUnitId,
        note: `Verificación por foto: kit completo (${result?.summary?.totalDetected || 0}/${result?.summary?.totalExpected || 0})`,
      });
      setApplyMsg("Kit confirmado como completo. El stock fue devuelto/ajustado al estado esperado.");
      const updated = await api(`/verification/units/${targetUnitId}/expected`);
      setExpected(updated);
    } catch (err) {
      setApplyMsg(err.message);
    } finally {
      setConfirming(false);
    }
  }

  function onImgLoad(e) {
    const el = e.target;
    setImgSize({ w: el.clientWidth, h: el.clientHeight, nw: el.naturalWidth, nh: el.naturalHeight });
  }
  useEffect(() => {
    function onResize() {
      const el = imgRef.current;
      if (el) setImgSize({ w: el.clientWidth, h: el.clientHeight, nw: el.naturalWidth, nh: el.naturalHeight });
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function drawBoxes(canvas, preds) {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 3;
    ctx.font = "bold 14px sans-serif";
    for (const p of preds || []) {
      const x1 = p.x - p.width / 2;
      const y1 = p.y - p.height / 2;
      ctx.strokeStyle = "#22c55e";
      ctx.strokeRect(x1, y1, p.width, p.height);
      const label = `${p.class} ${Math.round(p.confidence * 100)}%`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(x1, Math.max(0, y1 - 20), tw + 10, 20);
      ctx.fillStyle = "#052e16";
      ctx.fillText(label, x1 + 5, Math.max(14, y1 - 5));
    }
  }

  async function analyzeFrame() {
    if (busyRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;
    busyRef.current = true;
    try {
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      const body = { imageBase64: dataUrl };
      if (sessionId) body.sessionId = Number(sessionId);
      if (kitUnitId) body.kitUnitId = Number(kitUnitId);
      if (!sessionId && !kitUnitId) { setCamMsg("Elige primero una sesión y el kit usado."); return; }
      const r = await api("/verification/analyze", "POST", body);
      showResult(r);
      drawBoxes(canvas, r.predictions);
    } catch (err) {
      setCamMsg(err.message);
    } finally {
      busyRef.current = false;
    }
  }

  async function startCamera() {
    setCamMsg("");
    if (!navigator.mediaDevices?.getUserMedia) {
      return setCamMsg("Tu navegador no admite cámara. Usa Chrome o Edge en http://localhost.");
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCamOn(true);
      setResult(null);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (err) {
      setCamMsg(`No se pudo abrir la cámara: ${err.message}`);
    }
  }

  function stopCamera() {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    setCamLive(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamOn(false);
    if (canvasRef.current) canvasRef.current.getContext("2d").clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
  }

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (camOn && camLive) {
      analyzeFrame();
      timerRef.current = setInterval(analyzeFrame, 1500);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [camOn, camLive, sessionId, kitUnitId]);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
  }, []);

  const showKitPicker = selectedSession && selectedSession.kitUnits.length > 1;
  const missingTotal = result?.summary?.missingTotal || 0;
  const targetUnitId = result?.unit?.id ? Number(result.unit.id) : Number(kitUnitId) || null;
  const expectedTotal = (expected?.stocks || []).reduce((a, s) => a + s.expected, 0);
  const stockRows = result?.expectedStocks?.length ? result.expectedStocks : (expected?.stocks || []);

  return (
    <>
      <h1>📷 Verificación de las sesiones de hoy</h1>
      <p className="hint">
        Primero elige la sesión de hoy y el kit usado; verás las piezas que debe traer. Después toma una foto o activa
        la cámara: el modelo marca con un recuadro cada pieza detectada y compara el total con la receta. Solo al final,
        si falta algo, registrarás los faltantes en el kit.
      </p>

      <div className="card accent">
        <h2>Estado del modelo <code>best.pt</code></h2>
        {visionHealth === null && <p className="hint">Comprobando el servicio de visión...</p>}
        {visionHealth?.ok && (
          <p className="okmsg">
            <b>Servicio activo.</b> Modelo <code>{visionHealth.model}</code> en <code>{visionHealth.url}</code>.
          </p>
        )}
        {visionHealth && !visionHealth.ok && (
          <>
            <p className="error"><b>Servicio detenido.</b> {visionHealth.error}</p>
            <p className="hint">
              Abre <code>inventario-backend\vision\iniciar.bat</code> con doble clic y deja la ventana abierta hasta
              que aparezca <code>Running on http://127.0.0.1:5001</code>. Luego pulsa{" "}
              <button type="button" className="ghost sm" onClick={() => api("/verification/health").then(setVisionHealth).catch(() => setVisionHealth({ ok: false }))}>Reintentar</button>.
            </p>
          </>
        )}
      </div>

      {error && <p className="error">{error}</p>}
      {msg && <p className="error">{msg}</p>}

      <div className="card accent">
        <h2>1. Elige la sesión de hoy</h2>
        {days.length === 0 && !error && (
          <p className="hint">
            Hoy no se registraron sesiones con kits ({longDate(dayKey())}). Si deseas revisar otra fecha, pulsa
            «Ver días anteriores».
          </p>
        )}
        {days.length > 0 && (
          <>
            {showHistory && (
              <>
                <p className="hint">Selecciona un día para ver únicamente sus sesiones:</p>
                <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
                  {days.slice(0, maxDayButtons).map((d) => (
                    <button
                      key={d.date}
                      type="button"
                      className={d.date === selectedDay ? "btn active" : "ghost"}
                      onClick={() => resetSelection(d.date)}
                    >
                      {dayLabel(d.date)} · {d.sessions.length} {d.sessions.length === 1 ? "sesión" : "sesiones"}
                    </button>
                  ))}
                  {days.length > maxDayButtons && (
                    <button type="button" className="ghost sm" onClick={() => setMaxDayButtons((n) => n + 14)}>
                      Ver más días ({days.length - maxDayButtons})
                    </button>
                  )}
                  <input
                    type="date"
                    aria-label="Ir a un día"
                    value=""
                    onChange={(e) => {
                      const key = e.target.value;
                      if (!key) return;
                      if (days.some((d) => d.date === key)) resetSelection(key);
                      else setMsg(`No hay sesiones con kits el ${key}.`);
                    }}
                  />
                </div>
              </>
            )}

            <h3 style={{ marginTop: 16 }}>
              {showHistory ? longDate(selectedDay) : `Sesiones de hoy · ${longDate(dayKey())}`}
            </h3>
            <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
              {daySessions.map((s) => (
                <label
                  key={s.id}
                  className={`card sm ${String(s.id) === String(sessionId) ? "accent" : ""}`}
                  style={{ flex: "1 1 240px", cursor: "pointer", margin: 0 }}
                >
                  <div className="row">
                    <input
                      type="radio"
                      name="session"
                      checked={String(s.id) === String(sessionId)}
                      onChange={() => setSessionId(String(s.id))}
                    />
                    <b>Sesión #{s.id}</b>
                    <span className={`badge ${s.status === "CLOSED" ? "green" : "orange"}`}>
                      {s.status === "CLOSED" ? "Cerrada" : "Abierta"}
                    </span>
                  </div>
                  <div>{s.school?.name}</div>
                  {s.createdBy?.name && <div className="hint">Registrada por: {s.createdBy.name}</div>}
                  <div className="hint">
                    Kits: {s.kitUnits.map((u) => `${u.kitName} (${u.code})${u.suggested ? " · sin unidad asignada" : ""}`).join(", ")}
                  </div>
                </label>
              ))}
            </div>

            {showKitPicker && (
              <label className="inline" style={{ minWidth: 240, marginTop: 12 }}>
                Unidad del kit
                <select value={kitUnitId} onChange={(e) => { setKitUnitId(e.target.value); setResult(null); setExpected(null); }}>
                  <option value="">Elige la unidad...</option>
                  {selectedSession.kitUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.kitName} — {u.code}{u.suggested ? " (sugerida)" : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p className="hint">
              <button type="button" className="ghost sm" onClick={reload}>Actualizar sesiones</button>{" "}
              <button type="button" className="ghost sm" onClick={() => setShowHistory((v) => !v)}>
                {showHistory ? "Volver a solo hoy" : "Ver días anteriores"}
              </button>
            </p>
          </>
        )}
      </div>

      {expected && (
        <div className="card">
          <h2>2. Piezas que trae el kit</h2>
          <p className="hint">
            <b>{expected.kit?.name}</b> · {expected.code} ·{" "}
            <b>{expectedTotal} {expectedTotal === 1 ? "pieza esperada" : "piezas esperadas"}</b>
          </p>
          <table>
            <thead><tr><th>Pieza</th><th>Debe tener</th><th>Tiene ahora</th></tr></thead>
            <tbody>
              {expected.stocks.map((s) => (
                <tr key={s.pieceId} className={s.current < s.expected ? "warn" : ""}>
                  <td>{s.name}</td><td>{s.expected}</td><td>{s.current}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <h2>3. Toma la foto o usa la cámara</h2>
        <p className="hint">
          Las piezas detectadas se marcan con un <b>recuadro verde</b> sobre la imagen o la cámara.
        </p>
        <form onSubmit={analyze}>
          <div className="row">
            <input type="file" accept="image/*" capture="environment" onChange={onFile} />
            {imageName && <span className="hint">{imageName}</span>}
          </div>
          {previewUrl && (
            <div className="verify-preview">
              <div className="verify-image-wrap">
                <img ref={imgRef} src={previewUrl} alt="Piezas a verificar" onLoad={onImgLoad} />
                {result?.predictions?.map((p, i) => {
                  if (!imgSize.nw || !imgSize.nh) return null;
                  const sx = imgSize.w / imgSize.nw;
                  const sy = imgSize.h / imgSize.nh;
                  return (
                    <div
                      key={i}
                      className="verify-box"
                      style={{
                        left: (p.x - p.width / 2) * sx,
                        top: (p.y - p.height / 2) * sy,
                        width: p.width * sx,
                        height: p.height * sy,
                      }}
                      title={`${p.class} (${Math.round(p.confidence * 100)}%)`}
                    >
                      <span>{p.class} {Math.round(p.confidence * 100)}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button disabled={loading || !imageData || (!sessionId && !kitUnitId)}>
              {loading ? "Analizando..." : "Analizar foto"}
            </button>
            {result && <span className="hint">Modelo: {result.model} · confianza ≥ {Math.round(result.confidence * 100)}%</span>}
          </div>
        </form>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--line, #e5e7eb)" }}>
          <h3>Cámara en tiempo real</h3>
          <p className="hint">
            Coloca las piezas sobre una superficie clara y apunta la cámara. Abre la aplicación en{" "}
            <code>http://localhost</code> o HTTPS y permite el acceso cuando el navegador lo solicite.
          </p>
          {camMsg && <p className="error">{camMsg}</p>}
          <div className="row">
            {!camOn ? (
              <button type="button" onClick={startCamera} disabled={visionHealth && !visionHealth.ok}>Activar cámara</button>
            ) : (
              <>
                <button type="button" onClick={() => setCamLive((v) => !v)} disabled={!sessionId && !kitUnitId}>
                  {camLive ? "Pausar análisis en vivo" : "Analizar en vivo"}
                </button>
                <button type="button" onClick={analyzeFrame} disabled={!sessionId && !kitUnitId}>Capturar y analizar</button>
                <button type="button" className="ghost" onClick={stopCamera}>Cerrar cámara</button>
              </>
            )}
          </div>
          {camOn && (
            <div className="verify-preview" style={{ maxWidth: 640, marginTop: 12 }}>
              <div className="verify-image-wrap" style={{ position: "relative" }}>
                <video ref={videoRef} playsInline muted autoPlay style={{ width: "100%", display: "block", borderRadius: 8 }} />
                <canvas ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
              </div>
            </div>
          )}
          {camOn && !sessionId && !kitUnitId && (
            <p className="hint">Selecciona una sesión de hoy y el kit para comparar el conteo.</p>
          )}
          {camOn && camLive && <p className="hint">Analizando cada 1,5 s. Los recuadros verdes indican piezas detectadas.</p>}
        </div>
      </div>

      {result && (
        <div className={`card ${result.summary?.complete ? "okcard" : "warncard"}`}>
          <h2 style={{ marginTop: 0 }}>4. Resultado final</h2>
          <p style={{ fontSize: 18, marginBottom: 6 }}>
            <b>Total esperado:</b> {result.summary?.totalExpected} piezas ·{" "}
            <b>Total detectado en la foto:</b> {result.summary?.totalDetected} piezas
          </p>
          <p>
            {result.summary?.complete ? (
              <b className="okmsg" style={{ display: "inline-block" }}>
                ✅ Coincide ({result.summary?.totalDetected}/{result.summary?.totalExpected}). El kit está completo.
              </b>
            ) : (
              <b className="error" style={{ display: "inline-block" }}>
                ⚠️ No coincide: faltan {missingTotal} {missingTotal === 1 ? "pieza" : "piezas"} ({result.summary?.totalDetected} detectadas de {result.summary?.totalExpected} esperadas).
              </b>
            )}
          </p>
          {result.session && <p className="hint">Sesión #{result.session.id} · {result.session.school?.name}</p>}
          {result.unit && <p className="hint">Kit: <b>{result.unit.kit?.name}</b> {result.unit.code ? `(${result.unit.code})` : ""}</p>}

          {stockRows.length > 0 && (
            <table style={{ marginTop: 10 }}>
              <thead>
                <tr>
                  <th>Pieza</th>
                  <th>Esperado</th>
                  <th>Tiene ahora</th>
                  {result.mode === "by-class" && <th>Detectado</th>}
                </tr>
              </thead>
              <tbody>
                {stockRows.map((s) => {
                  const comp = (result.comparisons || []).find((c) => c.pieceId === s.pieceId);
                  return (
                    <tr key={s.pieceId} className={s.current < s.expected ? "warn" : ""}>
                      <td>{s.name}</td>
                      <td>{s.expected}</td>
                      <td>{s.current}</td>
                      {result.mode === "by-class" && <td>{comp ? comp.detected : "—"}</td>}
                    </tr>
                  );
                })}
                <tr>
                  <td><b>Total</b></td>
                  <td><b>{result.summary?.totalExpected}</b></td>
                  <td><b>{stockRows.reduce((a, s) => a + s.current, 0)}</b></td>
                  {result.mode === "by-class" && <td><b>{result.summary?.totalDetected}</b></td>}
                </tr>
              </tbody>
            </table>
          )}

          {result.summary?.complete && targetUnitId && !applyMsg && (
            <div style={{ marginTop: 14 }}>
              <button type="button" disabled={confirming} onClick={confirmComplete}>
                {confirming ? "Actualizando..." : "Confirmar kit completo y devolver al stock"}
              </button>
              <p className="hint" style={{ marginTop: 8 }}>
                Esto marcará el kit como completo y dejará su stock en la cantidad esperada.
              </p>
            </div>
          )}

          {missingTotal > 0 && targetUnitId && !applyMsg && (
            <div style={{ marginTop: 14 }}>
              {!adjustOpen ? (
                <button type="button" onClick={() => setAdjustOpen(true)}>Registrar faltantes en el kit</button>
              ) : (
                <div style={{ marginTop: 8 }}>
                  <p className="hint">
                    El modelo cuenta el total de piezas, pero no distingue el tipo. Marca cuántas unidades de cada pieza faltan para descontarlas del kit:
                  </p>
                  <table>
                    <thead><tr><th>Pieza</th><th>Debe tener</th><th>Tiene ahora</th><th>Faltan</th></tr></thead>
                    <tbody>
                      {stockRows.map((s) => (
                        <tr key={s.pieceId}>
                          <td>{s.name}</td>
                          <td>{s.expected}</td>
                          <td>{s.current}</td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max={s.current}
                              style={{ width: 80 }}
                              value={adjustments[s.pieceId] ?? 0}
                              onChange={(e) => setAdjustments({ ...adjustments, [s.pieceId]: Number(e.target.value) })}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="row" style={{ marginTop: 10 }}>
                    <button type="button" disabled={applying} onClick={applyMissing}>
                      {applying ? "Actualizando..." : "Actualizar kit con faltantes"}
                    </button>
                    <button type="button" className="ghost" onClick={() => setAdjustOpen(false)}>Cancelar</button>
                    <span className="hint">Total marcado: {Object.values(adjustments).reduce((a, b) => a + Number(b || 0), 0)}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {applyMsg && <p className={applyMsg.startsWith("Kit actualizado") || applyMsg.startsWith("Kit confirmado") ? "okmsg" : "error"}>{applyMsg}</p>}

          {result.detected?.length > 0 && (
            <p className="hint" style={{ marginTop: 10 }}>
              Detecciones: {result.detected.map((d) => `${d.name} × ${d.count}`).join(", ")}
            </p>
          )}
          {result.unit?.id && (
            <p className="hint" style={{ marginTop: 6 }}>
              <Link to={`/units/${result.unit.id}`}>Abrir ficha del kit {result.unit.code}</Link>
            </p>
          )}
        </div>
      )}
    </>
  );
}
