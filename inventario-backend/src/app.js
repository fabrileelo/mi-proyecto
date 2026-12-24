const express = require("express");
const cors = require("cors");
const { auth } = require("./middlewares/auth");
const errorHandler = require("./middlewares/error");

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" }));

app.get("/", (req, res) => res.json({ ok: true, mensaje: "API inventario funcionando" }));
app.use("/auth", require("./modules/auth/auth.routes"));
app.use("/items", require("./modules/items/items.routes"));
app.use("/kits", require("./modules/kits/kits.routes"));
app.use("/kit-units", require("./modules/kits/kitunits.routes"));
app.use("/kit-units", require("./modules/kits/kitunits.admin.routes"));
app.use("/loans", require("./modules/loans/loans.routes"));
app.use("/schools", require("./modules/sessions/schools.routes"));
app.use("/sessions", require("./modules/sessions/sessions.routes"));
app.use("/reports", require("./modules/reports/reports.routes"));
app.use("/users", require("./modules/users/users.routes"));
app.use("/stats", require("./modules/stats/stats.routes"));
app.use("/catalog", require("./modules/catalog/catalog.routes"));
app.use("/verification", require("./modules/verification/verification.routes"));
app.get("/me", auth, (req, res) => res.json(req.user));

app.use(errorHandler);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Servidor en http://localhost:${PORT}`));
