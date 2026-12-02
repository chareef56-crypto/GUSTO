// ข้อมูลเมนูชุดเดียว ใช้ร่วมกันทุกหน้า
const foods = [
  { id: 1, name: "พิซซ่ามาร์เกริต้า", desc: "มะเขือเทศ มอสซาเรลลาชีส และใบโหระพา", price: 229, cat: "main", image: "pizza-margherita" },
  { id: 2, name: "พาสต้าเพสโต้", desc: "เส้นพาสต้าเคล้าซอสโหระพาและพาร์เมซาน", price: 189, cat: "main", image: "pasta-pesto" },
  { id: 3, name: "สปาเกตตีคาโบนาร่า", desc: "เบคอนกรอบ ซอสครีม และพาร์เมซาน", price: 199, cat: "main", image: "spaghetti-carbonara" },
  { id: 4, name: "ลาซานญ่าเนื้อ", desc: "พาสต้าอบซอสเนื้อและชีสหลายชั้น", price: 239, cat: "main", image: "beef-lasagna" },
  { id: 5, name: "พาสต้าเพนเน่ครีมซอส", desc: "เพนเน่คลุกครีมซอสหอมสมุนไพรและมะเขือเทศ", price: 219, cat: "main", image: "penne-cream" },
  { id: 6, name: "สลัดผักสไตล์อิตาเลียน", desc: "ผักสด มะกอก มะเขือเทศ และน้ำสลัดหอมสมุนไพร", price: 149, cat: "snack", image: "italian-salad" },
  { id: 7, name: "ขนมปังอิตาเลียน", desc: "ขนมปังอบใหม่ เปลือกกรอบ เนื้อนุ่ม", price: 89, cat: "snack", image: "italian-bread" },
  { id: 8, name: "เลมอนโซดา", desc: "เลมอนสดซ่าหอม สดชื่น", price: 65, cat: "drink", image: "lemon-soda" },
  { id: 9, name: "อิตาเลียนโซดาซิตรัส", desc: "เครื่องดื่มซิตรัสเย็นสดชื่น เสิร์ฟพร้อมผลไม้", price: 69, cat: "drink", image: "italian-soda" },
  { id: 10, name: "ติรามิสุ", desc: "ขนมหวานอิตาเลียนกาแฟและมาสคาร์โปเน", price: 129, cat: "dessert", image: "tiramisu" },
  { id: 11, name: "พานาคอตตา", desc: "ครีมนุ่มละมุนเสิร์ฟพร้อมซอสเบอร์รี", price: 119, cat: "dessert", image: "panna-cotta" },
  { id: 12, name: "พิซซ่ามารินาร่า", desc: "มะเขือเทศ กระเทียม ออริกาโน และน้ำมันมะกอก", price: 199, cat: "main", image: "pizza-marinara" }
];

const storageKeys = {
  cart: "gustoCart",
  reservations: "gustoReservations",
  messages: "gustoMessages"
};
const money = amount => `฿${Number(amount || 0).toLocaleString("th-TH")}`;
const readStorage = (key, fallback) => {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    return Array.isArray(stored) ? stored : fallback;
  } catch (error) {
    console.error(`ไม่สามารถอ่านข้อมูล ${key} จาก localStorage ได้`, error);
    return fallback;
  }
};
let cart = readStorage(storageKeys.cart, []);

function saveCart() {
  localStorage.setItem(storageKeys.cart, JSON.stringify(cart));
}

function renderFoods(category = "all", query = "") {
  const grid = document.getElementById("foodGrid");
  if (!grid) return;
  const normalizedQuery = query.trim().toLocaleLowerCase("th");
  const featuredIds = grid.dataset.foodIds ? grid.dataset.foodIds.split(",").map(Number) : null;
  const displayedFoods = foods.filter(food =>
    (!featuredIds || featuredIds.includes(food.id)) &&
    (category === "all" || food.cat === category) &&
    (!normalizedQuery || `${food.name} ${food.desc}`.toLocaleLowerCase("th").includes(normalizedQuery))
  );
  grid.innerHTML = displayedFoods.length ? displayedFoods.map(food => `
    <article class="food-card">
      <img src="assets/images/${food.image}.jpg" alt="${food.name}" loading="lazy" onerror="this.onerror=null;this.src='assets/images/food-placeholder.jpg'">
      <div class="food-card-body">
        <h3>${food.name}</h3><p>${food.desc}</p>
        <div class="food-card-bottom"><span class="price">${money(food.price)}</span>
          <button class="add-btn" type="button" aria-label="เพิ่ม${food.name}ลงตะกร้า" data-add-food="${food.id}">+</button>
        </div>
      </div>
    </article>`).join("") : '<p class="empty">ไม่พบเมนูที่ตรงกับการค้นหา</p>';
}

