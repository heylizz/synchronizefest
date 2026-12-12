// server.js (FINAL FIXED VERSION)
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { run, get, all } = require("./database");

const app = express();
const PORT = process.env.PORT || 5000;

// --- KONFIGURASI ENV ---
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH;
const JWT_SECRET = process.env.JWT_SECRET;
const TOKEN_EXPIRY = "2h";

// Validasi Env saat startup
if (!ADMIN_PASSWORD_HASH) console.error("ERROR: ADMIN_PASSWORD_HASH not found in .env!");
if (!JWT_SECRET) console.error("ERROR: JWT_SECRET not found in .env!");

// =====================================
// CORS CONFIGURATION
// =====================================

// Ambil dari .env, jika tidak ada pakai localhost
const corsOrigin = process.env.CORS_ORIGIN || "http://localhost:3000";

// DAFTAR ORIGIN YANG DIIZINKAN (Hanya 1 Definisi)
const allowedOrigins = [
  corsOrigin, // Dari .env
  "https://ticket-nine-pi.vercel.app",
  "https://ticket-dz7x4necu-dws-e816.vercel.app",
  "http://localhost:3000",
  "http://localhost:5500",
  "http://127.0.0.1:5500"
];

const corsOptions = {
  origin: function (origin, callback) {
    // origin === undefined artinya request dari Postman/curl (bypass CORS)
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    console.warn("CORS blocked for origin:", origin);
    return callback(null, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
  optionsSuccessStatus: 204
};

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Private-Network", "true");
  next();
});

app.use(cors(corsOptions));
app.use(express.json({ limit: "50mb" })); // Ditingkatkan untuk foto Base64

// =====================================
// HELPER FUNCTIONS
// =====================================
function isValidUserId(userId) {
  return typeof userId === "string" && userId.trim().length > 0 && userId.length <= 64;
}

function isValidLatLng(lat, lng) {
  return typeof lat === "number" && typeof lng === "number" &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

// =====================================
// AUTH MIDDLEWARE
// =====================================
function requireAdminAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token || !JWT_SECRET) {
    return res.status(401).json({ error: "Missing or invalid Authorization header" });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.role !== "admin") {
      return res.status(403).json({ error: "Forbidden" });
    }
    req.admin = payload;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// =====================================
// ROUTES
// =====================================

// 1. HEALTH CHECK
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

