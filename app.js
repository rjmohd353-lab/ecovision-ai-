/* =========================================================
   ECOVISION AI V3.1
   THE YEAGERISTICS
   Full Frontend Application
   ========================================================= */

"use strict";

/* =========================================================
   CONFIG
   ========================================================= */

const APP_VERSION = 3;

const STORAGE_KEY = "ecovision_state_v3";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif"
];


/* =========================================================
   DEFAULT STATE
   ========================================================= */

const DEFAULT_STATE = {
  version: APP_VERSION,

  profile: {
    name: "EcoVision User"
  },

  points: 0,
  scans: 0,
  verified: 0,
  streak: 0,
  wasteSaved: 0,

  lastActionDate: null,

  scanHistory: [],
  activity: [],
  badges: [],

  hotspots: [],
  recyclerListings: []
};


/* =========================================================
   GLOBAL VARIABLES
   ========================================================= */

let state = loadState();

let selectedImageFile = null;
let selectedImageURL = null;

let selectedProofFile = null;
let selectedProofURL = null;

let currentScanId = null;
let currentScanRecord = null;

let historyFilter = "all";

let cooldownTimer = null;
let cooldownRemaining = 0;

let hotspotDraftCoordinates = null;

let ecoMap = null;
let ecoMapMarkers = [];
let temporaryHotspotMarker = null;


/* =========================================================
   STATE
   ========================================================= */

function loadState() {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY);

    if (raw) {
      const parsed = JSON.parse(raw);

      return normalizeState(parsed);
    }

    /*
      Attempt migration from older EcoVision versions.
    */

    const oldKeys = [
      "ecovision_state_v2",
      "ecovisionState",
      "ecoVisionState"
    ];

    for (const key of oldKeys) {
      const oldRaw =
        localStorage.getItem(key);

      if (!oldRaw) {
        continue;
      }

      try {
        const oldState =
          JSON.parse(oldRaw);

        const migrated =
          normalizeState(oldState);

        migrated.version =
          APP_VERSION;

        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(migrated)
        );

        return migrated;

      } catch (error) {
        console.warn(
          "Could not migrate old EcoVision state:",
          error
        );
      }
    }

  } catch (error) {
    console.error(
      "Could not load EcoVision state:",
      error
    );
  }

  return structuredCloneSafe(
    DEFAULT_STATE
  );
}


function normalizeState(input) {
  const safe =
    input &&
    typeof input === "object"
      ? input
      : {};

  return {
    version: APP_VERSION,

    profile: {
      name:
        safe.profile?.name ||
        safe.profileName ||
        "EcoVision User"
    },

    points:
      numberOrZero(
        safe.points
      ),

    scans:
      numberOrZero(
        safe.scans
      ),

    verified:
      numberOrZero(
        safe.verified
      ),

    streak:
      numberOrZero(
        safe.streak
      ),

    wasteSaved:
      numberOrZero(
        safe.wasteSaved
      ),

    lastActionDate:
      safe.lastActionDate ||
      null,

    scanHistory:
      Array.isArray(
        safe.scanHistory
      )
        ? safe.scanHistory
        : [],

    activity:
      Array.isArray(
        safe.activity
      )
        ? safe.activity
        : [],

    badges:
      Array.isArray(
        safe.badges
      )
        ? safe.badges
        : [],

    hotspots:
      Array.isArray(
        safe.hotspots
      )
        ? safe.hotspots
        : [],

    recyclerListings:
      Array.isArray(
        safe.recyclerListings
      )
        ? safe.recyclerListings
        : []
  };
}


function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(state)
    );
  } catch (error) {
    console.error(
      "Could not save EcoVision state:",
      error
    );
  }
}


function structuredCloneSafe(value) {
  return JSON.parse(
    JSON.stringify(value)
  );
}


function numberOrZero(value) {
  const num =
    Number(value);

  return Number.isFinite(num)
    ? num
    : 0;
}


/* =========================================================
   HELPERS
   ========================================================= */

function escapeHTML(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}


function formatDate(dateString) {
  if (!dateString) {
    return "Unknown";
  }

  try {
    return new Intl.DateTimeFormat(
      "en-IN",
      {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
      }
    ).format(
      new Date(dateString)
    );
  } catch {
    return "Unknown";
  }
}


function clamp(
  value,
  min,
  max
) {
  return Math.min(
    Math.max(value, min),
    max
  );
}


function uniqueId(prefix = "id") {
  if (
    window.crypto &&
    typeof crypto.randomUUID ===
      "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}`;
}


function categoryIcon(category) {
  const icons = {
    Plastic: "♻",
    Paper: "▤",
    Metal: "⚙",
    Glass: "◇",
    Organic: "🌿",
    "E-Waste": "⚡",
    Textile: "▦",
    Mixed: "♻",
    Other: "○"
  };

  return icons[category] || "○";
}


function statusLabel(status) {
  switch (status) {
    case "verified":
      return "Verified";

    case "pending":
      return "Awaiting Proof";

    case "duplicate":
      return "Duplicate";

    case "not-waste":
      return "Not Waste";

    default:
      return "Processed";
  }
}


function getTodayKey() {
  const now =
    new Date();

  return [
    now.getFullYear(),
    String(
      now.getMonth() + 1
    ).padStart(2, "0"),
    String(
      now.getDate()
    ).padStart(2, "0")
  ].join("-");
}


function dayDifference(
  first,
  second
) {
  const a =
    new Date(
      `${first}T00:00:00`
    );

  const b =
    new Date(
      `${second}T00:00:00`
    );

  return Math.round(
    (b - a) /
      86400000
  );
}


/* =========================================================
   TOASTS
   ========================================================= */

function showToast(
  message,
  type = "info",
  duration = 3200
) {
  const container =
    document.getElementById(
      "toastContainer"
    );

  if (!container) {
    console.log(message);
    return;
  }

  const toast =
    document.createElement(
      "div"
    );

  toast.className =
    `toast toast-${type}`;

  toast.innerHTML = `
    <div class="toast-dot"></div>

    <div class="toast-copy">
      ${escapeHTML(message)}
    </div>
  `;

  container.appendChild(
    toast
  );

  requestAnimationFrame(
    () => {
      toast.classList.add(
        "show"
      );
    }
  );

  setTimeout(
    () => {
      toast.classList.remove(
        "show"
      );

      setTimeout(
        () => toast.remove(),
        300
      );
    },
    duration
  );
}


/* =========================================================
   NAVIGATION
   ========================================================= */

function showScreen(
  screenId,
  button = null
) {
  const screens =
    document.querySelectorAll(
      ".screen"
    );

  screens.forEach(
    (screen) => {
      screen.classList.remove(
        "active-screen"
      );
    }
  );

  const target =
    document.getElementById(
      screenId
    );

  if (!target) {
    return;
  }

  target.classList.add(
    "active-screen"
  );

  document
    .querySelectorAll(
      ".nav-btn"
    )
    .forEach(
      (navButton) => {
        navButton.classList.remove(
          "active"
        );
      }
    );

  if (button) {
    button.classList.add(
      "active"
    );
  } else {
    const matching =
      document.querySelector(
        `.nav-btn[data-screen="${screenId}"]`
      );

    if (matching) {
      matching.classList.add(
        "active"
      );
    }
  }

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });

  if (
    screenId ===
    "analyticsScreen"
  ) {
    renderAnalytics();
  }

  if (
    screenId ===
    "rewardsScreen"
  ) {
    renderRewards();
  }

  if (
    screenId ===
    "profileScreen"
  ) {
    renderProfile();
  }

  if (
    screenId ===
    "historyScreen"
  ) {
    renderHistory();
  }

  if (
    screenId ===
    "mapScreen"
  ) {
    renderHotspots();

    setTimeout(
      () => {
        initializeEcoVisionMap();

        if (ecoMap) {
          ecoMap.invalidateSize();
          renderRealMapMarkers();
        }
      },
      180
    );
  }

  if (
    screenId ===
    "recyclerScreen"
  ) {
    renderRecyclerListings();
  }
}


/* =========================================================
   DASHBOARD
   ========================================================= */

function updateUI() {
  evaluateBadges();

  setText(
    "points",
    state.points
  );

  setText(
    "rewardPoints",
    state.points
  );

  setText(
    "profilePoints",
    state.points
  );

  setText(
    "scanCount",
    state.scans
  );

  setText(
    "verifiedCount",
    state.verified
  );

  setText(
    "streakCount",
    state.streak
  );

  setText(
    "profileScans",
    state.scans
  );

  setText(
    "profileVerified",
    state.verified
  );

  setText(
    "profileStreak",
    state.streak
  );

  const wasteText =
    `${state.wasteSaved.toFixed(
      2
    )} kg`;

  setText(
    "wasteSaved",
    wasteText
  );

  setText(
    "profileWasteSaved",
    wasteText
  );

  setText(
    "analyticsWasteDiverted",
    wasteText
  );

  const weeklyPercent =
    clamp(
      state.points,
      0,
      100
    );

  setText(
    "weeklyProgressText",
    `${weeklyPercent}%`
  );

  setWidth(
    "weeklyProgressBar",
    weeklyPercent
  );

  renderActivity();
  renderRewards();
  renderHistory();
  renderProfile();
  renderAnalytics();
  renderHotspots();
  renderRecyclerListings();

  saveState();
}


