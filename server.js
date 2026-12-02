const express = require("express");
const path = require("path");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false
});

app.use(helmet());
app.use(express.json({ limit: "30kb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-8",
  legacyHeaders: false
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS packages (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      diamonds INTEGER NOT NULL CHECK (diamonds > 0),
      price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      player_uid VARCHAR(40) NOT NULL,
      player_name VARCHAR(100),
      package_id INTEGER REFERENCES packages(id) ON DELETE SET NULL,
      package_name VARCHAR(100) NOT NULL,
      amount NUMERIC(10,2) NOT NULL,
      payment_method VARCHAR(30) NOT NULL,
      transaction_id VARCHAR(100),
      status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','approved','rejected','completed')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

function requireAdmin(req, res, next) {
  try {
    const token = req.cookies.admin_token;
    if (!token) return res.status(401).json({ error: "Please log in" });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    if (payload.role !== "admin") return res.status(403).json({ error: "Forbidden" });
    next();
  } catch {
    return res.status(401).json({ error: "Session expired. Please log in again." });
  }
}

app.post("/api/admin/login", loginLimiter, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD_HASH || !process.env.JWT_SECRET) {
      return res.status(503).json({ error: "Admin environment variables are not configured." });
    }
    if (username !== process.env.ADMIN_USERNAME || typeof password !== "string" ||
        !(await bcrypt.compare(password, process.env.ADMIN_PASSWORD_HASH))) {
      return res.status(401).json({ error: "Incorrect username or password" });
    }
    const token = jwt.sign({ role: "admin" }, process.env.JWT_SECRET, { expiresIn: "8h" });
    res.cookie("admin_token", token, {
      httpOnly: true, secure: process.env.NODE_ENV === "production",
      sameSite: "strict", maxAge: 8 * 60 * 60 * 1000, path: "/"
    });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Login failed" });
  }
});

app.post("/api/admin/logout", (req, res) => {
  res.clearCookie("admin_token", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/" });
  res.json({ ok: true });
});

app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ ok: true }));

app.get("/api/admin/summary", requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT COUNT(*)::int AS total_orders,
      COUNT(*) FILTER (WHERE status='pending')::int AS pending_orders,
      COUNT(*) FILTER (WHERE status='completed')::int AS completed_orders,
      COALESCE(SUM(amount) FILTER (WHERE status='completed'),0)::numeric(12,2) AS revenue
      FROM orders
    `);
    res.json(rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not load summary" }); }
});

app.get("/api/admin/orders", requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM orders ORDER BY created_at DESC LIMIT 300");
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not load orders" }); }
});

app.patch("/api/admin/orders/:id/status", requireAdmin, async (req, res) => {
  const allowed = ["pending", "approved", "rejected", "completed"];
  const status = req.body?.status;
  if (!allowed.includes(status)) return res.status(400).json({ error: "Invalid status" });
  try {
    const result = await pool.query("UPDATE orders SET status=$1 WHERE id=$2 RETURNING *", [status, req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: "Order not found" });
    res.json(result.rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not update order" }); }
});

app.get("/api/admin/packages", requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM packages ORDER BY id DESC");
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not load packages" }); }
});

app.post("/api/admin/packages", requireAdmin, async (req, res) => {
  const { name, diamonds, price } = req.body || {};
  const d = Number(diamonds), p = Number(price);
  if (typeof name !== "string" || !name.trim() || name.length > 100 ||
      !Number.isInteger(d) || d < 1 || d > 1000000 ||
      !Number.isFinite(p) || p < 0 || p > 1000000) {
    return res.status(400).json({ error: "Enter a valid package name, diamond amount and price." });
  }
  try {
    const { rows } = await pool.query(
      "INSERT INTO packages(name,diamonds,price) VALUES($1,$2,$3) RETURNING *",
      [name.trim(), d, p]
    );
    res.status(201).json(rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not create package" }); }
});

app.patch("/api/admin/packages/:id", requireAdmin, async (req, res) => {
  const { name, diamonds, price, active } = req.body || {};
  const d = Number(diamonds), p = Number(price);
  if (typeof name !== "string" || !name.trim() || name.length > 100 ||
      !Number.isInteger(d) || d < 1 || d > 1000000 ||
      !Number.isFinite(p) || p < 0 || p > 1000000 || typeof active !== "boolean") {
    return res.status(400).json({ error: "Invalid package details" });
  }
  try {
    const { rows } = await pool.query(
      "UPDATE packages SET name=$1, diamonds=$2, price=$3, active=$4 WHERE id=$5 RETURNING *",
      [name.trim(), d, p, active, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: "Package not found" });
    res.json(rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not update package" }); }
});

app.delete("/api/admin/packages/:id", requireAdmin, async (req, res) => {
  try {
    const result = await pool.query("DELETE FROM packages WHERE id=$1", [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: "Package not found" });
    res.json({ ok: true });
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not delete package" }); }
});

app.get("/api/admin/customers", requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT player_uid, MAX(player_name) AS player_name,
      COUNT(*)::int AS order_count, MAX(created_at) AS last_order
      FROM orders GROUP BY player_uid ORDER BY last_order DESC LIMIT 300
    `);
    res.json(rows);
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not load customers" }); }
});

app.get("/api/status", (req, res) => res.json({ website: "SM-FF-TOPUP", status: "online" }));

app.get("/{*splat}", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));

initDb().then(() => {
  app.listen(PORT, "0.0.0.0", () => console.log(`SM-FF-TOPUP server listening on ${PORT}`));
}).catch(err => {
  console.error("Database initialization failed:", err);
  process.exit(1);
});
