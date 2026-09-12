/* =========================================================
   ECOVISION AI V3.2
   Backend Server
   THE YEAGERISTICS

   Features:
   - Gemini AI waste analysis
   - Disposal proof verification
   - Exact-image duplicate protection
   - Smart Gemini 429 cooldown
   - 503 retry handling
   - Persistent JSON datastore
   - Hotspot backend API
   - Recycle Marketplace backend API
   - LAN/mobile access
   ========================================================= */

"use strict";

require("dotenv").config();

const express = require("express");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const os = require("os");

const { GoogleGenAI } = require("@google/genai");


/* =========================================================
   CONFIG
   ========================================================= */

const app = express();

const PORT =
  Number(process.env.PORT) ||
  3000;

const HOST =
  process.env.HOST ||
  "0.0.0.0";

const GEMINI_MODEL =
  process.env.GEMINI_MODEL ||
  "gemini-3.7-flash";

const GEMINI_API_KEY =
  process.env.GEMINI_API_KEY;

const MAX_FILE_SIZE =
  8 * 1024 * 1024;

const DATA_DIR =
  path.join(
    __dirname,
    "data"
  );

const STORE_FILE =
  path.join(
    DATA_DIR,
    "ecovision-store.json"
  );


/* =========================================================
   GEMINI CLIENT
   ========================================================= */

let ai = null;

if (GEMINI_API_KEY) {
  ai = new GoogleGenAI({
    apiKey:
      GEMINI_API_KEY
  });
}


/* =========================================================
   APP MIDDLEWARE
   ========================================================= */

app.disable(
  "x-powered-by"
);

app.use(
  express.json({
    limit: "1mb"
  })
);

app.use(
  express.urlencoded({
    extended: true
  })
);

app.use(
  express.static(
    __dirname
  )
);


/* =========================================================
   FILE UPLOAD
   ========================================================= */

const allowedMimeTypes =
  new Set([
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif"
  ]);

const storage =
  multer.memoryStorage();

const upload =
  multer({
    storage,

    limits: {
      fileSize:
        MAX_FILE_SIZE
    },

    fileFilter:
      (
        request,
        file,
        callback
      ) => {
        if (
          allowedMimeTypes.has(
            file.mimetype
          ) ||
          file.mimetype.startsWith(
            "image/"
          )
        ) {
          callback(
            null,
            true
          );

          return;
        }

        callback(
          new Error(
            "Only image files are allowed."
          )
        );
      }
  });


/* =========================================================
   DATA STORE
   ========================================================= */

function createDefaultStore() {
  return {
    scans: {},
    verifiedHashes: [],
    hotspots: [],
    recyclerListings: []
  };
}


function ensureDataStore() {
  if (
    !fs.existsSync(
      DATA_DIR
    )
  ) {
    fs.mkdirSync(
      DATA_DIR,
      {
        recursive: true
      }
    );
  }

  if (
    !fs.existsSync(
      STORE_FILE
    )
  ) {
    fs.writeFileSync(
      STORE_FILE,
      JSON.stringify(
        createDefaultStore(),
        null,
        2
      ),
      "utf8"
    );
  }
}


function normalizeStore(
  input
) {
  const source =
    input &&
    typeof input ===
      "object"
      ? input
      : {};

  return {
    scans:
      source.scans &&
      typeof source.scans ===
        "object"
        ? source.scans
        : {},

    verifiedHashes:
      Array.isArray(
        source.verifiedHashes
      )
        ? source.verifiedHashes
        : [],

    hotspots:
      Array.isArray(
        source.hotspots
      )
        ? source.hotspots
        : [],

    recyclerListings:
      Array.isArray(
        source.recyclerListings
      )
        ? source.recyclerListings
        : []
  };
}


function readStore() {
  ensureDataStore();

  try {
    const raw =
      fs.readFileSync(
        STORE_FILE,
        "utf8"
      );

    return normalizeStore(
      JSON.parse(raw)
    );

  } catch (error) {
    console.error(
      "Failed to read datastore:",
      error
    );

    const fresh =
      createDefaultStore();

    writeStore(fresh);

    return fresh;
  }
}


