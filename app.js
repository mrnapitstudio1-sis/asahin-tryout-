// URL WEB APP GOOGLE APPS SCRIPT AKTIF
const GAS_API_URL = "https://script.google.com/macros/s/AKfycbwqIdnFJil0oAMtzfJLw_MyuzvXjnVinEt_B8FSaOhjq1e-PYRPFTdJa0yWyQAkP77lbg/exec";

const KURIKULUM = {
  "SD": [
    "Matematika",
    "IPAS (IPA & IPS)",
    "Bahasa Indonesia",
    "Bahasa Inggris",
    "Pendidikan Pancasila",
    "Tes Kemampuan Akademik"
  ],
  "SMP": [
    "Matematika",
    "IPA Terpadu",
    "IPS Terpadu",
    "Bahasa Indonesia",
    "Bahasa Inggris",
    "Tes Kemampuan Akademik"
  ],
  "SLTA": [
    "Penalaran Umum (UTBK)",
    "Pengetahuan Kuantitatif",
    "Literasi Bahasa Indonesia",
    "Literasi Bahasa Inggris",
    "Penalaran Matematika",
    "Tes Kemampuan Akademik"
  ],
  "CPNS & Kedinasan": ["TWK (Wawasan Kebangsaan)", "TIU (Intelegensi Umum)", "TKP (Karakteristik Pribadi)"]
};

const LABEL_PROGRAM = {
  "SD": "Pelajar SD (BankSoalSD)",
  "SMP": "Pelajar SMP (BankSoalSMP)",
  "SLTA": "Pelajar SLTA / UTBK (BankSoalSLTA)",
  "CPNS & Kedinasan": "Umum - CPNS & Kedinasan (BankSoalCPNS)"
};

// Konfigurasi Admin & Persetujuan Pengguna
const ADMIN_EMAIL = "mr.napitstudio1@gmail.com";
const BLOCKED_AUTH_CODES = ["PENDING_APPROVAL", "ACCOUNT_REJECTED", "ACCOUNT_INACTIVE"];

function safeGetStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

function safeSetStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    // Abaikan jika storage diblokir browser
  }
}

function safeRemoveStorage(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) {
    // Abaikan jika storage diblokir browser
  }
}

function loadStoredUser() {
  try {
    const raw = safeGetStorage("asahin_user");
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

let authMode = "login";
let currentUser = loadStoredUser();
let adminToken = safeGetStorage("asahin_admin_token") || "";
let selectedTingkat = "Campuran";
let selectedJumlah = 10;
let selectedRankScope = "kota";
let selectedRankPeriod = "semua";

// State Panel Admin
let adminActiveSection = "users"; // "users" | "leaderboard"
let adminActiveFilter = "PENDING";
let adminUsersList = [];
let adminSelectedIds = new Set();
let isAdminActionSubmitting = false;

// State Peringkat Lintas Tingkatan Admin (View Only)
let adminLbRows = [];
let adminLbTotalPeserta = 0;
let adminLbPrevJenjang = "ALL";
let adminLbPrevProv = "ALL";
let adminLbRequestSeq = 0;

// State Database Wilayah Dinamis
const ADD_NEW_KEC_VALUE = "__ADD_NEW_KEC__";
let wilayahTree = {};
let wilayahProvinsiList = [];

// State Ujian Aktif
let examQuestions = [];
let userAnswers = {};
let currentIndex = 0;
let timerInterval = null;
let remainingSeconds = 0;
let totalDurationSeconds = 0;
let activeExamMeta = { jenjang: "", mapel: "", tingkat: "" };

// State Keamanan & Anti-Kecurangan (Fullscreen Lock)
const MAX_CHEAT_VIOLATIONS = 3;
let isExamActive = false;
let cheatCount = 0;
let lastViolationTimestamp = 0;
let isSystemDialogOpen = false;

const SUPPORTS_FULLSCREEN = !!(
  document.documentElement.requestFullscreen ||
  document.documentElement.webkitRequestFullscreen ||
  document.documentElement.msRequestFullscreen
);

// State Update Service Worker PWA
const SW_CHECK_INTERVAL_MS = 5 * 60 * 1000;
let swRegistration = null;
let hadSwController = ("serviceWorker" in navigator) && Boolean(navigator.serviceWorker.controller);
let lastActiveSwController = ("serviceWorker" in navigator) ? navigator.serviceWorker.controller : null;
let promptedSwWorker = null;
let dismissedSwWorker = null;
let pendingSwUpdate = null; // { worker, mode: "ready" | "active" }
let reloadOnSwControllerChange = false;
let isSwReloading = false;
let lastSwCheckTimestamp = 0;
let isSubmittingResult = false;

// ==========================================
// HELPER UMUM
// ==========================================
function escapeHtml(val) {
  return String(val === null || val === undefined ? "" : val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeClientText(val) {
  return String(val === null || val === undefined ? "" : val)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function isValidBobotOpsi(bobot) {
  return !!(
    bobot &&
    typeof bobot === "object" &&
    !Array.isArray(bobot) &&
    Object.keys(bobot).length > 0
  );
}

function isAdminUser(user) {
  if (!user) return false;
  return normalizeClientText(user.email) === normalizeClientText(ADMIN_EMAIL) ||
    String(user.role || "").trim().toUpperCase() === "ADMIN";
}

function isAdminRowData(user) {
  if (!user) return false;
  return normalizeClientText(user.email) === normalizeClientText(ADMIN_EMAIL) ||
    String(user.role || "").trim().toUpperCase() === "ADMIN";
}

function showAuthNotice(message, type = "info") {
  const el = document.getElementById("auth-status-notice");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden", "pending", "error", "success", "info");
  el.classList.add(type);
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function clearAuthNotice() {
  const el = document.getElementById("auth-status-notice");
  if (!el) return;
  el.textContent = "";
  el.classList.add("hidden");
  el.classList.remove("pending", "error", "success", "info");
}

// ==========================================
// TOGGLE LIHAT / SEMBUNYIKAN KATA SANDI
// ==========================================
function findPasswordToggleButton(inputEl, btnEl) {
  if (btnEl) return btnEl;
  if (!inputEl) return null;
  if (inputEl.id) {
    const byTarget = document.querySelector(
      `.btn-toggle-password[data-target="${inputEl.id}"], .btn-toggle-password[aria-controls="${inputEl.id}"]`
    );
    if (byTarget) return byTarget;
  }
  const wrap = inputEl.closest(".password-input-wrap");
  return wrap ? wrap.querySelector(".btn-toggle-password") : null;
}

function setPasswordToggleButtonState(btn, isVisible) {
  if (!btn) return;
  const label = isVisible ? "Sembunyikan" : "Lihat";
  const ariaLabel = isVisible ? "Sembunyikan kata sandi" : "Lihat kata sandi";

  btn.classList.toggle("is-visible", isVisible);
  btn.setAttribute("aria-pressed", isVisible ? "true" : "false");
  btn.setAttribute("aria-label", ariaLabel);
  btn.setAttribute("title", ariaLabel);

  // Perbarui hanya teks label tanpa menghapus ikon SVG
  const spans = Array.from(btn.querySelectorAll("span"));
  const textSpan = spans.find(sp =>
    !sp.querySelector("svg") &&
    !sp.classList.contains("icon-eye") &&
    !sp.classList.contains("icon-eye-off")
  );
  if (textSpan) {
    textSpan.textContent = label;
    return;
  }

  for (const node of btn.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
      node.textContent = ` ${label}`;
      return;
    }
  }
}

function resetPasswordVisibility(inputRef) {
  const inputEl = typeof inputRef === "string" ? document.getElementById(inputRef) : inputRef;
  if (!inputEl) return;
  inputEl.type = "password";
  const btn = findPasswordToggleButton(inputEl, null);
  setPasswordToggleButtonState(btn, false);
}

function resetContainerPasswordVisibilities(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.querySelectorAll(".password-input-wrap input").forEach(inputEl => {
    resetPasswordVisibility(inputEl);
  });
}

function togglePasswordVisibility(inputId, btnEl) {
  const inputEl = document.getElementById(inputId);
  if (!inputEl) return;

  const showPassword = inputEl.type === "password";
  inputEl.type = showPassword ? "text" : "password";

  const btn = findPasswordToggleButton(inputEl, btnEl);
  setPasswordToggleButtonState(btn, showPassword);
}

function syncAuthPasswordMode(mode) {
  const pwdEl = document.getElementById("auth-password");
  const hintEl = document.getElementById("auth-password-hint");
  if (pwdEl) {
    pwdEl.setAttribute("autocomplete", mode === "register" ? "new-password" : "current-password");
  }
  if (hintEl) {
    hintEl.classList.toggle("hidden", mode !== "register");
  }
}

function setupPasswordToggles() {
  document.querySelectorAll(".btn-toggle-password").forEach(btn => {
    const targetId = btn.getAttribute("data-target") || btn.getAttribute("aria-controls") || "";
    const wrap = btn.closest(".password-input-wrap");
    const inputEl = targetId
      ? document.getElementById(targetId)
      : (wrap ? wrap.querySelector("input") : null);

    if (inputEl) {
      setPasswordToggleButtonState(btn, inputEl.type === "text");
    }

    // Pasang listener otomatis hanya bila tombol tidak memakai inline onclick
    if (!btn.hasAttribute("onclick") && !btn.dataset.toggleBound) {
      btn.dataset.toggleBound = "1";
      btn.addEventListener("click", () => {
        if (!inputEl) return;
        if (inputEl.id) {
          togglePasswordVisibility(inputEl.id, btn);
        } else {
          const showPassword = inputEl.type === "password";
          inputEl.type = showPassword ? "text" : "password";
          setPasswordToggleButtonState(btn, showPassword);
        }
      });
    }
  });
}

function resetAdminLocalState() {
  adminActiveSection = "users";
  adminUsersList = [];
  adminSelectedIds.clear();
  adminLbRows = [];
  adminLbTotalPeserta = 0;
  adminLbPrevJenjang = "ALL";
  adminLbPrevProv = "ALL";
  adminLbRequestSeq += 1;
}

function clearAdminPendingBadges() {
  ["adm-nav-badge", "adm-sec-badge-pending"].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = "0";
      el.classList.add("hidden");
    }
  });
}

function forceSessionToAuth(message, noticeType = "error") {
  clearInterval(timerInterval);
  isExamActive = false;
  isSystemDialogOpen = false;
  document.body.classList.remove("exam-locked");
  closeAdminPanel();
  closeLogoutConfirm();
  closeChangePasswordModal();

  safeRemoveStorage("asahin_user");
  safeRemoveStorage("asahin_admin_token");
  currentUser = null;
  adminToken = "";
  resetAdminLocalState();
  syncAdminButtonVisibility(false);

  const subEl = document.getElementById("header-subtitle");
  if (subEl) subEl.textContent = "Asah Kemampuan & Try Out";

  resetPasswordVisibility("auth-password");
  switchAuthTab("login");
  showView("auth");
  if (message) {
    showAuthNotice(message, noticeType);
  }
}

function handleAccessBlockedResponse(res) {
  if (!res || res.status !== "error") return false;
  if (!BLOCKED_AUTH_CODES.includes(res.code)) return false;

  const type = res.code === "PENDING_APPROVAL" ? "pending" : "error";
  forceSessionToAuth(res.message || "Akun Anda belum disetujui atau tidak aktif.", type);
  return true;
}

// ==========================================
// INISIALISASI APLIKASI
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  loadWilayahData();
  setupChips();
  setupRankFilters();
  setupAntiCheatListeners();
  setupPasswordToggles();

  if (currentUser && currentUser.jenjang_target) {
    initLoggedInUI();
  } else {
    showView("auth");
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "register") {
      switchAuthTab("register");
    } else {
      syncAuthPasswordMode("login");
    }
  }
});

// ==========================================
// MODUL DATABASE WILAYAH (PROV -> KAB/KOTA -> KECAMATAN)
// ==========================================
function findKeyIgnoreCase(obj, target) {
  if (!obj || !target) return "";
  const normTarget = normalizeClientText(target);
  return Object.keys(obj).find(k => normalizeClientText(k) === normTarget) || "";
}

