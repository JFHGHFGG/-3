// static/script.js
document.addEventListener("DOMContentLoaded", () => {

let currentSystem = null;

const systemsList = document.getElementById("systemsList");

fetch("/api/userinfo")
  .then(r => r.json())
.then(u => {
  isAdmin = u.is_admin;

  if (!u.is_admin) {
    const btn = document.getElementById("addDeviceBtn");
    if (btn) btn.style.display = "none";
  }
});

let pendingRename = null;

function openRename(type, id, currentTitle) {
  pendingRename = { type, id };
  renameRowTitle.textContent =
    type === "row" ? "שינוי שם שורה" : "שינוי שם תת־שורה";
  renameRowInput.value = currentTitle;
  renameRowModal.classList.remove("hidden");
  renameRowInput.focus();
}

renameRowCancel.addEventListener("click", () => {
  renameRowModal.classList.add("hidden");
  pendingRename = null;
});

renameRowSave.addEventListener("click", async () => {
  if (!pendingRename) return;

  const title = renameRowInput.value.trim();
  if (!title) return;

  const { type, id } = pendingRename;

  const url =
    type === "row"
      ? `/api/rename_row/${id}`
      : `/api/rename_row_item/${id}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title })
    });

    if (!res.ok) {
      alert("שגיאה בשמירה");
      return;
    }

    /* ===== עדכון DOM מקומי בלבד – בלי ריענון ===== */

    if (type === "row") {
      // עדכון שם שורה (מסך ראשי / ניהול)
      document.querySelectorAll(".row-title").forEach(el => {
        if (el.textContent.trim() !== title && el.closest("[data-id], [data-row-id]")) {
          el.textContent = title;
        }
      });
    }

    if (type === "subrow") {
      // עדכון שם תת־שורה
      const el = document.querySelector(
        `.subrow-item[data-id="${id}"] .subrow-title`
      );
      if (el) el.textContent = title;
    }

    /* ===== סגירת מודל בלבד ===== */
    renameRowModal.classList.add("hidden");
    pendingRename = null;

  } catch (e) {
    alert("שגיאה בתקשורת עם השרת");
  }
});

function confirmBox(text) {
  return new Promise(resolve => {
    const overlay = document.getElementById("confirmOverlay");
    const textEl = document.getElementById("confirmText");
    const okBtn = document.getElementById("confirmOk");
    const cancelBtn = document.getElementById("confirmCancel");

    textEl.textContent = text;
    overlay.classList.remove("hidden");

    const cleanup = (result) => {
      overlay.classList.add("hidden");
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      resolve(result);
    };

    okBtn.onclick = () => cleanup(true);
    cancelBtn.onclick = () => cleanup(false);
  });
}

async function refreshAllRows() {
    // מסך הבית
    await loadRows();

    // ניהול מערכות (אם פתוח)
    if (currentSystem) {
        await renderRows(currentSystem);
    }
}

// טעינת מערכות לתוך החלונית
async function loadSystems() {
  try {
    const res = await fetch("/api/systems");
    if (!res.ok) return;
    const systems = await res.json();

    systemsList.innerHTML = systems.map(name => `
      <button class="small" style="width:100%; margin-bottom:8px;"
              onclick="openSystem('${name}')">
        מערכת: ${name}
      </button>
    `).join("");
  } catch (e) {
    systemsList.innerHTML = "<p style='color:red;'>שגיאה בטעינת מערכות</p>";
  }
}

async function renderRows(username) {
  const rowsContainer = document.getElementById("systemRows");
  rowsContainer.innerHTML = "<h3>שורות</h3>";

  const res = await fetch(`/api/get_rows/${username}`);
  const rows = await res.json();

  rows.forEach(r => {
    const row = document.createElement("div");
    row.className = "row-admin";

    row.innerHTML = `
      <div class="row-header">
        <span class="arrow">▶</span>
        <span class="row-title">${r.title}</span>
        ${isAdmin ? `<button class="deleteRowBtn">🗑️</button>` : ""}
      </div>
      <div class="row-content hidden">
        <div class="subrows" data-row-id="${r.id}"></div>
      </div>
    `;

    const header = row.querySelector(".row-header");
    const content = row.querySelector(".row-content");
    const sub = row.querySelector(".subrows");
    const arrow = row.querySelector(".arrow");

    header.addEventListener("click", async e => {
      if (e.target.closest("button")) return;

      const isOpen = !content.classList.contains("hidden");
      content.classList.toggle("hidden");
      arrow.textContent = isOpen ? "▶" : "▼";

if (!isOpen) {
  await loadSubRowsAdmin(r.id, sub);
}
    });

    if (isAdmin) {
      row.querySelector(".deleteRowBtn").addEventListener("click", async e => {
        e.stopPropagation();
if (!(await confirmBox("למחוק את השורה?"))) return;

const res = await fetch(`/api/delete_row/${r.id}`, {
  method: "DELETE"
});

if (!res.ok) {
  alert("השרת סירב למחוק שורה");
  return;
}

await refreshAllRows();

        sub.dataset.loaded = "0";
await renderRows(currentSystem);
        await loadDevices();
      });
    }

    rowsContainer.appendChild(row);
  });
}

window.openSystem = async function (username) {
  currentSystem = username;

  document.getElementById("bigWindowTitle").textContent =
    "מערכת: " + username;

  // קודם שורות
  await renderRows(username);

  // אחר כך קונקטורים
  await renderStandaloneDevices(username);

  document.getElementById("bigWindow").classList.remove("hidden");
};

async function renderStandaloneDevices(username) {
  const res = await fetch(`/api/get_user_system/${username}`);
  const devices = await res.json();

  const box = document.getElementById("standaloneDevices");
  box.innerHTML = "";

  if (!devices.length) {
    box.innerHTML = "<div style='opacity:.6;'>אין קונקטורים</div>";
    return;
  }

devices.forEach(d => {
  const div = document.createElement("div");
  div.className = "subrow-item";

  div.innerHTML = `
    <span>${d.name}</span>

<div class="subrow-actions">
  <span style="opacity:.7; margin-left:6px;">
    ${d.state ? "דלוק" : "כבוי"}
  </span>

  <!-- אייקון תיקייה -->
  <span class="rows-folder" title="הצג שורות">📁</span>

  <!-- מגירה קטנה -->
  <div class="rows-drawer hidden"></div>

  <button class="delete-device" title="מחק קונקטור">🗑️</button>
</div>
  `;

const folder = div.querySelector(".rows-folder");
const drawer = div.querySelector(".rows-drawer");

let rowsLoaded = false;

folder.addEventListener("click", async (e) => {
  e.stopPropagation();

  // סגירה
  if (!drawer.classList.contains("hidden")) {
    drawer.classList.add("hidden");
    return;
  }

  // טעינה פעם אחת
  if (!rowsLoaded) {
    const res = await fetch(`/api/get_rows/${username}`);
    const rows = await res.json();

    drawer.innerHTML = rows.length
      ? rows.map(r => `<div class="row-item">${r.title}</div>`).join("")
      : `<div class="row-item" style="opacity:.6;">אין שורות</div>`;

    rowsLoaded = true;
  }

  drawer.classList.remove("hidden");
});

// סגירה בלחיצה מחוץ
document.addEventListener("click", () => {
  drawer.classList.add("hidden");
});

  // מחיקה
  div.querySelector(".delete-device").addEventListener("click", async () => {
    if (!confirm(`למחוק את הקונקטור "${d.name}"?`)) return;

    const res = await fetch(
      `/api/admin_delete_device/${username}/${d.id}`,
      { method: "DELETE" }
    );

    if (!res.ok) {
      alert("שגיאה במחיקה");
      return;
    }

    // ריענון הקונקטורים בלבד
    await renderStandaloneDevices(username);
  });

  box.appendChild(div);
});
}

// פתיחת החלונית החדשה
document.getElementById("addDeviceBtn").addEventListener("click", () => {
  document.getElementById("newPopup").classList.remove("hidden");
});

// סגירת החלונית
document.getElementById("closeNewPopup").addEventListener("click", () => {
  document.getElementById("newPopup").classList.add("hidden");
});

// מעבר לניהול משתמשים
document.getElementById("openUsersPanel").addEventListener("click", () => {
  window.location.href = "/admin";
});

document.getElementById("systemManagerBtn").addEventListener("click", () => {
  loadSystems();  
  document.getElementById("systemsPopup").classList.remove("hidden");
});

document.getElementById("closeSystemsPopup").addEventListener("click", () => {
  document.getElementById("systemsPopup").classList.add("hidden");
});

document.getElementById("closeBigWindow").addEventListener("click", () => {
  document.getElementById("bigWindow").classList.add("hidden");
});

document.getElementById("saveNewContact").addEventListener("click", async () => {

  const name = document.getElementById("newContactName").value.trim();
  const pin = document.getElementById("newContactPin").value.trim();

  if (!name || !pin) {
    alert("אנא מלא שם ופין");
    return;
  }

  const payload = {
    name,
    pin: Number(pin),
    state: false
  };

  const res = await fetch(`/api/add_contact/${currentSystem}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  const data = await res.json();

  if (data.success) {
    document.getElementById("addContactModal").classList.add("hidden");

    // לרענן מחדש את הרשימה בחלון הגדול
    openSystem(currentSystem);
  } else {
    alert("שגיאה בשמירה");
  }
});

  // === Elements ===
  const deviceContainer = document.getElementById("deviceContainer");
  const liveClock = document.getElementById("liveClock");
  const modal = document.getElementById("modal");
  const fixedTab = document.getElementById("fixedTab");
  const smartTab = document.getElementById("smartTab");
  const advancedTab = document.getElementById("advancedTab");
  const monthlyTab = document.getElementById("monthlyTab");
  const fixedStart = document.getElementById("fixedStart");
  const fixedEnd = document.getElementById("fixedEnd");
  const citySearch = document.getElementById("citySearch");
  const citiesList = document.getElementById("citiesList");
  const eventOn = document.getElementById("eventOn");
  const onOffset = document.getElementById("onOffset");
  const eventOff = document.getElementById("eventOff");
  const offOffset = document.getElementById("offOffset");
  const saveSchedBtn = document.getElementById("saveSched");
  const clearSchedBtn = document.getElementById("clearSched");
  const closeModalBtn = document.getElementById("closeModal");
  const advSensor = document.getElementById("advSensor");
  const advOnBelow = document.getElementById("advOnBelow");
  const advOffAbove = document.getElementById("advOffAbove");

  // monthly inputs
  const startDay = document.getElementById("startDay");
  const endDay = document.getElementById("endDay");
  const specificDays = document.getElementById("specificDays");
  const monthsList = document.getElementById("monthsList");
  const monthlyStartTime = document.getElementById("monthlyStartTime");
  const monthlyEndTime = document.getElementById("monthlyEndTime");

  // settings
  const settingsToggle = document.getElementById("settingsToggle");
  const settingsDrawer = document.getElementById("settingsDrawer");
  const closeDrawer = document.getElementById("closeDrawer");
  const drawerLang = document.getElementById("drawerLang");
  const drawerPoll = document.getElementById("drawerPoll");
  const drawerPrimaryColor = document.getElementById("drawerPrimaryColor");
  const toastEl = document.getElementById("toast");
  const appTitleEl = document.getElementById("appTitle");

  // state
  let devices = [];
  let editingDeviceId = null;
  let renameTargetId = null;
  let activeTab = "fixed";
  let simulatedSensors = { temp: 24.3, humidity: 45, light: 300 };
  let settings = { theme: "dark", primaryColor: "#d4af37", lang: "he", poll: 1500 };

  // i18n
  const I18N = {
    he: {
      appTitle: "בקר חכם - ניהול קונטקטורים",
      on: "דלוק",
      off: "כבוי",
      noSchedule: "אין שעון",
      fixed: "שעון רגיל",
      smart: "שעון חכם",
      advanced: "שעון מתקדם",
      monthly: "שעון חודשי",
      sensorLabel: "קריאת חיישן"
    },
    en: {
      appTitle: "Smart Controller - Contactors",
      on: "ON",
      off: "OFF",
      noSchedule: "No schedule",
      fixed: "Fixed Schedule",
      smart: "Smart (Sunrise/Sunset)",
      advanced: "Advanced (Sensors)",
      monthly: "Monthly",
      sensorLabel: "Sensor Value"
    }
  };

  // apply settings
  function applySettingsToUI() {
    document.body.classList.toggle("dark", settings.theme === "dark");
    document.documentElement.style.setProperty("--gold", settings.primaryColor || "#d4af37");
    drawerLang.value = settings.lang || "he";
    drawerPoll.value = ((settings.poll || 1500) / 1000);
    drawerPrimaryColor.value = settings.primaryColor || "#d4af37";
    appTitleEl.textContent = I18N[settings.lang].appTitle || appTitleEl.textContent;
    renderDevices();
  }

  async function loadSettings() {
    try {
      const res = await fetch("/api/settings");
      if (res.ok) {
        const srv = await res.json();
        settings = Object.assign({}, settings, srv);
      }
    } catch (e) {}
    const local = JSON.parse(localStorage.getItem("smart_settings_v1") || "{}");
    settings = Object.assign({}, settings, local);
    applySettingsToUI();
  }

  // load cities
  fetch("/api/cities")
    .then(res => res.json())
    .then(cities => {
      if (Array.isArray(cities)) {
        citiesList.innerHTML = cities.map(c => `<option value="${c.name}">`).join("");
      }
    })
    .catch(() => {});

  // simulate sensors
  function simulateSensorData() {
    simulatedSensors.temp += (Math.random() - 0.5) * 0.2;
    simulatedSensors.humidity += (Math.random() - 0.5);
    simulatedSensors.light += (Math.random() - 0.5) * 5;
  }
  setInterval(simulateSensorData, 2000);

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (m) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[m]));
  }

  function renderSchedSummary(schedule) {
    if (!schedule) return `<span class="no-sched">${I18N[settings.lang].noSchedule}</span>`;
    if (schedule.mode === "fixed") {
      return `${I18N[settings.lang].fixed}: ${schedule.start || '--'} → ${schedule.end || '--'}`;
    } else if (schedule.mode === "smart") {
      return `${I18N[settings.lang].smart}: ${schedule.city || '--'} | ${schedule.event_on || '--'} (${schedule.on_offset_min || 0}ד’) → ${schedule.event_off || '--'} (${schedule.off_offset_min || 0}ד’)`;
    } else if (schedule.mode === "advanced") {
      const sensorValue = simulatedSensors[schedule.sensor || "temp"];
      return `${I18N[settings.lang].advanced}: ${schedule.sensor || '--'} ${I18N[settings.lang].sensorLabel}: ${sensorValue.toFixed(1)} | הדלקה ≤ ${schedule.on_below ?? '--'} / כיבוי ≥ ${schedule.off_above ?? '--'}`;
    } else if (schedule.mode === "monthly") {
      const sd = schedule.start_day || '--';
      const ed = schedule.end_day || '--';
      const sdtime = schedule.start_time || '--';
      const edtime = schedule.end_time || '--';
      return `${I18N[settings.lang].monthly}: ${sd} → ${ed} (${sdtime} - ${edtime})`;
    }
    return JSON.stringify(schedule);
  }

  function renderDevices() {
    const lang = settings.lang || "he";
    const existing = Array.from(deviceContainer.querySelectorAll(".card"));

    devices.forEach(d => {
      const name = d.name || `קונטקטור ${d.id}`;
      const stateText = d.state ? I18N[lang].on : I18N[lang].off;
      const schedHtml = d.schedule ? renderSchedSummary(d.schedule) : `<span class="no-sched">${I18N[lang].noSchedule}</span>`;
      let card = deviceContainer.querySelector(`.card[data-id="${d.id}"]`);

      if (!card) {
        card = document.createElement("div");
        card.className = "card";
        card.dataset.id = d.id;
        card.innerHTML = `
          <div class="menu" data-id="${d.id}">
            <div class="menu-icon">⋮</div>
            <div class="menu-content">
              <button class="rename">שינוי שם</button>
              <button class="schedule">שעון</button>
            </div>
          </div>
          <h2 class="dev-name">${escapeHtml(name)}</h2>
          <p class="state ${d.state ? 'on' : 'off'}">${stateText}</p>
          <div class="single-btn">
            <button class="smart-toggle ${d.state ? 'on' : 'off'}">${stateText}</button>
          </div>
          <div class="sched-summary">${schedHtml}</div>
        `;
        deviceContainer.appendChild(card);

        const toggleBtn = card.querySelector(".smart-toggle");
        const renameBtn = card.querySelector(".rename");
        const scheduleBtn = card.querySelector(".schedule");

        toggleBtn.addEventListener("click", async () => {
          await fetch("/api/toggle", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: d.id })
          });
          await loadDevices();
        });

        renameBtn.addEventListener("click", () =>
  openRename("device", d.id, d.name)
);

        scheduleBtn.addEventListener("click", () => openScheduleModal(d));

      } else {
        card.querySelector(".dev-name").textContent = name;
        const stateEl = card.querySelector(".state");
        const toggleBtn = card.querySelector(".smart-toggle");
        stateEl.textContent = stateText;
        stateEl.className = "state " + (d.state ? "on" : "off");
        toggleBtn.textContent = stateText;
        toggleBtn.className = "smart-toggle " + (d.state ? "on" : "off");
        card.querySelector(".sched-summary").innerHTML = schedHtml;
      }
    });

    existing.forEach(c => {
      if (!devices.find(d => String(d.id) === c.dataset.id)) c.remove();
    });
  }

