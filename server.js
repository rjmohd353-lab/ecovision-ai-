/* =========================================================
   ECOVISION AI V3.3 - GROQ VISION BACKEND
   Preserves: scanner, disposal verification, duplicate protection,
   JSON datastore, hotspots, marketplace and LAN access.
   ========================================================= */
"use strict";

require("dotenv").config();
const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const os = require("os");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const GROQ_MODEL = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const DATA_DIR = path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "ecovision-store.json");

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(__dirname));

const allowedMimeTypes = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    if (allowedMimeTypes.has(file.mimetype)) return cb(null, true);
    return cb(new Error("Please upload a JPG, PNG or WEBP image."));
  }
});

function createDefaultStore() {
  return { scans: {}, verifiedHashes: [], hotspots: [], recyclerListings: [] };
}
function ensureDataStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_FILE)) fs.writeFileSync(STORE_FILE, JSON.stringify(createDefaultStore(), null, 2));
}
function normalizeStore(input) {
  const s = input && typeof input === "object" ? input : {};
  return {
    scans: s.scans && typeof s.scans === "object" ? s.scans : {},
    verifiedHashes: Array.isArray(s.verifiedHashes) ? s.verifiedHashes : [],
    hotspots: Array.isArray(s.hotspots) ? s.hotspots : [],
    recyclerListings: Array.isArray(s.recyclerListings) ? s.recyclerListings : []
  };
}
function readStore() {
  ensureDataStore();
  try { return normalizeStore(JSON.parse(fs.readFileSync(STORE_FILE, "utf8"))); }
  catch (e) { console.error("Datastore read error:", e.message); const fresh = createDefaultStore(); writeStore(fresh); return fresh; }
}
function writeStore(store) {
  ensureDataStore();
  fs.writeFileSync(STORE_FILE, JSON.stringify(normalizeStore(store), null, 2), "utf8");
}
function imageHash(buffer) { return crypto.createHash("sha256").update(buffer).digest("hex"); }
function safeString(v, fallback = "") { return typeof v === "string" ? v.trim() : fallback; }
function safeBoolean(v) { return v === true; }
function safeNumber(v, fallback = 0) { const n = Number(v); return Number.isFinite(n) ? n : fallback; }
function clamp(v, min, max) { return Math.min(Math.max(v, min), max); }
function createId(prefix) { return `${prefix}-${crypto.randomUUID()}`; }
function extractJsonText(value) {
  if (!value) throw new Error("AI returned an empty response.");
  let s = String(value).trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const a = s.indexOf("{"); const b = s.lastIndexOf("}");
  if (a < 0 || b < a) throw new Error("AI response did not contain valid JSON.");
  return s.slice(a, b + 1);
}
function parseJsonResponse(value) { return JSON.parse(extractJsonText(value)); }

let groqCooldownUntil = 0;
function getCooldownSeconds() { return Math.max(0, Math.ceil((groqCooldownUntil - Date.now()) / 1000)); }
function parseRetrySeconds(error) {
  const raw = error?.headers?.get?.("retry-after") || error?.message || "";
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return Math.ceil(n);
  const m = String(raw).match(/(\d+(?:\.\d+)?)\s*(?:s|seconds?)/i);
  return m ? Math.max(1, Math.ceil(Number(m[1]))) : 60;
}
function wait(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

async function generateWithGroq(prompt, file, temperature = 0.2) {
  if (!GROQ_API_KEY) { const e = new Error("Groq API key is not configured. Add GROQ_API_KEY to .env and restart."); e.status = 503; throw e; }
  const cooldown = getCooldownSeconds();
  if (cooldown > 0) { const e = new Error(`Groq rate-limit cooldown. Try again in ${cooldown} seconds.`); e.status = 429; e.retryAfter = cooldown; throw e; }

  // Convert supported browser uploads to a base64 data URL for Groq Vision.
  const mime = file.mimetype === "image/jpg" ? "image/jpeg" : file.mimetype;
  const dataUrl = `data:${mime};base64,${file.buffer.toString("base64")}`;
  const body = {
    model: GROQ_MODEL,
    messages: [{ role: "user", content: [
      { type: "text", text: `${prompt}\n\nReturn only one valid JSON object. Do not use markdown fences.` },
      { type: "image_url", image_url: { url: dataUrl } }
    ] }],
    temperature,
    max_completion_tokens: 1400,
    response_format: { type: "json_object" },
    stream: false
  };

  for (let attempt = 1; attempt <= 3; attempt++) {
    let result;
    try {
      result = await fetch(GROQ_API_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${GROQ_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000)
      });
    } catch (e) {
      if (e.name === "TimeoutError" || e.name === "AbortError") throw new Error("Groq request timed out. Try a smaller JPG/PNG image.");
      throw new Error(`Could not connect to Groq: ${e.message}`);
    }

    const raw = await result.text();
    let data;
    try { data = JSON.parse(raw); } catch { data = { error: { message: raw.slice(0, 500) } }; }
    if (result.ok) {
      const content = data?.choices?.[0]?.message?.content;
      if (!content) throw new Error("Groq returned an empty AI response.");
      return content;
    }

    const message = data?.error?.message || `Groq API error ${result.status}`;
    const error = new Error(message);
    error.status = result.status;
    if (result.status === 429) {
      const retry = Math.max(1, Number(result.headers.get("retry-after")) || parseRetrySeconds(error));
      groqCooldownUntil = Math.max(groqCooldownUntil, Date.now() + retry * 1000);
      error.retryAfter = retry;
      throw error;
    }
    if ([502, 503, 504].includes(result.status) && attempt < 3) { await wait(attempt * 1500); continue; }
    throw error;
  }
  throw new Error("Groq request failed after retries.");
}

