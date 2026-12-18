import { createContext, useContext, useState } from "react";
import { api, setTokens } from "./api.js";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("user") || "null"));

  async function login(email, password) {
    const d = await api("/auth/login", "POST", { email, password });
    setTokens({ accessToken: d.accessToken, refreshToken: d.refreshToken });
    localStorage.setItem("user", JSON.stringify(d.user));
    setUser(d.user);
  }

  function logout() {
    setTokens(null);
    localStorage.removeItem("user");
    setUser(null);
  }

  const canEdit = !!user && ["ADMIN", "ENCARGADO"].includes(user.role);
  return <Ctx.Provider value={{ user, login, logout, canEdit }}>{children}</Ctx.Provider>;
}
