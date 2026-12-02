const adminApi = "../api/admin.php";
const statusLabels = {
  received: "รับคำสั่งซื้อแล้ว",
  preparing: "กำลังเตรียมอาหาร",
  delivering: "กำลังจัดส่ง",
  completed: "จัดส่งสำเร็จ"
};
let adminCsrfToken = "";
let adminOrders = [];

const escapeAdminHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

function showAdminMessage(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("is-error", isError);
}

async function adminRequest(options = {}) {
  const method = options.method || "GET";
  const headers = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") {
    if (!adminCsrfToken) {
      const state = await adminRequest();
      adminCsrfToken = state.csrfToken || "";
    }
    headers["X-CSRF-Token"] = adminCsrfToken;
  }

  let response;
  try {
    response = await fetch(adminApi, {
      method,
      headers,
      credentials: "same-origin",
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
  } catch (error) {
    throw new Error("เชื่อมต่อระบบไม่ได้ กรุณาเปิดเว็บไซต์ผ่าน Apache ใน XAMPP");
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error("เซิร์ฟเวอร์ไม่ได้ส่งข้อมูล API ที่ถูกต้อง กรุณาตรวจสอบ PHP และฐานข้อมูล");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("รูปแบบข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง");
  }
  if (!response.ok) throw new Error(payload.error || "ระบบทำรายการไม่สำเร็จ กรุณาลองใหม่");
  if (payload.csrfToken) adminCsrfToken = payload.csrfToken;
  return payload;
}

function formatAdminDate(value) {
  const date = new Date(String(value || "").replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("th-TH");
}

function renderAdminStats(stats) {
  const labels = [
    ["total", "คำสั่งซื้อทั้งหมด"],
    ["received", "รอรับรายการ"],
    ["preparing", "กำลังเตรียม"],
    ["delivering", "กำลังจัดส่ง"],
    ["completed", "จัดส่งสำเร็จ"],
    ["todayOrders", "ออเดอร์วันนี้"],
    ["todayValue", "มูลค่าออเดอร์วันนี้"]
  ];
  document.getElementById("adminStats").innerHTML = labels.map(([key, label]) => {
    const value = Number(stats[key] || 0).toLocaleString("th-TH");
    return `<article class="admin-stat-card"><span>${label}</span><strong>${key === "todayValue" ? `฿${value}` : value}</strong></article>`;
  }).join("");
}

function renderAdminOrders(orders, emptyMessage = "ยังไม่มีคำสั่งซื้อในระบบ") {
  const body = document.getElementById("adminOrdersBody");
  if (!orders.length) {
    body.innerHTML = `<tr><td colspan="5" class="admin-empty">${escapeAdminHtml(emptyMessage)}</td></tr>`;
    return;
  }
  body.innerHTML = orders.map(order => {
    const items = Array.isArray(order.items) ? order.items : [];
    const itemDetails = items.length
      ? `<ul class="admin-order-items-list">${items.map(item => {
        const quantity = Number(item.quantity || 0);
        const unitPrice = Number(item.unit_price || 0);
        return `<li><span>${escapeAdminHtml(item.name)} × ${quantity.toLocaleString("th-TH")}</span><strong>฿${(unitPrice * quantity).toLocaleString("th-TH")}</strong></li>`;
      }).join("")}</ul>`
      : '<p class="admin-order-items-empty">ไม่พบรายการเมนูของออเดอร์นี้</p>';

    return `
      <tr>
        <td><strong>${escapeAdminHtml(order.code)}</strong><small>${escapeAdminHtml(formatAdminDate(order.created_at))}</small></td>
        <td><strong>${escapeAdminHtml(order.customer_name)}</strong><small>${escapeAdminHtml(order.phone)}</small><small>${escapeAdminHtml(order.address)}</small></td>
        <td>฿${Number(order.total || 0).toLocaleString("th-TH")}<small>${escapeAdminHtml(order.payment_method)}</small></td>
        <td>${escapeAdminHtml(statusLabels[order.status] || order.status)}</td>
        <td><div class="admin-order-actions">
          <select aria-label="สถานะคำสั่งซื้อ ${escapeAdminHtml(order.code)}" data-order-status="${escapeAdminHtml(order.code)}">
            ${Object.entries(statusLabels).map(([status, label]) => `<option value="${status}" ${order.status === status ? "selected" : ""}>${label}</option>`).join("")}
          </select>
          <button class="btn primary" type="button" data-save-order="${escapeAdminHtml(order.code)}">บันทึก</button>
        </div></td>
      </tr>
      <tr class="admin-order-items-row">
        <td colspan="5"><strong>เมนูที่สั่ง</strong>${itemDetails}</td>
      </tr>
    `;
  }).join("");
}

function applyAdminOrderFilters() {
  const search = String(document.getElementById("adminOrderSearch").value || "").trim().toLocaleLowerCase();
  const status = document.getElementById("adminOrderStatusFilter").value;
  const date = document.getElementById("adminOrderDateFilter").value;
  const filteredOrders = adminOrders.filter(order => {
    const searchableText = [order.code, order.customer_name, order.phone]
      .map(value => String(value || "").toLocaleLowerCase())
      .join(" ");
    return (!search || searchableText.includes(search))
      && (!status || order.status === status)
      && (!date || String(order.created_at || "").slice(0, 10) === date);
  });
  renderAdminOrders(
    filteredOrders,
    adminOrders.length ? "ไม่พบออเดอร์ตามตัวกรองที่เลือก" : "ยังไม่มีคำสั่งซื้อในระบบ"
  );
  document.getElementById("adminOrderFilterSummary").textContent =
    `แสดง ${filteredOrders.length.toLocaleString("th-TH")} จาก ${adminOrders.length.toLocaleString("th-TH")} ออเดอร์ล่าสุด`;
}

const adminOrderSearch = document.getElementById("adminOrderSearch");
const adminOrderStatusFilter = document.getElementById("adminOrderStatusFilter");
const adminOrderDateFilter = document.getElementById("adminOrderDateFilter");
const clearAdminOrderFilters = document.getElementById("clearAdminOrderFilters");
if (adminOrderSearch) adminOrderSearch.addEventListener("input", applyAdminOrderFilters);
if (adminOrderStatusFilter) adminOrderStatusFilter.addEventListener("change", applyAdminOrderFilters);
if (adminOrderDateFilter) adminOrderDateFilter.addEventListener("change", applyAdminOrderFilters);
if (clearAdminOrderFilters) {
  clearAdminOrderFilters.addEventListener("click", () => {
    adminOrderSearch.value = "";
    adminOrderStatusFilter.value = "";
    adminOrderDateFilter.value = "";
    applyAdminOrderFilters();
  });
}

async function loadAdminDashboard() {
  const state = await adminRequest();
  if (!state.authenticated) {
    document.getElementById("adminLoginPanel").hidden = false;
    document.getElementById("adminDashboard").hidden = true;
    document.getElementById("adminSetupLink").hidden = !state.setupRequired;
    document.getElementById("adminResetLink").hidden = state.setupRequired;
    return;
  }
  document.getElementById("adminLoginPanel").hidden = true;
  document.getElementById("adminDashboard").hidden = false;
  document.getElementById("adminWelcome").textContent = state.admin.name;
  renderAdminStats(state.stats);
  adminOrders = state.orders;
  applyAdminOrderFilters();
}

const loginForm = document.getElementById("adminLoginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    try {
      const result = await adminRequest({
        method: "POST",
        body: {
          action: "login",
          pin: String(formData.get("pin") || "")
        }
      });
      loginForm.reset();
      showAdminMessage(document.getElementById("adminLoginMessage"), result.message);
      await loadAdminDashboard();
    } catch (error) {
      showAdminMessage(document.getElementById("adminLoginMessage"), error.message, true);
    }
  });
}