function normalizeWasteAnalysis(raw) {
  const categories = new Set(["Plastic", "Paper", "Metal", "Glass", "Organic", "E-Waste", "Textile", "Mixed", "Other"]);
  let category = safeString(raw.category, "Other");
  if (!categories.has(category)) category = "Other";
  const isWaste = safeBoolean(raw.isWaste);
  let points = clamp(Math.round(safeNumber(raw.potentialEcoPoints, 0)), 0, 25);
  if (!isWaste) points = 0;
  return {
    item: safeString(raw.item, "Unknown item"), category, isWaste,
    material: safeString(raw.material, "Unknown"),
    brand: safeString(raw.brand, "Not detected"),
    recyclable: safeBoolean(raw.recyclable),
    confidence: clamp(Math.round(safeNumber(raw.confidence, 0)), 0, 100),
    bin: safeString(raw.bin, "Follow local waste rules"),
    instructions: safeString(raw.instructions, "Dispose responsibly according to local rules."),
    reason: safeString(raw.reason, ""),
    reuseSuggestion: safeString(raw.reuseSuggestion, "No safe reuse suggestion available."),
    potentialEcoPoints: points
  };
}

async function analyseWasteWithAI(file) {
  const prompt = `You are the waste-analysis engine for EcoVision AI, a school exhibition prototype. Analyse only the main physical object. Decide conservatively whether it genuinely appears to be discarded waste/litter. A recyclable item is not automatically waste. Clean intact products being displayed or used are not waste. People, animals, vehicles, buildings, screens, posters and scenery are not waste. If uncertain, set isWaste=false. Detect a brand only if clearly visible; never guess. If not waste, points must be 0. If genuine waste, suggest 5-25 potential points. Give practical disposal advice without claiming local rules are universal. Reuse advice must be safe; do not suggest reuse of contaminated, sharp, medical, chemical, electrical or hazardous material. Allowed categories: Plastic, Paper, Metal, Glass, Organic, E-Waste, Textile, Mixed, Other. Return JSON with exactly these keys: item (string), category (string), isWaste (boolean), material (string), brand (string), recyclable (boolean), confidence (integer 0-100), bin (string), instructions (string), reason (string), reuseSuggestion (string), potentialEcoPoints (integer).`;
  const text = await generateWithGroq(prompt, file, 0.2);
  return normalizeWasteAnalysis(parseJsonResponse(text));
}

function normalizeVerification(raw) {
  return {
    verified: safeBoolean(raw.verified),
    confidence: clamp(Math.round(safeNumber(raw.confidence, 0)), 0, 100),
    reason: safeString(raw.reason, "Unable to verify disposal clearly.")
  };
}
async function verifyDisposalWithAI(file, scan) {
  const prompt = `You are EcoVision AI's disposal-proof verifier. Previously scanned item: ${scan.analysis.item}; category: ${scan.analysis.category}; material: ${scan.analysis.material}; recommended destination: ${scan.analysis.bin}. Inspect the NEW proof image. Return verified=true only if it convincingly shows the waste inside/at an appropriate dustbin, recycling container, collection facility, e-waste point, compost system or similarly responsible destination. A random room, floor, street, hand-held item, unclear photo, or same waste merely shown again is not enough. Do not approve just because a bin is in the background. Be conservative. Return JSON with exactly: verified (boolean), confidence (integer 0-100), reason (short string).`;
  const text = await generateWithGroq(prompt, file, 0.1);
  return normalizeVerification(parseJsonResponse(text));
}

// Status: reports configuration, not whether the key has been successfully authenticated.
app.get("/api/status", (req, res) => res.json({
  ok: true, app: "EcoVision AI", version: "3.3", provider: "Groq",
  model: GROQ_MODEL, aiConfigured: Boolean(GROQ_API_KEY), cooldownSeconds: getCooldownSeconds()
}));