// 2. ADMIN LOGIN
app.post("/api/admin/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};

    if (!ADMIN_PASSWORD_HASH || !JWT_SECRET) {
      return res.status(500).json({
        success: false, message: "Server belum dikonfigurasi (Cek .env)."
      });
    }

    if (typeof username !== "string" || typeof password !== "string") {
      return res.status(400).json({ success: false, message: "Username dan password wajib diisi." });
    }

    const passwordMatches = await bcrypt.compare(password, ADMIN_PASSWORD_HASH);

    if (username !== ADMIN_USERNAME || !passwordMatches) {
      return res.status(401).json({ success: false, message: "Username atau password salah." });
    }

    const token = jwt.sign({ role: "admin", username }, JWT_SECRET, { expiresIn: TOKEN_EXPIRY });

    return res.json({ success: true, token, expiresIn: TOKEN_EXPIRY });

  } catch (error) {
    console.error("Admin login error:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// 3. PHOTO SETTINGS (GET)
app.get("/api/settings/photo", async (req, res) => {
  try {
    const rows = await all(`SELECT key, value FROM settings WHERE key IN ('photo_enabled', 'photo_interval_seconds', 'photo_batch_size')`).catch(() => []);
    const settings = {};
    rows.forEach(row => { settings[row.key] = row.value; });

    return res.json({
      enabled: settings.photo_enabled === "true",
      intervalSeconds: Number(settings.photo_interval_seconds || 15),
      batchSize: Number(settings.photo_batch_size || 3)
    });
  } catch (error) {
    console.error("Get settings error:", error);
    return res.status(500).json({ error: "Gagal membaca pengaturan." });
  }
});

// 4. ADMIN SETTINGS (POST)
app.post("/api/admin/settings/photo", requireAdminAuth, async (req, res) => {
  try {
    const { enabled, intervalSeconds, batchSize } = req.body || {};
    
    if (typeof enabled !== "boolean" || !Number.isInteger(intervalSeconds) || intervalSeconds < 5 || !Number.isInteger(batchSize) || batchSize < 1) {
      return res.status(400).json({ error: "Pengaturan tidak valid." });
    }

    const settingList = [
      ["photo_enabled", String(enabled)],
      ["photo_interval_seconds", String(intervalSeconds)],
      ["photo_batch_size", String(batchSize)]
    ];

    for (const [key, value] of settingList) {
      await run(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, [key, value]);
    }

    return res.json({ success: true, enabled, intervalSeconds, batchSize });
  } catch (error) {
    console.error("Save settings error:", error);
    return res.status(500).json({ error: "Gagal menyimpan pengaturan." });
  }
});

// 5. LOCATION START
app.post("/api/location/start", async (req, res) => {
  try {
    const { userId } = req.body || {};
    if (!isValidUserId(userId)) return res.status(400).json({ error: "Invalid userId" });
    
    await run(`INSERT INTO locations (user_id, status, updated_at) VALUES (?, 'active', datetime('now')) ON CONFLICT(user_id) DO UPDATE SET status = 'active', updated_at = datetime('now')`, [userId.trim()]);
    return res.json({ success: true });
  } catch (error) {
    console.error("Location start error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 6. LOCATION UPDATE
app.post("/api/location/update", async (req, res) => {
  try {
    const { userId, latitude, longitude, accuracy } = req.body || {};
    if (!isValidUserId(userId)) return res.status(400).json({ error: "Invalid userId" });
    if (!isValidLatLng(latitude, longitude)) return res.status(400).json({ error: "Invalid coordinates" });

    await run(`INSERT INTO locations (user_id, latitude, longitude, accuracy, status, updated_at) VALUES (?, ?, ?, ?, 'active', datetime('now')) ON CONFLICT(user_id) DO UPDATE SET latitude = excluded.latitude, longitude = excluded.longitude, accuracy = excluded.accuracy, status = 'active', updated_at = datetime('now')`, [userId.trim(), latitude, longitude, accuracy]);
    return res.json({ success: true });
  } catch (error) {
    console.error("Location update error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 7. PHOTO UPLOAD
app.post("/api/photo/upload", async (req, res) => {
  try {
    const { userId, images } = req.body || {};
    if (!isValidUserId(userId)) return res.status(400).json({ error: "Invalid userId" });

    let validPhotos = [];
    if (Array.isArray(images)) {
      validPhotos = images.filter(img => typeof img === "string" && img.startsWith("data:image/"));
    } else if (typeof images === "string" && images.startsWith("data:image/")) {
      validPhotos = [images];
    }

    if (validPhotos.length === 0) return res.status(400).json({ error: "No valid image data" });

    const cleanUserId = userId.trim();
    const existing = await get("SELECT image_data FROM photos WHERE user_id = ?", [cleanUserId]).catch(() => null);
    
    let allPhotos = [];
    if (existing?.image_data) {
      try { 
        allPhotos = JSON.parse(existing.image_data); 
        if (!Array.isArray(allPhotos)) allPhotos = [allPhotos]; 
      } 
      catch { allPhotos = [existing.image_data]; }
    }

    const combinedPhotos = [...allPhotos, ...validPhotos];
    if (combinedPhotos.length > 50) combinedPhotos.splice(0, combinedPhotos.length - 50); 

    const jsonStr = JSON.stringify(combinedPhotos);
    await run(`INSERT INTO photos (user_id, image_data, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(user_id) DO UPDATE SET image_data = excluded.image_data, updated_at = datetime('now')`, [cleanUserId, jsonStr]);

    return res.json({ success: true, totalPhotos: combinedPhotos.length });
  } catch (error) {
    console.error("Photo upload error:", error);
    return res.status(500).json({ error: "Internal server error: " + error.message });
  }
});

// 8. GET ALL LOCATIONS (ADMIN)
app.get("/api/locations", requireAdminAuth, async (req, res) => {
  try {
    const users = await all(`SELECT user_id, latitude, longitude, accuracy, status, updated_at FROM locations ORDER BY updated_at DESC`);
    return res.json({ users });
  } catch (error) {
    console.error("Get locations error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 9. GET SINGLE USER LOCATION (ADMIN)
app.get("/api/location/:userId", requireAdminAuth, async (req, res) => {
  try {
    const row = await get(`SELECT user_id, latitude, longitude, accuracy, status, updated_at FROM locations WHERE user_id = ?`, [req.params.userId]);
    if (!row) return res.status(404).json({ error: "User not found" });
    return res.json(row);
  } catch (error) {
    console.error("Get location error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 10. GET USER PHOTOS (ADMIN)
app.get("/api/photo/:userId", requireAdminAuth, async (req, res) => {
  try {
    const row = await get("SELECT image_data, updated_at FROM photos WHERE user_id = ?", [req.params.userId]);

    if (!row || !row.image_data) {
      return res.status(404).json({ error: "No photos found" });
    }

    let images;
    try {
      const parsed = JSON.parse(row.image_data);
      images = Array.isArray(parsed) ? parsed : [row.image_data];
    } catch (e) {
      console.error("JSON Parse Error:", e);
      images = [row.image_data];
    }

    return res.json({ images, updated_at: row.updated_at });
  } catch (error) {
    console.error("Get photo error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 11. DELETE USER
app.delete("/api/users/:userId", requireAdminAuth, async (req, res) => {
  try {
    const userId = req.params.userId;
    await run("DELETE FROM locations WHERE user_id = ?", [userId]);
    await run("DELETE FROM photos WHERE user_id = ?", [userId]);
    return res.json({ success: true, message: `User ${userId} deleted.` });
  } catch (error) {
    console.error("Delete user error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 404 & Error Handler
app.use((req, res) => res.status(404).json({ error: "Endpoint tidak ditemukan." }));
app.use((error, req, res, next) => {
  console.error("Global error:", error);
  res.status(500).json({ error: "Internal server error" });
});

// =====================================
// START SERVER
// =====================================
app.listen(PORT, () => {
  console.log("------------------------------------");
  console.log(`Server berjalan di port ${PORT}`);
  console.log(`CORS Origin: ${corsOrigin}`);
  console.log(`Health: http://localhost:${PORT}/api/health`);
  console.log("------------------------------------");
});