function addToCart(id) {
  const food = foods.find(item => item.id === Number(id));
  if (!food) return;
  const item = cart.find(entry => entry.id === food.id);
  if (item) item.qty += 1;
  else cart.push({ ...food, qty: 1 });
  saveCart();
  renderCart();
}

function changeCartQuantity(id, amount) {
  const item = cart.find(entry => entry.id === Number(id));
  if (!item) return;
  item.qty += amount;
  if (item.qty <= 0) cart = cart.filter(entry => entry.id !== Number(id));
  saveCart();
  renderCart();
}

function removeFromCart(id) {
  cart = cart.filter(item => item.id !== Number(id));
  saveCart();
  renderCart();
}

function renderCart() {
  const itemCount = cart.reduce((total, item) => total + item.qty, 0);
  const subtotal = cart.reduce((total, item) => total + item.price * item.qty, 0);
  const delivery = subtotal === 0 || subtotal >= 500 ? 0 : 40;
  const countElement = document.getElementById("cartCount");
  const subtotalElement = document.getElementById("subtotal");
  const deliveryElement = document.getElementById("deliveryFee");
  const totalElement = document.getElementById("grandTotal");
  const itemsElement = document.getElementById("cartItems");
  if (countElement) countElement.textContent = itemCount;
  if (subtotalElement) subtotalElement.textContent = money(subtotal);
  if (deliveryElement) deliveryElement.textContent = delivery === 0 && subtotal >= 500 ? "ฟรี" : money(delivery);
  if (totalElement) totalElement.textContent = money(subtotal + delivery);
  if (itemsElement) {
    itemsElement.innerHTML = cart.length ? cart.map(item => `
      <article class="cart-row">
        <div><strong>${item.name}</strong><br><small>${money(item.price)} ต่อจาน</small></div>
        <div class="cart-row-actions">
          <button type="button" aria-label="ลด${item.name}" data-quantity="-1" data-food-id="${item.id}">−</button>
          <span>${item.qty}</span>
          <button type="button" aria-label="เพิ่ม${item.name}" data-quantity="1" data-food-id="${item.id}">+</button>
          <strong>${money(item.price * item.qty)}</strong>
          <button type="button" aria-label="ลบ${item.name}" data-remove-food="${item.id}">ลบ</button>
        </div>
      </article>`).join("") : '<p class="empty">ยังไม่มีสินค้าในตะกร้า เลือกเมนูที่ชอบได้เลย</p>';
  }
}

function showMessage(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("is-error", isError);
  element.setAttribute("role", "status");
}

let csrfToken = "";

async function readApiPayload(response) {
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error("เซิร์ฟเวอร์ไม่ได้ส่งข้อมูล API ที่ถูกต้อง กรุณาตรวจสอบการตั้งค่า PHP ใน XAMPP");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("รูปแบบข้อมูลจากเซิร์ฟเวอร์ไม่ถูกต้อง");
  }
  return payload;
}

async function loadAuthState() {
  let response;
  try {
    response = await fetch("api/auth.php", {
      headers: { Accept: "application/json" },
      credentials: "same-origin"
    });
  } catch (error) {
    throw new Error("เชื่อมต่อระบบไม่ได้ กรุณาเปิดเว็บไซต์ผ่าน Apache ใน XAMPP ที่ http://localhost/");
  }
  const payload = await readApiPayload(response);
  if (!response.ok) throw new Error(payload.error || "โหลดข้อมูลสมาชิกไม่สำเร็จ");
  csrfToken = payload.csrfToken || "";
  return payload;
}