const setupForm = document.getElementById("adminSetupForm");
if (setupForm) {
  setupForm.addEventListener("submit", async event => {
    event.preventDefault();
    const formData = new FormData(setupForm);
    try {
      const result = await adminRequest({
        method: "POST",
        body: {
          action: "setup",
          pin: String(formData.get("pin") || ""),
          confirmPin: String(formData.get("confirmPin") || "")
        }
      });
      showAdminMessage(document.getElementById("adminSetupMessage"), result.message);
      location.href = "index.html";
    } catch (error) {
      showAdminMessage(document.getElementById("adminSetupMessage"), error.message, true);
    }
  });
  adminRequest().then(state => {
    if (!state.setupRequired) {
      setupForm.hidden = true;
      showAdminMessage(document.getElementById("adminSetupMessage"), "สร้างบัญชีแอดมินไปแล้ว กรุณาเข้าสู่ระบบ");
    }
  }).catch(error => showAdminMessage(document.getElementById("adminSetupMessage"), error.message, true));
}

const resetForm = document.getElementById("adminResetForm");
if (resetForm) {
  resetForm.addEventListener("submit", async event => {
    event.preventDefault();
    const formData = new FormData(resetForm);
    try {
      const result = await adminRequest({
        method: "POST",
        body: {
          action: "reset_pin",
          pin: String(formData.get("pin") || ""),
          confirmPin: String(formData.get("confirmPin") || "")
        }
      });
      showAdminMessage(document.getElementById("adminResetMessage"), result.message);
      location.href = "index.html";
    } catch (error) {
      showAdminMessage(document.getElementById("adminResetMessage"), error.message, true);
    }
  });
  adminRequest().then(state => {
    if (state.setupRequired) {
      resetForm.hidden = true;
      showAdminMessage(document.getElementById("adminResetMessage"), "ยังไม่มีบัญชีแอดมิน กรุณาตั้งค่าบัญชีครั้งแรก");
    }
  }).catch(error => showAdminMessage(document.getElementById("adminResetMessage"), error.message, true));
}