function setText(
  id,
  value
) {
  const element =
    document.getElementById(
      id
    );

  if (element) {
    element.textContent =
      value;
  }
}


function setWidth(
  id,
  percent
) {
  const element =
    document.getElementById(
      id
    );

  if (element) {
    element.style.width =
      `${clamp(
        percent,
        0,
        100
      )}%`;
  }
}


/* =========================================================
   SCANNER
   ========================================================= */

function openScanner() {
  const scanner =
    document.getElementById(
      "scanner"
    );

  if (!scanner) {
    return;
  }

  scanner.classList.remove(
    "hidden"
  );

  document.body.classList.add(
    "scanner-open"
  );
}


function closeScanner() {
  const scanner =
    document.getElementById(
      "scanner"
    );

  if (scanner) {
    scanner.classList.add(
      "hidden"
    );
  }

  document.body.classList.remove(
    "scanner-open"
  );
}


function resetScannerResult() {
  currentScanId = null;
  currentScanRecord = null;

  const result =
    document.getElementById(
      "result"
    );

  if (result) {
    result.innerHTML = "";
    result.classList.add(
      "hidden"
    );
  }

  resetVerificationPanel();
}


function validateImageFile(file) {
  if (!file) {
    return false;
  }

  if (
    !ALLOWED_TYPES.includes(
      file.type
    ) &&
    !file.type.startsWith(
      "image/"
    )
  ) {
    showToast(
      "Please choose a valid image.",
      "error"
    );

    return false;
  }

  if (
    file.size >
    MAX_IMAGE_SIZE
  ) {
    showToast(
      "Image is too large. Maximum size is 8 MB.",
      "error",
      4500
    );

    return false;
  }

  return true;
}


function handleWasteImageSelected(
  event
) {
  const file =
    event.target.files?.[0];

  if (
    !validateImageFile(file)
  ) {
    return;
  }

  selectedImageFile =
    file;

  resetScannerResult();

  if (
    selectedImageURL
  ) {
    URL.revokeObjectURL(
      selectedImageURL
    );
  }

  selectedImageURL =
    URL.createObjectURL(file);

  const preview =
    document.getElementById(
      "preview"
    );

  if (preview) {
    preview.src =
      selectedImageURL;

    preview.classList.remove(
      "hidden"
    );
  }

  const button =
    document.getElementById(
      "analyseBtn"
    );

  if (button) {
    button.classList.remove(
      "hidden"
    );
  }

  showToast(
    "Image ready for AI analysis.",
    "success"
  );
}


/* =========================================================
   IMAGE OPTIMIZATION FOR FASTER AI SCANNING
   Keeps small images unchanged; resizes/compresses large ones.
   ========================================================= */
async function optimizeWasteImage(file) {
  if (!(file instanceof File)) return file;

  // Avoid unnecessary processing for already-small images.
  if (file.size <= 1200 * 1024) {
    try {
      const bitmap = await createImageBitmap(file);
      const needsResize = Math.max(bitmap.width, bitmap.height) > 1600;
      bitmap.close();
      if (!needsResize) return file;
    } catch (error) {
      console.warn("Image optimization skipped; using original image:", error);
      return file;
    }
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (error) {
    console.warn("This image format cannot be optimized in this browser; using original:", error);
    return file;
  }

  try {
    const maxDimension = 1600;
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return file;

    context.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise(resolve => {
      canvas.toBlob(resolve, "image/jpeg", 0.82);
    });

    if (!blob || blob.size >= file.size) return file;

    return new File([blob], "ecovision-scan.jpg", {
      type: "image/jpeg",
      lastModified: Date.now()
    });
  } finally {
    bitmap.close();
  }
}


async function analyseWaste() {
  if (!selectedImageFile) {
    showToast(
      "Choose a waste image first.",
      "warning"
    );

    return;
  }

  if (
    cooldownRemaining > 0
  ) {
    showToast(
      `AI cooldown active. Try again in ${cooldownRemaining}s.`,
      "warning"
    );

    return;
  }

  const button =
    document.getElementById(
      "analyseBtn"
    );

  const loading =
    document.getElementById(
      "loading"
    );

  const result =
    document.getElementById(
      "result"
    );

  if (button) {
    button.disabled =
      true;
  }

  if (loading) {
    loading.classList.remove(
      "hidden"
    );
  }

  if (result) {
    result.classList.add(
      "hidden"
    );
  }

  rotateLoadingMessages();

  const formData =
    new FormData();

  let imageForAnalysis = selectedImageFile;

  try {
    imageForAnalysis = await optimizeWasteImage(selectedImageFile);
  } catch (optimizationError) {
    console.warn("Using original image after optimization issue:", optimizationError);
  }

  formData.append(
    "image",
    imageForAnalysis,
    imageForAnalysis.name || "ecovision-upload"
  );

  try {
    const response =
      await fetch(
        "/analyze",
        {
          method: "POST",
          body: formData
        }
      );

    const data =
      await safeJSON(response);

    if (!response.ok) {
      if (
        response.status === 429
      ) {
        const retry =
          Number(
            data.retryAfter ||
            response.headers.get(
              "Retry-After"
            ) ||
            60
          );

        startCooldown(
          retry
        );
      }

      throw new Error(
        data.error ||
        "AI analysis failed."
      );
    }

    handleAnalysisSuccess(
      data
    );

  } catch (error) {
    console.error(
      "Analysis failed:",
      error
    );

    renderScannerError(
      error.message ||
      "Unable to analyse image."
    );

  } finally {
    if (loading) {
      loading.classList.add(
        "hidden"
      );
    }

    if (button) {
      button.disabled =
        cooldownRemaining > 0;
    }
  }
}


function rotateLoadingMessages() {
  const target =
    document.getElementById(
      "loadingMessage"
    );

  if (!target) {
    return;
  }

  const messages = [
    "Inspecting the main object...",
    "Checking whether it appears to be waste...",
    "Identifying material and category...",
    "Looking for visible branding...",
    "Preparing responsible disposal guidance..."
  ];

  let index = 0;

  target.textContent =
    messages[index];

  const timer =
    setInterval(
      () => {
        const loading =
          document.getElementById(
            "loading"
          );

        if (
          !loading ||
          loading.classList.contains(
            "hidden"
          )
        ) {
          clearInterval(
            timer
          );

          return;
        }

        index =
          (index + 1) %
          messages.length;

        target.textContent =
          messages[index];
      },
      1400
    );
}


function handleAnalysisSuccess(
  data
) {
  const analysis =
    data.analysis ||
    data.result ||
    data;

  const scanId =
    data.scanId ||
    analysis.scanId ||
    uniqueId("scan");

  const potentialPoints =
    Number(
      analysis.potentialEcoPoints ??
      analysis.ecoPoints ??
      0
    );

  const isWaste =
    Boolean(
      analysis.isWaste
    );

  const duplicate =
    Boolean(
      data.duplicate ||
      analysis.duplicate
    );

  let status =
    "not-waste";

  if (duplicate) {
    status =
      "duplicate";

  } else if (
    isWaste &&
    potentialPoints > 0
  ) {
    status =
      "pending";
  }

  const record = {
    localId:
      uniqueId("history"),

    scanId,

    item:
      analysis.item ||
      "Unknown item",

    category:
      analysis.category ||
      "Other",

    material:
      analysis.material ||
      "Unknown",

    brand:
      analysis.brand ||
      "Not detected",

    recyclable:
      Boolean(
        analysis.recyclable
      ),

    confidence:
      Number(
        analysis.confidence ||
        0
      ),

    bin:
      analysis.bin ||
      "Follow local waste rules",

    instructions:
      analysis.instructions ||
      "Dispose responsibly according to local rules.",

    reason:
      analysis.reason ||
      "",

    reuseSuggestion:
      analysis.reuseSuggestion ||
      "No reuse suggestion available.",

    potentialEcoPoints:
      duplicate
        ? 0
        : potentialPoints,

    awardedPoints: 0,

    isWaste:
      isWaste,

    duplicate:
      duplicate,

    status,

    createdAt:
      new Date().toISOString()
  };

  currentScanId =
    scanId;

  currentScanRecord =
    record;

  state.scanHistory.unshift(
    record
  );

  state.scans += 1;

  addActivity({
    type: "scan",
    title:
      duplicate
        ? "Duplicate image detected"
        : isWaste
          ? `${record.item} scanned`
          : "Non-waste item analysed",

    description:
      duplicate
        ? "No EcoPoints available for this repeated image."
        : `${record.category} • ${record.material}`,

    points: 0
  });

  saveState();

  renderAnalysisResult(
    record
  );

  if (
    record.status ===
    "pending"
  ) {
    prepareVerificationPanel(
      record
    );
  }

  updateUI();
}


function renderAnalysisResult(
  record
) {
  const result =
    document.getElementById(
      "result"
    );

  if (!result) {
    return;
  }

  const confidence =
    clamp(
      Number(
        record.confidence
      ),
      0,
      100
    );

  const isEligible =
    record.status ===
    "pending";

  let headerClass =
    "result-other";

  let headerIcon =
    "○";

  let headerTitle =
    "Not eligible for EcoPoints";

  if (
    record.status ===
    "duplicate"
  ) {
    headerClass =
      "result-duplicate";

    headerIcon =
      "↻";

    headerTitle =
      "Duplicate scan detected";

  } else if (isEligible) {
    headerClass =
      "result-waste";

    headerIcon =
      "✓";

    headerTitle =
      "Waste candidate identified";
  }

  result.innerHTML = `
    <div class="ai-result-card premium-card">

      <div class="result-status ${headerClass}">

        <span class="result-status-icon">
          ${headerIcon}
        </span>

        <div>
          <small>
            ECOVISION AI RESULT
          </small>

          <strong>
            ${escapeHTML(
              headerTitle
            )}
          </strong>
        </div>

      </div>


      <div class="result-main-title">

        <div>

          <span class="result-category-icon">
            ${categoryIcon(
              record.category
            )}
          </span>

          <div>
            <small>
              DETECTED ITEM
            </small>

            <h3>
              ${escapeHTML(
                record.item
              )}
            </h3>
          </div>

        </div>


        <div class="confidence-pill">
          ${confidence}% confidence
        </div>

      </div>


      <div class="confidence-track">

        <div
          class="confidence-fill"
          style="width:${confidence}%"
        ></div>

      </div>


      <div class="result-info-grid">

        <div class="result-info-box">
          <span>Category</span>

          <strong>
            ${escapeHTML(
              record.category
            )}
          </strong>
        </div>


        <div class="result-info-box">
          <span>Material</span>

          <strong>
            ${escapeHTML(
              record.material
            )}
          </strong>
        </div>


        <div class="result-info-box">
          <span>Brand</span>

          <strong>
            ${escapeHTML(
              record.brand
            )}
          </strong>
        </div>


        <div class="result-info-box">
          <span>Recyclable</span>

          <strong>
            ${
              record.recyclable
                ? "Yes"
                : "No / uncertain"
            }
          </strong>
        </div>

      </div>


      <div class="result-guidance">

        <div>
          <small>
            RECOMMENDED DESTINATION
          </small>

          <strong>
            ${escapeHTML(
              record.bin
            )}
          </strong>
        </div>


        <p>
          ${escapeHTML(
            record.instructions
          )}
        </p>

      </div>


      ${
        record.reason
          ? `
            <div class="result-reason">
              <small>
                WHY AI DECIDED THIS
              </small>

              <p>
                ${escapeHTML(
                  record.reason
                )}
              </p>
            </div>
          `
          : ""
      }


      <div class="reuse-card">

        <span>
          ♻
        </span>

        <div>
          <small>
            SAFE REUSE IDEA
          </small>

          <p>
            ${escapeHTML(
              record.reuseSuggestion
            )}
          </p>
        </div>

      </div>


      ${
        isEligible
          ? `
            <div class="potential-reward-box">

              <div>
                <small>
                  POTENTIAL REWARD
                </small>

                <strong>
                  +${record.potentialEcoPoints}
                  EcoPoints
                </strong>
              </div>

              <span>
                Pending verification
              </span>

            </div>


            <button
              class="primary-btn"
              onclick="openVerification('${escapeHTML(
                record.scanId
              )}')"
            >
              Continue to Disposal Verification
            </button>
          `
          : `
            <div class="potential-reward-box disabled-reward">

              <div>
                <small>
                  ECOPOINTS
                </small>

                <strong>
                  +0
                </strong>
              </div>

              <span>
                ${
                  record.status ===
                  "duplicate"
                    ? "Already processed"
                    : "Not identified as discarded waste"
                }
              </span>

            </div>
          `
      }

      <p class="ai-disclaimer">
        AI confidence is an estimate. Follow local waste and recycling rules
        when they differ from this recommendation.
      </p>

    </div>
  `;

  result.classList.remove(
    "hidden"
  );
}