async function apiRequest(url, options = {}) {
  const method = options.method || "GET";
  const headers = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") {
    if (!csrfToken) await loadAuthState();
    headers["X-CSRF-Token"] = csrfToken;
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      credentials: "same-origin",
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
  } catch (error) {
    throw new Error("เชื่อมต่อระบบไม่ได้ กรุณาเปิดเว็บไซต์ผ่าน Apache ใน XAMPP ที่ http://localhost/");
  }
  const payload = await readApiPayload(response);
  if (!response.ok) throw new Error(payload.error || "ระบบทำรายการไม่สำเร็จ กรุณาลองใหม่");
  if (payload.csrfToken) csrfToken = payload.csrfToken;
  return payload;
}

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

document.addEventListener("click", event => {
  const addButton = event.target.closest("[data-add-food]");
  const quantityButton = event.target.closest("[data-quantity]");
  const removeButton = event.target.closest("[data-remove-food]");
  if (addButton) addToCart(addButton.dataset.addFood);
  if (quantityButton) changeCartQuantity(quantityButton.dataset.foodId, Number(quantityButton.dataset.quantity));
  if (removeButton) removeFromCart(removeButton.dataset.removeFood);
});

const currentCategory = document.querySelector(".filter.active")?.dataset.filter || "all";
renderFoods(currentCategory);
renderCart();

const filters = document.getElementById("filters");
if (filters) {
  filters.addEventListener("click", event => {
    const button = event.target.closest(".filter");
    if (!button) return;
    filters.querySelectorAll(".filter").forEach(filter => filter.classList.toggle("active", filter === button));
    renderFoods(button.dataset.filter, document.getElementById("menuSearch")?.value || "");
  });
}
const menuSearch = document.getElementById("menuSearch");
if (menuSearch) menuSearch.addEventListener("input", () => renderFoods(
  document.querySelector(".filter.active")?.dataset.filter || "all", menuSearch.value
));
document.querySelectorAll("[data-scroll]").forEach(button => button.addEventListener("click", () => {
  const grid = button.closest(".section-heading")?.nextElementSibling;
  if (grid && grid.classList.contains("is-carousel")) {
    grid.scrollBy({ left: button.dataset.scroll === "right" ? 280 : -280, behavior: "smooth" });
  }
}));

const clearCart = document.getElementById("clearCart");
if (clearCart) clearCart.addEventListener("click", () => {
  cart = [];
  saveCart();
  renderCart();
});

const menuToggle = document.getElementById("menuToggle");
const mainNav = document.getElementById("mainNav");
if (menuToggle && mainNav) {
  menuToggle.addEventListener("click", () => {
    const isOpen = mainNav.classList.toggle("open");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });
  mainNav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
    mainNav.classList.remove("open");
    menuToggle.setAttribute("aria-expanded", "false");
  }));
  const currentPage = location.pathname.split("/").pop() || "index.html";
  mainNav.querySelectorAll("a").forEach(link => {
    if (new URL(link.href, location.href).pathname.split("/").pop() === currentPage) {
      link.setAttribute("aria-current", "page");
      link.classList.add("active");
      const more = link.closest(".nav-more");
      if (more) more.classList.add("active");
    }
  });
  document.querySelectorAll(".header-actions a").forEach(link => {
    if (new URL(link.href, location.href).pathname.split("/").pop() === currentPage) {
      link.setAttribute("aria-current", "page");
      link.classList.add("active");
    }
  });
}

