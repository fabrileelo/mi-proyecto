const API = import.meta.env.VITE_API_URL || "http://localhost:3000";

let tokens = JSON.parse(localStorage.getItem("tokens") || "null");

export function setTokens(t) {
  tokens = t;
  if (t) localStorage.setItem("tokens", JSON.stringify(t));
  else localStorage.removeItem("tokens");
}

// Hace la petición; si el token venció, lo renueva solo una vez
async function request(path, opts = {}, retry = true) {
  const res = await fetch(API + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(tokens && { Authorization: `Bearer ${tokens.accessToken}` }),
      ...opts.headers,
    },
  });

  if (res.status === 401 && retry && tokens?.refreshToken && !path.startsWith("/auth/")) {
    const r = await fetch(API + "/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: tokens.refreshToken }),
    });
    if (r.ok) {
      setTokens(await r.json());
      return request(path, opts, false);
    }
    setTokens(null);
    localStorage.removeItem("user");
    window.location.assign("/login");
  }
  return res;
}

export async function api(path, method = "GET", body) {
  let res;
  try {
    res = await request(path, {
      method,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch (e) {
    throw new Error("No se pudo conectar con el servidor. Revisa VITE_API_URL.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Error en el servidor");
    err.status = res.status;
    throw err;
  }
  return data;
}

// Borra pidiendo confirmación; si hay historial (409) pregunta si se borra todo
export async function deleteConfirm(path, nombre) {
  if (!window.confirm(`¿Eliminar "${nombre}"?`)) return false;
  try {
    await api(path, "DELETE");
    return true;
  } catch (e) {
    if (e.status === 409) {
      if (!window.confirm(e.message + "\n\n¿Eliminar de todos modos?")) return false;
      await api(path + "?force=true", "DELETE");
      return true;
    }
    throw e;
  }
}

// Descarga un PDF con el token y devuelve una URL temporal
export async function fetchPdf(path) {
  const res = await request(path);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "No se pudo generar el informe");
  }
  return URL.createObjectURL(await res.blob());
}
