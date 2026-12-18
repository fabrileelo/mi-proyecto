const jwt = require("jsonwebtoken");
const { AppError } = require("../shared/errors");

function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return next(new AppError("Token requerido", 401));
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    next(new AppError("Token inválido o vencido", 401));
  }
}

function roles(...permitidos) {
  return (req, res, next) => {
    if (!permitidos.includes(req.user.role)) {
      return next(new AppError("No tienes permiso", 403));
    }
    next();
  };
}

module.exports = { auth, roles };