function renderScannerError(
  message
) {
  const result =
    document.getElementById(
      "result"
    );

  if (!result) {
    return;
  }

  result.innerHTML = `
    <div class="error-card premium-card">

      <div class="error-icon">
        !
      </div>

      <div>
        <strong>
          Analysis unavailable
        </strong>

        <p>
          ${escapeHTML(
            message
          )}
        </p>
      </div>

    </div>
  `;

  result.classList.remove(
    "hidden"
  );
}


/* =========================================================
   DISPOSAL VERIFICATION
   ========================================================= */

function prepareVerificationPanel(
  record
) {
  const panel =
    document.getElementById(
      "verificationPanel"
    );

  const context =
    document.getElementById(
      "verificationContext"
    );

  if (!panel) {
    return;
  }

  panel.classList.remove(
    "hidden"
  );

  if (context) {
    context.innerHTML = `
      <div>
        <span>
          Item
        </span>

        <strong>
          ${escapeHTML(
            record.item
          )}
        </strong>
      </div>

      <div>
        <span>
          Recommended
        </span>

        <strong>
          ${escapeHTML(
            record.bin
          )}
        </strong>
      </div>

      <div>
        <span>
          Potential
        </span>

        <strong>
          +${record.potentialEcoPoints}
          EcoPoints
        </strong>
      </div>
    `;
  }
}


function openVerification(
  scanId
) {
  const record =
    state.scanHistory.find(
      (item) =>
        item.scanId ===
        scanId
    );

  if (!record) {
    showToast(
      "Scan record not found.",
      "error"
    );

    return;
  }

  if (
    record.status !==
    "pending"
  ) {
    showToast(
      "This scan is not awaiting verification.",
      "warning"
    );

    return;
  }

  currentScanId =
    record.scanId;

  currentScanRecord =
    record;

  openScanner();

  prepareVerificationPanel(
    record
  );

  const panel =
    document.getElementById(
      "verificationPanel"
    );

  if (panel) {
    setTimeout(
      () => {
        panel.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      },
      120
    );
  }
}


function resetVerificationPanel() {
  selectedProofFile =
    null;

  if (
    selectedProofURL
  ) {
    URL.revokeObjectURL(
      selectedProofURL
    );

    selectedProofURL =
      null;
  }

  const panel =
    document.getElementById(
      "verificationPanel"
    );

  const preview =
    document.getElementById(
      "proofPreview"
    );

  const button =
    document.getElementById(
      "verifyBtn"
    );

  const loading =
    document.getElementById(
      "verificationLoading"
    );

  const result =
    document.getElementById(
      "verificationResult"
    );

  if (panel) {
    panel.classList.add(
      "hidden"
    );
  }

  if (preview) {
    preview.src = "";
    preview.classList.add(
      "hidden"
    );
  }

  if (button) {
    button.classList.add(
      "hidden"
    );
  }

  if (loading) {
    loading.classList.add(
      "hidden"
    );
  }

  if (result) {
    result.classList.add(
      "hidden"
    );

    result.innerHTML = "";
  }
}


function handleProofSelected(
  event
) {
  const file =
    event.target.files?.[0];

  if (
    !validateImageFile(file)
  ) {
    return;
  }

  selectedProofFile =
    file;

  if (
    selectedProofURL
  ) {
    URL.revokeObjectURL(
      selectedProofURL
    );
  }

  selectedProofURL =
    URL.createObjectURL(file);

  const preview =
    document.getElementById(
      "proofPreview"
    );

  if (preview) {
    preview.src =
      selectedProofURL;

    preview.classList.remove(
      "hidden"
    );
  }

  const button =
    document.getElementById(
      "verifyBtn"
    );

  if (button) {
    button.classList.remove(
      "hidden"
    );
  }
}