const checkoutForm = document.getElementById("checkoutForm");
if (checkoutForm) {
  const checkoutAuthNotice = document.getElementById("checkoutAuthNotice");
  const paymentField = checkoutForm.elements.namedItem("payment");
  const bankTransferPayment = document.getElementById("bankTransferPayment");
  const syncBankTransferPayment = () => {
    if (paymentField && bankTransferPayment) {
      bankTransferPayment.hidden = paymentField.value !== "โอนเงินผ่านธนาคาร";
    }
  };
  if (paymentField) paymentField.addEventListener("change", syncBankTransferPayment);
  syncBankTransferPayment();

  loadAuthState().then(state => {
    if (checkoutAuthNotice) checkoutAuthNotice.hidden = Boolean(state.authenticated);
    if (state.authenticated && state.user) {
      const customerField = checkoutForm.elements.namedItem("customer");
      if (customerField && !customerField.value) customerField.value = state.user.name;
    }
  }).catch(error => showMessage(document.getElementById("checkoutMessage"), error.message, true));

  checkoutForm.addEventListener("submit", async event => {
    event.preventDefault();
    const message = document.getElementById("checkoutMessage");
    if (!cart.length) {
      showMessage(message, "กรุณาเลือกอาหารใส่ตะกร้าก่อนดำเนินการชำระเงิน", true);
      return;
    }
    try {
      const state = await loadAuthState();
      if (!state.authenticated) {
        if (checkoutAuthNotice) checkoutAuthNotice.hidden = false;
        showMessage(message, "กรุณาเข้าสู่ระบบก่อนยืนยันคำสั่งซื้อ", true);
        return;
      }

      const formData = new FormData(checkoutForm);
      const result = await apiRequest("api/orders.php", {
        method: "POST",
        body: {
          customer: String(formData.get("customer") || "").trim(),
          phone: String(formData.get("phone") || "").trim(),
          address: String(formData.get("address") || "").trim(),
          payment: formData.get("payment"),
          items: cart.map(({ id, qty }) => ({ id, qty }))
        }
      });
      const order = result.order;
      cart = [];
      saveCart();
      renderCart();
      checkoutForm.reset();
      syncBankTransferPayment();
      showMessage(message, `รับคำสั่งซื้อ ${order.code} แล้ว ยอดสุทธิ ${money(order.total)} ขอบคุณที่ใช้บริการ`);
      const confirmation = document.getElementById("orderConfirmation");
      if (confirmation) {
        confirmation.hidden = false;
        confirmation.innerHTML = `<h3>สั่งซื้อสำเร็จ</h3><p>รหัสคำสั่งซื้อ <strong>${escapeHtml(order.code)}</strong></p><p>ยอดชำระ ${money(order.total)}</p><a class="btn primary" href="tracking.html?code=${encodeURIComponent(order.code)}">ติดตามคำสั่งซื้อ</a> <a class="text-link" href="login.html">ดูประวัติการสั่งซื้อ</a>`;
      }
    } catch (error) {
      showMessage(message, error.message, true);
    }
  });
}

const trackForm = document.getElementById("trackForm");
if (trackForm) {
  const trackingResult = document.getElementById("trackingResult");
  const renderOrderStatus = async code => {
    const message = document.getElementById("trackMessage");
    const statuses = [
      ["received", "รับคำสั่งซื้อแล้ว"],
      ["preparing", "กำลังเตรียมอาหาร"],
      ["delivering", "กำลังจัดส่ง"],
      ["completed", "จัดส่งสำเร็จ"]
    ];
    try {
      const result = await apiRequest(`api/orders.php?code=${encodeURIComponent(code.trim())}`);
      const order = result.order;
      const currentStatus = statuses.findIndex(([status]) => status === order.status);
      showMessage(message, `พบคำสั่งซื้อ ${order.code}`);
      if (!trackingResult) return;
      trackingResult.hidden = false;
      trackingResult.innerHTML = `<h3>สถานะคำสั่งซื้อ ${escapeHtml(order.code)}</h3><ol class="status-timeline">${statuses.map(([status, label], index) => `<li class="${index <= currentStatus ? "completed" : ""}">${label}</li>`).join("")}</ol><p>ยอดรวม ${money(order.total)}</p>`;
    } catch (error) {
      showMessage(message, error.message, true);
      if (trackingResult) trackingResult.hidden = true;
    }
  };
  trackForm.addEventListener("submit", event => {
    event.preventDefault();
    renderOrderStatus(new FormData(trackForm).get("orderCode") || trackForm.querySelector("input").value);
  });
  const requestedCode = new URLSearchParams(location.search).get("code");
  if (requestedCode) {
    const input = trackForm.querySelector("input");
    if (input) input.value = requestedCode;
    renderOrderStatus(requestedCode);
  }
}