function fillSelectOptions(selectEl, placeholder, items, extraOption = null) {
  if (!selectEl) return;
  selectEl.innerHTML = "";

  const ph = document.createElement("option");
  ph.value = "";
  ph.textContent = placeholder;
  selectEl.appendChild(ph);

  items.forEach(item => {
    const opt = document.createElement("option");
    opt.value = item;
    opt.textContent = item;
    selectEl.appendChild(opt);
  });

  if (extraOption) {
    const extra = document.createElement("option");
    extra.value = extraOption.value;
    extra.textContent = extraOption.label;
    selectEl.appendChild(extra);
  }
}

function populateProvinsiSelects(prefixTarget = null) {
  const prefixes = prefixTarget ? [prefixTarget] : ["auth", "edit"];
  prefixes.forEach(prefix => {
    const provEl = document.getElementById(`${prefix}-provinsi`);
    const kabEl = document.getElementById(`${prefix}-kabupaten`);
    const kecEl = document.getElementById(`${prefix}-kota`);
    const btnAdd = document.getElementById(`${prefix}-btn-add-kec`);
    const addBox = document.getElementById(`${prefix}-add-kec-box`);
    if (!provEl) return;

    const currentVal = provEl.value;
    if (wilayahProvinsiList.length === 0) {
      fillSelectOptions(provEl, "-- Data Wilayah belum tersedia --", []);
    } else {
      fillSelectOptions(provEl, "-- Pilih Provinsi --", wilayahProvinsiList);
    }

    const matchedProv = findKeyIgnoreCase(wilayahTree, currentVal);
    if (matchedProv) {
      provEl.value = matchedProv;
    } else {
      if (kabEl) {
        fillSelectOptions(kabEl, "-- Pilih Provinsi terlebih dahulu --", []);
        kabEl.disabled = true;
      }
      if (kecEl) {
        fillSelectOptions(kecEl, "-- Pilih Kabupaten/Kota terlebih dahulu --", []);
        kecEl.disabled = true;
      }
      if (btnAdd) btnAdd.classList.add("hidden");
      if (addBox) addBox.classList.add("hidden");
    }
  });
}

async function loadWilayahData() {
  try {
    const res = await callGAS({ action: "getWilayah" });
    if (res.status === "success" && res.tree) {
      wilayahTree = res.tree;
      wilayahProvinsiList = Array.isArray(res.provinsi_list)
        ? res.provinsi_list
        : Object.keys(res.tree);
      populateProvinsiSelects();
    } else {
      console.error("Gagal memuat database Wilayah:", res);
      ["auth", "edit"].forEach(prefix => {
        const el = document.getElementById(`${prefix}-provinsi`);
        fillSelectOptions(el, "-- Gagal memuat wilayah --", []);
      });
    }
  } catch (err) {
    console.error("Koneksi gagal saat memuat database Wilayah:", err);
    ["auth", "edit"].forEach(prefix => {
      const el = document.getElementById(`${prefix}-provinsi`);
      fillSelectOptions(el, "-- Koneksi wilayah gagal --", []);
    });
  }
}

function onWilayahProvinsiChange(prefix, presetKab = "", presetKec = "") {
  const provEl = document.getElementById(`${prefix}-provinsi`);
  const kabEl = document.getElementById(`${prefix}-kabupaten`);
  const kecEl = document.getElementById(`${prefix}-kota`);
  const btnAdd = document.getElementById(`${prefix}-btn-add-kec`);
  const addBox = document.getElementById(`${prefix}-add-kec-box`);
  const newInput = document.getElementById(`${prefix}-new-kecamatan`);

  if (btnAdd) btnAdd.classList.add("hidden");
  if (addBox) addBox.classList.add("hidden");
  if (newInput) newInput.value = "";

  const provKey = findKeyIgnoreCase(wilayahTree, provEl ? provEl.value : "");
  if (!provKey) {
    fillSelectOptions(kabEl, "-- Pilih Provinsi terlebih dahulu --", []);
    if (kabEl) kabEl.disabled = true;
    fillSelectOptions(kecEl, "-- Pilih Kabupaten/Kota terlebih dahulu --", []);
    if (kecEl) kecEl.disabled = true;
    return;
  }

  const kabList = Object.keys(wilayahTree[provKey] || {});
  fillSelectOptions(
    kabEl,
    kabList.length > 0 ? "-- Pilih Kabupaten / Kota --" : "-- Belum ada data Kab/Kota --",
    kabList
  );
  if (kabEl) kabEl.disabled = kabList.length === 0;

  fillSelectOptions(kecEl, "-- Pilih Kabupaten/Kota terlebih dahulu --", []);
  if (kecEl) kecEl.disabled = true;

  if (presetKab) {
    const kabKey = findKeyIgnoreCase(wilayahTree[provKey], presetKab);
    if (kabKey && kabEl) {
      kabEl.value = kabKey;
      onWilayahKabupatenChange(prefix, presetKec);
    }
  }
}

function onWilayahKabupatenChange(prefix, presetKec = "") {
  const provEl = document.getElementById(`${prefix}-provinsi`);
  const kabEl = document.getElementById(`${prefix}-kabupaten`);
  const kecEl = document.getElementById(`${prefix}-kota`);
  const btnAdd = document.getElementById(`${prefix}-btn-add-kec`);
  const addBox = document.getElementById(`${prefix}-add-kec-box`);
  const newInput = document.getElementById(`${prefix}-new-kecamatan`);

  if (addBox) addBox.classList.add("hidden");
  if (newInput) newInput.value = "";

  const provKey = findKeyIgnoreCase(wilayahTree, provEl ? provEl.value : "");
  const kabKey = provKey ? findKeyIgnoreCase(wilayahTree[provKey], kabEl ? kabEl.value : "") : "";

  if (!provKey || !kabKey) {
    fillSelectOptions(kecEl, "-- Pilih Kabupaten/Kota terlebih dahulu --", []);
    if (kecEl) kecEl.disabled = true;
    if (btnAdd) btnAdd.classList.add("hidden");
    return;
  }

  const kecList = wilayahTree[provKey][kabKey] || [];
  fillSelectOptions(
    kecEl,
    "-- Pilih Kecamatan --",
    kecList,
    { value: ADD_NEW_KEC_VALUE, label: "+ Tambah Kecamatan Baru..." }
  );
  if (kecEl) kecEl.disabled = false;
  if (btnAdd) btnAdd.classList.remove("hidden");

  if (presetKec) {
    const normPreset = normalizeClientText(presetKec);
    const matchedKec = kecList.find(item => normalizeClientText(item) === normPreset);
    if (matchedKec && kecEl) {
      kecEl.value = matchedKec;
    }
  }
}

function onWilayahKecamatanChange(prefix) {
  const kecEl = document.getElementById(`${prefix}-kota`);
  if (!kecEl) return;

  if (kecEl.value === ADD_NEW_KEC_VALUE) {
    toggleAddKecamatanBox(prefix, true);
  } else {
    toggleAddKecamatanBox(prefix, false);
  }
}

function toggleAddKecamatanBox(prefix, show) {
  const box = document.getElementById(`${prefix}-add-kec-box`);
  const input = document.getElementById(`${prefix}-new-kecamatan`);
  const kecEl = document.getElementById(`${prefix}-kota`);
  if (!box) return;

  if (show) {
    box.classList.remove("hidden");
    if (input) input.focus();
  } else {
    box.classList.add("hidden");
    if (input) input.value = "";
    if (kecEl && kecEl.value === ADD_NEW_KEC_VALUE) {
      kecEl.value = "";
    }
  }
}

async function submitNewKecamatan(prefix) {
  const provEl = document.getElementById(`${prefix}-provinsi`);
  const kabEl = document.getElementById(`${prefix}-kabupaten`);
  const inputEl = document.getElementById(`${prefix}-new-kecamatan`);
  const saveBtn = document.getElementById(`${prefix}-btn-save-kec`);

  const provinsi = provEl ? provEl.value.trim() : "";
  const kabupaten_kota = kabEl ? kabEl.value.trim() : "";
  const kota = inputEl ? inputEl.value.trim() : "";

  if (!provinsi || !kabupaten_kota) {
    alert("Pilih Provinsi dan Kabupaten/Kota terlebih dahulu.");
    return;
  }
  if (kota.length < 2) {
    alert("Nama kecamatan minimal 2 karakter.");
    if (inputEl) inputEl.focus();
    return;
  }

  const origText = saveBtn ? saveBtn.textContent : "Simpan Kecamatan";
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = "Menyimpan...";
  }

  try {
    const res = await callGAS({
      action: "addKecamatan",
      provinsi,
      kabupaten_kota,
      kota
    });

    if (res.status !== "success") {
      alert(res.message || "Gagal menambahkan kecamatan baru.");
      return;
    }

    wilayahTree = res.tree || wilayahTree;
    wilayahProvinsiList = Array.isArray(res.provinsi_list)
      ? res.provinsi_list
      : Object.keys(wilayahTree);

    const savedProv = res.data.provinsi;
    const savedKab = res.data.kabupaten_kota;
    const savedKec = res.data.kota;

    // Segarkan daftar di kedua form dan langsung pilih kecamatan baru di form aktif
    populateProvinsiSelects();
    if (provEl) {
      provEl.value = savedProv;
      onWilayahProvinsiChange(prefix, savedKab, savedKec);
    }
    toggleAddKecamatanBox(prefix, false);

    alert(res.message || `Kecamatan "${savedKec}" berhasil disimpan.`);
  } catch (err) {
    console.error("Gagal menyimpan kecamatan baru:", err);
    alert(`Gagal terhubung ke server saat menyimpan kecamatan baru: ${err.message || "Periksa koneksi internet."}`);
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = origText;
    }
  }
}

function applyWilayahPreset(prefix, prov, kab, kec) {
  const provEl = document.getElementById(`${prefix}-provinsi`);
  if (!provEl) return;

  toggleAddKecamatanBox(prefix, false);
  const provKey = findKeyIgnoreCase(wilayahTree, prov);
  if (provKey) {
    provEl.value = provKey;
    onWilayahProvinsiChange(prefix, kab, kec);
  } else {
    provEl.value = "";
    onWilayahProvinsiChange(prefix);
  }
}

// ==========================================
// MODUL KEAMANAN LAYAR PENUH & ANTI-CURANG
// ==========================================
function isCurrentlyFullscreen() {
  return !!(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.msFullscreenElement
  );
}

function enterExamFullscreen() {
  const elem = document.documentElement;
  try {
    if (elem.requestFullscreen) {
      elem.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
    } else if (elem.webkitRequestFullscreen) {
      elem.webkitRequestFullscreen();
    } else if (elem.msRequestFullscreen) {
      elem.msRequestFullscreen();
    }
  } catch (err) {
    console.warn("Fullscreen tidak dapat diaktifkan:", err);
  }
}

function exitExamFullscreen() {
  try {
    if (!isCurrentlyFullscreen()) return;
    if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    } else if (document.msExitFullscreen) {
      document.msExitFullscreen();
    }
  } catch (err) {
    console.warn("Gagal keluar fullscreen:", err);
  }
}

function updateGuardBadge() {
  const badge = document.getElementById("exam-guard-badge");
  if (!badge) return;

  badge.classList.remove("warn", "danger");
  if (cheatCount === 0) {
    badge.textContent = `🔒 Terkunci (0/${MAX_CHEAT_VIOLATIONS})`;
  } else if (cheatCount === 1) {
    badge.classList.add("warn");
    badge.textContent = `⚠️ Peringatan (1/${MAX_CHEAT_VIOLATIONS})`;
  } else {
    badge.classList.add("danger");
    badge.textContent = `🚨 Terakhir (${cheatCount}/${MAX_CHEAT_VIOLATIONS})`;
  }
}

function handleExamViolation(reason) {
  if (!isExamActive || isSystemDialogOpen) return;

  const now = Date.now();
  if (now - lastViolationTimestamp < 1500) return;
  lastViolationTimestamp = now;

  cheatCount++;
  updateGuardBadge();

  if (cheatCount >= MAX_CHEAT_VIOLATIONS) {
    finishTryOut("pelanggaran_maksimal");
    return;
  }

  const overlay = document.getElementById("anti-cheat-overlay");
  const reasonEl = document.getElementById("anti-cheat-reason");
  const countEl = document.getElementById("anti-cheat-count");
  const maxEl = document.getElementById("anti-cheat-max");

  if (reasonEl) reasonEl.textContent = reason;
  if (countEl) countEl.textContent = cheatCount;
  if (maxEl) maxEl.textContent = MAX_CHEAT_VIOLATIONS;
  if (overlay) overlay.classList.remove("hidden");
}