const logoutButton = document.getElementById("adminLogoutButton");
if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    try {
      await adminRequest({ method: "POST", body: { action: "logout" } });
      showAdminMessage(document.getElementById("adminDashboardMessage"), "");
      await loadAdminDashboard();
    } catch (error) {
      showAdminMessage(document.getElementById("adminDashboardMessage"), error.message, true);
    }
  });
}

const refreshButton = document.getElementById("refreshOrdersButton");
if (refreshButton) {
  refreshButton.addEventListener("click", async () => {
    try {
      await loadAdminDashboard();
      showAdminMessage(document.getElementById("adminDashboardMessage"), "รายการได้รับการอัปเดตแล้ว");
    } catch (error) {
      showAdminMessage(document.getElementById("adminDashboardMessage"), error.message, true);
    }
  });
}

const ordersBody = document.getElementById("adminOrdersBody");
if (ordersBody) {
  ordersBody.addEventListener("click", async event => {
    const button = event.target.closest("[data-save-order]");
    if (!button) return;
    const code = button.dataset.saveOrder;
    const statusControl = [...ordersBody.querySelectorAll("[data-order-status]")]
      .find(control => control.dataset.orderStatus === code);
    const status = statusControl ? statusControl.value : "";
    try {
      const result = await adminRequest({
        method: "POST",
        body: { action: "update_order_status", code, status }
      });
      showAdminMessage(document.getElementById("adminDashboardMessage"), result.message);
      await loadAdminDashboard();
    } catch (error) {
      showAdminMessage(document.getElementById("adminDashboardMessage"), error.message, true);
    }
  });
}

if (document.getElementById("adminLoginPanel")) {
  loadAdminDashboard().catch(error => showAdminMessage(document.getElementById("adminLoginMessage"), error.message, true));
}