function writeStore(
  store
) {
  ensureDataStore();

  fs.writeFileSync(
    STORE_FILE,
    JSON.stringify(
      normalizeStore(store),
      null,
      2
    ),
    "utf8"
  );
}


/* =========================================================
   HELPERS
   ========================================================= */

function imageHash(
  buffer
) {
  return crypto
    .createHash(
      "sha256"
    )
    .update(buffer)
    .digest("hex");
}


function safeString(
  value,
  fallback = ""
) {
  if (
    typeof value !==
    "string"
  ) {
    return fallback;
  }

  return value
    .trim();
}


function safeBoolean(
  value
) {
  return value === true;
}


function safeNumber(
  value,
  fallback = 0
) {
  const number =
    Number(value);

  if (
    !Number.isFinite(
      number
    )
  ) {
    return fallback;
  }

  return number;
}


function clamp(
  value,
  min,
  max
) {
  return Math.min(
    Math.max(
      value,
      min
    ),
    max
  );
}


function createId(
  prefix
) {
  return `${prefix}-${crypto.randomUUID()}`;
}


function extractJsonText(
  text
) {
  if (!text) {
    throw new Error(
      "AI returned an empty response."
    );
  }

  let cleaned =
    String(text).trim();

  cleaned =
    cleaned.replace(
      /^```(?:json)?/i,
      ""
    );

  cleaned =
    cleaned.replace(
      /```$/i,
      ""
    );

  cleaned =
    cleaned.trim();

  const firstBrace =
    cleaned.indexOf("{");

  const lastBrace =
    cleaned.lastIndexOf("}");

  if (
    firstBrace === -1 ||
    lastBrace === -1
  ) {
    throw new Error(
      "AI response did not contain valid JSON."
    );
  }

  return cleaned.slice(
    firstBrace,
    lastBrace + 1
  );
}


function parseJsonResponse(
  text
) {
  return JSON.parse(
    extractJsonText(text)
  );
}


function getResponseText(
  response
) {
  if (
    typeof response?.text ===
    "string"
  ) {
    return response.text;
  }

  if (
    typeof response?.text ===
    "function"
  ) {
    return response.text();
  }

  const candidate =
    response?.candidates?.[0];

  const parts =
    candidate?.content?.parts;

  if (
    Array.isArray(parts)
  ) {
    return parts
      .map(
        (part) =>
          part.text || ""
      )
      .join("");
  }

  return "";
}


/* =========================================================
   GEMINI RATE LIMIT PROTECTION
   ========================================================= */

let geminiCooldownUntil =
  0;


function getCooldownSeconds() {
  const remaining =
    geminiCooldownUntil -
    Date.now();

  if (
    remaining <= 0
  ) {
    return 0;
  }

  return Math.ceil(
    remaining /
    1000
  );
}


function setGeminiCooldown(
  seconds
) {
  const safeSeconds =
    Math.max(
      1,
      Math.ceil(seconds)
    );

  geminiCooldownUntil =
    Math.max(
      geminiCooldownUntil,
      Date.now() +
        safeSeconds *
          1000
    );

  return safeSeconds;
}