async function loadSubRowsHome(rowId, container) {
  const res = await fetch(`/api/row_items/${rowId}`);
  const items = await res.json();

  if (!items.length) {
    container.innerHTML = "<div style='opacity:.6;'>אין תתי־שורות</div>";
    return;
  }

container.innerHTML = items.map(i => `
  <div class="subrow-item" data-id="${i.id}">
    <span class="subrow-title">${i.title}</span>
    <button class="subrow-edit" title="שינוי שם">✏️</button>
  </div>
`).join("");

container.querySelectorAll(".subrow-edit").forEach(btn => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const item = btn.closest(".subrow-item");
    const id = item.dataset.id;
    const title = item.querySelector(".subrow-title").textContent.trim();
    openRename("subrow", id, title);
  });
});
}  // ← זה סוגר את loadSubRowsHome

async function loadRows() {
  const res = await fetch("/api/rows");
  const rows = await res.json();

  const rowsContainer = document.getElementById("rowsContainer");
  rowsContainer.innerHTML = "";

  rows.forEach(r => {
    const acc = document.createElement("div");
    acc.className = "accordion";

acc.innerHTML = `
  <div class="accordion-header">
    <span class="arrow">▶</span>
    <span class="row-title">${r.title}</span>
    <button class="renameRowBtn">✏️</button>
  </div>
  <div class="accordion-content">
    <div class="subrows" data-row-id="${r.id}"></div>
  </div>
`;

    const header = acc.querySelector(".accordion-header");

const renameBtn = header.querySelector(".renameRowBtn");

renameBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  openRename("row", r.id, r.title);
});

const titleSpan = header.querySelector("span:nth-child(2)");

    const arrow = acc.querySelector(".arrow");
    const sub = acc.querySelector(".subrows");

    header.addEventListener("click", async () => {
      const isOpen = acc.classList.toggle("open");
      arrow.textContent = isOpen ? "▼" : "▶";

      if (isOpen && sub.dataset.loaded !== "1") {
await loadSubRowsHome(r.id, sub);
        sub.dataset.loaded = "1";
      }
    });

    rowsContainer.appendChild(acc);
  });
}