const reservationForm = document.getElementById("reservationForm");
const reservationDate = document.getElementById("reservationDate");
if (reservationDate) {
  const today = new Date();
  const localToday = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  reservationDate.min = localToday;
}
if (reservationForm) reservationForm.addEventListener("submit", event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(reservationForm));
  const reservations = readStorage(storageKeys.reservations, []);
  reservations.push({ ...data, createdAt: new Date().toISOString() });
  localStorage.setItem(storageKeys.reservations, JSON.stringify(reservations));
  location.href = "my-reservations.html";
});

const reservationList = document.getElementById("reservationList");
if (reservationList) {
  const reservations = readStorage(storageKeys.reservations, []);
  reservationList.innerHTML = reservations.length ? reservations.slice().reverse().map(reservation => {
    const date = new Date(`${reservation.date}T00:00:00`);
    const formattedDate = Number.isNaN(date.getTime())
      ? escapeHtml(reservation.date)
      : escapeHtml(date.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" }));
    return `
      <article class="reservation-card">
        <div class="reservation-card-header">
          <h2>${escapeHtml(reservation.name)}</h2>
          <span class="reservation-status">รอการยืนยันจากร้าน</span>
        </div>
        <p><strong>วันที่:</strong> ${formattedDate}</p>
        <p><strong>จำนวนคน:</strong> ${escapeHtml(reservation.guests)}</p>
        <p><strong>เบอร์โทรศัพท์:</strong> ${escapeHtml(reservation.phone)}</p>
        ${reservation.note ? `<p><strong>หมายเหตุ:</strong> ${escapeHtml(reservation.note)}</p>` : ""}
      </article>`;
  }).join("") : '<p class="empty">ยังไม่มีรายการจองโต๊ะ <a class="text-link" href="reservation.html">จองโต๊ะล่วงหน้า</a></p>';
}

const contactForm = document.getElementById("contactForm");
if (contactForm) contactForm.addEventListener("submit", event => {
  event.preventDefault();
  const messages = readStorage(storageKeys.messages, []);
  messages.push({ ...Object.fromEntries(new FormData(contactForm)), createdAt: new Date().toISOString() });
  localStorage.setItem(storageKeys.messages, JSON.stringify(messages));
  showMessage(document.getElementById("contactMessage"), "ส่งข้อความถึง GUSTO เรียบร้อยแล้ว ขอบคุณที่ติดต่อเรา");
  contactForm.reset();
});

const registerForm = document.getElementById("registerForm");
const loginForm = document.getElementById("loginForm");
const accountArea = document.getElementById("accountArea");
const memberPanel = document.getElementById("memberPanel");
const orderHistory = document.getElementById("orderHistory");
const orderStatusLabels = {
  received: "รับคำสั่งซื้อแล้ว",
  preparing: "กำลังเตรียมอาหาร",
  delivering: "กำลังจัดส่ง",
  completed: "จัดส่งสำเร็จ"
};

async function renderMemberPanel(user) {
  if (!memberPanel || !accountArea) return;
  accountArea.hidden = true;
  memberPanel.hidden = false;
  document.getElementById("memberWelcome").textContent = `${user.name} (${user.email})`;
  if (!orderHistory) return;
  orderHistory.textContent = "กำลังโหลดประวัติการสั่งซื้อ...";

  try {
    const result = await apiRequest("api/orders.php");
    if (!result.orders.length) {
      orderHistory.innerHTML = '<p class="empty">ยังไม่มีประวัติการสั่งซื้อ</p>';
      return;
    }
    orderHistory.innerHTML = result.orders.map(order => {
      const items = order.items.map(item => `${escapeHtml(item.name)} × ${item.qty}`).join("、");
      const date = new Date(String(order.createdAt).replace(" ", "T"));
      const dateLabel = Number.isNaN(date.getTime()) ? "" : date.toLocaleString("th-TH");
      return `<article class="order-history-card">
        <div class="order-history-heading"><strong>${escapeHtml(order.code)}</strong><span>${escapeHtml(orderStatusLabels[order.status] || "กำลังดำเนินการ")}</span></div>
        <p class="order-history-date">${escapeHtml(dateLabel)}</p>
        <p>${items}</p>
        <div class="order-history-footer"><strong>ยอดรวม ${money(order.total)}</strong><a class="text-link" href="tracking.html?code=${encodeURIComponent(order.code)}">ติดตามคำสั่งซื้อ</a></div>
      </article>`;
    }).join("");
  } catch (error) {
    orderHistory.textContent = error.message;
  }
}

async function refreshMemberPage() {
  if (!accountArea || !memberPanel) return;
  try {
    const state = await loadAuthState();
    if (state.authenticated && state.user) {
      await renderMemberPanel(state.user);
    } else {
      accountArea.hidden = false;
      memberPanel.hidden = true;
    }
  } catch (error) {
    accountArea.hidden = false;
    memberPanel.hidden = true;
    showMessage(document.getElementById("loginMessage"), error.message, true);
    showMessage(document.getElementById("registerMessage"), error.message, true);
  }
}

if (registerForm) registerForm.addEventListener("submit", async event => {
  event.preventDefault();
  const data = new FormData(registerForm);
  try {
    const result = await apiRequest("api/auth.php", {
      method: "POST",
      body: {
        action: "register",
        name: String(data.get("name") || "").trim(),
        email: String(data.get("email") || "").trim(),
        password: String(data.get("password") || "")
      }
    });
    showMessage(document.getElementById("registerMessage"), result.message);
    registerForm.reset();
    await renderMemberPanel(result.user);
  } catch (error) {
    showMessage(document.getElementById("registerMessage"), error.message, true);
  }
});

if (loginForm) loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  const data = new FormData(loginForm);
  try {
    const result = await apiRequest("api/auth.php", {
      method: "POST",
      body: {
        action: "login",
        email: String(data.get("email") || "").trim(),
        password: String(data.get("password") || "")
      }
    });
    showMessage(document.getElementById("loginMessage"), result.message);
    loginForm.reset();
    await renderMemberPanel(result.user);
  } catch (error) {
    showMessage(document.getElementById("loginMessage"), error.message, true);
  }
});

