// GANTI URL DI BAWAH DENGAN URL WEB APP GOOGLE APPS SCRIPT ANDA
const GAS_API_URL = "https://script.google.com/macros/s/AKfycbwqIdnFJil0oAMtzfJLw_MyuzvXjnVinEt_B8FSaOhjq1e-PYRPFTdJa0yWyQAkP77lbg/exec";

const KURIKULUM = {
  "SD": ["Matematika", "IPAS (IPA & IPS)", "Bahasa Indonesia", "Bahasa Inggris", "Pendidikan Pancasila"],
  "SMP": ["Matematika", "IPA Terpadu", "IPS Terpadu", "Bahasa Indonesia", "Bahasa Inggris"],
  "SLTA": ["Penalaran Umum (UTBK)", "Pengetahuan Kuantitatif", "Literasi Bahasa Indonesia", "Literasi Bahasa Inggris"],
  "CPNS & Kedinasan": ["TWK (Wawasan Kebangsaan)", "TIU (Intelegensi Umum)", "TKP (Karakteristik Pribadi)"]
};

const LABEL_PROGRAM = {
  "SD": "Pelajar SD (BankSoalSD)",
  "SMP": "Pelajar SMP (BankSoalSMP)",
  "SLTA": "Pelajar SLTA / UTBK (BankSoalSLTA)",
  "CPNS & Kedinasan": "Umum - CPNS & Kedinasan (BankSoalCPNS)"
};

let authMode = "login";
let currentUser = JSON.parse(localStorage.getItem("asahin_user") || "null");
let selectedTingkat = "Campuran";
let selectedJumlah = 10;

// State Ujian Aktif
let examQuestions = [];
let userAnswers = {};
let currentIndex = 0;
let timerInterval = null;
let remainingSeconds = 0;
let totalDurationSeconds = 0;

// INISIALISASI APLIKASI
document.addEventListener("DOMContentLoaded", () => {
  setupChips();

  if (currentUser && currentUser.jenjang_target) {
    initLoggedInUI();
  } else {
    showView("auth");
  }
});

function showView(viewName) {
  ["auth", "home", "exam", "result", "stats"].forEach(v => {
    document.getElementById(`view-${v}`).classList.add("hidden");
  });
  document.getElementById(`view-${viewName}`).classList.remove("hidden");

  const bottomNav = document.getElementById("bottom-nav");
  const timerBox = document.getElementById("timer-box");

  if (viewName === "auth" || viewName === "exam") {
    bottomNav.classList.add("hidden");
  } else {
    bottomNav.classList.remove("hidden");
  }

  if (viewName === "exam") {
    timerBox.classList.remove("hidden");
  } else {
    timerBox.classList.add("hidden");
  }
}

function navigate(target) {
  document.querySelectorAll(".bottom-nav button").forEach(b => b.classList.remove("active"));
  const navBtn = document.getElementById(`nav-${target}`);
  if (navBtn) navBtn.classList.add("active");
  showView(target);
  if (target === "home" || target === "stats") loadDashboardStats();
}

// AUTENTIKASI
function switchAuthTab(mode) {
  authMode = mode;
  document.getElementById("tab-login").classList.toggle("active", mode === "login");
  document.getElementById("tab-register").classList.toggle("active", mode === "register");
  document.getElementById("field-nama").classList.toggle("hidden", mode === "login");
  document.getElementById("field-jenjang").classList.toggle("hidden", mode === "login");
  document.getElementById("btn-auth-submit").textContent = mode === "login" ? "Masuk Sekarang" : "Daftar & Kunci Jenjang";
}

async function handleAuth(e) {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value.trim();
  const nama = document.getElementById("auth-nama").value.trim();
  const jenjang_target = document.getElementById("auth-jenjang").value;

  if (authMode === "register" && !nama) {
    alert("Nama lengkap wajib diisi saat mendaftar.");
    return;
  }

  const btn = document.getElementById("btn-auth-submit");
  btn.disabled = true;
  btn.textContent = "Memproses...";

  try {
    const payload = authMode === "login"
      ? { action: "login", email, password }
      : { action: "register", nama, email, password, jenjang_target };

    const res = await callGAS(payload);
    if (res.status === "success") {
      currentUser = res.user;
      localStorage.setItem("asahin_user", JSON.stringify(currentUser));
      initLoggedInUI();
    } else {
      alert(res.message || "Gagal autentikasi.");
    }
  } catch (err) {
    alert("Koneksi ke server gagal. Pastikan URL GAS sudah benar.");
  } finally {
    btn.disabled = false;
    btn.textContent = authMode === "login" ? "Masuk Sekarang" : "Daftar & Kunci Jenjang";
  }
}

