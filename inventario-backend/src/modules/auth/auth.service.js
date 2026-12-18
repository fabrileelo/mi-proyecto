const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const prisma = require("../../config/db");
const { AppError } = require("../../shared/errors");

function firmar(user) {
  const payload = { id: user.id, role: user.role, organizationId: user.organizationId };
  return {
    accessToken: jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "15m" }),
    refreshToken: jwt.sign(payload, process.env.JWT_REFRESH_SECRET, { expiresIn: "7d" }),
  };
}

async function register({ organizationId, name, email, password, role }) {
  const existe = await prisma.user.findUnique({ where: { email } });
  if (existe) throw new AppError("Ese correo ya está registrado", 409);
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { organizationId, name, email, passwordHash, role },
  });
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

async function login({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.active) throw new AppError("Credenciales incorrectas", 401);
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) throw new AppError("Credenciales incorrectas", 401);
  return {
    user: { id: user.id, name: user.name, role: user.role, organizationId: user.organizationId },
    ...firmar(user),
  };
}

async function refresh(refreshToken) {
  try {
    const data = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const user = await prisma.user.findUnique({ where: { id: data.id } });
    if (!user || !user.active) throw new Error();
    return firmar(user);
  } catch {
    throw new AppError("Refresh token inválido", 401);
  }
}

module.exports = { register, login, refresh };