async function submitVerification() {
  if (
    !currentScanId ||
    !selectedProofFile
  ) {
    showToast(
      "Choose a disposal proof image first.",
      "warning"
    );

    return;
  }

  if (
    cooldownRemaining > 0
  ) {
    showToast(
      `AI cooldown active. Try again in ${cooldownRemaining}s.`,
      "warning"
    );

    return;
  }

  const button =
    document.getElementById(
      "verifyBtn"
    );

  const loading =
    document.getElementById(
      "verificationLoading"
    );

  const result =
    document.getElementById(
      "verificationResult"
    );

  if (button) {
    button.disabled =
      true;
  }

  if (loading) {
    loading.classList.remove(
      "hidden"
    );
  }

  if (result) {
    result.classList.add(
      "hidden"
    );
  }

  const formData =
    new FormData();

  formData.append(
    "scanId",
    currentScanId
  );

  formData.append(
    "proofImage",
    selectedProofFile
  );

  try {
    const response =
      await fetch(
        "/verify-disposal",
        {
          method: "POST",
          body: formData
        }
      );

    const data =
      await safeJSON(response);

    if (!response.ok) {
      if (
        response.status === 429
      ) {
        const retry =
          Number(
            data.retryAfter ||
            response.headers.get(
              "Retry-After"
            ) ||
            60
          );

        startCooldown(
          retry
        );
      }

      throw new Error(
        data.error ||
        "Verification failed."
      );
    }

    handleVerificationResult(
      data
    );

  } catch (error) {
    console.error(
      "Verification error:",
      error
    );

    if (result) {
      result.innerHTML = `
        <div class="verification-failed">
          <strong>
            Verification unavailable
          </strong>

          <p>
            ${escapeHTML(
              error.message
            )}
          </p>
        </div>
      `;

      result.classList.remove(
        "hidden"
      );
    }

  } finally {
    if (loading) {
      loading.classList.add(
        "hidden"
      );
    }

    if (button) {
      button.disabled =
        cooldownRemaining > 0;
    }
  }
}


function handleVerificationResult(
  data
) {
  const verified =
    Boolean(
      data.verified ??
      data.verification?.verified
    );

  const reason =
    data.reason ||
    data.verification?.reason ||
    "";

  const confidence =
    Number(
      data.confidence ??
      data.verification?.confidence ??
      0
    );

  const awardedPoints =
    Number(
      data.awardedPoints ??
      data.ecoPoints ??
      currentScanRecord?.potentialEcoPoints ??
      0
    );

  const recordIndex =
    state.scanHistory.findIndex(
      (item) =>
        item.scanId ===
        currentScanId
    );

  const result =
    document.getElementById(
      "verificationResult"
    );

  if (verified) {
    if (
      recordIndex !== -1 &&
      state.scanHistory[
        recordIndex
      ].status !==
        "verified"
    ) {
      const record =
        state.scanHistory[
          recordIndex
        ];

      record.status =
        "verified";

      record.verifiedAt =
        new Date().toISOString();

      record.verificationReason =
        reason;

      record.verificationConfidence =
        confidence;

      record.awardedPoints =
        awardedPoints;

      state.points +=
        awardedPoints;

      state.verified += 1;

      state.wasteSaved +=
        estimateWasteWeight(
          record.category
        );

      updateStreak();

      addActivity({
        type: "verified",
        title:
          `${record.item} verified`,

        description:
          "Responsible disposal proof accepted.",

        points:
          awardedPoints
      });

      evaluateBadges();
    }

    if (result) {
      result.innerHTML = `
        <div class="verification-success">

          <div class="verification-success-icon">
            ✓
          </div>

          <div>

            <small>
              DISPOSAL VERIFIED
            </small>

            <strong>
              +${awardedPoints}
              EcoPoints credited
            </strong>

            <p>
              ${escapeHTML(
                reason ||
                "EcoVision accepted the disposal proof."
              )}
            </p>

          </div>

        </div>
      `;

      result.classList.remove(
        "hidden"
      );
    }

    showToast(
      `Verified! +${awardedPoints} EcoPoints`,
      "success",
      5000
    );

  } else {
    if (result) {
      result.innerHTML = `
        <div class="verification-failed">

          <strong>
            Proof not verified
          </strong>

          <p>
            ${escapeHTML(
              reason ||
              "The image did not clearly prove responsible disposal."
            )}
          </p>

          <small>
            EcoPoints were not credited.
          </small>

        </div>
      `;

      result.classList.remove(
        "hidden"
      );
    }

    showToast(
      "Proof was not clear enough. No points were awarded.",
      "warning",
      4800
    );
  }

  saveState();
  updateUI();
}


function estimateWasteWeight(
  category
) {
  const weights = {
    Plastic: 0.03,
    Paper: 0.02,
    Metal: 0.05,
    Glass: 0.12,
    Organic: 0.08,
    "E-Waste": 0.15,
    Textile: 0.1,
    Mixed: 0.06,
    Other: 0.03
  };

  return (
    weights[category] ||
    0.03
  );
}


/* =========================================================
   COOLDOWN / API ERRORS
   ========================================================= */

function startCooldown(
  seconds
) {
  cooldownRemaining =
    Math.max(
      1,
      Math.ceil(seconds)
    );

  updateCooldownButtons();

  if (cooldownTimer) {
    clearInterval(
      cooldownTimer
    );
  }

  cooldownTimer =
    setInterval(
      () => {
        cooldownRemaining -= 1;

        updateCooldownButtons();

        if (
          cooldownRemaining <=
          0
        ) {
          clearInterval(
            cooldownTimer
          );

          cooldownTimer =
            null;

          cooldownRemaining =
            0;

          updateCooldownButtons();

          showToast(
            "AI scanner is available again.",
            "success"
          );
        }
      },
      1000
    );
}


function updateCooldownButtons() {
  const analyse =
    document.getElementById(
      "analyseBtn"
    );

  const verify =
    document.getElementById(
      "verifyBtn"
    );

  if (analyse) {
    analyse.disabled =
      cooldownRemaining > 0;

    analyse.textContent =
      cooldownRemaining > 0
        ? `AI available in ${cooldownRemaining}s`
        : "✨ Analyse with AI";
  }

  if (verify) {
    verify.disabled =
      cooldownRemaining > 0;

    verify.textContent =
      cooldownRemaining > 0
        ? `AI available in ${cooldownRemaining}s`
        : "Verify Disposal Proof";
  }
}


async function safeJSON(
  response
) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}


/* =========================================================
   ACTIVITY
   ========================================================= */

function addActivity({
  type,
  title,
  description,
  points = 0
}) {
  state.activity.unshift({
    id:
      uniqueId(
        "activity"
      ),

    type,
    title,
    description,
    points,
    createdAt:
      new Date().toISOString()
  });

  state.activity =
    state.activity.slice(
      0,
      50
    );
}


function renderActivity() {
  renderActivityInto(
    "recentActivity",
    5
  );

  renderActivityInto(
    "profileActivityList",
    6
  );
}


function renderActivityInto(
  id,
  limit
) {
  const container =
    document.getElementById(id);

  if (!container) {
    return;
  }

  const activity =
    state.activity.slice(
      0,
      limit
    );

  if (
    activity.length === 0
  ) {
    container.innerHTML = `
      <div class="empty-state">

        <div class="empty-icon">
          🌱
        </div>

        <h4>
          No activity yet
        </h4>

        <p>
          Your EcoVision actions will appear here.
        </p>

      </div>
    `;

    return;
  }

  container.innerHTML =
    activity
      .map(
        (item) => `
          <div class="activity-item">

            <div class="activity-icon">
              ${
                item.type ===
                "verified"
                  ? "✓"
                  : item.type ===
                      "hotspot"
                    ? "📍"
                    : item.type ===
                        "listing"
                      ? "♻"
                      : "📷"
              }
            </div>

            <div class="activity-content">

              <strong>
                ${escapeHTML(
                  item.title
                )}
              </strong>

              <p>
                ${escapeHTML(
                  item.description ||
                  ""
                )}
              </p>

              <small>
                ${formatDate(
                  item.createdAt
                )}
              </small>

            </div>

            ${
              item.points
                ? `
                  <span class="activity-points">
                    +${item.points}
                  </span>
                `
                : ""
            }

          </div>
        `
      )
      .join("");
}


/* =========================================================
   STREAK
   ========================================================= */

function updateStreak() {
  const today =
    getTodayKey();

  if (
    !state.lastActionDate
  ) {
    state.streak = 1;
    state.lastActionDate =
      today;
    return;
  }

  if (
    state.lastActionDate ===
    today
  ) {
    return;
  }

  const difference =
    dayDifference(
      state.lastActionDate,
      today
    );

  if (
    difference === 1
  ) {
    state.streak += 1;
  } else {
    state.streak = 1;
  }

  state.lastActionDate =
    today;
}


/* =========================================================
   LEVELS
   ========================================================= */