async function loadSubRowsAdmin(rowId, container) {
  container.innerHTML = "";

  const res = await fetch(`/api/row_items/${rowId}`);
  const items = await res.json();

  if (!items.length) {
    container.innerHTML = "<div style='opacity:.6;'>אין תתי־שורות</div>";
    return;
  }

  container.innerHTML = items.map(i => `
    <div class="subrow-item" data-id="${i.id}">
      <span>${i.title}</span>
      <button class="deleteSub" type="button">🗑️</button>
    </div>
  `).join("");

  container.querySelectorAll(".deleteSub").forEach(btn => {
btn.addEventListener("click", async (e) => {
  e.stopPropagation();

  if (!(await confirmBox("למחוק תת־שורה?"))) return;

  const id = btn.closest(".subrow-item").dataset.id;

  const r = await fetch(`/api/delete_row_item/${id}`, {
    method: "DELETE"
  });

  if (!r.ok) {
    alert("שגיאה במחיקה");
    return;
  }

  // ריענון תתי־שורות בניהול
  await loadSubRowsAdmin(rowId, container);

  // ⭐ ריענון המסך הראשי (האקורדיונים)
  await loadRows();
});

  });
}

async function refreshHomeRows() {
  // מרענן את מסך הבית (האקורדיונים)
  await loadRows();
}

  async function loadDevices() {
    try {
      const res = await fetch("/api/get_status");
      devices = await res.json();
      renderDevices();
    } catch (e) {
      console.warn(e);
    }
  }

  // schedule modal
  window.openScheduleModal = function (device) {
    editingDeviceId = device.id;
    const sched = device.schedule || {};
    document.querySelectorAll(".tab").forEach(t => t.classList.remove("active"));
    const mode = sched.mode || "fixed";
    document.querySelector(`.tab[data-tab="${mode}"]`)?.classList.add("active");
    activeTab = mode;
    showTab(mode);

    fixedStart.value = sched.start || "";
    fixedEnd.value = sched.end || "";
    citySearch.value = sched.city || "";
    eventOn.value = sched.event_on || "sunset";
    onOffset.value = sched.on_offset_min || 0;
    eventOff.value = sched.event_off || "sunrise";
    offOffset.value = sched.off_offset_min || 0;

    // advanced
    advSensor.value = sched.sensor || "temp";
    advOnBelow.value = sched.on_below ?? "";
    advOffAbove.value = sched.off_above ?? "";

    // monthly
    startDay.value = sched.start_day ?? "";
    endDay.value = sched.end_day ?? "";
    specificDays.value = (sched.specific_days || []).join(",");
    monthsList.value = (sched.months || []).join(",");
    monthlyStartTime.value = sched.start_time || "";
    monthlyEndTime.value = sched.end_time || "";

    modal.classList.remove("hidden");
  };

  function showTab(tab) {
    fixedTab.classList.add("hidden");
    smartTab.classList.add("hidden");
    advancedTab.classList.add("hidden");
    monthlyTab.classList.add("hidden");
    if (tab === "fixed") fixedTab.classList.remove("hidden");
    else if (tab === "smart") smartTab.classList.remove("hidden");
    else if (tab === "advanced") advancedTab.classList.remove("hidden");
    else if (tab === "monthly") monthlyTab.classList.remove("hidden");
  }

  document.querySelectorAll(".tab").forEach(t => {
    t.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
      t.classList.add("active");
      activeTab = t.dataset.tab;
      showTab(activeTab);
    });
  });

  closeModalBtn.addEventListener("click", () => modal.classList.add("hidden"));

  saveSchedBtn.addEventListener("click", async () => {
    if (!editingDeviceId) return;
    let payload = {};

    if (activeTab === "fixed") {
      // days checkboxes
      const days = Array.from(document.querySelectorAll(".daycb"))
        .filter(cb => cb.checked).map(cb => Number(cb.value));
      payload = { mode: "fixed", start: fixedStart.value, end: fixedEnd.value, days: days };
    } else if (activeTab === "smart") {
      const days = Array.from(document.querySelectorAll(".daycb_smart"))
        .filter(cb => cb.checked).map(cb => Number(cb.value));
      payload = {
        mode: "smart",
        city: citySearch.value,
        event_on: eventOn.value,
        on_offset_min: Number(onOffset.value) || 0,
        event_off: eventOff.value,
        off_offset_min: Number(offOffset.value) || 0,
        days: days
      };
    } else if (activeTab === "advanced") {
      const days = Array.from(document.querySelectorAll(".daycb_adv"))
        .filter(cb => cb.checked).map(cb => Number(cb.value));
      payload = {
        mode: "advanced",
        sensor: advSensor.value,
        on_below: advOnBelow.value !== "" ? Number(advOnBelow.value) : null,
        off_above: advOffAbove.value !== "" ? Number(advOffAbove.value) : null,
        days: days
      };
    } else if (activeTab === "monthly") {
      const daysOfWeek = Array.from(document.querySelectorAll(".daycb_month"))
        .filter(cb => cb.checked).map(cb => Number(cb.value));
      const specDays = specificDays.value.split(",").map(x => Number(x.trim())).filter(x => !isNaN(x) && x>=1 && x<=31);
      const monthsArr = monthsList.value.split(",").map(x => Number(x.trim())).filter(x => !isNaN(x) && x>=1 && x<=12);
      payload = {
        mode: "monthly",
        start_day: startDay.value ? Number(startDay.value) : null,
        end_day: endDay.value ? Number(endDay.value) : null,
        specific_days: specDays,
        months: monthsArr,
        start_time: monthlyStartTime.value || null,
        end_time: monthlyEndTime.value || null,
        days: daysOfWeek
      };
    }

    try {
await fetch(`/api/schedule/${editingDeviceId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
});
showToast("השעון נשמר ✅");
      modal.classList.add("hidden");
      await loadDevices();
    } catch (e) {
      showToast("שגיאה בשמירה ❌", true);
    }
  });

  clearSchedBtn.addEventListener("click", async () => {
    if (!editingDeviceId) return;
    try {
      await fetch(`/api/schedule/${editingDeviceId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(null)
      });
      showToast("השעון נוקה async ✅");
      modal.classList.add("hidden");
      await loadDevices();
    } catch (e) {
      showToast("שגיאה בניקוי", true);
    }
  });

  // toast + clock
  function showToast(msg, isError = false) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    if (isError) toastEl.classList.add("error");
    setTimeout(() => toastEl.classList.remove("show", "error"), 2500);
  }

  function updateClock() {
    const now = new Date();
    liveClock.textContent = now.toLocaleTimeString("he-IL", { hour12: false });
  }

  setInterval(updateClock, 500);
  updateClock();

  // init