function resumeExamFullscreen() {
  const overlay = document.getElementById("anti-cheat-overlay");
  if (overlay) overlay.classList.add("hidden");
  if (SUPPORTS_FULLSCREEN) {
    enterExamFullscreen();
  }
}

function setupAntiCheatListeners() {
  // 1. Deteksi keluar dari mode layar penuh
  ["fullscreenchange", "webkitfullscreenchange", "msfullscreenchange"].forEach(evt => {
    document.addEventListener(evt, () => {
      if (isExamActive && SUPPORTS_FULLSCREEN && !isCurrentlyFullscreen()) {
        handleExamViolation("Anda keluar dari mode layar penuh. Tekan tombol di bawah untuk melanjutkan ujian.");
      }
    });
  });

  // 2. Deteksi pindah tab, minimize browser, atau pindah aplikasi
  document.addEventListener("visibilitychange", () => {
    if (isExamActive && document.hidden) {
      handleExamViolation("Anda terdeteksi meninggalkan halaman ujian atau membuka aplikasi lain.");
    }
  });

  // 3. Deteksi layar kehilangan fokus (split-screen / floating window / notifikasi pop-up)
  window.addEventListener("blur", () => {
    if (isExamActive && !isSystemDialogOpen) {
      handleExamViolation("Fokus layar teralihkan ke jendela atau aplikasi lain.");
    }
  });

  // 4. Blokir klik kanan, seleksi teks, copy, cut, paste
  ["contextmenu", "copy", "cut", "paste", "selectstart"].forEach(evt => {
    document.addEventListener(evt, (e) => {
      if (isExamActive) {
        e.preventDefault();
      }
    });
  });

  // 5. Blokir pintasan keyboard (Copy, Paste, Inspect Element, View Source, Print)
  document.addEventListener("keydown", (e) => {
    if (!isExamActive) return;

    const key = (e.key || "").toLowerCase();
    const isBlockedShortcut =
      e.key === "F12" ||
      e.key === "PrintScreen" ||
      (e.ctrlKey && ["c", "v", "x", "u", "s", "p", "a"].includes(key)) ||
      (e.metaKey && ["c", "v", "x", "u", "s", "p", "a"].includes(key)) ||
      (e.ctrlKey && e.shiftKey && ["i", "j", "c"].includes(key));

    if (isBlockedShortcut) {
      e.preventDefault();
    }
  });

  // 6. Peringatan jika peserta mencoba menutup atau me-refresh halaman saat ujian
  window.addEventListener("beforeunload", (e) => {
    if (isExamActive) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  // 7. Tahan tombol Back browser saat ujian berlangsung
  window.addEventListener("popstate", () => {
    if (isExamActive) {
      history.pushState({ examLock: true }, "", window.location.href);
      handleExamViolation("Tombol kembali (Back) dinonaktifkan selama ujian berlangsung.");
    }
  });
}

// ==========================================
// NAVIGASI & TAMPILAN
// ==========================================
function showView(viewName) {
  ["auth", "home", "exam", "result", "stats", "rank"].forEach(v => {
    const el = document.getElementById(`view-${v}`);
    if (el) el.classList.add("hidden");
  });
  const activeEl = document.getElementById(`view-${viewName}`);
  if (activeEl) activeEl.classList.remove("hidden");

  const bottomNav = document.getElementById("bottom-nav");
  const timerBox = document.getElementById("timer-box");
  const aboutLink = document.getElementById("header-about-link");

  if (viewName === "auth" || viewName === "exam") {
    bottomNav.classList.add("hidden");
  } else {
    bottomNav.classList.remove("hidden");
  }

  if (viewName === "exam") {
    timerBox.classList.remove("hidden");
    if (aboutLink) aboutLink.classList.add("hidden");
  } else {
    timerBox.classList.add("hidden");
    if (aboutLink) aboutLink.classList.remove("hidden");
  }

  syncSwUpdateBanner();
}

function navigate(target) {
  if (isExamActive) return;

  document.querySelectorAll(".bottom-nav button").forEach(b => b.classList.remove("active"));
  const navBtn = document.getElementById(`nav-${target}`);
  if (navBtn) navBtn.classList.add("active");
  showView(target);
  if (target === "home" || target === "stats") loadDashboardStats();
  if (target === "home" && isAdminUser(currentUser) && adminToken) loadAdminPendingBadge();
  if (target === "rank") loadLeaderboard();
}

// ==========================================
// AUTENTIKASI
// ==========================================
function switchAuthTab(mode) {
  authMode = mode;
  clearAuthNotice();
  resetPasswordVisibility("auth-password");
  syncAuthPasswordMode(mode);
  document.getElementById("tab-login").classList.toggle("active", mode === "login");
  document.getElementById("tab-register").classList.toggle("active", mode === "register");
  document.getElementById("field-nama").classList.toggle("hidden", mode === "login");
  document.getElementById("register-extra-fields").classList.toggle("hidden", mode === "login");
  document.getElementById("btn-auth-submit").textContent = mode === "login" ? "Masuk Sekarang" : "Daftar & Kunci Jenjang";

  if (mode === "register" && wilayahProvinsiList.length === 0) {
    loadWilayahData();
  }
}

async function handleAuth(e) {
  e.preventDefault();
  clearAuthNotice();

  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const nama = document.getElementById("auth-nama").value.trim();
  const jenjang_target = document.getElementById("auth-jenjang").value;
  const provinsi = document.getElementById("auth-provinsi").value.trim();
  const kabupaten = document.getElementById("auth-kabupaten").value.trim();
  const kota = document.getElementById("auth-kota").value.trim();

  if (authMode === "register") {
    if (!nama) {
      showAuthNotice("Nama lengkap wajib diisi saat mendaftar.", "error");
      return;
    }
    if (password.length < 6) {
      showAuthNotice("Kata sandi minimal 6 karakter.", "error");
      return;
    }
    if (!provinsi) {
      showAuthNotice("Silakan pilih Provinsi domisili Anda.", "error");
      return;
    }
    if (!kabupaten) {
      showAuthNotice("Silakan pilih Kabupaten / Kota domisili Anda.", "error");
      return;
    }
    if (!kota || kota === ADD_NEW_KEC_VALUE) {
      showAuthNotice("Silakan pilih Kecamatan domisili Anda atau tambahkan yang baru.", "error");
      return;
    }
  }

  const btn = document.getElementById("btn-auth-submit");
  btn.disabled = true;
  btn.textContent = "Memproses...";

  try {
    const payload = authMode === "login"
      ? { action: "login", email, password }
      : { action: "register", nama, email, password, jenjang_target, provinsi, kabupaten, kota };

    const res = await callGAS(payload);

    if (res.status === "success") {
      if (authMode === "register") {
        // Pendaftar biasa wajib menunggu persetujuan admin (tidak otomatis login)
        if (res.pending_approval || res.account_status === "PENDING" || !res.user) {
          const formEl = document.getElementById("form-auth");
          if (formEl) formEl.reset();
          resetPasswordVisibility("auth-password");
          onWilayahProvinsiChange("auth");
          showAuthNotice(
            res.message || "Pendaftaran berhasil! Akun Anda menunggu persetujuan admin sebelum dapat digunakan.",
            "pending"
          );
          return;
        }

        // Khusus akun admin yang baru mendaftar pertama kali: arahkan ke tab Masuk agar mendapat adminToken
        if (isAdminUser(res.user) && !res.adminToken) {
          switchAuthTab("login");
          document.getElementById("auth-email").value = res.user.email || email;
          document.getElementById("auth-password").value = "";
          showAuthNotice(
            res.message || "Akun admin berhasil terdaftar. Silakan masuk untuk mengaktifkan Panel Admin.",
            "success"
          );
          return;
        }
      }

      currentUser = res.user;
      safeSetStorage("asahin_user", JSON.stringify(currentUser));

      if (res.adminToken) {
        adminToken = res.adminToken;
        safeSetStorage("asahin_admin_token", adminToken);
      } else {
        adminToken = "";
        safeRemoveStorage("asahin_admin_token");
      }

      clearAuthNotice();
      resetPasswordVisibility("auth-password");
      initLoggedInUI();
    } else {
      const noticeType = res.code === "PENDING_APPROVAL" ? "pending" : "error";
      showAuthNotice(res.message || "Gagal autentikasi.", noticeType);
    }
  } catch (err) {
    console.error("Gagal autentikasi:", err);
    showAuthNotice(`Koneksi ke server gagal: ${err.message || "Pastikan URL GAS sudah benar."}`, "error");
  } finally {
    btn.disabled = false;
    btn.textContent = authMode === "login" ? "Masuk Sekarang" : "Daftar & Kunci Jenjang";
  }
}

function updateUserLocationSummary() {
  const descEl = document.getElementById("user-program-desc");
  if (!descEl || !currentUser) return;

  const locParts = [
    currentUser.kota,
    currentUser.kabupaten && currentUser.kabupaten !== "-" ? currentUser.kabupaten : "",
    currentUser.provinsi
  ].filter(Boolean);

  descEl.textContent = locParts.length > 0
    ? `📍 Wilayah: ${locParts.join(", ")}`
    : "Atur wilayahmu di menu Peringkat untuk mulai bersaing!";
}

function initLoggedInUI() {
  const jenjangUser = currentUser.jenjang_target || "SD";
  document.getElementById("user-name-display").textContent = currentUser.nama;
  document.getElementById("user-target-badge").textContent = jenjangUser;
  document.getElementById("locked-jenjang-label").textContent = LABEL_PROGRAM[jenjangUser] || jenjangUser;
  document.getElementById("header-subtitle").textContent = `Program ${jenjangUser}`;

  updateUserLocationSummary();
  syncAdminButtonVisibility(true);

  // Muat hanya mata pelajaran sesuai jenjang akun user
  const mapelSelect = document.getElementById("cfg-mapel");
  mapelSelect.innerHTML = "";
  (KURIKULUM[jenjangUser] || []).forEach(m => {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    mapelSelect.appendChild(opt);
  });

  navigate("home");
}

function logoutUser() {
  if (isExamActive) return;
  const overlay = document.getElementById("logout-confirm-overlay");
  const nameEl = document.getElementById("logout-user-name");
  if (nameEl) {
    nameEl.textContent = currentUser && currentUser.nama ? currentUser.nama : "ini";
  }
  if (overlay) {
    overlay.classList.remove("hidden");
  }
}

function closeLogoutConfirm() {
  const overlay = document.getElementById("logout-confirm-overlay");
  if (overlay) {
    overlay.classList.add("hidden");
  }
}

function confirmLogout() {
  const tokenToRevoke = adminToken;
  closeLogoutConfirm();
  closeAdminPanel();

  if (tokenToRevoke) {
    callGAS({ action: "adminLogout", adminToken: tokenToRevoke }).catch(() => {});
  }

  safeRemoveStorage("asahin_user");
  safeRemoveStorage("asahin_admin_token");
  currentUser = null;
  adminToken = "";
  resetAdminLocalState();
  syncAdminButtonVisibility(false);

  const pwdEl = document.getElementById("auth-password");
  if (pwdEl) pwdEl.value = "";
  resetPasswordVisibility("auth-password");
  clearAuthNotice();
  document.getElementById("header-subtitle").textContent = "Asah Kemampuan & Try Out";
  showView("auth");
}

function setupChips() {
  document.querySelectorAll("#chip-tingkat .chip").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#chip-tingkat .chip").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      selectedTingkat = btn.dataset.val;
    });
  });

  document.querySelectorAll("#chip-jumlah .chip").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#chip-jumlah .chip").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      selectedJumlah = parseInt(btn.dataset.val, 10);
      document.getElementById("cfg-waktu").value = Math.ceil(selectedJumlah * 1.5);
    });
  });
}