function getLevelInfo() {
  const points =
    state.points;

  if (points >= 500) {
    return {
      name:
        "Eco Champion",

      icon:
        "🏆",

      min:
        500,

      max:
        null,

      next:
        null
    };
  }

  if (points >= 250) {
    return {
      name:
        "Eco Guardian",

      icon:
        "🛡️",

      min:
        250,

      max:
        500,

      next:
        "Eco Champion"
    };
  }

  if (points >= 100) {
    return {
      name:
        "Green Explorer",

      icon:
        "🌿",

      min:
        100,

      max:
        250,

      next:
        "Eco Guardian"
    };
  }

  return {
    name:
      "Eco Starter",

    icon:
      "🌱",

    min:
      0,

    max:
      100,

    next:
      "Green Explorer"
  };
}


function renderRewards() {
  const info =
    getLevelInfo();

  setText(
    "userLevel",
    info.name
  );

  setText(
    "levelIcon",
    info.icon
  );

  setText(
    "profileLevelBadge",
    info.name
  );

  if (
    info.max === null
  ) {
    setWidth(
      "levelProgressBar",
      100
    );

    setText(
      "levelProgressText",
      "Maximum level achieved"
    );

    setText(
      "nextLevelText",
      "Eco Champion"
    );

  } else {
    const progress =
      ((state.points -
        info.min) /
        (info.max -
          info.min)) *
      100;

    setWidth(
      "levelProgressBar",
      progress
    );

    setText(
      "levelProgressText",
      `${state.points - info.min} / ${
        info.max -
        info.min
      } points in this level`
    );

    setText(
      "nextLevelText",
      `Next: ${info.next}`
    );
  }

  renderBadgeStates();
}


/* =========================================================
   BADGES
   ========================================================= */

function evaluateBadges() {
  const unlock = (
    id,
    condition
  ) => {
    if (
      condition &&
      !state.badges.includes(
        id
      )
    ) {
      state.badges.push(
        id
      );
    }
  };

  unlock(
    "starter",
    state.verified >= 1
  );

  unlock(
    "recycler",
    state.verified >= 5
  );

  const plasticVerified =
    state.scanHistory.filter(
      (item) =>
        item.status ===
          "verified" &&
        item.category ===
          "Plastic"
    ).length;

  unlock(
    "plastic",
    plasticVerified >= 5
  );

  const eWasteVerified =
    state.scanHistory.some(
      (item) =>
        item.status ===
          "verified" &&
        item.category ===
          "E-Waste"
    );

  unlock(
    "ewaste",
    eWasteVerified
  );

  unlock(
    "streak",
    state.streak >= 7
  );

  unlock(
    "champion",
    state.points >= 500
  );
}


function renderBadgeStates() {
  const mapping = [
    [
      "starter",
      "badgeStarter",
      "achievementStarter"
    ],

    [
      "recycler",
      "badgeRecycler",
      "achievementRecycler"
    ],

    [
      "plastic",
      "badgePlastic",
      "achievementPlastic"
    ],

    [
      "ewaste",
      "badgeEWaste",
      "achievementEWaste"
    ],

    [
      "streak",
      "badgeStreak",
      "achievementStreak"
    ],

    [
      "champion",
      "badgeChampion",
      "achievementChampion"
    ]
  ];

  mapping.forEach(
    ([
      badge,
      rewardId,
      achievementId
    ]) => {
      const unlocked =
        state.badges.includes(
          badge
        );

      const reward =
        document.getElementById(
          rewardId
        );

      const achievement =
        document.getElementById(
          achievementId
        );

      if (reward) {
        reward.classList.toggle(
          "locked",
          !unlocked
        );

        reward.classList.toggle(
          "unlocked",
          unlocked
        );

        const button =
          reward.querySelector(
            "button"
          );

        if (button) {
          button.textContent =
            unlocked
              ? "Unlocked"
              : "Locked";
        }
      }

      if (achievement) {
        achievement.classList.toggle(
          "locked",
          !unlocked
        );

        achievement.classList.toggle(
          "unlocked",
          unlocked
        );
      }
    }
  );
}


/* =========================================================
   HISTORY
   ========================================================= */

function setHistoryFilter(
  filter,
  button
) {
  historyFilter =
    filter;

  document
    .querySelectorAll(
      ".history-filter"
    )
    .forEach(
      (item) => {
        item.classList.remove(
          "active"
        );
      }
    );

  if (button) {
    button.classList.add(
      "active"
    );
  }

  renderHistory();
}


function renderHistory() {
  const container =
    document.getElementById(
      "historyList"
    );

  if (!container) {
    return;
  }

  setText(
    "historyCount",
    `${state.scanHistory.length} ${
      state.scanHistory.length ===
      1
        ? "scan"
        : "scans"
    }`
  );

  let items =
    [...state.scanHistory];

  if (
    historyFilter ===
    "verified"
  ) {
    items =
      items.filter(
        (item) =>
          item.status ===
          "verified"
      );

  } else if (
    historyFilter ===
    "pending"
  ) {
    items =
      items.filter(
        (item) =>
          item.status ===
          "pending"
      );

  } else if (
    historyFilter ===
    "not-waste"
  ) {
    items =
      items.filter(
        (item) =>
          item.status ===
            "not-waste" ||
          item.status ===
            "duplicate"
      );
  }

  if (
    items.length === 0
  ) {
    container.innerHTML = `
      <div class="empty-state">

        <div class="empty-icon">
          ◌
        </div>

        <h4>
          No matching scans
        </h4>

        <p>
          EcoVision history will appear here.
        </p>

      </div>
    `;

    return;
  }

  container.innerHTML =
    items
      .map(
        (item) => `
          <article class="history-card">

            <div class="history-card-top">

              <div class="history-icon">
                ${categoryIcon(
                  item.category
                )}
              </div>

              <div class="history-title">

                <strong>
                  ${escapeHTML(
                    item.item
                  )}
                </strong>

                <span>
                  ${escapeHTML(
                    item.category
                  )}
                  •
                  ${escapeHTML(
                    item.material
                  )}
                </span>

              </div>

              <span class="history-status status-${escapeHTML(
                item.status
              )}">
                ${statusLabel(
                  item.status
                )}
              </span>

            </div>


            <div class="history-meta">

              <span>
                ${
                  item.brand &&
                  item.brand !==
                    "Not detected"
                    ? `Brand: ${escapeHTML(
                        item.brand
                      )}`
                    : "Brand not detected"
                }
              </span>

              <span>
                ${formatDate(
                  item.createdAt
                )}
              </span>

            </div>


            ${
              item.status ===
              "verified"
                ? `
                  <div class="history-award">
                    ✓ Verified
                    <strong>
                      +${item.awardedPoints || 0}
                      EcoPoints
                    </strong>
                  </div>
                `
                : ""
            }


            ${
              item.status ===
              "pending"
                ? `
                  <button
                    class="secondary-action-btn"
                    onclick="openVerification('${escapeHTML(
                      item.scanId
                    )}')"
                  >
                    Verify Now
                  </button>
                `
                : ""
            }

          </article>
        `
      )
      .join("");
}


/* =========================================================
   ANALYTICS
   ========================================================= */

function renderAnalytics() {
  const scans =
    state.scanHistory;

  const categoryCounts = {};

  const brandCounts = {};

  scans.forEach(
    (item) => {
      if (
        item.category &&
        item.category !==
          "Other"
      ) {
        categoryCounts[
          item.category
        ] =
          (categoryCounts[
            item.category
          ] || 0) + 1;
      }

      const brand =
        String(
          item.brand || ""
        ).trim();

      if (
        brand &&
        ![
          "not detected",
          "unknown",
          "none",
          "n/a",
          "not visible"
        ].includes(
          brand.toLowerCase()
        )
      ) {
        brandCounts[brand] =
          (brandCounts[
            brand
          ] || 0) + 1;
      }
    }
  );

  const topCategory =
    getTopEntry(
      categoryCounts
    );

  const topBrand =
    getTopEntry(
      brandCounts
    );

  setText(
    "analyticsTopCategory",
    topCategory
      ? topCategory[0]
      : "No data"
  );

  setText(
    "analyticsTopCategoryCount",
    topCategory
      ? `${topCategory[1]} scans`
      : "0 scans"
  );

  setText(
    "analyticsTopBrand",
    topBrand
      ? topBrand[0]
      : "No data"
  );

  setText(
    "analyticsTopBrandCount",
    topBrand
      ? `${topBrand[1]} detections`
      : "0 detections"
  );

  const eligible =
    scans.filter(
      (item) =>
        item.status ===
          "verified" ||
        item.status ===
          "pending"
    );

  const verified =
    scans.filter(
      (item) =>
        item.status ===
        "verified"
    ).length;

  const pending =
    scans.filter(
      (item) =>
        item.status ===
        "pending"
    ).length;

  const other =
    scans.length -
    verified -
    pending;

  const rate =
    eligible.length
      ? Math.round(
          (verified /
            eligible.length) *
            100
        )
      : 0;

  setText(
    "analyticsVerificationRate",
    `${rate}%`
  );

  setText(
    "analyticsVerifiedCount",
    verified
  );

  setText(
    "analyticsPendingCount",
    pending
  );

  setText(
    "analyticsOtherCount",
    other
  );

  const denominator =
    scans.length || 1;

  setWidth(
    "verifiedStack",
    (verified /
      denominator) *
      100
  );

  setWidth(
    "pendingStack",
    (pending /
      denominator) *
      100
  );

  setWidth(
    "otherStack",
    (other /
      denominator) *
      100
  );

  renderCategoryAnalytics(
    categoryCounts
  );

  renderBrandAnalytics(
    brandCounts
  );
}