(async () => {
  await loadSettings();
  await refreshAllRows();      // 👈 קודם שורות
  await loadDevices();   // 👈 אחר כך קונטקטורים
  setInterval(loadDevices, settings.poll || 1500);
})();

// כפתור חזרה לחלונית ניהול מערכות
document.getElementById("backToSystems").addEventListener("click", () => {
  document.getElementById("bigWindow").classList.add("hidden");
  document.getElementById("systemsPopup").classList.remove("hidden");
});

// פתיחת מודל הוספת קונטקטור
document.getElementById("addContactDummy").addEventListener("click", () => {
  document.getElementById("addContactModal").classList.remove("hidden");
});

document.getElementById("cancelNewContact").addEventListener("click", () => {
  document.getElementById("addContactModal").classList.add("hidden");
});

document.getElementById("addRowBtn").addEventListener("click", async () => {
    if (!currentSystem) {
        alert("לא נבחרה מערכת");
        return;
    }

    const title = prompt("שם השורה:");
    if (!title) {
        return;
    }

    const res = await fetch(`/api/add_row/${currentSystem}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title })
    });

    const j = await res.json();

    if (j.success) {
        // ריענון כפול ומפורש
        await renderRows(currentSystem); // 👈 ניהול מערכות
        await loadRows();                // 👈 מסך הבית

        showToast("השורה נוספה ✅");
    } else {
        alert("שגיאה בהוספה ❌");
    }
});

const rowsListBtn = document.getElementById("rowsListBtn");
const rowsListModal = document.getElementById("rowsListModal");
const closeRowsListModal = document.getElementById("closeRowsListModal");
const rowsListBody = document.getElementById("rowsListBody");

function openAccordionByTitle(title) {
  const accs = Array.from(document.querySelectorAll("#rowsContainer .accordion"));
  const target = accs.find(a => a.querySelector(".accordion-header span:nth-child(2)")?.textContent?.trim() === title);

  if (!target) return;

  // פתח את האקורדיון אם סגור
  target.classList.add("open");

  // גלילה אליו
  target.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function buildRowsList() {
  rowsListBody.innerHTML = "טוען...";
  try {
    const res = await fetch("/api/rows");
    const rows = await res.json();

    if (!rows.length) {
      rowsListBody.innerHTML = "<div style='opacity:.7;'>אין שורות</div>";
      return;
    }

rowsListBody.innerHTML = rows.map(r => `
  <button class="small addSubRowBtn"
          style="width:100%; margin-bottom:8px;"
          data-row-id="${r.id}">
    ➕ הוסף לשורה: ${r.title}
  </button>
`).join("");

rowsListBody.querySelectorAll(".addSubRowBtn").forEach(btn => {
  btn.addEventListener("click", async () => {
    const rowId = btn.dataset.rowId;
    const title = prompt("שם תת־שורה:");

    if (!title) return;

await fetch(`/api/add_row_item/${rowId}`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ title })
});

showToast("תת־שורה נוספה ✅");

// סגירת החלון
rowsListModal.classList.add("hidden");

// רענון
await loadRows();
if (currentSystem) {
  await renderRows(currentSystem);
}

  });
});

    // לחיצה על שורה -> פתח במסך הראשי
    rowsListBody.querySelectorAll("button[data-title]").forEach(btn => {
      btn.addEventListener("click", () => {
        const title = btn.getAttribute("data-title");
        rowsListModal.classList.add("hidden");
        openAccordionByTitle(title);
      });
    });

  } catch (e) {
    rowsListBody.innerHTML = "<div style='color:red;'>שגיאה בטעינה</div>";
  }
}

rowsListBtn.addEventListener("click", async () => {
  await buildRowsList();
  rowsListModal.classList.remove("hidden");
});

closeRowsListModal.addEventListener("click", () => {
  rowsListModal.classList.add("hidden");
});


});