// ==========================================
// PANEL ADMIN: PERSETUJUAN USER & PERINGKAT LINTAS TINGKATAN
// ==========================================
function syncAdminButtonVisibility(fetchBadge = false) {
  const btn = document.getElementById("btn-open-admin");
  const rankAllBtn = document.getElementById("btn-rank-admin-all");
  const showBtn = isAdminUser(currentUser);

  if (btn) btn.classList.toggle("hidden", !showBtn);
  if (rankAllBtn) rankAllBtn.classList.toggle("hidden", !showBtn);
  if (!showBtn) {
    clearAdminPendingBadges();
  }
  if (showBtn && fetchBadge && adminToken) {
    loadAdminPendingBadge();
  }
}

function showAdminFeedback(message, type = "success") {
  const el = document.getElementById("adm-feedback");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden", "error", "success");
  if (type === "error") el.classList.add("error");
  else el.classList.add("success");
}

function clearAdminFeedback() {
  const el = document.getElementById("adm-feedback");
  if (!el) return;
  el.textContent = "";
  el.classList.add("hidden");
  el.classList.remove("error", "success");
}

function updateAdminCounters(summary) {
  if (!summary) return;
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = Number(val) || 0;
  };
  setText("adm-count-pending", summary.pending);
  setText("adm-count-approved", summary.approved);
  setText("adm-count-rejected", summary.rejected);
  setText("adm-count-total", summary.total);

  const pendingCount = Number(summary.pending) || 0;
  ["adm-nav-badge", "adm-sec-badge-pending"].forEach(id => {
    const badge = document.getElementById(id);
    if (badge) {
      badge.textContent = pendingCount;
      badge.classList.toggle("hidden", pendingCount <= 0);
    }
  });
}

function formatAdminDate(isoStr) {
  if (!isoStr) return "-";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  try {
    return d.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
  } catch (e) {
    return d.toLocaleString("id-ID");
  }
}

function updateAdminSelectionUI() {
  const selectable = adminUsersList.filter(u => !isAdminRowData(u));
  const selectedCount = adminSelectedIds.size;

  const countEl = document.getElementById("adm-selected-count");
  const checkAllEl = document.getElementById("adm-check-all");
  const btnApprove = document.getElementById("btn-adm-approve");
  const btnReject = document.getElementById("btn-adm-reject");

  if (countEl) countEl.textContent = `${selectedCount} dipilih`;

  if (checkAllEl) {
    checkAllEl.disabled = selectable.length === 0 || isAdminActionSubmitting;
    checkAllEl.checked = selectable.length > 0 && selectedCount === selectable.length;
    checkAllEl.indeterminate = selectedCount > 0 && selectedCount < selectable.length;
  }

  if (btnApprove) {
    const hideApprove = adminActiveFilter === "APPROVED";
    btnApprove.classList.toggle("hidden", hideApprove);
    btnApprove.disabled = hideApprove || selectedCount === 0 || isAdminActionSubmitting;
  }

  if (btnReject) {
    const hideReject = adminActiveFilter === "REJECTED";
    btnReject.classList.toggle("hidden", hideReject);
    btnReject.disabled = hideReject || selectedCount === 0 || isAdminActionSubmitting;
  }
}

function renderAdminUsers() {
  const listEl = document.getElementById("adm-user-list");
  if (!listEl) return;

  if (!adminUsersList.length) {
    const emptyMsg = adminActiveFilter === "PENDING"
      ? "Tidak ada pendaftar yang menunggu persetujuan saat ini."
      : "Tidak ada data pengguna pada kategori ini.";
    listEl.innerHTML = `<p class="muted adm-empty">${emptyMsg}</p>`;
    updateAdminSelectionUI();
    return;
  }

  listEl.innerHTML = adminUsersList.map(u => {
    const isRowAdmin = isAdminRowData(u);
    const isChecked = adminSelectedIds.has(u.user_id);
    const wilayah = [
      u.kota,
      u.kabupaten && u.kabupaten !== "-" ? u.kabupaten : "",
      u.provinsi
    ].filter(Boolean).join(", ");
    const safeStatus = ["PENDING", "APPROVED", "REJECTED"].includes(u.status) ? u.status : "PENDING";
    const statusLabel = safeStatus === "PENDING"
      ? "MENUNGGU"
      : safeStatus === "APPROVED"
        ? "AKTIF"
        : "DITOLAK";

    const approvedInfo = (safeStatus !== "PENDING" && u.approved_by)
      ? `<div class="adm-user-meta">Diperbarui: ${escapeHtml(formatAdminDate(u.approved_at))} oleh ${escapeHtml(u.approved_by)}</div>`
      : "";

    if (isRowAdmin) {
      return `
        <div class="adm-user-row is-admin-row">
          <span class="adm-status-tag tag-ADMIN">ADMIN</span>
          <div class="adm-user-info">
            <div class="adm-user-name">${escapeHtml(u.nama)}</div>
            <div class="adm-user-meta">${escapeHtml(u.email)}</div>
            <div class="adm-user-meta">${escapeHtml(u.jenjang_target || "-")} • ${escapeHtml(wilayah || "Wilayah belum diisi")}</div>
            <div class="adm-user-meta">Daftar: ${escapeHtml(formatAdminDate(u.created_at))}</div>
          </div>
          <span class="adm-status-tag tag-APPROVED">AKTIF</span>
        </div>
      `;
    }

    return `
      <label class="adm-user-row ${isChecked ? "is-selected" : ""}">
        <input
          type="checkbox"
          class="adm-row-check"
          data-uid="${escapeHtml(u.user_id)}"
          ${isChecked ? "checked" : ""}
          aria-label="Pilih ${escapeHtml(u.nama)}"
        />
        <div class="adm-user-info">
          <div class="adm-user-name">${escapeHtml(u.nama)}</div>
          <div class="adm-user-meta">${escapeHtml(u.email)}</div>
          <div class="adm-user-meta">${escapeHtml(u.jenjang_target || "-")} • ${escapeHtml(wilayah || "Wilayah belum diisi")}</div>
          <div class="adm-user-meta">Daftar: ${escapeHtml(formatAdminDate(u.created_at))}</div>
          ${approvedInfo}
        </div>
        <span class="adm-status-tag tag-${safeStatus}">${statusLabel}</span>
      </label>
    `;
  }).join("");

  listEl.querySelectorAll(".adm-row-check").forEach(chk => {
    chk.addEventListener("change", (e) => {
      const uid = e.target.getAttribute("data-uid");
      if (!uid) return;
      if (e.target.checked) adminSelectedIds.add(uid);
      else adminSelectedIds.delete(uid);

      const rowEl = e.target.closest(".adm-user-row");
      if (rowEl) rowEl.classList.toggle("is-selected", e.target.checked);
      updateAdminSelectionUI();
    });
  });

  updateAdminSelectionUI();
}

function toggleSelectAllAdminUsers(checked) {
  adminSelectedIds.clear();
  if (checked) {
    adminUsersList.forEach(u => {
      if (!isAdminRowData(u)) adminSelectedIds.add(u.user_id);
    });
  }

  const listEl = document.getElementById("adm-user-list");
  if (listEl) {
    listEl.querySelectorAll(".adm-row-check").forEach(chk => {
      chk.checked = checked;
      const rowEl = chk.closest(".adm-user-row");
      if (rowEl) rowEl.classList.toggle("is-selected", checked);
    });
  }
  updateAdminSelectionUI();
}

async function loadAdminPendingBadge() {
  if (!isAdminUser(currentUser) || !adminToken) return;
  try {
    const res = await callGAS({
      action: "adminGetUsers",
      adminToken,
      statusFilter: "PENDING"
    });
    if (res.status === "success" && res.summary) {
      updateAdminCounters(res.summary);
    } else if (res.code === "UNAUTHORIZED") {
      adminToken = "";
      safeRemoveStorage("asahin_admin_token");
      clearAdminPendingBadges();
    }
  } catch (err) {
    // Abaikan error jaringan latar belakang untuk badge
  }
}

async function loadAdminUsers(filter = adminActiveFilter, clearFeedback = false) {
  adminActiveFilter = filter;
  adminSelectedIds.clear();
  if (clearFeedback) clearAdminFeedback();

  document.querySelectorAll(".adm-tab").forEach(tab => {
    tab.classList.toggle("active", tab.dataset.filter === adminActiveFilter);
  });

  const listEl = document.getElementById("adm-user-list");
  if (listEl) listEl.innerHTML = `<p class="muted adm-empty">Memuat data pendaftar...</p>`;
  updateAdminSelectionUI();

  if (!adminToken) {
    showAdminFeedback(
      `Sesi admin belum aktif. Silakan keluar lalu masuk kembali menggunakan ${ADMIN_EMAIL}.`,
      "error"
    );
    if (listEl) listEl.innerHTML = `<p class="muted adm-empty">Diperlukan masuk ulang sebagai admin.</p>`;
    return;
  }

  const refreshBtn = document.getElementById("btn-adm-refresh");
  if (refreshBtn) refreshBtn.disabled = true;

  try {
    const res = await callGAS({
      action: "adminGetUsers",
      adminToken,
      statusFilter: adminActiveFilter
    });

    if (res.status !== "success") {
      if (res.code === "UNAUTHORIZED") {
        adminToken = "";
        safeRemoveStorage("asahin_admin_token");
        clearAdminPendingBadges();
      }
      showAdminFeedback(res.message || "Gagal memuat daftar pengguna.", "error");
      if (listEl) listEl.innerHTML = `<p class="muted adm-empty">${escapeHtml(res.message || "Data gagal dimuat.")}</p>`;
      return;
    }

    adminUsersList = Array.isArray(res.users) ? res.users : [];
    updateAdminCounters(res.summary);
    renderAdminUsers();
  } catch (err) {
    console.error("Gagal memuat daftar pengguna admin:", err);
    showAdminFeedback(`Koneksi gagal: ${err.message || "Periksa koneksi internet Anda."}`, "error");
    if (listEl) listEl.innerHTML = `<p class="muted adm-empty">Gagal terhubung ke server.</p>`;
  } finally {
    if (refreshBtn) refreshBtn.disabled = false;
  }
}

function switchAdminSection(section) {
  if (isAdminActionSubmitting) return;
  adminActiveSection = section === "leaderboard" ? "leaderboard" : "users";

  const isLeaderboard = adminActiveSection === "leaderboard";
  const btnUsers = document.getElementById("adm-sec-btn-users");
  const btnLb = document.getElementById("adm-sec-btn-leaderboard");
  const secUsers = document.getElementById("adm-section-users");
  const secLb = document.getElementById("adm-section-leaderboard");
  const subtitleEl = document.getElementById("adm-modal-subtitle");

  if (btnUsers) {
    btnUsers.classList.toggle("active", !isLeaderboard);
    btnUsers.setAttribute("aria-selected", !isLeaderboard ? "true" : "false");
  }
  if (btnLb) {
    btnLb.classList.toggle("active", isLeaderboard);
    btnLb.setAttribute("aria-selected", isLeaderboard ? "true" : "false");
  }
  if (secUsers) secUsers.classList.toggle("hidden", isLeaderboard);
  if (secLb) secLb.classList.toggle("hidden", !isLeaderboard);

  if (subtitleEl) {
    subtitleEl.innerHTML = isLeaderboard
      ? "Pantau peringkat peserta lintas SD, SMP, SLTA, dan CPNS &amp; Kedinasan (lihat saja)."
      : "Centang pendaftar lalu tekan <strong>Setujui yang Dicentang</strong>.";
  }

  if (isLeaderboard) {
    loadAdminLeaderboard(true);
  } else {
    loadAdminUsers(adminActiveFilter, true);
  }
}

function openAdminPanel() {
  if (isExamActive || !isAdminUser(currentUser)) return;
  const overlay = document.getElementById("admin-panel-overlay");
  if (!overlay) return;
  overlay.classList.remove("hidden");
  switchAdminSection("users");
}

function openAdminLeaderboard() {
  if (isExamActive || !isAdminUser(currentUser)) return;
  const overlay = document.getElementById("admin-panel-overlay");
  if (!overlay) return;
  overlay.classList.remove("hidden");
  switchAdminSection("leaderboard");
}

function closeAdminPanel() {
  const overlay = document.getElementById("admin-panel-overlay");
  if (overlay) overlay.classList.add("hidden");
}

