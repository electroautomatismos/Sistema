const express = require("express");
const cors = require("cors");
const sqlite3 = require("sqlite3").verbose();
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
loadEnvFile();

const PORT = process.env.PORT || 3000;
const ROOT_DIR = __dirname;
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT_DIR, "data");
const DB_PATH = path.join(DATA_DIR, "electroautomatismos.db");
const SESSION_COOKIE = "ea_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const AUTH_USER = process.env.APP_USER || "stalinmurgas73";
const AUTH_PASSWORD = process.env.APP_PASSWORD || "";
const AUTH_PASSWORD_HASH = process.env.APP_PASSWORD_HASH || "";
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const sessions = new Map();
const loginAttempts = new Map();

fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new sqlite3.Database(DB_PATH);

function loadEnvFile() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    value = value.replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function timingSafeEqualText(left = "", right = "") {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  if (leftBuffer.length !== rightBuffer.length) return false;
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function verifyPassword(password = "") {
  if (AUTH_PASSWORD_HASH) {
    const separator = AUTH_PASSWORD_HASH.includes(":") ? ":" : "$";
    const [method, digest, iterationsText, salt, expectedHash] = AUTH_PASSWORD_HASH.split(separator);
    const iterations = Number(iterationsText);
    if (method !== "pbkdf2" || !digest || !iterations || !salt || !expectedHash) return false;
    const hash = crypto.pbkdf2Sync(password, salt, iterations, Buffer.from(expectedHash, "hex").length, digest).toString("hex");
    return timingSafeEqualText(hash, expectedHash);
  }

  return AUTH_PASSWORD ? timingSafeEqualText(password, AUTH_PASSWORD) : false;
}

function parseCookies(request) {
  return Object.fromEntries(
    String(request.headers.cookie || "")
      .split(";")
      .map(cookie => cookie.trim())
      .filter(Boolean)
      .map(cookie => {
        const separator = cookie.indexOf("=");
        return [decodeURIComponent(cookie.slice(0, separator)), decodeURIComponent(cookie.slice(separator + 1))];
      })
  );
}

function signSessionToken(token) {
  const signature = crypto.createHmac("sha256", SESSION_SECRET).update(token).digest("hex");
  return `${token}.${signature}`;
}

function readSession(request) {
  const signedToken = parseCookies(request)[SESSION_COOKIE];
  if (!signedToken) return null;
  const [token, signature] = signedToken.split(".");
  if (!token || !signature || !timingSafeEqualText(signSessionToken(token), signedToken)) return null;
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function authCookie(value, request, maxAgeSeconds = SESSION_TTL_MS / 1000) {
  const secure = request.secure || request.headers["x-forwarded-proto"] === "https";
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(value)}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    secure ? "Secure" : ""
  ].filter(Boolean).join("; ");
}

function clientIp(request) {
  return String(request.headers["x-forwarded-for"] || request.socket.remoteAddress || "local").split(",")[0].trim();
}

function loginBlocked(ip) {
  const attempt = loginAttempts.get(ip);
  if (!attempt) return false;
  if (attempt.until && attempt.until > Date.now()) return true;
  if (attempt.until && attempt.until <= Date.now()) loginAttempts.delete(ip);
  return false;
}

function recordLoginFailure(ip) {
  const current = loginAttempts.get(ip) || { count: 0, until: 0 };
  current.count += 1;
  if (current.count >= 8) current.until = Date.now() + 15 * 60 * 1000;
  loginAttempts.set(ip, current);
}

function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}

function requireAuth(request, response, next) {
  const session = readSession(request);
  if (session) {
    request.user = session.user;
    return next();
  }

  if (request.path.startsWith("/api/") || request.path.startsWith("/auth/")) {
    return response.status(401).json({ error: "Debe iniciar sesión" });
  }

  return response.redirect("/login");
}

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) reject(error);
      else resolve(this);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      if (error) reject(error);
      else resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) reject(error);
      else resolve(rows);
    });
  });
}

