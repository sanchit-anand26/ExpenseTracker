const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const mongoose = require("mongoose");
const sanitize = require("./middleware/sanitize");
const routes = require("./routes");

const app = express();
app.set("trust proxy", 1); // Render/Vercel sit behind a proxy, so use the real client IP for rate limits

const origins = (process.env.CLIENT_URL || "http://localhost:5173").split(",").map((s) => s.trim());
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: origins, credentials: true }));

// ---- rate limits ----
const tooMany = (message) => (req, res) => res.status(429).json({ success: false, message });
const limiter = (opts, message) => rateLimit({ standardHeaders: "draft-7", legacyHeaders: false, handler: tooMany(message), ...opts });
// only FAILED logins count, so normal users are never blocked but password guessing is
app.use("/api/user/login", limiter({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true }, "Too many failed login attempts. Try again in 15 minutes."));
app.use("/api/user/signup", limiter({ windowMs: 60 * 60 * 1000, limit: 10 }, "Too many sign-ups from this network. Try again later."));
app.use("/api", limiter({ windowMs: 15 * 60 * 1000, limit: 1500 }, "Too many requests. Please slow down."));

// ---- body parsing (receipt photos and CSV files are bigger, so those routes get a larger limit) ----
app.use("/api/receipt", express.json({ limit: "1.5mb" }));
app.use("/api/import", express.json({ limit: "1.5mb" })); // the CSV text arrives in the body
app.use(express.json({ limit: "100kb" }));
app.use(sanitize);

app.get("/", (req, res) => res.send("Expense Tracker API is running"));
app.get("/health", (req, res) => {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({ status: dbUp ? "ok" : "db_down", uptime: Math.round(process.uptime()) });
});
app.use("/api", routes);

app.use((req, res) => res.status(404).json({ success: false, message: "Route not found" }));

// last-resort error handler: always JSON, never a stack trace
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.type === "entity.parse.failed") return res.status(400).json({ success: false, message: "Invalid JSON in the request" });
  if (err.type === "entity.too.large") return res.status(413).json({ success: false, message: "The request is too large" });
  console.error("Unhandled error:", err.message);
  res.status(500).json({ success: false, message: "Something went wrong on the server" });
});

module.exports = app;