function switchAdminFilter(filter) {
  if (isAdminActionSubmitting) return;
  loadAdminUsers(filter, true);
}

function refreshAdminUsers() {
  if (isAdminActionSubmitting) return;
  loadAdminUsers(adminActiveFilter, true);
}

function refreshAdminActiveTab() {
  if (isAdminActionSubmitting) return;
  if (adminActiveSection === "leaderboard") {
    loadAdminLeaderboard(true);
  } else {
    refreshAdminUsers();
  }
}

async function submitAdminBulkAction(targetStatus) {
  if (isAdminActionSubmitting) return;
  if (!adminToken) {
    showAdminFeedback(`Sesi admin berakhir. Silakan masuk ulang sebagai ${ADMIN_EMAIL}.`, "error");
    return;
  }

  const userIds = Array.from(adminSelectedIds);
  if (userIds.length === 0) {
    showAdminFeedback("Centang minimal satu pendaftar terlebih dahulu.", "error");
    return;
  }

  const isApprove = targetStatus === "APPROVED";
  if (!isApprove) {
    const ok = confirm(`Tolak atau nonaktifkan ${userIds.length} akun yang dicentang?`);
    if (!ok) return;
  }

  isAdminActionSubmitting = true;
  clearAdminFeedback();
  updateAdminSelectionUI();

  const btn = document.getElementById(isApprove ? "btn-adm-approve" : "btn-adm-reject");
  const origText = btn ? btn.textContent : "";
  if (btn) btn.textContent = "Memproses...";

  try {
    const res = await callGAS({
      action: isApprove ? "adminApproveUsers" : "adminRejectUsers",
      adminToken,
      userIds
    });

    if (res.status !== "success") {
      if (res.code === "UNAUTHORIZED") {
        adminToken = "";
        safeRemoveStorage("asahin_admin_token");
        clearAdminPendingBadges();
      }
      showAdminFeedback(res.message || "Gagal memperbarui status pengguna.", "error");
      return;
    }

    showAdminFeedback(
      res.message || `${res.updatedCount || userIds.length} akun berhasil diperbarui.`,
      "success"
    );
    await loadAdminUsers(adminActiveFilter, false);
  } catch (err) {
    console.error("Gagal memproses aksi massal admin:", err);
    showAdminFeedback(`Koneksi gagal: ${err.message || "Periksa koneksi internet Anda."}`, "error");
  } finally {
    isAdminActionSubmitting = false;
    if (btn) btn.textContent = origText;
    updateAdminSelectionUI();
  }
}

// ==========================================
// PERINGKAT LINTAS TINGKATAN KHUSUS ADMIN (VIEW ONLY)
// ==========================================
function showAdminLbFeedback(message, type = "error") {
  const el = document.getElementById("adm-lb-feedback");
  if (!el) return;
  el.textContent = message;
  el.classList.remove("hidden", "error", "success");
  el.classList.add(type === "success" ? "success" : "error");
}

function clearAdminLbFeedback() {
  const el = document.getElementById("adm-lb-feedback");
  if (!el) return;
  el.textContent = "";
  el.classList.add("hidden");
  el.classList.remove("error", "success");
}

function formatDurationShort(totalSeconds) {
  const secs = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (!secs) return "-";
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  if (mins === 0) return `${rem} dtk`;
  return rem === 0 ? `${mins} mnt` : `${mins} mnt ${rem} dtk`;
}

function getJenjangBadgeSlug(jenjang) {
  const norm = normalizeClientText(jenjang);
  if (norm === "sd") return "sd";
  if (norm === "smp") return "smp";
  if (norm === "slta") return "slta";
  if (norm.includes("cpns") || norm.includes("kedinasan")) return "cpns";
  return "other";
}

function syncAdminLeaderboardKpiActive(activeJenjang) {
  const normActive = normalizeClientText(activeJenjang || "ALL");
  document.querySelectorAll("#adm-lb-kpi-grid .adm-lb-kpi-card").forEach(card => {
    const cardNorm = normalizeClientText(card.dataset.jenjang || "");
    card.classList.toggle("active", normActive !== "all" && cardNorm === normActive);
  });
}

function renderAdminLeaderboardKpi(summaryByJenjang) {
  const s = summaryByJenjang || {};
  const map = [
    { key: "SD", countId: "adm-kpi-count-sd", statId: "adm-kpi-stat-sd" },
    { key: "SMP", countId: "adm-kpi-count-smp", statId: "adm-kpi-stat-smp" },
    { key: "SLTA", countId: "adm-kpi-count-slta", statId: "adm-kpi-stat-slta" },
    { key: "CPNS & Kedinasan", countId: "adm-kpi-count-cpns", statId: "adm-kpi-stat-cpns" }
  ];

  map.forEach(item => {
    const data = s[item.key] || { peserta: 0, avg_skor: 0, best_skor: 0 };
    const countEl = document.getElementById(item.countId);
    const statEl = document.getElementById(item.statId);
    if (countEl) countEl.textContent = `${Number(data.peserta) || 0} peserta`;
    if (statEl) statEl.textContent = `Rata-rata: ${Number(data.avg_skor) || 0} • Tertinggi: ${Number(data.best_skor) || 0}`;
  });
}

function populateAdminLbSelect(selectId, allLabel, items, selectedValue) {
  const el = document.getElementById(selectId);
  if (!el) return "ALL";

  const list = Array.isArray(items) ? items : [];
  el.innerHTML = "";

  const allOpt = document.createElement("option");
  allOpt.value = "ALL";
  allOpt.textContent = allLabel;
  el.appendChild(allOpt);

  list.forEach(val => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = val;
    el.appendChild(opt);
  });

  const normSelected = normalizeClientText(selectedValue);
  if (!selectedValue || normSelected === "all") {
    el.value = "ALL";
    return "ALL";
  }

  const matched = list.find(item => normalizeClientText(item) === normSelected);
  el.value = matched || "ALL";
  return el.value;
}

function setAdminLeaderboardJenjang(jenjang) {
  const jenjangEl = document.getElementById("adm-lb-jenjang");
  if (!jenjangEl) return;

  // Klik kartu yang sedang aktif akan mengembalikan filter ke Semua Tingkatan
  const nextVal = normalizeClientText(jenjangEl.value) === normalizeClientText(jenjang)
    ? "ALL"
    : jenjang;

  jenjangEl.value = nextVal;
  syncAdminLeaderboardKpiActive(nextVal);
  loadAdminLeaderboard(true);
}

function resetAdminLeaderboardFilters() {
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val;
  };
  setVal("adm-lb-jenjang", "ALL");
  setVal("adm-lb-period", "semua");
  setVal("adm-lb-mapel", "ALL");
  setVal("adm-lb-provinsi", "ALL");
  setVal("adm-lb-kabupaten", "ALL");
  setVal("adm-lb-search", "");

  adminLbPrevJenjang = "ALL";
  adminLbPrevProv = "ALL";
  syncAdminLeaderboardKpiActive("ALL");
  loadAdminLeaderboard(true);
}

function filterAdminLeaderboardLocal() {
  const searchEl = document.getElementById("adm-lb-search");
  const keyword = normalizeClientText(searchEl ? searchEl.value : "");
  const filtered = keyword
    ? adminLbRows.filter(r =>
        normalizeClientText(r.nama).includes(keyword) ||
        normalizeClientText(r.kota).includes(keyword) ||
        normalizeClientText(r.kabupaten).includes(keyword) ||
        normalizeClientText(r.provinsi).includes(keyword) ||
        normalizeClientText(r.jenjang).includes(keyword)
      )
    : adminLbRows;

  renderAdminLeaderboardList(filtered, Boolean(keyword));
}

function renderAdminLeaderboardList(rows, isLocalSearch = false) {
  const listEl = document.getElementById("adm-lb-list");
  const totalEl = document.getElementById("adm-lb-total");
  if (!listEl) return;

  if (totalEl) {
    if (isLocalSearch) {
      totalEl.textContent = `${rows.length} cocok dari ${adminLbTotalPeserta} peserta`;
    } else if (adminLbTotalPeserta > adminLbRows.length) {
      totalEl.textContent = `Top ${adminLbRows.length} dari ${adminLbTotalPeserta} peserta`;
    } else {
      totalEl.textContent = `${adminLbTotalPeserta} peserta`;
    }
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    listEl.innerHTML = `<p class="muted adm-empty">${
      isLocalSearch
        ? "Tidak ada peserta yang cocok dengan kata kunci pencarian."
        : "Belum ada hasil try out yang sesuai dengan filter ini."
    }</p>`;
    return;
  }

  listEl.innerHTML = rows.map(r => {
    const pos = Number(r.rank) || 0;
    let medalClass = "";
    let medalText = pos || "-";
    if (pos === 1) { medalClass = "top-1"; medalText = "🥇"; }
    else if (pos === 2) { medalClass = "top-2"; medalText = "🥈"; }
    else if (pos === 3) { medalClass = "top-3"; medalText = "🥉"; }

    const locParts = [
      r.kota && r.kota !== "-" ? r.kota : "",
      r.kabupaten && r.kabupaten !== "-" ? r.kabupaten : "",
      r.provinsi && r.provinsi !== "-" ? r.provinsi : ""
    ].filter(Boolean);
    const wilayahText = locParts.length ? locParts.join(" • ") : "Wilayah belum diisi";
    const durasiText = formatDurationShort(r.avgDurasiDetik);
    const pelanggaranNum = Number(r.totalPelanggaran) || 0;
    const pelanggaranHtml = pelanggaranNum > 0
      ? `<span class="adm-lb-warn">⚠️ ${pelanggaranNum}x pelanggaran</span>`
      : `<span class="adm-lb-clean">✅ Bersih</span>`;
    const jenjangSlug = getJenjangBadgeSlug(r.jenjang);

    return `
      <div class="adm-lb-row">
        <div class="rank-medal ${medalClass}">${medalText}</div>
        <div class="adm-lb-info">
          <div class="adm-lb-name-line">
            <strong>${escapeHtml(r.nama)}</strong>
            <span class="adm-jenjang-pill jj-${jenjangSlug}">${escapeHtml(r.jenjang || "-")}</span>
          </div>
          <div class="adm-lb-meta">📍 ${escapeHtml(wilayahText)}</div>
          <div class="adm-lb-meta">
            Terbaik: <b>${Number(r.bestSkor) || 0}</b> •
            Benar: <b>${Number(r.totalBenar) || 0}</b> •
            ${Number(r.sesi) || 0} sesi •
            ${escapeHtml(durasiText)} •
            ${pelanggaranHtml}
          </div>
          ${r.lastTanggal ? `<div class="adm-lb-meta">Terakhir ujian: ${escapeHtml(r.lastTanggal)}</div>` : ""}
        </div>
        <div class="rank-score-box">
          <strong>${Number(r.avgSkor) || 0}</strong>
          <small>rata-rata</small>
        </div>
      </div>
    `;
  }).join("");
}