function exec(sql) {
  return new Promise((resolve, reject) => {
    db.exec(sql, error => {
      if (error) reject(error);
      else resolve();
    });
  });
}

async function initializeDatabase() {
  await exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS app_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      json TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS app_instituciones (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      nit TEXT,
      codigo_habilitacion TEXT,
      direccion TEXT,
      municipio TEXT,
      departamento TEXT,
      fecha_creacion TEXT DEFAULT CURRENT_DATE
    );

    CREATE TABLE IF NOT EXISTS app_sedes (
      id TEXT PRIMARY KEY,
      institucion_id TEXT NOT NULL,
      nombre TEXT NOT NULL,
      tipo TEXT,
      direccion TEXT,
      municipio TEXT
    );

    CREATE TABLE IF NOT EXISTS app_equipos (
      id TEXT PRIMARY KEY,
      institucion_id TEXT NOT NULL,
      sede_id TEXT NOT NULL,
      item INTEGER,
      area TEXT NOT NULL,
      sala TEXT,
      nombre_equipo TEXT NOT NULL,
      marca TEXT,
      modelo TEXT,
      numero_serie TEXT,
      estado_equipo TEXT,
      clasificacion_riesgo_invima TEXT,
      registro_sanitario TEXT,
      periodicidad TEXT,
      fecha_registro TEXT DEFAULT CURRENT_DATE
    );

    CREATE TABLE IF NOT EXISTS app_plantillas_equipos (
      id TEXT PRIMARY KEY,
      nombre_equipo TEXT NOT NULL,
      marca TEXT,
      modelo TEXT,
      clasificacion_riesgo_invima TEXT,
      registro_sanitario TEXT,
      periodicidad TEXT,
      fecha_actualizacion TEXT DEFAULT CURRENT_DATE
    );

    CREATE TABLE IF NOT EXISTS app_perfiles_profesionales (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      cargo TEXT,
      tiene_firma INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS app_informes_servicio (
      id TEXT PRIMARY KEY,
      numero INTEGER,
      equipo_id TEXT,
      institucion_id TEXT,
      sede_id TEXT,
      area TEXT,
      fecha TEXT,
      tipo_servicio TEXT,
      estado TEXT,
      profesional_id TEXT,
      recibido_por TEXT,
      observaciones TEXT
    );
  `);
}

function periodicidad(nombre = "") {
  return /(rayos?\s*x|radiograf|nevera|congelador)/i.test(nombre) ? "Semestral" : "Trimestral";
}

async function loadStateFromTables() {
  try {
    const institutions = await all("SELECT * FROM app_instituciones ORDER BY nombre");
    const sites = await all("SELECT * FROM app_sedes ORDER BY nombre");
    const equipment = await all("SELECT * FROM app_equipos ORDER BY item, nombre_equipo");
    const templates = await all("SELECT * FROM app_plantillas_equipos ORDER BY nombre_equipo");
    const profiles = await all("SELECT * FROM app_perfiles_profesionales ORDER BY nombre");

    return {
      institutions: institutions.map(institution => ({
        id: String(institution.id),
        name: institution.nombre,
        nit: institution.nit || "",
        code: institution.codigo_habilitacion || "",
        address: institution.direccion || "",
        city: institution.municipio || "",
        department: institution.departamento || "",
        sites: sites
          .filter(site => String(site.institucion_id) === String(institution.id))
          .map(site => ({
            id: String(site.id),
            name: site.nombre,
            type: site.tipo || "",
            city: site.municipio || "",
            address: site.direccion || ""
          }))
      })),
      templates: templates.map(template => ({
        id: String(template.id),
        name: template.nombre_equipo,
        brand: template.marca || "",
        model: template.modelo || "",
        riskClass: template.clasificacion_riesgo_invima || "IIB",
        healthRegistration: template.registro_sanitario || "",
        periodicity: template.periodicidad || "Automática"
      })),
      profiles: profiles.map(profile => ({
        id: String(profile.id),
        name: profile.nombre,
        role: profile.cargo || "Profesional biomédico",
        signature: ""
      })),
      equipment: equipment.map(item => ({
        id: String(item.id),
        institutionId: String(item.institucion_id),
        siteId: String(item.sede_id),
        item: item.item,
        area: item.area,
        room: item.sala || "",
        name: item.nombre_equipo,
        brand: item.marca || "",
        model: item.modelo || "",
        serial: item.numero_serie || "",
        status: item.estado_equipo || "Operativo",
        riskClass: item.clasificacion_riesgo_invima || "",
        healthRegistration: item.registro_sanitario || "",
        createdAt: item.fecha_registro || new Date().toISOString().slice(0, 10)
      }))
    };
  } catch (error) {
    return { institutions: [], equipment: [] };
  }
}

async function saveReadableTables(state) {
  try {
    await run("BEGIN TRANSACTION");
    await run("DELETE FROM app_equipos");
    await run("DELETE FROM app_sedes");
    await run("DELETE FROM app_instituciones");
    await run("DELETE FROM app_plantillas_equipos");
    await run("DELETE FROM app_perfiles_profesionales");
    await run("DELETE FROM app_informes_servicio");

    for (const institution of state.institutions || []) {
      await run(
        `INSERT INTO app_instituciones
        (id, nombre, nit, codigo_habilitacion, direccion, municipio, departamento)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          institution.id,
          institution.name,
          institution.nit || "",
          institution.code || "",
          institution.address || "",
          institution.city || "",
          institution.department || ""
        ]
      );

      for (const site of institution.sites || []) {
        await run(
          `INSERT INTO app_sedes
          (id, institucion_id, nombre, tipo, direccion, municipio)
          VALUES (?, ?, ?, ?, ?, ?)`,
          [
            site.id,
            institution.id,
            site.name,
            site.type || "",
            site.address || "",
            site.city || ""
          ]
        );
      }
    }

    const templatesById = new Map((state.templates || []).map(template => [template.id, template]));

    for (const equipment of state.equipment || []) {
      const template = templatesById.get(equipment.templateId) || equipment;
      await run(
        `INSERT INTO app_equipos
        (id, institucion_id, sede_id, item, area, sala, nombre_equipo, marca, modelo,
         numero_serie, estado_equipo, clasificacion_riesgo_invima, registro_sanitario,
         periodicidad, fecha_registro)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          equipment.id,
          equipment.institutionId,
          equipment.siteId,
          Number(equipment.item || 0),
          equipment.area || "",
          equipment.room || "",
          template.name || equipment.name || "",
          template.brand || equipment.brand || "",
          template.model || equipment.model || "",
          equipment.serial || "",
          equipment.status || "",
          template.riskClass || equipment.riskClass || "",
          template.healthRegistration || equipment.healthRegistration || "",
          template.periodicity && template.periodicity !== "Automática" ? template.periodicity : periodicidad(template.name || equipment.name),
          equipment.createdAt || new Date().toISOString().slice(0, 10)
        ]
      );
    }

    for (const template of state.templates || []) {
      await run(
        `INSERT INTO app_plantillas_equipos
        (id, nombre_equipo, marca, modelo, clasificacion_riesgo_invima, registro_sanitario, periodicidad)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          template.id,
          template.name || "",
          template.brand || "",
          template.model || "",
          template.riskClass || "",
          template.healthRegistration || "",
          template.periodicity && template.periodicity !== "Automática" ? template.periodicity : periodicidad(template.name || "")
        ]
      );
    }

    for (const profile of state.profiles || []) {
      await run(
        `INSERT INTO app_perfiles_profesionales (id, nombre, cargo, tiene_firma)
        VALUES (?, ?, ?, ?)`,
        [profile.id, profile.name || "", profile.role || "", profile.signature ? 1 : 0]
      );
    }

    for (const report of state.reports || []) {
      await run(
        `INSERT INTO app_informes_servicio
        (id, numero, equipo_id, institucion_id, sede_id, area, fecha, tipo_servicio, estado, profesional_id, recibido_por, observaciones)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          report.id,
          Number(report.number || 0),
          report.equipmentId || "",
          report.institutionId || "",
          report.siteId || "",
          report.area || "",
          report.date || "",
          report.serviceType || "",
          report.status || "",
          report.professionalId || "",
          report.receivedBy || "",
          report.observations || ""
        ]
      );
    }

    await run("COMMIT");
  } catch (error) {
    await run("ROLLBACK").catch(() => {});
    console.warn("No fue posible actualizar las tablas legibles:", error.message);
  }
}

app.disable("x-powered-by");
app.use((request, response, next) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "same-origin");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
app.use(cors({ origin: false }));
app.use(express.json({ limit: "25mb" }));

app.get("/api/health", (request, response) => {
  response.json({ ok: true });
});

app.get("/login", (request, response) => {
  if (readSession(request)) return response.redirect("/");
  response.setHeader("Cache-Control", "no-store");
  response.sendFile(path.join(ROOT_DIR, "login.html"));
});

app.post("/auth/login", (request, response) => {
  const ip = clientIp(request);
  if (loginBlocked(ip)) {
    return response.status(429).json({ error: "Demasiados intentos. Espere 15 minutos e intente de nuevo." });
  }

  const { username = "", password = "" } = request.body || {};
  if (!timingSafeEqualText(username, AUTH_USER) || !verifyPassword(password)) {
    recordLoginFailure(ip);
    return response.status(401).json({ error: "Usuario o contraseña incorrectos" });
  }

  clearLoginFailures(ip);
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, { user: AUTH_USER, createdAt: Date.now(), expiresAt: Date.now() + SESSION_TTL_MS });
  response.setHeader("Set-Cookie", authCookie(signSessionToken(token), request));
  response.json({ ok: true, user: AUTH_USER });
});

app.post("/auth/logout", (request, response) => {
  const signedToken = parseCookies(request)[SESSION_COOKIE];
  const token = signedToken?.split(".")[0];
  if (token) sessions.delete(token);
  response.setHeader("Set-Cookie", authCookie("", request, 0));
  response.json({ ok: true });
});

app.get("/auth/status", (request, response) => {
  const session = readSession(request);
  response.json({ authenticated: Boolean(session), user: session?.user || null });
});

app.get(["/", "/index.html"], requireAuth, (request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.sendFile(path.join(ROOT_DIR, "index.html"));
});

app.get("/styles.css", requireAuth, (request, response) => response.sendFile(path.join(ROOT_DIR, "styles.css")));
app.get("/app.js", requireAuth, (request, response) => response.sendFile(path.join(ROOT_DIR, "app.js")));
app.use("/vendor", requireAuth, express.static(path.join(ROOT_DIR, "vendor")));

app.use(requireAuth);

app.use((request, response, next) => {
  if (request.path.startsWith("/data/") || request.path.includes(".env") || request.path.endsWith("server.js")) {
    return response.status(404).send("No encontrado");
  }
  next();
});

app.get("/api/state", async (request, response) => {
  try {
    const saved = await get("SELECT json FROM app_state WHERE id = 1");
    if (saved?.json) return response.json(JSON.parse(saved.json));
    response.json(await loadStateFromTables());
  } catch (error) {
    response.status(500).json({ error: error.message });
  }
});

app.post("/api/state", async (request, response) => {
  try {
    const state = request.body;
    if (!state?.institutions || !state?.equipment) {
      return response.status(400).json({ error: "Estado inválido" });
    }

    await run(
      `INSERT INTO app_state (id, json, updated_at)
       VALUES (1, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = CURRENT_TIMESTAMP`,
      [JSON.stringify(state)]
    );

    await saveReadableTables(state);
    response.json({ ok: true });
  } catch (error) {
    response.status(500).json({ error: error.message });
  }
});

initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Electroautomatismos listo en http://localhost:${PORT}`);
      console.log(`Base de datos: ${DB_PATH}`);
    });
  })
  .catch(error => {
    console.error("No fue posible iniciar la base de datos:", error);
    process.exit(1);
  });