function getTopEntry(
  object
) {
  const entries =
    Object.entries(object);

  if (
    entries.length === 0
  ) {
    return null;
  }

  return entries.sort(
    (a, b) =>
      b[1] - a[1]
  )[0];
}


function renderCategoryAnalytics(
  counts
) {
  const container =
    document.getElementById(
      "categoryAnalyticsList"
    );

  if (!container) {
    return;
  }

  const entries =
    Object.entries(counts)
      .sort(
        (a, b) =>
          b[1] - a[1]
      );

  if (
    entries.length === 0
  ) {
    container.innerHTML = `
      <div class="empty-analytics">

        <span>
          ◌
        </span>

        <p>
          Scan waste items to build category analytics.
        </p>

      </div>
    `;

    return;
  }

  const total =
    entries.reduce(
      (sum, entry) =>
        sum + entry[1],
      0
    );

  container.innerHTML =
    entries
      .map(
        ([
          category,
          count
        ]) => {
          const percentage =
            Math.round(
              (count /
                total) *
                100
            );

          return `
            <div class="category-analytics-row">

              <div class="category-analytics-title">

                <span>
                  ${categoryIcon(
                    category
                  )}
                </span>

                <strong>
                  ${escapeHTML(
                    category
                  )}
                </strong>

                <b>
                  ${percentage}%
                </b>

              </div>

              <div class="analytics-progress">

                <div
                  style="width:${percentage}%"
                ></div>

              </div>

              <small>
                ${count}
                ${
                  count === 1
                    ? "scan"
                    : "scans"
                }
              </small>

            </div>
          `;
        }
      )
      .join("");
}


function renderBrandAnalytics(
  counts
) {
  const container =
    document.getElementById(
      "brandAnalyticsList"
    );

  if (!container) {
    return;
  }

  const entries =
    Object.entries(counts)
      .sort(
        (a, b) =>
          b[1] - a[1]
      );

  if (
    entries.length === 0
  ) {
    container.innerHTML = `
      <div class="empty-state">

        <div class="empty-icon">
          ◇
        </div>

        <h4>
          No visible brands yet
        </h4>

        <p>
          EcoVision only records brands when the AI can clearly see them.
        </p>

      </div>
    `;

    return;
  }

  container.innerHTML =
    entries
      .map(
        ([
          brand,
          count
        ]) => `
          <div class="brand-analytics-card">

            <span>
              BRAND
            </span>

            <strong>
              ${escapeHTML(
                brand
              )}
            </strong>

            <small>
              ${count}
              ${
                count === 1
                  ? "detection"
                  : "detections"
              }
            </small>

          </div>
        `
      )
      .join("");
}


/* =========================================================
   PROFILE
   ========================================================= */

function renderProfile() {
  setText(
    "profileName",
    state.profile.name
  );

  const info =
    getLevelInfo();

  setText(
    "profileLevelBadge",
    info.name
  );

  renderBadgeStates();
}


function editProfileName() {
  const current =
    state.profile.name ||
    "EcoVision User";

  const value =
    window.prompt(
      "Enter display name:",
      current
    );

  if (
    value === null
  ) {
    return;
  }

  const cleaned =
    value
      .trim()
      .slice(
        0,
        40
      );

  if (!cleaned) {
    showToast(
      "Name cannot be empty.",
      "warning"
    );

    return;
  }

  state.profile.name =
    cleaned;

  saveState();
  renderProfile();

  showToast(
    "Profile updated.",
    "success"
  );
}


/* =========================================================
   HOTSPOT REPORTS
   ========================================================= */

function openHotspotForm() {
  const card =
    document.getElementById(
      "hotspotFormCard"
    );

  if (!card) {
    return;
  }

  card.classList.remove(
    "hidden"
  );

  setTimeout(
    () => {
      card.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    },
    80
  );
}


function closeHotspotForm() {
  const card =
    document.getElementById(
      "hotspotFormCard"
    );

  if (card) {
    card.classList.add(
      "hidden"
    );
  }
}


function useCurrentLocationForHotspot() {
  if (
    !navigator.geolocation
  ) {
    openHotspotForm();

    showToast(
      "Geolocation is unavailable. Enter the location manually.",
      "warning"
    );

    return;
  }

  showToast(
    "Requesting location permission...",
    "info"
  );

  navigator.geolocation.getCurrentPosition(
    (position) => {
      const latitude =
        Number(
          position.coords.latitude.toFixed(
            6
          )
        );

      const longitude =
        Number(
          position.coords.longitude.toFixed(
            6
          )
        );

      hotspotDraftCoordinates = {
        latitude,
        longitude
      };

      openHotspotForm();

      updateCoordinateBox(
        latitude,
        longitude,
        "Current coordinates captured"
      );

      const input =
        document.getElementById(
          "hotspotLocationInput"
        );

      if (
        input &&
        !input.value.trim()
      ) {
        input.value =
          `GPS ${latitude}, ${longitude}`;
      }

      initializeEcoVisionMap();

      if (ecoMap) {
        ecoMap.setView(
          [
            latitude,
            longitude
          ],
          16
        );

        setTemporaryMapMarker(
          latitude,
          longitude,
          "Current location"
        );
      }

      showToast(
        "Current location captured.",
        "success"
      );
    },

    () => {
      openHotspotForm();

      showToast(
        "Location permission was unavailable. Click the map or enter the location manually.",
        "warning",
        5000
      );
    },

    {
      enableHighAccuracy:
        false,

      timeout:
        10000,

      maximumAge:
        60000
    }
  );
}


function updateCoordinateBox(
  latitude,
  longitude,
  title =
    "Map coordinates selected"
) {
  const box =
    document.getElementById(
      "hotspotCoordinates"
    );

  if (!box) {
    return;
  }

  box.innerHTML = `
    <strong>
      ${escapeHTML(
        title
      )}
    </strong>

    <span>
      ${latitude},
      ${longitude}
    </span>
  `;

  box.classList.remove(
    "hidden"
  );
}


function saveHotspotReport() {
  const title =
    document
      .getElementById(
        "hotspotTitleInput"
      )
      ?.value.trim();

  const description =
    document
      .getElementById(
        "hotspotDescriptionInput"
      )
      ?.value.trim();

  const severity =
    document
      .getElementById(
        "hotspotSeverityInput"
      )
      ?.value ||
    "Medium";

  const location =
    document
      .getElementById(
        "hotspotLocationInput"
      )
      ?.value.trim();

  if (!title) {
    showToast(
      "Enter a hotspot name.",
      "warning"
    );

    return;
  }

  if (!location) {
    showToast(
      "Enter a location description.",
      "warning"
    );

    return;
  }

  const report = {
    id:
      uniqueId(
        "hotspot"
      ),

    title,
    description,
    severity,
    location,

    coordinates:
      hotspotDraftCoordinates
        ? {
            latitude:
              Number(
                hotspotDraftCoordinates.latitude
              ),

            longitude:
              Number(
                hotspotDraftCoordinates.longitude
              )
          }
        : null,

    createdAt:
      new Date().toISOString()
  };

  state.hotspots.unshift(
    report
  );

  addActivity({
    type: "hotspot",
    title:
      `Hotspot reported: ${title}`,

    description:
      `${severity} severity • ${location}`,

    points: 0
  });

  hotspotDraftCoordinates =
    null;

  clearHotspotForm();

  closeHotspotForm();

  saveState();

  renderHotspots();
  renderActivity();

  showToast(
    "Waste hotspot saved.",
    "success"
  );
}


function clearHotspotForm() {
  const ids = [
    "hotspotTitleInput",
    "hotspotDescriptionInput",
    "hotspotLocationInput"
  ];

  ids.forEach(
    (id) => {
      const input =
        document.getElementById(
          id
        );

      if (input) {
        input.value = "";
      }
    }
  );

  const severity =
    document.getElementById(
      "hotspotSeverityInput"
    );

  if (severity) {
    severity.value =
      "Medium";
  }

  const box =
    document.getElementById(
      "hotspotCoordinates"
    );

  if (box) {
    box.innerHTML = "";

    box.classList.add(
      "hidden"
    );
  }

  if (
    temporaryHotspotMarker &&
    ecoMap
  ) {
    ecoMap.removeLayer(
      temporaryHotspotMarker
    );

    temporaryHotspotMarker =
      null;
  }
}