function parseRetrySeconds(
  error
) {
  const text =
    JSON.stringify(
      error
    ) +
    " " +
    String(
      error?.message ||
      ""
    );

  const patterns = [
    /retry\s+in\s+([\d.]+)\s*s/i,
    /retryDelay["']?\s*:\s*["']?([\d.]+)s/i,
    /retry\s+after\s+([\d.]+)\s*seconds?/i,
    /retry-after["']?\s*:\s*["']?([\d.]+)/i
  ];

  for (
    const pattern of patterns
  ) {
    const match =
      text.match(pattern);

    if (match) {
      return Math.max(
        1,
        Math.ceil(
          Number(match[1])
        )
      );
    }
  }

  return 60;
}


function getErrorStatus(
  error
) {
  return (
    Number(
      error?.status
    ) ||
    Number(
      error?.statusCode
    ) ||
    Number(
      error?.code
    ) ||
    0
  );
}


function looksLike429(
  error
) {
  const status =
    getErrorStatus(error);

  const message =
    String(
      error?.message ||
      error ||
      ""
    ).toLowerCase();

  return (
    status === 429 ||
    message.includes(
      "resource_exhausted"
    ) ||
    message.includes(
      "quota"
    ) ||
    message.includes(
      "rate limit"
    )
  );
}


function looksLike503(
  error
) {
  const status =
    getErrorStatus(error);

  const message =
    String(
      error?.message ||
      error ||
      ""
    ).toLowerCase();

  return (
    status === 503 ||
    message.includes(
      "unavailable"
    ) ||
    message.includes(
      "overloaded"
    )
  );
}


function wait(
  milliseconds
) {
  return new Promise(
    (resolve) =>
      setTimeout(
        resolve,
        milliseconds
      )
  );
}


async function generateWithProtection(
  request
) {
  if (!ai) {
    const error =
      new Error(
        "Gemini API key is not configured."
      );

    error.status =
      503;

    throw error;
  }

  const cooldown =
    getCooldownSeconds();

  if (
    cooldown > 0
  ) {
    const error =
      new Error(
        `Gemini quota cooldown active. Try again in ${cooldown} seconds.`
      );

    error.status =
      429;

    error.retryAfter =
      cooldown;

    throw error;
  }

  const maxAttempts =
    3;

  for (
    let attempt = 1;
    attempt <= maxAttempts;
    attempt += 1
  ) {
    try {
      return await ai.models.generateContent(
        request
      );

    } catch (error) {
      if (
        looksLike429(
          error
        )
      ) {
        const retryAfter =
          setGeminiCooldown(
            parseRetrySeconds(
              error
            )
          );

        error.status =
          429;

        error.retryAfter =
          retryAfter;

        throw error;
      }

      if (
        looksLike503(
          error
        ) &&
        attempt <
          maxAttempts
      ) {
        const delay =
          attempt === 1
            ? 1500
            : 3000;

        console.log(
          `Gemini temporarily unavailable. Retrying in ${delay / 1000}s...`
        );

        await wait(
          delay
        );

        continue;
      }

      throw error;
    }
  }

  throw new Error(
    "AI request failed."
  );
}


/* =========================================================
   AI IMAGE CONTENT
   ========================================================= */

function imagePart(
  file
) {
  return {
    inlineData: {
      mimeType:
        file.mimetype ||
        "image/jpeg",

      data:
        file.buffer.toString(
          "base64"
        )
    }
  };
}


/* =========================================================
   AI WASTE ANALYSIS
   ========================================================= */

function normalizeWasteAnalysis(
  raw
) {
  const categories =
    new Set([
      "Plastic",
      "Paper",
      "Metal",
      "Glass",
      "Organic",
      "E-Waste",
      "Textile",
      "Mixed",
      "Other"
    ]);

  let category =
    safeString(
      raw.category,
      "Other"
    );

  if (
    !categories.has(
      category
    )
  ) {
    category =
      "Other";
  }

  const isWaste =
    safeBoolean(
      raw.isWaste
    );

  let points =
    Math.round(
      safeNumber(
        raw.potentialEcoPoints,
        0
      )
    );

  points =
    clamp(
      points,
      0,
      25
    );

  if (!isWaste) {
    points = 0;
  }

  return {
    item:
      safeString(
        raw.item,
        "Unknown item"
      ),

    category,

    isWaste,

    material:
      safeString(
        raw.material,
        "Unknown"
      ),

    brand:
      safeString(
        raw.brand,
        "Not detected"
      ),

    recyclable:
      safeBoolean(
        raw.recyclable
      ),

    confidence:
      clamp(
        Math.round(
          safeNumber(
            raw.confidence,
            0
          )
        ),
        0,
        100
      ),

    bin:
      safeString(
        raw.bin,
        "Follow local waste rules"
      ),

    instructions:
      safeString(
        raw.instructions,
        "Dispose responsibly according to local rules."
      ),

    reason:
      safeString(
        raw.reason,
        ""
      ),

    reuseSuggestion:
      safeString(
        raw.reuseSuggestion,
        "No safe reuse suggestion available."
      ),

    potentialEcoPoints:
      points
  };
}


async function analyseWasteWithAI(
  file
) {
  const prompt = `
You are the waste-analysis engine for a school exhibition prototype called EcoVision AI.

Analyse ONLY the main physical object visible in the supplied image.

Your task is to decide whether it genuinely appears to be discarded physical waste or litter.

IMPORTANT RULES:

1. A recyclable object is NOT automatically waste.
2. A clean, intact, unopened, normally displayed or actively used product should usually be classified as NOT waste.
3. People, animals, vehicles, buildings, screens, digital artwork, posters, documents, landscapes and random non-waste objects must be NOT waste.
4. Only classify something as waste when visual context reasonably suggests it is discarded, empty, damaged, used, littered, thrown away, abandoned or clearly intended for disposal.
5. Be conservative. If uncertain whether the object is waste, choose isWaste=false.
6. Detect brand ONLY when clearly visible on packaging. Never guess a brand.
7. AI confidence is only an estimate from 0 to 100.
8. potentialEcoPoints:
   - NOT waste = 0
   - genuine waste = between 5 and 25
   - higher points may be used for harder-to-handle waste, but stay conservative.
9. Give practical disposal advice.
10. Reuse suggestions must be safe, realistic and simple.
11. Do not recommend unsafe reuse of contaminated, sharp, medical, chemical, electrical or hazardous material.
12. Do not claim municipal rules are universal. Use general guidance.

Allowed categories:
Plastic
Paper
Metal
Glass
Organic
E-Waste
Textile
Mixed
Other

Return ONLY valid JSON in exactly this structure:

{
  "item": "short object name",
  "category": "Plastic | Paper | Metal | Glass | Organic | E-Waste | Textile | Mixed | Other",
  "isWaste": true,
  "material": "main material",
  "brand": "visible brand or Not detected",
  "recyclable": true,
  "confidence": 0,
  "bin": "recommended destination or collection type",
  "instructions": "short practical disposal instructions",
  "reason": "short explanation of why it was or was not considered waste",
  "reuseSuggestion": "safe reuse suggestion or No safe reuse suggestion available",
  "potentialEcoPoints": 0
}
`;

  const response =
    await generateWithProtection({
      model:
        GEMINI_MODEL,

      contents: [
        {
          role:
            "user",

          parts: [
            {
              text:
                prompt
            },

            imagePart(
              file
            )
          ]
        }
      ],

      config: {
        temperature:
          0.2,

        responseMimeType:
          "application/json"
      }
    });

  const text =
    await getResponseText(
      response
    );

  const raw =
    parseJsonResponse(
      text
    );

  return normalizeWasteAnalysis(
    raw
  );
}


/* =========================================================
   AI DISPOSAL VERIFICATION
   ========================================================= */

function normalizeVerification(
  raw
) {
  return {
    verified:
      safeBoolean(
        raw.verified
      ),

    confidence:
      clamp(
        Math.round(
          safeNumber(
            raw.confidence,
            0
          )
        ),
        0,
        100
      ),

    reason:
      safeString(
        raw.reason,
        "Unable to verify disposal clearly."
      )
  };
}


async function verifyDisposalWithAI(
  file,
  scan
) {
  const prompt = `
You are the disposal-proof verification engine for EcoVision AI.

A user previously scanned this waste candidate:

Item: ${scan.analysis.item}
Category: ${scan.analysis.category}
Material: ${scan.analysis.material}
Recommended destination: ${scan.analysis.bin}
Original disposal guidance: ${scan.analysis.instructions}

Now inspect the NEW proof image.

Your task is NOT to identify the item again.
Your task is to decide whether the image clearly shows responsible disposal, recycling, reuse collection, or an appropriate waste collection outcome.

STRICT VERIFICATION RULES:

1. verified=true ONLY when the proof is visually convincing.
2. The waste should clearly appear inside or at an appropriate dustbin, recycling container, collection facility, e-waste collection point, compost system or similarly responsible destination.
3. A random room, floor, street, hand-held item, unclear image or the same waste merely being shown again is NOT enough.
4. If the disposal result cannot be seen clearly, verified=false.
5. Do not approve simply because a dustbin exists somewhere in the background.
6. Be conservative to reduce fake EcoPoint claims.
7. confidence is an AI estimate from 0 to 100.
8. Explain the decision briefly.

Return ONLY valid JSON:

{
  "verified": true,
  "confidence": 0,
  "reason": "short explanation"
}
`;

  const response =
    await generateWithProtection({
      model:
        GEMINI_MODEL,

      contents: [
        {
          role:
            "user",

          parts: [
            {
              text:
                prompt
            },

            imagePart(
              file
            )
          ]
        }
      ],

      config: {
        temperature:
          0.1,

        responseMimeType:
          "application/json"
      }
    });

  const text =
    await getResponseText(
      response
    );

  return normalizeVerification(
    parseJsonResponse(
      text
    )
  );
}


/* =========================================================
   STATUS ENDPOINT
   ========================================================= */

app.get(
  "/api/status",
  (
    request,
    response
  ) => {
    response.json({
      ok: true,

      app:
        "EcoVision AI",

      version:
        "3.2",

      model:
        GEMINI_MODEL,

      aiConfigured:
        Boolean(
          GEMINI_API_KEY
        ),

      cooldownSeconds:
        getCooldownSeconds()
    });
  }
);


/* =========================================================
   ANALYSE ENDPOINT
   ========================================================= */

app.post(
  "/analyze",

  upload.single(
    "image"
  ),

  async (
    request,
    response
  ) => {
    try {
      if (!request.file) {
        return response
          .status(400)
          .json({
            error:
              "No image was uploaded."
          });
      }

      if (!GEMINI_API_KEY) {
        return response
          .status(503)
          .json({
            error:
              "Gemini API is not configured on the server."
          });
      }

      const store =
        readStore();

      const hash =
        imageHash(
          request.file.buffer
        );

      const previouslyRewarded =
        store.verifiedHashes.includes(
          hash
        );

      const analysis =
        await analyseWasteWithAI(
          request.file
        );

      if (
        previouslyRewarded
      ) {
        analysis.potentialEcoPoints =
          0;

        analysis.reason =
          `${analysis.reason} This exact image has already received a verified reward.`
            .trim();
      }

      const scanId =
        crypto.randomUUID();

      store.scans[
        scanId
      ] = {
        scanId,

        originalHash:
          hash,

        analysis,

        duplicate:
          previouslyRewarded,

        verified:
          false,

        awardedPoints:
          0,

        createdAt:
          new Date().toISOString()
      };

      writeStore(
        store
      );

      response.json({
        scanId,

        duplicate:
          previouslyRewarded,

        analysis
      });

    } catch (error) {
      console.error(
        "Analyse endpoint error:",
        error
      );

      if (
        looksLike429(
          error
        ) ||
        error.status === 429
      ) {
        const retryAfter =
          error.retryAfter ||
          getCooldownSeconds() ||
          60;

        response.set(
          "Retry-After",
          String(
            retryAfter
          )
        );

        return response
          .status(429)
          .json({
            error:
              `Gemini quota is temporarily exhausted. Try again in about ${retryAfter} seconds.`,

            retryAfter
          });
      }

      if (
        looksLike503(
          error
        )
      ) {
        return response
          .status(503)
          .json({
            error:
              "Gemini is temporarily unavailable. Please try again shortly."
          });
      }

      response
        .status(500)
        .json({
          error:
            error.message ||
            "Unable to analyse this image."
        });
    }
  }
);


/* =========================================================
   VERIFY DISPOSAL ENDPOINT
   ========================================================= */

app.post(
  "/verify-disposal",

  upload.single(
    "proofImage"
  ),

  async (
    request,
    response
  ) => {
    try {
      const scanId =
        safeString(
          request.body.scanId
        );

      if (!scanId) {
        return response
          .status(400)
          .json({
            error:
              "scanId is required."
          });
      }

      if (!request.file) {
        return response
          .status(400)
          .json({
            error:
              "A disposal proof image is required."
          });
      }

      const store =
        readStore();

      const scan =
        store.scans[
          scanId
        ];

      if (!scan) {
        return response
          .status(404)
          .json({
            error:
              "This scan could not be found."
          });
      }

      if (
        scan.verified
      ) {
        return response
          .status(409)
          .json({
            error:
              "This scan has already been verified and rewarded.",

            verified:
              true,

            awardedPoints:
              scan.awardedPoints ||
              0
          });
      }

      if (
        scan.duplicate
      ) {
        return response
          .status(409)
          .json({
            error:
              "This exact waste image has already received a verified reward."
          });
      }

      if (
        !scan.analysis.isWaste ||
        scan.analysis
          .potentialEcoPoints <=
          0
      ) {
        return response
          .status(400)
          .json({
            error:
              "This scan is not eligible for EcoPoints."
          });
      }

      if (
        store.verifiedHashes.includes(
          scan.originalHash
        )
      ) {
        return response
          .status(409)
          .json({
            error:
              "This waste image has already received a reward."
          });
      }

      const proofHash =
        imageHash(
          request.file.buffer
        );

      /*
        Save Gemini quota:
        byte-identical proof to original image
        can be rejected immediately.
      */

      if (
        proofHash ===
        scan.originalHash
      ) {
        return response.json({
          verified:
            false,

          confidence:
            100,

          reason:
            "The disposal proof is identical to the original scan image, so it does not demonstrate a new disposal action.",

          awardedPoints:
            0
        });
      }

      const verification =
        await verifyDisposalWithAI(
          request.file,
          scan
        );

      if (
        !verification.verified
      ) {
        return response.json({
          ...verification,

          awardedPoints:
            0
        });
      }

      /*
        Reward issuance happens server-side.
      */

      const awardedPoints =
        Math.max(
          0,
          Math.round(
            safeNumber(
              scan.analysis
                .potentialEcoPoints,
              0
            )
          )
        );

      scan.verified =
        true;

      scan.verifiedAt =
        new Date().toISOString();

      scan.verification =
        verification;

      scan.proofHash =
        proofHash;

      scan.awardedPoints =
        awardedPoints;

      if (
        !store.verifiedHashes.includes(
          scan.originalHash
        )
      ) {
        store.verifiedHashes.push(
          scan.originalHash
        );
      }

      writeStore(
        store
      );

      response.json({
        verified:
          true,

        confidence:
          verification.confidence,

        reason:
          verification.reason,

        awardedPoints
      });

    } catch (error) {
      console.error(
        "Verification endpoint error:",
        error
      );

      if (
        looksLike429(
          error
        ) ||
        error.status === 429
      ) {
        const retryAfter =
          error.retryAfter ||
          getCooldownSeconds() ||
          60;

        response.set(
          "Retry-After",
          String(
            retryAfter
          )
        );

        return response
          .status(429)
          .json({
            error:
              `Gemini quota is temporarily exhausted. Try again in about ${retryAfter} seconds.`,

            retryAfter
          });
      }

      if (
        looksLike503(
          error
        )
      ) {
        return response
          .status(503)
          .json({
            error:
              "Gemini is temporarily unavailable. Please try again shortly."
          });
      }

      response
        .status(500)
        .json({
          error:
            error.message ||
            "Unable to verify disposal proof."
        });
    }
  }
);


/* =========================================================
   HOTSPOT BACKEND API
   ========================================================= */

app.get(
  "/api/hotspots",
  (
    request,
    response
  ) => {
    const store =
      readStore();

    response.json({
      hotspots:
        store.hotspots
    });
  }
);


app.post(
  "/api/hotspots",
  (
    request,
    response
  ) => {
    try {
      const title =
        safeString(
          request.body.title
        );

      const description =
        safeString(
          request.body.description
        );

      const severity =
        safeString(
          request.body.severity,
          "Medium"
        );

      const location =
        safeString(
          request.body.location
        );

      if (!title) {
        return response
          .status(400)
          .json({
            error:
              "Hotspot title is required."
          });
      }

      if (!location) {
        return response
          .status(400)
          .json({
            error:
              "Hotspot location is required."
          });
      }

      const validSeverity =
        ["Low", "Medium", "High"]
          .includes(
            severity
          )
          ? severity
          : "Medium";

      let coordinates =
        null;

      const latitude =
        Number(
          request.body
            ?.coordinates
            ?.latitude
        );

      const longitude =
        Number(
          request.body
            ?.coordinates
            ?.longitude
        );

      if (
        Number.isFinite(
          latitude
        ) &&
        Number.isFinite(
          longitude
        ) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180
      ) {
        coordinates = {
          latitude,
          longitude
        };
      }

      const hotspot = {
        id:
          createId(
            "hotspot"
          ),

        title:
          title.slice(
            0,
            120
          ),

        description:
          description.slice(
            0,
            500
          ),

        severity:
          validSeverity,

        location:
          location.slice(
            0,
            180
          ),

        coordinates,

        createdAt:
          new Date().toISOString()
      };

      const store =
        readStore();

      store.hotspots.unshift(
        hotspot
      );

      writeStore(
        store
      );

      response
        .status(201)
        .json({
          hotspot
        });

    } catch (error) {
      console.error(
        "Hotspot create error:",
        error
      );

      response
        .status(500)
        .json({
          error:
            "Unable to save hotspot."
        });
    }
  }
);


app.delete(
  "/api/hotspots/:id",
  (
    request,
    response
  ) => {
    const store =
      readStore();

    const before =
      store.hotspots.length;

    store.hotspots =
      store.hotspots.filter(
        (item) =>
          item.id !==
          request.params.id
      );

    if (
      before ===
      store.hotspots.length
    ) {
      return response
        .status(404)
        .json({
          error:
            "Hotspot not found."
        });
    }

    writeStore(
      store
    );

    response.json({
      ok: true
    });
  }
);


/* =========================================================
   RECYCLE MARKETPLACE BACKEND API
   ========================================================= */

app.get(
  "/api/marketplace",
  (
    request,
    response
  ) => {
    const store =
      readStore();

    response.json({
      listings:
        store.recyclerListings
    });
  }
);


app.post(
  "/api/marketplace",
  (
    request,
    response
  ) => {
    try {
      const item =
        safeString(
          request.body.item
        );

      const category =
        safeString(
          request.body.category,
          "Mixed"
        );

      const quantity =
        safeString(
          request.body.quantity
        );

      const description =
        safeString(
          request.body.description
        );

      if (!item) {
        return response
          .status(400)
          .json({
            error:
              "Item name is required."
          });
      }

      if (!quantity) {
        return response
          .status(400)
          .json({
            error:
              "Quantity is required."
          });
      }

      const validCategories =
        [
          "Plastic",
          "Paper",
          "Metal",
          "Glass",
          "E-Waste",
          "Textile",
          "Mixed"
        ];

      const listing = {
        id:
          createId(
            "listing"
          ),

        item:
          item.slice(
            0,
            120
          ),

        category:
          validCategories.includes(
            category
          )
            ? category
            : "Mixed",

        quantity:
          quantity.slice(
            0,
            80
          ),

        description:
          description.slice(
            0,
            500
          ),

        status:
          "available",

        createdAt:
          new Date().toISOString()
      };

      const store =
        readStore();

      store.recyclerListings.unshift(
        listing
      );

      writeStore(
        store
      );

      response
        .status(201)
        .json({
          listing
        });

    } catch (error) {
      console.error(
        "Marketplace create error:",
        error
      );

      response
        .status(500)
        .json({
          error:
            "Unable to create marketplace listing."
        });
    }
  }
);


app.patch(
  "/api/marketplace/:id",
  (
    request,
    response
  ) => {
    const store =
      readStore();

    const listing =
      store.recyclerListings.find(
        (item) =>
          item.id ===
          request.params.id
      );

    if (!listing) {
      return response
        .status(404)
        .json({
          error:
            "Marketplace listing not found."
        });
    }

    const requestedStatus =
      safeString(
        request.body.status
      );

    if (
      ![
        "available",
        "claimed"
      ].includes(
        requestedStatus
      )
    ) {
      return response
        .status(400)
        .json({
          error:
            "Status must be available or claimed."
        });
    }

    listing.status =
      requestedStatus;

    listing.updatedAt =
      new Date().toISOString();

    writeStore(
      store
    );

    response.json({
      listing
    });
  }
);


app.delete(
  "/api/marketplace/:id",
  (
    request,
    response
  ) => {
    const store =
      readStore();

    const before =
      store.recyclerListings.length;

    store.recyclerListings =
      store.recyclerListings.filter(
        (item) =>
          item.id !==
          request.params.id
      );

    if (
      before ===
      store.recyclerListings.length
    ) {
      return response
        .status(404)
        .json({
          error:
            "Marketplace listing not found."
        });
    }

    writeStore(
      store
    );

    response.json({
      ok: true
    });
  }
);


/* =========================================================
   OPTIONAL DEBUG STATS
   No secret information returned.
   ========================================================= */

app.get(
  "/api/server-stats",
  (
    request,
    response
  ) => {
    const store =
      readStore();

    response.json({
      scans:
        Object.keys(
          store.scans
        ).length,

      rewardedImages:
        store
          .verifiedHashes
          .length,

      hotspots:
        store.hotspots.length,

      marketplaceListings:
        store
          .recyclerListings
          .length
    });
  }
);


/* =========================================================
   MULTER / GENERAL ERROR HANDLER
   ========================================================= */

app.use(
  (
    error,
    request,
    response,
    next
  ) => {
    console.error(
      "Server error:",
      error
    );

    if (
      error instanceof
      multer.MulterError
    ) {
      if (
        error.code ===
        "LIMIT_FILE_SIZE"
      ) {
        return response
          .status(413)
          .json({
            error:
              "Image is too large. Maximum upload size is 8 MB."
          });
      }

      return response
        .status(400)
        .json({
          error:
            error.message
        });
    }

    if (
      error?.message ===
      "Only image files are allowed."
    ) {
      return response
        .status(400)
        .json({
          error:
            error.message
        });
    }

    response
      .status(500)
      .json({
        error:
          "Unexpected server error."
      });
  }
);


/* =========================================================
   START SERVER
   ========================================================= */

function getLanAddresses() {
  const interfaces =
    os.networkInterfaces();

  const addresses = [];

  for (
    const group of Object.values(
      interfaces
    )
  ) {
    if (
      !Array.isArray(group)
    ) {
      continue;
    }

    for (
      const item of group
    ) {
      if (
        item.family ===
          "IPv4" &&
        !item.internal
      ) {
        addresses.push(
          item.address
        );
      }
    }
  }

  return addresses;
}


ensureDataStore();


app.listen(
  PORT,
  HOST,
  () => {
    console.log("");
    console.log(
      "=========================================="
    );

    console.log(
      "  EcoVision AI V3.2"
    );

    console.log(
      "  THE YEAGERISTICS"
    );

    console.log(
      "=========================================="
    );

    console.log("");

    console.log(
      `Local: http://localhost:${PORT}`
    );

    const addresses =
      getLanAddresses();

    addresses.forEach(
      (address) => {
        console.log(
          `LAN:   http://${address}:${PORT}`
        );
      }
    );

    console.log("");

    console.log(
      `Gemini model: ${GEMINI_MODEL}`
    );

    console.log(
      `Gemini API configured: ${
        GEMINI_API_KEY
          ? "YES"
          : "NO"
      }`
    );

    console.log("");

    console.log(
      "✓ AI waste scanner ready"
    );

    console.log(
      "✓ Disposal verification ready"
    );

    console.log(
      "✓ Duplicate protection ready"
    );

    console.log(
      "✓ Smart 429/503 protection ready"
    );

    console.log(
      "✓ Hotspot backend API ready"
    );

    console.log(
      "✓ Recycle Marketplace API ready"
    );

    console.log(
      "✓ Persistent JSON datastore ready"
    );

    console.log("");
  }
);