async function loadAdminLeaderboard(clearFeedback = false) {
  if (clearFeedback) clearAdminLbFeedback();

  const jenjangEl = document.getElementById("adm-lb-jenjang");
  const periodEl = document.getElementById("adm-lb-period");
  const mapelEl = document.getElementById("adm-lb-mapel");
  const provEl = document.getElementById("adm-lb-provinsi");
  const kabEl = document.getElementById("adm-lb-kabupaten");
  const listEl = document.getElementById("adm-lb-list");
  const refreshBtn = document.getElementById("btn-adm-refresh");
  const resetBtn = document.getElementById("btn-adm-lb-reset");

  let jenjang = jenjangEl ? jenjangEl.value : "ALL";
  const period = periodEl ? periodEl.value : "semua";
  let mapel = mapelEl ? mapelEl.value : "ALL";
  let provinsi = provEl ? provEl.value : "ALL";
  let kabupaten = kabEl ? kabEl.value : "ALL";

  // Reset sub-filter dependen ketika induknya berubah
  if (normalizeClientText(jenjang) !== normalizeClientText(adminLbPrevJenjang)) {
    mapel = "ALL";
    if (mapelEl) mapelEl.value = "ALL";
  }
  if (normalizeClientText(provinsi) !== normalizeClientText(adminLbPrevProv)) {
    kabupaten = "ALL";
    if (kabEl) kabEl.value = "ALL";
  }
  adminLbPrevJenjang = jenjang;
  adminLbPrevProv = provinsi;
  syncAdminLeaderboardKpiActive(jenjang);

  if (!adminToken) {
    showAdminLbFeedback(
      `Sesi admin belum aktif. Silakan keluar lalu masuk kembali menggunakan ${ADMIN_EMAIL}.`,
      "error"
    );
    if (listEl) listEl.innerHTML = `<p class="muted adm-empty">Diperlukan masuk ulang sebagai admin.</p>`;
    return;
  }

  const reqSeq = ++adminLbRequestSeq;
  if (listEl) listEl.innerHTML = `<p class="muted adm-empty">Memuat peringkat lintas tingkatan...</p>`;
  if (refreshBtn) refreshBtn.disabled = true;
  if (resetBtn) resetBtn.disabled = true;

  try {
    const res = await callGAS({
      action: "adminGetLeaderboard",
      adminToken,
      jenjang,
      period,
      mapel,
      provinsi,
      kabupaten,
      limit: 100
    });

    // Abaikan respons lama bila admin sudah mengganti filter lagi
    if (reqSeq !== adminLbRequestSeq) return;

    if (res.status !== "success") {
      if (res.code === "UNAUTHORIZED") {
        adminToken = "";
        safeRemoveStorage("asahin_admin_token");
        clearAdminPendingBadges();
      }
      showAdminLbFeedback(res.message || "Gagal memuat peringkat lintas tingkatan.", "error");
      if (listEl) listEl.innerHTML = `<p class="muted adm-empty">${escapeHtml(res.message || "Data gagal dimuat.")}</p>`;
      return;
    }

    const opts = res.filter_options || {};
    populateAdminLbSelect("adm-lb-mapel", "Semua Mapel", opts.mapel, mapel);
    populateAdminLbSelect("adm-lb-provinsi", "Semua Provinsi", opts.provinsi, provinsi);
    populateAdminLbSelect("adm-lb-kabupaten", "Semua Kabupaten/Kota", opts.kabupaten, kabupaten);

    renderAdminLeaderboardKpi(res.summary_by_jenjang);

    adminLbRows = Array.isArray(res.leaderboard) ? res.leaderboard : [];
    adminLbTotalPeserta = Number(res.total_peserta) || adminLbRows.length;
    filterAdminLeaderboardLocal();
  } catch (err) {
    if (reqSeq !== adminLbRequestSeq) return;
    console.error("Gagal memuat peringkat admin:", err);
    showAdminLbFeedback(`Koneksi gagal: ${err.message || "Periksa koneksi internet Anda."}`, "error");
    if (listEl) listEl.innerHTML = `<p class="muted adm-empty">Gagal terhubung ke server.</p>`;
  } finally {
    if (reqSeq === adminLbRequestSeq) {
      if (refreshBtn) refreshBtn.disabled = false;
      if (resetBtn) resetBtn.disabled = false;
    }
  }
}

// ==========================================
// MULAI & JALANKAN UJIAN
// ==========================================
async function startTryOut() {
  if (!currentUser) return;

  const jenjang = currentUser.jenjang_target;
  const mapel = document.getElementById("cfg-mapel").value;
  const menit = parseInt(document.getElementById("cfg-waktu").value, 10) || 15;

  if (!mapel) {
    alert("Silakan pilih mata pelajaran terlebih dahulu.");
    return;
  }

  // Aktifkan fullscreen segera saat tombol diklik agar gesture klik browser tidak kedaluwarsa
  if (SUPPORTS_FULLSCREEN) {
    enterExamFullscreen();
  }

  const startBtn = document.querySelector("#view-home .btn-primary");
  const originalBtnText = startBtn ? startBtn.textContent : "Mulai Kerjakan Try Out";
  if (startBtn) {
    startBtn.disabled = true;
    startBtn.textContent = "Memuat Soal & Mengunci Layar...";
  }

  try {
    const res = await callGAS({
      action: "getQuestions",
      user_id: currentUser.user_id,
      jenjang,
      mapel,
      tingkat: selectedTingkat,
      jumlah_soal: selectedJumlah
    });

    console.log("Respons getQuestions:", { jenjang, mapel, selectedTingkat, res });

    if (res.status !== "success") {
      exitExamFullscreen();
      if (handleAccessBlockedResponse(res)) return;
      alert(`Gagal memuat dari server (${res.status}): ${res.message || "Error tidak diketahui"}`);
      return;
    }

    if (!res.questions || res.questions.length === 0) {
      exitExamFullscreen();
      alert(`Server merespons sukses, tetapi belum ada soal tersedia pada bank soal ${res.jenjang || jenjang} untuk mata pelajaran ${mapel} (${selectedTingkat}).`);
      return;
    }

    examQuestions = res.questions;
    userAnswers = {};
    currentIndex = 0;
    totalDurationSeconds = menit * 60;
    remainingSeconds = totalDurationSeconds;
    activeExamMeta = {
      jenjang: res.jenjang || jenjang,
      mapel,
      tingkat: selectedTingkat
    };

    // Reset & aktifkan mode anti-kecurangan
    cheatCount = 0;
    lastViolationTimestamp = Date.now();
    isSystemDialogOpen = false;
    isExamActive = true;
    document.body.classList.add("exam-locked");
    updateGuardBadge();
    history.pushState({ examLock: true }, "", window.location.href);

    showView("exam");
    renderQuestion();
    startCountdown();

    // Pastikan jika browser gagal masuk fullscreen saat loading, overlay langsung meminta fullscreen
    setTimeout(() => {
      if (isExamActive && SUPPORTS_FULLSCREEN && !isCurrentlyFullscreen()) {
        const overlay = document.getElementById("anti-cheat-overlay");
        const reasonEl = document.getElementById("anti-cheat-reason");
        const countEl = document.getElementById("anti-cheat-count");
        const maxEl = document.getElementById("anti-cheat-max");
        if (reasonEl) reasonEl.textContent = "Ujian wajib dijalankan dalam mode layar penuh. Silakan tekan tombol di bawah untuk mengunci layar.";
        if (countEl) countEl.textContent = cheatCount;
        if (maxEl) maxEl.textContent = MAX_CHEAT_VIOLATIONS;
        if (overlay) overlay.classList.remove("hidden");
      }
    }, 600);
  } catch (err) {
    console.error("Gagal memuat soal Try Out:", err);
    exitExamFullscreen();
    alert(`Gagal memuat soal Try Out: ${err.message || "Periksa koneksi internet Anda."}`);
  } finally {
    if (startBtn) {
      startBtn.disabled = false;
      startBtn.textContent = originalBtnText;
    }
  }
}

function startCountdown() {
  clearInterval(timerInterval);
  updateTimerDisplay();
  timerInterval = setInterval(() => {
    remainingSeconds--;
    updateTimerDisplay();
    if (remainingSeconds <= 0) {
      clearInterval(timerInterval);
      finishTryOut("waktu_habis");
    }
  }, 1000);
}

function updateTimerDisplay() {
  const safeSecs = Math.max(0, remainingSeconds);
  const mins = String(Math.floor(safeSecs / 60)).padStart(2, "0");
  const secs = String(safeSecs % 60).padStart(2, "0");
  document.getElementById("timer-display").textContent = `${mins}:${secs}`;
}

function renderQuestion() {
  const q = examQuestions[currentIndex];
  const total = examQuestions.length;
  if (!q) return;

  document.getElementById("exam-progress-text").textContent = `Soal ${currentIndex + 1} / ${total}`;
  document.getElementById("exam-level-badge").textContent = q.tingkat || "-";
  document.getElementById("exam-progress-bar").style.width = `${((currentIndex + 1) / total) * 100}%`;
  document.getElementById("question-text").textContent = String(q.pertanyaan ?? "");

  const optContainer = document.getElementById("options-container");
  optContainer.innerHTML = "";

  const opsiObj = q.opsi && typeof q.opsi === "object" ? q.opsi : {};
  ["A", "B", "C", "D", "E"].forEach(key => {
    const val = opsiObj[key];
    // Tetap tampilkan opsi bernilai angka 0; hanya lewati opsi kosong/null/undefined
    if (val === "" || val === null || val === undefined) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option-btn" + (userAnswers[q.soal_id] === key ? " selected" : "");

    const keySpan = document.createElement("span");
    keySpan.className = "opt-key";
    keySpan.textContent = key;

    const textSpan = document.createElement("span");
    textSpan.textContent = String(val);

    btn.appendChild(keySpan);
    btn.appendChild(textSpan);

    btn.onclick = () => {
      userAnswers[q.soal_id] = key;
      renderQuestion();
    };
    optContainer.appendChild(btn);
  });

  const navGrid = document.getElementById("question-nav-grid");
  navGrid.innerHTML = "";
  examQuestions.forEach((item, idx) => {
    const nBtn = document.createElement("button");
    nBtn.type = "button";
    nBtn.className = "nav-num";
    if (userAnswers[item.soal_id]) nBtn.classList.add("answered");
    if (idx === currentIndex) nBtn.classList.add("current");
    nBtn.textContent = idx + 1;
    nBtn.onclick = () => {
      currentIndex = idx;
      renderQuestion();
    };
    navGrid.appendChild(nBtn);
  });

  const btnNext = document.getElementById("btn-next-q");
  btnNext.textContent = currentIndex === total - 1 ? "Selesai & Kumpulkan" : "Berikutnya";
}

function prevQuestion() {
  if (currentIndex > 0) {
    currentIndex--;
    renderQuestion();
  }
}

function nextQuestion() {
  if (currentIndex < examQuestions.length - 1) {
    currentIndex++;
    renderQuestion();
  } else {
    isSystemDialogOpen = true;
    const yakinSelesai = confirm("Yakin ingin mengakhiri Try Out dan melihat skor?");
    setTimeout(() => {
      isSystemDialogOpen = false;
    }, 300);

    if (yakinSelesai) {
      finishTryOut("normal");
    }
  }
}