function initLoggedInUI() {
  const jenjangUser = currentUser.jenjang_target || "SD";
  document.getElementById("user-name-display").textContent = currentUser.nama;
  document.getElementById("user-target-badge").textContent = jenjangUser;
  document.getElementById("locked-jenjang-label").textContent = LABEL_PROGRAM[jenjangUser] || jenjangUser;
  document.getElementById("header-subtitle").textContent = `Program ${jenjangUser}`;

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
  localStorage.removeItem("asahin_user");
  currentUser = null;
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
      selectedJumlah = parseInt(btn.dataset.val);
      document.getElementById("cfg-waktu").value = Math.ceil(selectedJumlah * 1.5);
    });
  });
}

// MULAI UJIAN (MENGAMBIL SOAL DARI BANKSOAL SPESIFIK USER)
async function startTryOut() {
  const jenjang = currentUser.jenjang_target;
  const mapel = document.getElementById("cfg-mapel").value;
  const menit = parseInt(document.getElementById("cfg-waktu").value) || 15;

  const res = await callGAS({
    action: "getQuestions",
    user_id: currentUser.user_id,
    jenjang,
    mapel,
    tingkat: selectedTingkat,
    jumlah_soal: selectedJumlah
  });

  if (res.status !== "success" || !res.questions || res.questions.length === 0) {
    alert(`Belum ada soal tersedia pada bank soal ${jenjang} untuk mata pelajaran ${mapel} (${selectedTingkat}).`);
    return;
  }

  examQuestions = res.questions;
  userAnswers = {};
  currentIndex = 0;
  totalDurationSeconds = menit * 60;
  remainingSeconds = totalDurationSeconds;

  showView("exam");
  renderQuestion();
  startCountdown();
}

function startCountdown() {
  clearInterval(timerInterval);
  updateTimerDisplay();
  timerInterval = setInterval(() => {
    remainingSeconds--;
    updateTimerDisplay();
    if (remainingSeconds <= 0) {
      clearInterval(timerInterval);
      alert("Waktu habis! Jawaban Anda otomatis dikumpulkan.");
      finishTryOut();
    }
  }, 1000);
}

function updateTimerDisplay() {
  const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
  const secs = String(remainingSeconds % 60).padStart(2, "0");
  document.getElementById("timer-display").textContent = `${mins}:${secs}`;
}