const passwordResetRequestForm = document.getElementById("passwordResetRequestForm");
if (passwordResetRequestForm) passwordResetRequestForm.addEventListener("submit", async event => {
  event.preventDefault();
  const formData = new FormData(passwordResetRequestForm);
  try {
    const result = await apiRequest("api/auth.php", {
      method: "POST",
      body: {
        action: "request_password_reset",
        email: String(formData.get("email") || "").trim()
      }
    });
    showMessage(document.getElementById("passwordResetRequestMessage"), result.message);
  } catch (error) {
    showMessage(document.getElementById("passwordResetRequestMessage"), error.message, true);
  }
});

const passwordResetForm = document.getElementById("passwordResetForm");
if (passwordResetForm) {
  const resetToken = new URLSearchParams(location.search).get("token") || "";
  const requestPanel = document.getElementById("passwordResetRequestPanel");
  const resetPanel = document.getElementById("passwordResetPanel");
  const loginLink = document.getElementById("passwordResetLoginLink");
  if (resetToken) {
    if (requestPanel) requestPanel.hidden = true;
    if (resetPanel) resetPanel.hidden = false;
  } else if (resetPanel) {
    resetPanel.hidden = true;
  }

  passwordResetForm.addEventListener("submit", async event => {
    event.preventDefault();
    const message = document.getElementById("passwordResetMessage");
    const formData = new FormData(passwordResetForm);
    const password = String(formData.get("password") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");
    if (password !== confirmPassword) {
      showMessage(message, "รหัสผ่านทั้งสองช่องไม่ตรงกัน", true);
      return;
    }

    try {
      const result = await apiRequest("api/auth.php", {
        method: "POST",
        body: {
          action: "reset_password",
          token: resetToken,
          password
        }
      });
      showMessage(message, result.message);
      passwordResetForm.hidden = true;
      if (loginLink) loginLink.hidden = false;
    } catch (error) {
      showMessage(message, error.message, true);
    }
  });
}

const logoutButton = document.getElementById("logoutButton");
if (logoutButton) logoutButton.addEventListener("click", async () => {
  try {
    await apiRequest("api/auth.php", { method: "POST", body: { action: "logout" } });
    memberPanel.hidden = true;
    accountArea.hidden = false;
  } catch (error) {
    showMessage(document.getElementById("loginMessage"), error.message, true);
  }
});

refreshMemberPage();