// ==========================================
// PENILAIAN & SIMPAN SKOR
// ==========================================
async function finishTryOut(finishReason = "normal") {
  clearInterval(timerInterval);

  isExamActive = false;
  isSystemDialogOpen = false;
  document.body.classList.remove("exam-locked");

  const overlay = document.getElementById("anti-cheat-overlay");
  if (overlay) overlay.classList.add("hidden");

  exitExamFullscreen();

  const durasiTerpakai = Math.max(0, totalDurationSeconds - Math.max(0, remainingSeconds));

  let benarCount = 0;
  let totalPoin = 0;
  let maxPoin = 0;
  const reviewHTML = [];

  examQuestions.forEach((q, idx) => {
    const ans = userAnswers[q.soal_id] || "-";
    const kunciStr = String(q.kunci ?? "").trim();
    let isCorrect = false;
    let poinSoal = 0;

    if (isValidBobotOpsi(q.bobot_opsi)) {
      poinSoal = Number(q.bobot_opsi[ans]) || 0;
      maxPoin += 5;
      totalPoin += poinSoal;
      if (poinSoal === 5) benarCount++;
      isCorrect = poinSoal >= 4;
    } else {
      maxPoin += 1;
      if (ans !== "-" && ans.toUpperCase() === kunciStr.toUpperCase()) {
        benarCount++;
        totalPoin += 1;
        isCorrect = true;
      }
    }

    const pembahasanText = q.pembahasan ? escapeHtml(q.pembahasan) : "Tidak ada catatan pembahasan.";
    reviewHTML.push(`
      <div class="card">
        <strong>#${idx + 1} [${escapeHtml(q.tingkat)}] — ${isCorrect ? "✅ Tepat" : "❌ Perlu Evaluasi"}</strong>
        <p style="margin:6px 0;font-size:0.9rem;white-space:pre-line;">${escapeHtml(q.pertanyaan)}</p>
        <small>Jawabanmu: <b>${escapeHtml(ans)}</b> | Kunci Terbaik: <b>${escapeHtml(kunciStr || "-")}</b></small>
        <p class="muted" style="margin-top:6px;white-space:pre-line;">💡 ${pembahasanText}</p>
      </div>
    `);
  });

  const skorAkhir = maxPoin > 0 ? Math.round((totalPoin / maxPoin) * 100) : 0;

  document.getElementById("res-skor").textContent = skorAkhir;
  document.getElementById("res-summary").textContent = `Benar optimal ${benarCount} dari ${examQuestions.length} soal`;

  const cheatInfoEl = document.getElementById("res-cheat-info");
  if (cheatInfoEl) {
    cheatInfoEl.classList.remove("hidden", "clean", "violated");
    if (finishReason === "pelanggaran_maksimal") {
      cheatInfoEl.classList.add("violated");
      cheatInfoEl.textContent = `⛔ Ujian dihentikan otomatis karena mencapai batas maksimal pelanggaran (${cheatCount}/${MAX_CHEAT_VIOLATIONS}).`;
    } else if (finishReason === "waktu_habis") {
      cheatInfoEl.classList.add(cheatCount > 0 ? "violated" : "clean");
      cheatInfoEl.textContent = cheatCount > 0
        ? `⏱ Waktu habis • Tercatat ${cheatCount}x pelanggaran keluar layar/tab.`
        : `⏱ Waktu habis • Selesai bersih tanpa pelanggaran (0/${MAX_CHEAT_VIOLATIONS}).`;
    } else if (cheatCount > 0) {
      cheatInfoEl.classList.add("violated");
      cheatInfoEl.textContent = `⚠️ Selesai dengan catatan ${cheatCount}x pelanggaran keluar layar/tab.`;
    } else {
      cheatInfoEl.classList.add("clean");
      cheatInfoEl.textContent = `✅ Selesai bersih tanpa pelanggaran (0/${MAX_CHEAT_VIOLATIONS}).`;
    }
  }

  // Tahan banner update SW sampai skor selesai disimpan ke server
  if (currentUser) isSubmittingResult = true;
  document.getElementById("review-list").innerHTML = reviewHTML.join("");
  showView("result");

  if (!currentUser) return;
  try {
    const saveRes = await callGAS({
      action: "submitResult",
      user_id: currentUser.user_id,
      jenjang: activeExamMeta.jenjang || currentUser.jenjang_target,
      mapel: activeExamMeta.mapel || document.getElementById("cfg-mapel").value,
      tingkat: activeExamMeta.tingkat || selectedTingkat,
      jumlah_soal: examQuestions.length,
      benar: benarCount,
      skor: skorAkhir,
      durasi_detik: durasiTerpakai,
      pelanggaran: cheatCount,
      status_ujian: finishReason
    });

    if (saveRes.status !== "success") {
      console.error("Gagal menyimpan hasil ujian:", saveRes);
      alert(`Hasil ditampilkan, tetapi gagal disimpan ke server: ${saveRes.message || "Error tidak diketahui"}`);
    }
  } catch (err) {
    console.error("Koneksi gagal saat menyimpan hasil ujian:", err);
    alert(`Hasil ditampilkan, tetapi gagal dikirim ke server: ${err.message || "Periksa koneksi internet Anda."}`);
  } finally {
    isSubmittingResult = false;
    syncSwUpdateBanner();
  }
}

// ==========================================
// MUAT DASHBOARD STATISTIK
// ==========================================
async function loadDashboardStats() {
  if (!currentUser) return;
  try {
    const res = await callGAS({ action: "getDashboard", user_id: currentUser.user_id });
    if (res.status !== "success" || !res.stats) {
      if (handleAccessBlockedResponse(res)) return;
      console.error("Gagal memuat statistik:", res);
      return;
    }

    const s = res.stats;
    document.getElementById("home-skor-harian").textContent = s.skor_harian;
    document.getElementById("home-sesi-harian").textContent = `${s.sesi_harian} sesi hari ini`;
    document.getElementById("home-skor-mingguan").textContent = s.skor_mingguan;
    document.getElementById("home-sesi-mingguan").textContent = `${s.sesi_mingguan} sesi pekan ini`;

    document.getElementById("stat-harian").textContent = s.skor_harian;
    document.getElementById("stat-mingguan").textContent = s.skor_mingguan;

    const progContainer = document.getElementById("progress-mapel-list");
    const entries = Object.entries(s.progress_mapel || {});
    if (entries.length > 0) {
      progContainer.innerHTML = entries.map(([label, data]) => {
        const akurasi = data.totalSoal > 0 ? Math.round((data.totalBenar / data.totalSoal) * 100) : 0;
        return `
          <div class="prog-item">
            <div class="prog-head">
              <span>${escapeHtml(label)} (${data.sesi}x)</span>
              <span>${akurasi}%</span>
            </div>
            <div class="progress-bar-bg">
              <div class="progress-bar-fill" style="width:${akurasi}%"></div>
            </div>
          </div>
        `;
      }).join("");
    } else {
      progContainer.innerHTML = `<p class="muted">Belum ada data latihan.</p>`;
    }

    const histContainer = document.getElementById("history-list");
    const riwayat = Array.isArray(s.riwayat_terbaru) ? s.riwayat_terbaru : [];
    if (riwayat.length > 0) {
      histContainer.innerHTML = riwayat.map(r => `
        <div style="padding:8px 0;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;">
          <div>
            <strong style="font-size:0.88rem;">${escapeHtml(r.mapel)} (${escapeHtml(r.tingkat)})</strong>
            <small class="muted" style="display:block;">${escapeHtml(r.tanggal)} • ${r.benar}/${r.jmlSoal} soal${r.status_ujian === "pelanggaran_maksimal" ? " • Diskualifikasi" : ""}</small>
          </div>
          <strong style="color:${r.status_ujian === "pelanggaran_maksimal" ? "#dc2626" : "#1e40af"};font-size:1.1rem;">${r.skor}</strong>
        </div>
      `).join("");
    } else {
      histContainer.innerHTML = `<p class="muted">Belum ada riwayat ujian.</p>`;
    }
  } catch (err) {
    console.error("Koneksi gagal saat memuat dashboard:", err);
  }
}

// ==========================================
// EDITOR WILAYAH & PAPAN PERINGKAT (LEADERBOARD)
// ==========================================
async function toggleRegionEditor() {
  const card = document.getElementById("region-editor-card");
  card.classList.toggle("hidden");
  if (!card.classList.contains("hidden") && currentUser) {
    if (wilayahProvinsiList.length === 0) {
      await loadWilayahData();
    }
    applyWilayahPreset("edit", currentUser.provinsi, currentUser.kabupaten, currentUser.kota);
  } else {
    toggleAddKecamatanBox("edit", false);
  }
}

async function saveUserRegion() {
  if (!currentUser) return;

  const provinsi = document.getElementById("edit-provinsi").value.trim();
  const kabupaten = document.getElementById("edit-kabupaten").value.trim();
  const kota = document.getElementById("edit-kota").value.trim();

  if (!provinsi || !kabupaten || !kota || kota === ADD_NEW_KEC_VALUE) {
    alert("Provinsi, Kabupaten/Kota, dan Kecamatan wajib dipilih.");
    return;
  }

  const saveBtn = document.querySelector("#region-editor-card .exam-footer-actions .btn-primary");
  const origText = saveBtn ? saveBtn.textContent : "Simpan Wilayah";
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = "Menyimpan...";
  }

  try {
    const res = await callGAS({
      action: "updateRegion",
      user_id: currentUser.user_id,
      provinsi,
      kabupaten,
      kota
    });

    if (res.status === "success") {
      currentUser.provinsi = provinsi;
      currentUser.kabupaten = kabupaten;
      currentUser.kota = kota;
      safeSetStorage("asahin_user", JSON.stringify(currentUser));
      document.getElementById("region-editor-card").classList.add("hidden");
      toggleAddKecamatanBox("edit", false);
      updateUserLocationSummary();
      loadLeaderboard();
    } else {
      if (handleAccessBlockedResponse(res)) return;
      alert(res.message || "Gagal memperbarui wilayah.");
    }
  } catch (err) {
    console.error("Gagal memperbarui wilayah:", err);
    alert(`Gagal memperbarui wilayah: ${err.message || "Periksa koneksi internet Anda."}`);
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = origText;
    }
  }
}

function setupRankFilters() {
  document.querySelectorAll("#rank-scope-chips .chip").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#rank-scope-chips .chip").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      selectedRankScope = btn.dataset.scope;
      loadLeaderboard();
    });
  });
}

function setRankPeriod(period) {
  selectedRankPeriod = period;
  document.getElementById("rank-period-all").classList.toggle("active", period === "semua");
  document.getElementById("rank-period-week").classList.toggle("active", period === "mingguan");
  loadLeaderboard();
}

async function loadLeaderboard() {
  if (!currentUser) return;

  const locParts = [
    currentUser.kota,
    currentUser.kabupaten && currentUser.kabupaten !== "-" ? currentUser.kabupaten : "",
    currentUser.provinsi
  ].filter(Boolean);

  document.getElementById("rank-jenjang-badge").textContent = currentUser.jenjang_target;
  document.getElementById("rank-user-location").textContent = locParts.length > 0
    ? `📍 ${locParts.join(", ")}`
    : "📍 Wilayah belum diatur (klik Ubah Wilayah)";

  const listEl = document.getElementById("leaderboard-list");
  listEl.innerHTML = `<p class="muted">Menghitung peringkat wilayah...</p>`;

  try {
    const res = await callGAS({
      action: "getLeaderboard",
      user_id: currentUser.user_id,
      scope: selectedRankScope,
      period: selectedRankPeriod
    });

    if (res.status !== "success") {
      if (handleAccessBlockedResponse(res)) return;
      listEl.innerHTML = `<p class="muted">${escapeHtml(res.message || "Gagal memuat peringkat.")}</p>`;
      return;
    }

    document.getElementById("rank-region-title").textContent = res.region_title;
    document.getElementById("rank-total-users").textContent = `${res.total_peserta} peserta aktif`;

    if (res.my_rank) {
      document.getElementById("my-rank-number").textContent = `#${res.my_rank.rank}`;
      document.getElementById("my-rank-score").textContent = res.my_rank.avgSkor;
      document.getElementById("my-rank-sessions").textContent = `${res.my_rank.sesi}x`;
    } else {
      document.getElementById("my-rank-number").textContent = "#-";
      document.getElementById("my-rank-score").textContent = "0";
      document.getElementById("my-rank-sessions").textContent = "0x";
    }

    if (!Array.isArray(res.leaderboard) || res.leaderboard.length === 0) {
      listEl.innerHTML = `<p class="muted">Belum ada peserta yang menyelesaikan Try Out di cakupan wilayah ini.</p>`;
      return;
    }

    listEl.innerHTML = res.leaderboard.map((item, idx) => {
      const pos = idx + 1;
      const isMe = item.user_id === currentUser.user_id;
      let medalClass = "";
      let medalText = pos;
      if (pos === 1) { medalClass = "top-1"; medalText = "🥇"; }
      else if (pos === 2) { medalClass = "top-2"; medalText = "🥈"; }
      else if (pos === 3) { medalClass = "top-3"; medalText = "🥉"; }

      const subLoc = [
        item.kota,
        item.kabupaten && item.kabupaten !== "-" ? item.kabupaten : "",
        item.provinsi
      ].filter(Boolean).join(" • ");

      return `
        <div class="rank-row ${isMe ? "is-me" : ""}">
          <div class="rank-medal ${medalClass}">${medalText}</div>
          <div class="rank-info">
            <strong>${escapeHtml(item.nama)} ${isMe ? "(Kamu)" : ""}</strong>
            <small>${escapeHtml(subLoc || "Wilayah belum diisi")}</small>
          </div>
          <div class="rank-score-box">
            <strong>${item.avgSkor}</strong>
            <small>${item.sesi} try out</small>
          </div>
        </div>
      `;
    }).join("");
  } catch (err) {
    console.error("Gagal memuat papan peringkat:", err);
    listEl.innerHTML = `<p class="muted">Gagal memuat peringkat: ${escapeHtml(err.message || "Periksa koneksi internet Anda.")}</p>`;
  }
}