app.post("/analyze", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No image was uploaded." });
    if (!GROQ_API_KEY) return res.status(503).json({ error: "Groq API is not configured on the server." });
    const store = readStore();
    const hash = imageHash(req.file.buffer);
    const previouslyRewarded = store.verifiedHashes.includes(hash);
    const analysis = await analyseWasteWithAI(req.file);
    if (previouslyRewarded) {
      analysis.potentialEcoPoints = 0;
      analysis.reason = `${analysis.reason} This exact image has already received a verified reward.`.trim();
    }
    const scanId = crypto.randomUUID();
    store.scans[scanId] = {
      scanId, originalHash: hash, analysis, duplicate: previouslyRewarded,
      verified: false, awardedPoints: 0, createdAt: new Date().toISOString()
    };
    writeStore(store);
    return res.json({ scanId, duplicate: previouslyRewarded, analysis });
  } catch (error) {
    console.error("Analyse endpoint error:", error);
    if (error.status === 429) {
      const retry = error.retryAfter || getCooldownSeconds() || 60;
      res.set("Retry-After", String(retry));
      return res.status(429).json({ error: `Groq rate limit reached. Try again in about ${retry} seconds.`, retryAfter: retry });
    }
    if ([502, 503, 504].includes(Number(error.status))) return res.status(503).json({ error: `Groq is temporarily unavailable: ${error.message}` });
    return res.status(500).json({ error: error.message || "Unable to analyse this image." });
  }
});

app.post("/verify-disposal", upload.single("proofImage"), async (req, res) => {
  try {
    const scanId = safeString(req.body.scanId);
    if (!scanId) return res.status(400).json({ error: "scanId is required." });
    if (!req.file) return res.status(400).json({ error: "A disposal proof image is required." });
    if (!GROQ_API_KEY) return res.status(503).json({ error: "Groq API is not configured on the server." });
    const store = readStore();
    const scan = store.scans[scanId];
    if (!scan) return res.status(404).json({ error: "This scan could not be found." });
    if (scan.verified) return res.status(409).json({ error: "This scan has already been verified and rewarded.", verified: true, awardedPoints: scan.awardedPoints || 0 });
    if (scan.duplicate) return res.status(409).json({ error: "This exact waste image has already received a verified reward." });
    if (!scan.analysis.isWaste || scan.analysis.potentialEcoPoints <= 0) return res.status(400).json({ error: "This scan is not eligible for EcoPoints." });
    if (store.verifiedHashes.includes(scan.originalHash)) return res.status(409).json({ error: "This waste image has already received a reward." });
    const proofHash = imageHash(req.file.buffer);
    if (proofHash === scan.originalHash) return res.json({ verified: false, confidence: 100, reason: "The proof image is identical to the original scan image, so it does not demonstrate a new disposal action.", awardedPoints: 0 });
    const verification = await verifyDisposalWithAI(req.file, scan);
    if (!verification.verified) return res.json({ ...verification, awardedPoints: 0 });
    const awardedPoints = Math.max(0, Math.round(safeNumber(scan.analysis.potentialEcoPoints, 0)));
    scan.verified = true;
    scan.verifiedAt = new Date().toISOString();
    scan.verification = verification;
    scan.proofHash = proofHash;
    scan.awardedPoints = awardedPoints;
    if (!store.verifiedHashes.includes(scan.originalHash)) store.verifiedHashes.push(scan.originalHash);
    writeStore(store);
    return res.json({ verified: true, confidence: verification.confidence, reason: verification.reason, awardedPoints });
  } catch (error) {
    console.error("Verification endpoint error:", error);
    if (error.status === 429) {
      const retry = error.retryAfter || getCooldownSeconds() || 60;
      res.set("Retry-After", String(retry));
      return res.status(429).json({ error: `Groq rate limit reached. Try again in about ${retry} seconds.`, retryAfter: retry });
    }
    if ([502, 503, 504].includes(Number(error.status))) return res.status(503).json({ error: `Groq is temporarily unavailable: ${error.message}` });
    return res.status(500).json({ error: error.message || "Unable to verify disposal proof." });
  }
});