function deleteHotspot(
  id
) {
  if (
    !window.confirm(
      "Delete this hotspot report?"
    )
  ) {
    return;
  }

  state.hotspots =
    state.hotspots.filter(
      (item) =>
        item.id !== id
    );

  saveState();
  renderHotspots();

  showToast(
    "Hotspot report deleted.",
    "success"
  );
}


function focusHotspotOnMap(
  id
) {
  const hotspot =
    state.hotspots.find(
      (item) =>
        item.id === id
    );

  if (
    !hotspot?.coordinates
  ) {
    showToast(
      "This report does not contain map coordinates.",
      "warning"
    );

    return;
  }

  initializeEcoVisionMap();

  if (!ecoMap) {
    return;
  }

  ecoMap.setView(
    [
      hotspot.coordinates
        .latitude,

      hotspot.coordinates
        .longitude
    ],
    16
  );

  const marker =
    ecoMapMarkers.find(
      (entry) =>
        entry.hotspotId ===
        id
    );

  if (marker) {
    marker.marker.openPopup();
  }

  document
    .getElementById(
      "realMap"
    )
    ?.scrollIntoView({
      behavior: "smooth",
      block: "center"
    });
}


function renderHotspots() {
  const container =
    document.getElementById(
      "hotspotList"
    );

  setText(
    "hotspotCountBadge",
    state.hotspots.length
  );

  if (!container) {
    return;
  }

  if (
    state.hotspots.length ===
    0
  ) {
    container.innerHTML = `
      <div class="empty-state">

        <div class="empty-icon">
          📍
        </div>

        <h4>
          No hotspots reported yet
        </h4>

        <p>
          Your reported locations will appear here.
        </p>

      </div>
    `;

    if (ecoMap) {
      renderRealMapMarkers();
    }

    return;
  }

  container.innerHTML =
    state.hotspots
      .map(
        (item) => `
          <div class="hotspot-item">

            <div class="hotspot-severity severity-${item.severity.toLowerCase()}">
              ${escapeHTML(
                item.severity
              )}
            </div>

            <div class="hotspot-content">

              <strong>
                ${escapeHTML(
                  item.title
                )}
              </strong>

              <p>
                ${escapeHTML(
                  item.description ||
                  "No description provided."
                )}
              </p>

              <span>
                📍
                ${escapeHTML(
                  item.location
                )}
              </span>

              <small>
                ${formatDate(
                  item.createdAt
                )}
              </small>

            </div>

            <div class="hotspot-actions">

              ${
                item.coordinates
                  ? `
                    <button
                      onclick="focusHotspotOnMap('${item.id}')"
                      title="Show on map"
                    >
                      ◎
                    </button>
                  `
                  : ""
              }

              <button
                onclick="deleteHotspot('${item.id}')"
                title="Delete report"
              >
                ✕
              </button>

            </div>

          </div>
        `
      )
      .join("");

  if (ecoMap) {
    renderRealMapMarkers();
  }
}


/* =========================================================
   REAL LEAFLET MAP
   ========================================================= */

function initializeEcoVisionMap() {
  const mapElement =
    document.getElementById(
      "realMap"
    );

  if (!mapElement) {
    return;
  }

  if (
    typeof window.L ===
    "undefined"
  ) {
    mapElement.innerHTML = `
      <div class="empty-state">

        <div class="empty-icon">
          🗺️
        </div>

        <h4>
          Map could not load
        </h4>

        <p>
          Internet access is required for OpenStreetMap.
          Manual hotspot reporting is still available.
        </p>

      </div>
    `;

    return;
  }

  if (ecoMap) {
    setTimeout(
      () =>
        ecoMap.invalidateSize(),
      100
    );

    return;
  }

  /*
    Default exhibition view: Delhi.
    This is only the initial camera position.
  */

  ecoMap =
    L.map(
      "realMap",
      {
        zoomControl: true
      }
    ).setView(
      [
        28.6139,
        77.209
      ],
      11
    );

  L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
      maxZoom: 19,

      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }
  ).addTo(
    ecoMap
  );

  ecoMap.on(
    "click",
    (event) => {
      const latitude =
        Number(
          event.latlng.lat.toFixed(
            6
          )
        );

      const longitude =
        Number(
          event.latlng.lng.toFixed(
            6
          )
        );

      hotspotDraftCoordinates = {
        latitude,
        longitude
      };

      setTemporaryMapMarker(
        latitude,
        longitude,
        "Selected hotspot"
      );

      updateCoordinateBox(
        latitude,
        longitude
      );

      const input =
        document.getElementById(
          "hotspotLocationInput"
        );

      if (
        input &&
        !input.value.trim()
      ) {
        input.value =
          `Map location ${latitude}, ${longitude}`;
      }

      openHotspotForm();

      showToast(
        "Hotspot location selected on map.",
        "success"
      );
    }
  );

  renderRealMapMarkers();
}


function setTemporaryMapMarker(
  latitude,
  longitude,
  title
) {
  if (!ecoMap) {
    return;
  }

  if (
    temporaryHotspotMarker
  ) {
    ecoMap.removeLayer(
      temporaryHotspotMarker
    );
  }

  temporaryHotspotMarker =
    L.marker([
      latitude,
      longitude
    ])
      .addTo(ecoMap)
      .bindPopup(`
        <div class="ecovision-map-popup">

          <strong>
            ${escapeHTML(
              title
            )}
          </strong>

          <span>
            ${latitude},
            ${longitude}
          </span>

          <small>
            Complete the hotspot report below.
          </small>

        </div>
      `)
      .openPopup();
}


function clearRealMapMarkers() {
  if (!ecoMap) {
    return;
  }

  ecoMapMarkers.forEach(
    (entry) => {
      ecoMap.removeLayer(
        entry.marker
      );
    }
  );

  ecoMapMarkers = [];
}


function renderRealMapMarkers() {
  if (!ecoMap) {
    return;
  }

  clearRealMapMarkers();

  const coordinateHotspots =
    state.hotspots.filter(
      (hotspot) =>
        hotspot.coordinates &&
        Number.isFinite(
          Number(
            hotspot.coordinates.latitude
          )
        ) &&
        Number.isFinite(
          Number(
            hotspot.coordinates.longitude
          )
        )
    );

  coordinateHotspots.forEach(
    (hotspot) => {
      const latitude =
        Number(
          hotspot.coordinates.latitude
        );

      const longitude =
        Number(
          hotspot.coordinates.longitude
        );

      const marker =
        L.marker([
          latitude,
          longitude
        ]).addTo(
          ecoMap
        );

      marker.bindPopup(`
        <div class="ecovision-map-popup">

          <strong>
            ${escapeHTML(
              hotspot.title
            )}
          </strong>

          <span>
            ${escapeHTML(
              hotspot.location
            )}
          </span>

          ${
            hotspot.description
              ? `
                <small>
                  ${escapeHTML(
                    hotspot.description
                  )}
                </small>
              `
              : ""
          }

          <small>
            Severity:
            ${escapeHTML(
              hotspot.severity
            )}
          </small>

        </div>
      `);

      ecoMapMarkers.push({
        hotspotId:
          hotspot.id,

        marker
      });
    }
  );

  if (
    coordinateHotspots.length ===
    1
  ) {
    const hotspot =
      coordinateHotspots[0];

    ecoMap.setView(
      [
        hotspot.coordinates
          .latitude,

        hotspot.coordinates
          .longitude
      ],
      14
    );

  } else if (
    coordinateHotspots.length >
    1
  ) {
    const bounds =
      L.latLngBounds(
        coordinateHotspots.map(
          (hotspot) => [
            hotspot.coordinates
              .latitude,

            hotspot.coordinates
              .longitude
          ]
        )
      );

    ecoMap.fitBounds(
      bounds,
      {
        padding:
          [35, 35],

        maxZoom: 15
      }
    );
  }
}


/* =========================================================
   RECYCLE MARKETPLACE
   ========================================================= */

function toggleRecyclerForm(
  show
) {
  const card =
    document.getElementById(
      "recyclerFormCard"
    );

  if (!card) {
    return;
  }

  card.classList.toggle(
    "hidden",
    !show
  );

  if (show) {
    setTimeout(
      () => {
        card.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      },
      80
    );
  }
}