// ==========================================
// KONEKSI API GOOGLE APPS SCRIPT (SAFE JSON)
// ==========================================
async function callGAS(payload) {
  const response = await fetch(GAS_API_URL, {
    method: "POST",
    body: JSON.stringify(payload)
  });

  const rawText = await response.text();
  if (!response.ok) {
    console.error("HTTP Error dari GAS:", response.status, rawText);
    throw new Error(`HTTP ${response.status} dari server.`);
  }

  try {
    return JSON.parse(rawText);
  } catch (e) {
    console.error("Respons GAS bukan JSON valid:", rawText);
    throw new Error(`HTTP ${response.status}: Respons server bukan JSON valid.`);
  }
}

// ==========================================
// GANTI KATA SANDI (HANYA PASSWORD)
// ==========================================
function openChangePasswordModal() {
  if (isExamActive || !currentUser) return;

  const form = document.getElementById("form-change-password");
  if (form) form.reset();
  resetContainerPasswordVisibilities("change-password-overlay");

  const emailEl = document.getElementById("cp-account-email");
  if (emailEl) {
    emailEl.textContent = currentUser.email || "";
  }

  const overlay = document.getElementById("change-password-overlay");
  if (overlay) {
    overlay.classList.remove("hidden");
  }
}

function closeChangePasswordModal() {
  const overlay = document.getElementById("change-password-overlay");
  if (overlay) {
    overlay.classList.add("hidden");
  }
  const form = document.getElementById("form-change-password");
  if (form) form.reset();
  resetContainerPasswordVisibilities("change-password-overlay");
}

async function handleChangePassword(e) {
  e.preventDefault();
  if (!currentUser) return;

  const oldPassword = document.getElementById("cp-old-password").value;
  const newPassword = document.getElementById("cp-new-password").value;
  const confirmPassword = document.getElementById("cp-confirm-password").value;

  if (!oldPassword || !newPassword || !confirmPassword) {
    alert("Semua kolom kata sandi wajib diisi.");
    return;
  }

  if (newPassword.length < 6) {
    alert("Kata sandi baru minimal 6 karakter.");
    return;
  }

  if (newPassword !== confirmPassword) {
    alert("Konfirmasi kata sandi baru tidak cocok.");
    return;
  }

  if (newPassword === oldPassword) {
    alert("Kata sandi baru tidak boleh sama dengan kata sandi lama.");
    return;
  }

  const btn = document.getElementById("btn-cp-submit");
  btn.disabled = true;
  btn.textContent = "Menyimpan...";

  try {
    const res = await callGAS({
      action: "changePassword",
      user_id: currentUser.user_id,
      old_password: oldPassword,
      new_password: newPassword
    });

    if (res.status === "success") {
      alert(res.message || "Kata sandi berhasil diperbarui!");
      closeChangePasswordModal();
    } else {
      if (handleAccessBlockedResponse(res)) return;
      alert(res.message || "Gagal memperbarui kata sandi.");
    }
  } catch (err) {
    console.error("Gagal mengganti kata sandi:", err);
    alert(`Koneksi ke server gagal: ${err.message || "Coba beberapa saat lagi."}`);
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan Sandi";
  }
}

// ==========================================
// REGISTRASI & HANDLER UPDATE SERVICE WORKER PWA
// ==========================================
function injectSwUpdateStyles() {
  if (document.getElementById("sw-update-style")) return;
  const style = document.createElement("style");
  style.id = "sw-update-style";
  style.textContent = `
    .sw-update-banner {
      position: fixed;
      left: 50%;
      transform: translateX(-50%);
      bottom: calc(78px + env(safe-area-inset-bottom, 0px));
      width: calc(100% - 24px);
      max-width: 440px;
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.25);
      border-radius: 14px;
      padding: 12px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      box-shadow: 0 10px 25px rgba(15, 23, 42, 0.28);
      z-index: 9999;
      font-family: inherit;
    }
    .sw-update-banner.no-nav {
      bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    }
    .sw-update-banner.hidden {
      display: none !important;
    }
    .sw-update-text {
      flex: 1;
      min-width: 0;
    }
    .sw-update-text strong {
      display: block;
      font-size: 0.85rem;
      line-height: 1.25;
      color: #fff;
    }
    .sw-update-text small {
      display: block;
      font-size: 0.74rem;
      color: #cbd5e1;
      margin-top: 2px;
      line-height: 1.3;
    }
    .sw-update-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .sw-btn-reload,
    .sw-btn-dismiss {
      width: auto;
      white-space: nowrap;
      border: none;
      border-radius: 9px;
      cursor: pointer;
    }
    .sw-btn-reload {
      background: #2563eb;
      color: #fff;
      padding: 7px 12px;
      font-size: 0.78rem;
      font-weight: 700;
    }
    .sw-btn-reload:disabled {
      opacity: 0.65;
      cursor: wait;
    }
    .sw-btn-dismiss {
      background: rgba(255, 255, 255, 0.1);
      color: #e2e8f0;
      padding: 7px 9px;
      font-size: 0.76rem;
      font-weight: 600;
    }
  `;
  document.head.appendChild(style);
}

function ensureSwUpdateBanner() {
  injectSwUpdateStyles();
  let banner = document.getElementById("sw-update-banner");
  if (banner) return banner;

  banner = document.createElement("div");
  banner.id = "sw-update-banner";
  banner.className = "sw-update-banner hidden";
  banner.setAttribute("role", "status");
  banner.setAttribute("aria-live", "polite");

  const textWrap = document.createElement("div");
  textWrap.className = "sw-update-text";

  const titleEl = document.createElement("strong");
  titleEl.id = "sw-update-title";
  titleEl.textContent = "Versi baru ASAHIN tersedia";

  const descEl = document.createElement("small");
  descEl.id = "sw-update-desc";
  descEl.textContent = "Muat ulang agar perubahan langsung diterapkan.";

  textWrap.appendChild(titleEl);
  textWrap.appendChild(descEl);

  const actions = document.createElement("div");
  actions.className = "sw-update-actions";

  const btnDismiss = document.createElement("button");
  btnDismiss.type = "button";
  btnDismiss.className = "sw-btn-dismiss";
  btnDismiss.textContent = "Nanti";
  btnDismiss.onclick = () => hideSwUpdateBanner(true);

  const btnReload = document.createElement("button");
  btnReload.type = "button";
  btnReload.id = "sw-btn-reload";
  btnReload.className = "sw-btn-reload";
  btnReload.textContent = "Muat Ulang";
  btnReload.onclick = applySwUpdate;

  actions.appendChild(btnDismiss);
  actions.appendChild(btnReload);

  banner.appendChild(textWrap);
  banner.appendChild(actions);
  document.body.appendChild(banner);
  return banner;
}

function updateSwBannerOffset() {
  const banner = document.getElementById("sw-update-banner");
  if (!banner) return;
  const bottomNav = document.getElementById("bottom-nav");
  const hasVisibleNav = bottomNav && !bottomNav.classList.contains("hidden");
  banner.classList.toggle("no-nav", !hasVisibleNav);
}

function renderSwUpdateBanner(worker, mode) {
  const banner = ensureSwUpdateBanner();
  const titleEl = document.getElementById("sw-update-title");
  const descEl = document.getElementById("sw-update-desc");
  const btnReload = document.getElementById("sw-btn-reload");

  if (mode === "active") {
    titleEl.textContent = "Versi baru ASAHIN sudah aktif";
    descEl.textContent = "Muat ulang agar tampilan & kode terbaru berjalan.";
  } else {
    titleEl.textContent = "Versi baru ASAHIN siap dipasang";
    descEl.textContent = "Tekan Muat Ulang untuk memperbarui aplikasi.";
  }

  if (btnReload) {
    btnReload.disabled = false;
    btnReload.textContent = "Muat Ulang";
  }

  promptedSwWorker = worker || promptedSwWorker;
  updateSwBannerOffset();
  banner.classList.remove("hidden");
}

function showOrQueueSwUpdate(worker, mode) {
  if (worker && worker === dismissedSwWorker) return;

  // Simpan antrean jika ujian aktif atau hasil ujian sedang dikirim ke server
  if (isExamActive || isSubmittingResult) {
    pendingSwUpdate = { worker, mode };
    return;
  }

  // Jika banner untuk worker yang sama sudah tampil dan kini aktif, cukup perbarui teksnya
  const existing = document.getElementById("sw-update-banner");
  if (worker && worker === promptedSwWorker && existing && !existing.classList.contains("hidden")) {
    if (mode === "active") renderSwUpdateBanner(worker, "active");
    return;
  }

  pendingSwUpdate = null;
  renderSwUpdateBanner(worker, mode);
}

function syncSwUpdateBanner() {
  updateSwBannerOffset();

  if (isExamActive || isSubmittingResult) {
    const banner = document.getElementById("sw-update-banner");
    if (banner) banner.classList.add("hidden");
    return;
  }

  if (pendingSwUpdate) {
    const { worker, mode } = pendingSwUpdate;
    pendingSwUpdate = null;
    if (worker !== dismissedSwWorker) {
      renderSwUpdateBanner(worker, mode);
    }
  }
}

function hideSwUpdateBanner(markDismissed = false) {
  const banner = document.getElementById("sw-update-banner");
  if (banner) banner.classList.add("hidden");
  if (markDismissed && promptedSwWorker) {
    dismissedSwWorker = promptedSwWorker;
  }
}

function applySwUpdate() {
  if (isExamActive || isSubmittingResult) {
    alert("Tunggu sampai sesi ujian dan penyimpanan hasil selesai terlebih dahulu.");
    return;
  }

  const btnReload = document.getElementById("sw-btn-reload");
  if (btnReload) {
    btnReload.disabled = true;
    btnReload.textContent = "Memuat...";
  }

  // Jika ada worker baru yang masih menunggu (tanpa skipWaiting otomatis)
  if (swRegistration && swRegistration.waiting) {
    reloadOnSwControllerChange = true;
    swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });

    // Pengaman bila event controllerchange tidak kunjung terpicu
    setTimeout(() => {
      if (!isSwReloading) {
        isSwReloading = true;
        window.location.reload();
      }
    }, 2500);
    return;
  }

  // Jika worker baru sudah aktif (alur normal asahin-shell-v4)
  if (!isSwReloading) {
    isSwReloading = true;
    window.location.reload();
  }
}

function checkSwUpdateNow() {
  if (!swRegistration || isExamActive) return;
  const now = Date.now();
  if (now - lastSwCheckTimestamp < SW_CHECK_INTERVAL_MS) return;
  lastSwCheckTimestamp = now;
  swRegistration.update().catch(() => {});
}

function registerAsahinServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  // Terjadi saat SW baru mengambil alih halaman aktif (clients.claim)
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    const activeController = navigator.serviceWorker.controller;

    // Abaikan klaim pertama kali saat pengguna baru pertama membuka aplikasi
    if (!hadSwController) {
      hadSwController = true;
      lastActiveSwController = activeController;
      return;
    }

    if (reloadOnSwControllerChange) {
      if (!isExamActive && !isSubmittingResult && !isSwReloading) {
        isSwReloading = true;
        window.location.reload();
      }
      return;
    }

    if (activeController && activeController !== lastActiveSwController) {
      lastActiveSwController = activeController;
      showOrQueueSwUpdate(activeController, "active");
    }
  });

  window.addEventListener("load", async () => {
    try {
      swRegistration = await navigator.serviceWorker.register("./sw.js", {
        updateViaCache: "none"
      });
      lastSwCheckTimestamp = Date.now();

      // Cek jika saat halaman dibuka sudah ada worker baru menunggu aktivasi
      if (swRegistration.waiting && navigator.serviceWorker.controller) {
        showOrQueueSwUpdate(swRegistration.waiting, "ready");
      }

      // Pantau saat browser mengunduh versi sw.js baru
      swRegistration.addEventListener("updatefound", () => {
        const newWorker = swRegistration.installing;
        if (!newWorker) return;

        newWorker.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
            showOrQueueSwUpdate(newWorker, "ready");
          }
        });
      });

      // Cek ulang pembaruan di server setiap kali aplikasi dibuka
      swRegistration.update().catch(() => {});
    } catch (err) {
      console.error("Registrasi Service Worker gagal:", err);
    }
  });

  // Cek pembaruan secara berkala saat pengguna kembali membuka tab/aplikasi
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      checkSwUpdateNow();
    }
  });
}

registerAsahinServiceWorker();