// Hotspot API
app.get("/api/hotspots", (req, res) => res.json({ hotspots: readStore().hotspots }));
app.post("/api/hotspots", (req, res) => {
  try {
    const title = safeString(req.body.title);
    const description = safeString(req.body.description);
    const location = safeString(req.body.location);
    const severity = ["Low", "Medium", "High"].includes(req.body.severity) ? req.body.severity : "Medium";
    if (!title) return res.status(400).json({ error: "Hotspot title is required." });
    if (!location) return res.status(400).json({ error: "Hotspot location is required." });
    let coordinates = null;
    const lat = Number(req.body?.coordinates?.latitude);
    const lon = Number(req.body?.coordinates?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) coordinates = { latitude: lat, longitude: lon };
    const hotspot = { id: createId("hotspot"), title: title.slice(0, 120), description: description.slice(0, 500), severity, location: location.slice(0, 180), coordinates, createdAt: new Date().toISOString() };
    const store = readStore(); store.hotspots.unshift(hotspot); writeStore(store);
    return res.status(201).json({ hotspot });
  } catch (e) { console.error("Hotspot create error:", e); return res.status(500).json({ error: "Unable to save hotspot." }); }
});
app.delete("/api/hotspots/:id", (req, res) => {
  const store = readStore(); const before = store.hotspots.length;
  store.hotspots = store.hotspots.filter(x => x.id !== req.params.id);
  if (before === store.hotspots.length) return res.status(404).json({ error: "Hotspot not found." });
  writeStore(store); return res.json({ ok: true });
});

// Recycle Marketplace API
app.get("/api/marketplace", (req, res) => res.json({ listings: readStore().recyclerListings }));
app.post("/api/marketplace", (req, res) => {
  try {
    const item = safeString(req.body.item); const category = safeString(req.body.category, "Mixed");
    const quantity = safeString(req.body.quantity); const description = safeString(req.body.description);
    if (!item) return res.status(400).json({ error: "Item name is required." });
    if (!quantity) return res.status(400).json({ error: "Quantity is required." });
    const valid = ["Plastic", "Paper", "Metal", "Glass", "E-Waste", "Textile", "Mixed"];
    const listing = { id: createId("listing"), item: item.slice(0, 120), category: valid.includes(category) ? category : "Mixed", quantity: quantity.slice(0, 80), description: description.slice(0, 500), status: "available", createdAt: new Date().toISOString() };
    const store = readStore(); store.recyclerListings.unshift(listing); writeStore(store);
    return res.status(201).json({ listing });
  } catch (e) { console.error("Marketplace create error:", e); return res.status(500).json({ error: "Unable to create marketplace listing." }); }
});
app.patch("/api/marketplace/:id", (req, res) => {
  const store = readStore(); const listing = store.recyclerListings.find(x => x.id === req.params.id);
  if (!listing) return res.status(404).json({ error: "Marketplace listing not found." });
  const status = safeString(req.body.status);
  if (!["available", "claimed"].includes(status)) return res.status(400).json({ error: "Status must be available or claimed." });
  listing.status = status; listing.updatedAt = new Date().toISOString(); writeStore(store);
  return res.json({ listing });
});
app.delete("/api/marketplace/:id", (req, res) => {
  const store = readStore(); const before = store.recyclerListings.length;
  store.recyclerListings = store.recyclerListings.filter(x => x.id !== req.params.id);
  if (before === store.recyclerListings.length) return res.status(404).json({ error: "Marketplace listing not found." });
  writeStore(store); return res.json({ ok: true });
});

app.get("/api/server-stats", (req, res) => {
  const s = readStore();
  res.json({ scans: Object.keys(s.scans).length, rewardedImages: s.verifiedHashes.length, hotspots: s.hotspots.length, marketplaceListings: s.recyclerListings.length });
});

// Upload and unexpected-error handler
app.use((error, req, res, next) => {
  console.error("Server error:", error);
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "Image is too large. Maximum upload size is 8 MB." });
    return res.status(400).json({ error: error.message });
  }
  if (error.message === "Please upload a JPG, PNG or WEBP image.") return res.status(400).json({ error: error.message });
  return res.status(500).json({ error: "Unexpected server error." });
});

function getLanAddresses() {
  const out = [];
  for (const group of Object.values(os.networkInterfaces())) {
    if (!Array.isArray(group)) continue;
    for (const item of group) if (item.family === "IPv4" && !item.internal) out.push(item.address);
  }
  return out;
}

ensureDataStore();
app.listen(PORT, HOST, () => {
  console.log("\n==========================================");
  console.log("  EcoVision AI V3.3 - GROQ VISION");
  console.log("  THE YEAGERISTICS");
  console.log("==========================================\n");
  console.log(`Local: http://localhost:${PORT}`);
  getLanAddresses().forEach(address => console.log(`LAN:   http://${address}:${PORT}`));
  console.log(`\nAI provider: Groq`);
  console.log(`Groq model: ${GROQ_MODEL}`);
  console.log(`Groq API configured: ${GROQ_API_KEY ? "YES" : "NO"}`);
  console.log("\n✓ AI waste scanner ready");
  console.log("✓ Disposal verification ready");
  console.log("✓ Duplicate protection ready");
  console.log("✓ Groq rate-limit protection ready");
  console.log("✓ Hotspot backend API ready");
  console.log("✓ Recycle Marketplace API ready");
  console.log("✓ Persistent JSON datastore ready\n");
});