function renderQuestion() {
  const q = examQuestions[currentIndex];
  const total = examQuestions.length;

  document.getElementById("exam-progress-text").textContent = `Soal ${currentIndex + 1} / ${total}`;
  document.getElementById("exam-level-badge").textContent = q.tingkat;
  document.getElementById("exam-progress-bar").style.width = `${((currentIndex + 1) / total) * 100}%`;
  document.getElementById("question-text").textContent = q.pertanyaan;

  const optContainer = document.getElementById("options-container");
  optContainer.innerHTML = "";

  ["A", "B", "C", "D", "E"].forEach(key => {
    if (!q.opsi[key]) return;
    const btn = document.createElement("button");
    btn.className = "option-btn" + (userAnswers[q.soal_id] === key ? " selected" : "");
    btn.innerHTML = `<span class="opt-key">${key}</span><span>${q.opsi[key]}</span>`;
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
    if (confirm("Yakin ingin mengakhiri Try Out dan melihat skor?")) {
      finishTryOut();
    }
  }
}

// PENILAIAN & SIMPAN SKOR
async function finishTryOut() {
  clearInterval(timerInterval);
  const durasiTerpakai = totalDurationSeconds - remainingSeconds;

  let benarCount = 0;
  let totalPoin = 0;
  let maxPoin = 0;
  const reviewHTML = [];

  examQuestions.forEach((q, idx) => {
    const ans = userAnswers[q.soal_id] || "-";
    let isCorrect = false;
    let poinSoal = 0;

    if (q.bobot_opsi) {
      poinSoal = q.bobot_opsi[ans] || 0;
      maxPoin += 5;
      totalPoin += poinSoal;
      if (poinSoal === 5) benarCount++;
      isCorrect = poinSoal >= 4;
    } else {
      maxPoin += 1;
      if (ans === q.kunci) {
        benarCount++;
        totalPoin += 1;
        isCorrect = true;
      }
    }

    reviewHTML.push(`
      <div class="card">
        <strong>#${idx + 1} [${q.tingkat}] — ${isCorrect ? "✅ Tepat" : "❌ Perlu Evaluasi"}</strong>
        <p style="margin:6px 0;font-size:0.9rem;">${q.pertanyaan}</p>
        <small>Jawabanmu: <b>${ans}</b> | Kunci Terbaik: <b>${q.kunci}</b></small>
        <p class="muted" style="margin-top:6px;">💡 ${q.pembahasan || "Tidak ada catatan pembahasan."}</p>
      </div>
    `);
  });

  const skorAkhir = maxPoin > 0 ? Math.round((totalPoin / maxPoin) * 100) : 0;

  document.getElementById("res-skor").textContent = skorAkhir;
  document.getElementById("res-summary").textContent = `Benar optimal ${benarCount} dari ${examQuestions.length} soal`;
  document.getElementById("review-list").innerHTML = reviewHTML.join("");
  showView("result");

  await callGAS({
    action: "submitResult",
    user_id: currentUser.user_id,
    jenjang: currentUser.jenjang_target,
    mapel: document.getElementById("cfg-mapel").value,
    tingkat: selectedTingkat,
    jumlah_soal: examQuestions.length,
    benar: benarCount,
    skor: skorAkhir,
    durasi_detik: durasiTerpakai
  });
}

// MUAT DASHBOARD STATISTIK
async function loadDashboardStats() {
  if (!currentUser) return;
  const res = await callGAS({ action: "getDashboard", user_id: currentUser.user_id });
  if (res.status !== "success") return;

  const s = res.stats;
  document.getElementById("home-skor-harian").textContent = s.skor_harian;
  document.getElementById("home-sesi-harian").textContent = `${s.sesi_harian} sesi hari ini`;
  document.getElementById("home-skor-mingguan").textContent = s.skor_mingguan;
  document.getElementById("home-sesi-mingguan").textContent = `${s.sesi_mingguan} sesi pekan ini`;

  document.getElementById("stat-harian").textContent = s.skor_harian;
  document.getElementById("stat-mingguan").textContent = s.skor_mingguan;

  const progContainer = document.getElementById("progress-mapel-list");
  const entries = Object.entries(s.progress_mapel);
  if (entries.length > 0) {
    progContainer.innerHTML = entries.map(([label, data]) => {
      const akurasi = data.totalSoal > 0 ? Math.round((data.totalBenar / data.totalSoal) * 100) : 0;
      return `
        <div class="prog-item">
          <div class="prog-head">
            <span>${label} (${data.sesi}x)</span>
            <span>${akurasi}%</span>
          </div>
          <div class="progress-bar-bg">
            <div class="progress-bar-fill" style="width:${akurasi}%"></div>
          </div>
        </div>
      `;
    }).join("");
  }

  const histContainer = document.getElementById("history-list");
  if (s.riwayat_terbaru.length > 0) {
    histContainer.innerHTML = s.riwayat_terbaru.map(r => `
      <div style="padding:8px 0;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;">
        <div>
          <strong style="font-size:0.88rem;">${r.mapel} (${r.tingkat})</strong>
          <small class="muted" style="display:block;">${r.tanggal} • ${r.benar}/${r.jmlSoal} soal</small>
        </div>
        <strong style="color:#1e40af;font-size:1.1rem;">${r.skor}</strong>
      </div>
    `).join("");
  }
}

async function callGAS(payload) {
  const response = await fetch(GAS_API_URL, {
    method: "POST",
    body: JSON.stringify(payload)
  });
  return await response.json();
}

// REGISTRASI SERVICE WORKER PWA
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch((err) => console.error("Registrasi Service Worker gagal:", err));
  });
}
