const API_BASE = "http://localhost:3001";

const showLoading = () => document.getElementById("loading").style.display="flex";
const hideLoading = () => document.getElementById("loading").style.display="none";
showLoading();

const data = JSON.parse(localStorage.getItem("mindcheck_result"));

const humanize = (x) => {
  let s = String(x).replace(/^c_|^s_|^t_|^a_/, "");
  if (s === s.toUpperCase()) return s;
  return s.replace(/([a-z])([A-Z])/g, "$1 $2").trim();
};

async function main() {
  try {
    const res = await fetch(`${API_BASE}/api/symptoms`);
    const rows = res.ok ? await res.json() : [];
    const symptomLabel = {};
    for (const r of rows) symptomLabel[r.id] = r.label;

    render(symptomLabel);
  } catch (err) {
    document.getElementById("resultBox").innerHTML =
      `<b>Terjadi error saat memuat hasil.</b><div class="note">${String(err)}</div>`;
  } finally {
    hideLoading();
  }
}

function render(symptomLabel) {
  let html = "";

  if (!data || !data.results || data.results.length === 0) {
    html = `
      <b>Yeay! Kamu baik-baik saja 💛</b><br><br>
      Sepertinya tidak ada pola yang mengarah pada kondisi tertentu hari ini.
      Terima kasih sudah mengecek dirimu 🌿
      <div class="note">
        Tetap jaga kesehatan mental dan jangan ragu mencari bantuan jika diperlukan 💛
      </div>
    `;
    document.getElementById("resultBox").innerHTML = html;
    return;
  }

  data.results.forEach((r, idx) => {
    const cond = r.condition;
    const dName = humanize(cond);

    const matchedList = (r.matchedSymptoms || [])
      .map(s => `<li>${symptomLabel[s] || humanize(s)}</li>`)
      .join("");

    const therapies = Array.from(new Set(r.therapies || []));
    const activities = Array.from(new Set(r.activities || []));

    const therapyList = therapies
      .map(x => `<li>${humanize(x)}</li>`)
      .join("");

    const activityList = activities
      .map(x => `<li>${humanize(x)}</li>`)
      .join("");

    html += `
      <div style="margin-bottom:18px;">
        <b>Kondisi yang mungkin kamu alami${data.results.length>1 ? ` (#${idx+1})` : ""}:</b><br>
        <span style="font-size:18px;color:#6A92A6;"><b>${dName}</b></span><br>

        <br>
        <b>Gejala yang cocok:</b>
        <ul>${matchedList || "<li>-</li>"}</ul>

        <div style="margin-top:6px;">
          <b>Terapi yang disarankan:</b>
          <ul>${therapyList || "<li>-</li>"}</ul>
        </div>

        <div style="margin-top:6px;">
          <b>Aktivitas pendukung:</b>
          <ul>${activityList || "<li>-</li>"}</ul>
        </div>

      </div>
    `;
  });

  html += `
    <div class="note">
      ⚠️ Hasil ini <b>bukan diagnosis medis</b>. Untuk penanganan lebih lanjut,
      silakan konsultasi dengan profesional kesehatan mental.
    </div>
  `;

  document.getElementById("resultBox").innerHTML = html;
}

main();