function createRecyclerListing() {
  const item =
    document
      .getElementById(
        "recyclerItemInput"
      )
      ?.value.trim();

  const category =
    document
      .getElementById(
        "recyclerCategoryInput"
      )
      ?.value;

  const quantity =
    document
      .getElementById(
        "recyclerQuantityInput"
      )
      ?.value.trim();

  const description =
    document
      .getElementById(
        "recyclerDescriptionInput"
      )
      ?.value.trim();

  if (!item) {
    showToast(
      "Enter an item name.",
      "warning"
    );

    return;
  }

  if (!quantity) {
    showToast(
      "Enter an approximate quantity.",
      "warning"
    );

    return;
  }

  const listing = {
    id:
      uniqueId(
        "listing"
      ),

    item,
    category:
      category ||
      "Mixed",

    quantity,
    description,

    status:
      "available",

    createdAt:
      new Date().toISOString()
  };

  state.recyclerListings.unshift(
    listing
  );

  addActivity({
    type: "listing",

    title:
      `${item} listed for recycling`,

    description:
      `${listing.category} • ${quantity}`,

    points: 0
  });

  clearRecyclerForm();

  toggleRecyclerForm(
    false
  );

  saveState();

  renderRecyclerListings();
  renderActivity();

  showToast(
    "Recycle Marketplace listing published.",
    "success"
  );
}


function clearRecyclerForm() {
  [
    "recyclerItemInput",
    "recyclerQuantityInput",
    "recyclerDescriptionInput"
  ].forEach(
    (id) => {
      const element =
        document.getElementById(
          id
        );

      if (element) {
        element.value = "";
      }
    }
  );

  const category =
    document.getElementById(
      "recyclerCategoryInput"
    );

  if (category) {
    category.value =
      "Plastic";
  }
}


function toggleListingClaimed(
  id
) {
  const listing =
    state.recyclerListings.find(
      (item) =>
        item.id === id
    );

  if (!listing) {
    return;
  }

  listing.status =
    listing.status ===
    "claimed"
      ? "available"
      : "claimed";

  saveState();
  renderRecyclerListings();

  showToast(
    listing.status ===
      "claimed"
      ? "Listing marked as claimed."
      : "Listing is available again.",
    "success"
  );
}


function deleteRecyclerListing(
  id
) {
  if (
    !window.confirm(
      "Delete this marketplace listing?"
    )
  ) {
    return;
  }

  state.recyclerListings =
    state.recyclerListings.filter(
      (item) =>
        item.id !== id
    );

  saveState();

  renderRecyclerListings();

  showToast(
    "Listing deleted.",
    "success"
  );
}


function renderRecyclerListings() {
  const container =
    document.getElementById(
      "recyclerListingList"
    );

  setText(
    "recyclerListingCount",
    state.recyclerListings.length
  );

  if (!container) {
    return;
  }

  if (
    state.recyclerListings.length ===
    0
  ) {
    container.innerHTML = `
      <div class="empty-state">

        <div class="empty-icon">
          🔄
        </div>

        <h4>
          No recyclable listings
        </h4>

        <p>
          Create the first local marketplace listing.
        </p>

      </div>
    `;

    return;
  }

  container.innerHTML =
    state.recyclerListings
      .map(
        (listing) => `
          <article class="recycler-card ${
            listing.status ===
            "claimed"
              ? "claimed"
              : ""
          }">

            <div class="recycler-card-head">

              <div class="recycler-category-icon">
                ${categoryIcon(
                  listing.category
                )}
              </div>

              <div>

                <span>
                  ${escapeHTML(
                    listing.category
                  )}
                </span>

                <h3>
                  ${escapeHTML(
                    listing.item
                  )}
                </h3>

              </div>

              <b class="listing-status ${
                listing.status
              }">
                ${
                  listing.status ===
                  "claimed"
                    ? "CLAIMED"
                    : "AVAILABLE"
                }
              </b>

            </div>


            <div class="recycler-quantity">

              <span>
                Approx. quantity
              </span>

              <strong>
                ${escapeHTML(
                  listing.quantity
                )}
              </strong>

            </div>


            ${
              listing.description
                ? `
                  <p>
                    ${escapeHTML(
                      listing.description
                    )}
                  </p>
                `
                : ""
            }


            <small>
              Added
              ${formatDate(
                listing.createdAt
              )}
            </small>


            <div class="recycler-actions">

              <button
                class="secondary-action-btn"
                onclick="toggleListingClaimed('${listing.id}')"
              >
                ${
                  listing.status ===
                  "claimed"
                    ? "Mark Available"
                    : "Mark Claimed"
                }
              </button>


              <button
                class="danger-mini-btn"
                onclick="deleteRecyclerListing('${listing.id}')"
              >
                Delete
              </button>

            </div>

          </article>
        `
      )
      .join("");
}


/* =========================================================
   SERVICE WORKER / PWA
   ========================================================= */

function registerServiceWorker() {
  if (
    !(
      "serviceWorker" in
      navigator
    )
  ) {
    return;
  }

  /*
    Service workers normally require HTTPS,
    except localhost which browsers treat
    as a secure development context.
  */

  const isLocalhost =
    [
      "localhost",
      "127.0.0.1",
      "::1"
    ].includes(
      location.hostname
    );

  if (
    location.protocol !==
      "https:" &&
    !isLocalhost
  ) {
    console.info(
      "EcoVision PWA service worker skipped because this LAN page is not HTTPS."
    );

    return;
  }

  navigator.serviceWorker
    .register(
      "/service-worker.js"
    )
    .then(
      () => {
        console.log(
          "EcoVision service worker registered."
        );
      }
    )
    .catch(
      (error) => {
        console.warn(
          "Service worker registration failed:",
          error
        );
      }
    );
}


/* =========================================================
   BACKEND STATUS
   ========================================================= */

async function checkBackendStatus() {
  try {
    const response =
      await fetch(
        "/api/status",
        {
          cache: "no-store"
        }
      );

    if (!response.ok) {
      return;
    }

    const data =
      await response.json();

    if (
      Number(
        data.cooldownSeconds
      ) > 0
    ) {
      startCooldown(
        Number(
          data.cooldownSeconds
        )
      );
    }

  } catch (error) {
    console.warn(
      "Backend status check unavailable:",
      error
    );
  }
}


/* =========================================================
   ONLINE / OFFLINE
   ========================================================= */

function setupNetworkListeners() {
  window.addEventListener(
    "offline",
    () => {
      showToast(
        "You are offline. Saved data remains available, but AI analysis needs the server and internet.",
        "warning",
        6000
      );
    }
  );

  window.addEventListener(
    "online",
    () => {
      showToast(
        "Internet connection restored.",
        "success"
      );
    }
  );
}


/* =========================================================
   INPUT LISTENERS
   ========================================================= */

function setupInputListeners() {
  const imageInput =
    document.getElementById(
      "imageInput"
    );

  if (imageInput) {
    imageInput.addEventListener(
      "change",
      handleWasteImageSelected
    );
  }

  const proofInput =
    document.getElementById(
      "proofInput"
    );

  if (proofInput) {
    proofInput.addEventListener(
      "change",
      handleProofSelected
    );
  }
}


/* =========================================================
   START APP
   ========================================================= */

function initializeApp() {
  setupInputListeners();

  setupNetworkListeners();

  registerServiceWorker();

  checkBackendStatus();

  updateUI();

  /*
    Do not auto-request location permission.
    Map starts with city-level exhibition view.
  */

  if (
    document.getElementById(
      "mapScreen"
    )?.classList.contains(
      "active-screen"
    )
  ) {
    setTimeout(
      initializeEcoVisionMap,
      350
    );
  }

  console.log(
    "EcoVision AI V3.1 ready."
  );
}


if (
  document.readyState ===
  "loading"
) {
  document.addEventListener(
    "DOMContentLoaded",
    initializeApp
  );
} else {
  initializeApp();
}


/* =========================================================
   GLOBAL HTML FUNCTIONS
   ========================================================= */

window.showScreen =
  showScreen;

window.openScanner =
  openScanner;

window.closeScanner =
  closeScanner;

window.analyseWaste =
  analyseWaste;

window.openVerification =
  openVerification;

window.submitVerification =
  submitVerification;

window.setHistoryFilter =
  setHistoryFilter;

window.editProfileName =
  editProfileName;

window.openHotspotForm =
  openHotspotForm;

window.closeHotspotForm =
  closeHotspotForm;

window.useCurrentLocationForHotspot =
  useCurrentLocationForHotspot;

window.saveHotspotReport =
  saveHotspotReport;

window.deleteHotspot =
  deleteHotspot;

window.focusHotspotOnMap =
  focusHotspotOnMap;

window.toggleRecyclerForm =
  toggleRecyclerForm;

window.createRecyclerListing =
  createRecyclerListing;

window.toggleListingClaimed =
  toggleListingClaimed;

window.deleteRecyclerListing =
  deleteRecyclerListing;