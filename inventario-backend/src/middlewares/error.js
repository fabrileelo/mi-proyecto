function errorHandler(err, req, res, next) {
  if (err.name === "ZodError") {
    return res.status(400).json({ error: "Datos inválidos", detalles: err.issues });
  }
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? "Error interno" : err.message });
}
module.exports = errorHandler;