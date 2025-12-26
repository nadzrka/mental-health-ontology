const API_BASE = "http://localhost:3001";

let symptomsById = {}; // id -> { label, categoryLabel, categoryId }

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

async function loadSymptoms() {
  const container = document.getElementById("symptomContainer");
  container.innerHTML = `<div style="padding:12px;background:#eef6fb;border-radius:12px;">Memuat gejala...</div>`;

  const res = await fetch(`${API_BASE}/api/symptoms`);
  if (!res.ok) throw new Error(`GET /api/symptoms gagal: ${res.status}`);

  const rows = await res.json(); // [{id,label,categoryId,categoryLabel}, ...]
  symptomsById = {};
  for (const r of rows) symptomsById[r.id] = r;

  buildUI(rows);
}

function buildUI(rows) {
  const grouped = {};
  for (const r of rows) {
    const cat = r.categoryLabel || "Lainnya";
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(r);
  }

  const container = document.getElementById("symptomContainer");
  container.innerHTML = "";

  for (const cat of Object.keys(grouped)) {
    const id = slug(cat);
    let html = `
      <div class="group">
        <div class="group-header" onclick="toggle('${id}')">
          <span>${escapeHtml(cat)}</span><span id="icon_${id}">+</span>
        </div>
        <div class="group-body" id="body_${id}">
    `;

    for (const s of grouped[cat]) {
      html += `<label><input type="checkbox" value="${escapeHtml(s.id)}"> ${escapeHtml(s.label)}</label>`;
    }

    html += `</div></div>`;
    container.innerHTML += html;
  }
}

function toggle(id) {
  const body = document.getElementById("body_" + id);
  const icon = document.getElementById("icon_" + id);
  body.style.display = body.style.display === "block" ? "none" : "block";
  icon.textContent = icon.textContent === "+" ? "–" : "+";
}

async function runDiagnosis() {
  const selected = [...document.querySelectorAll("input[type=checkbox]:checked")].map(x => x.value);
  const durationRaw = document.getElementById("durationInput")?.value;
  const duration = Number(durationRaw || 0);

  const res = await fetch(`${API_BASE}/api/diagnose`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ symptoms: selected, duration })
  });

  const json = await res.json();
  if (!res.ok) {
    alert(json?.error || `POST /api/diagnose gagal: ${res.status}`);
    return;
  }

  localStorage.setItem("mindcheck_result", JSON.stringify(json));
  window.location.href = "result.html";
}

window.addEventListener("DOMContentLoaded", () => {
  loadSymptoms().catch(err => {
    const container = document.getElementById("symptomContainer");
    container.innerHTML = `
      <div style="padding:12px;background:#fff3cd;border-radius:12px;color:#8a6d3b;">
        Gagal memuat data dari API.
        <div style="margin-top:8px;font-size:12px;">${escapeHtml(err)}</div>
      </div>
    `;
  });
});
