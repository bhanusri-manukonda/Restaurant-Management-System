const state = {
  menu: [],
  tables: [],
  tableSummary: {},
  orders: [],
  reservations: [],
  feedback: [],
  feedbackStats: null,
  serviceRequests: [],
  info: null,
  dashboard: null,
  cart: [],
  appliedPromo: "",
  activeCategory: "All",
  activeManagerTab: "orders",
  ratings: {
    overall_rating: 5,
    food_rating: 5,
    service_rating: 5,
    ambience_rating: 5,
    cleanliness_rating: 5,
  },
};

const PROMO_RULES = {
  WELCOME10: { type: "percent", value: 10, min: 0, label: "10% welcome discount" },
  CHEF15: { type: "percent", value: 15, min: 50, label: "15% off orders $50+" },
  DESSERT5: { type: "flat", value: 5, min: 25, label: "$5 off orders $25+" },
};

const ORDER_STEPS = ["Received", "Preparing", "Plating", "Ready", "Served"];

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function money(val) {
  return `$${Number(val || 0).toFixed(2)}`;
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3800);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Request failed");
  }
  return data;
}

// ==================== NAVIGATION ====================
function switchTab(tabName) {
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${tabName}`);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (tabName === "manager") {
    loadManagerData();
  }
}

document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

document.querySelectorAll("[data-mtab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.activeManagerTab = btn.dataset.mtab;
    document.querySelectorAll("[data-mtab]").forEach((b) =>
      b.classList.toggle("active", b.dataset.mtab === state.activeManagerTab)
    );
    document.querySelectorAll(".manager-pane").forEach((p) =>
      p.classList.toggle("active", p.id === `mtab-${state.activeManagerTab}`)
    );
  });
});

// ==================== INITIALIZATION ====================
async function initApp() {
  const dateInput = document.getElementById("resDate");
  if (dateInput) {
    const today = new Date().toISOString().split("T")[0];
    dateInput.min = today;
    dateInput.value = today;
  }

  initStarPickers();
  bindEvents();
  await refreshAllData();
}

async function refreshAllData() {
  try {
    const [info, menuRes, tablesRes, ordersRes, resRes, fbRes, srRes, dashRes] =
      await Promise.all([
        api("/api/info"),
        api("/api/menu"),
        api("/api/tables"),
        api("/api/orders"),
        api("/api/reservations"),
        api("/api/feedback"),
        api("/api/service-requests"),
        api("/api/dashboard"),
      ]);

    state.info = info;
    state.menu = menuRes.items;
    state.tables = tablesRes.tables;
    state.tableSummary = tablesRes.summary;
    state.orders = ordersRes.orders;
    state.reservations = resRes.reservations;
    state.feedback = fbRes.feedback;
    state.feedbackStats = fbRes.stats;
    state.serviceRequests = srRes.requests;
    state.dashboard = dashRes;

    renderHeroStats();
    renderMenuGrid();
    populateDishDropdown();
    renderFloorAvailability();
    renderCustomerReservations();
    renderRecentOrderChips();
    renderCustomerServiceRequests();
    renderFeedbackSection();
    renderRestaurantInfo();
    renderManagerAll();

    if (state.orders.length > 0 && !document.getElementById("trackOrderInput").value) {
      trackOrderByCode(state.orders[0].order_code, true);
    }
  } catch (err) {
    showToast(`Failed to load data: ${err.message}`, "error");
  }
}

function renderHeroStats() {
  if (state.feedbackStats) {
    document.getElementById("heroRatingStat").textContent = `${state.feedbackStats.avg_overall.toFixed(1)} ★`;
  }
  if (state.tableSummary) {
    document.getElementById("heroTablesStat").textContent = `${state.tableSummary.available} Tables`;
  }
}

// ==================== MENU & FILTERING ====================
function getFilteredMenu() {
  const search = (document.getElementById("menuSearchInput").value || "").toLowerCase().trim();
  const dietary = document.getElementById("dietaryFilter").value;
  const sortBy = document.getElementById("menuSortSelect").value;

  let list = state.menu.filter((item) => {
    if (state.activeCategory !== "All" && item.category !== state.activeCategory) {
      return false;
    }
    if (dietary !== "All") {
      if (dietary === "Bestseller") {
        if (!item.is_bestseller) return false;
      } else if (!item.dietary_tags.includes(dietary)) {
        return false;
      }
    }
    if (search) {
      const hay = `${item.name} ${item.description} ${item.category} ${item.allergens} ${item.dietary_tags.join(" ")}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  if (sortBy === "price_asc") list.sort((a, b) => a.price - b.price);
  else if (sortBy === "price_desc") list.sort((a, b) => b.price - a.price);
  else if (sortBy === "prep_asc") list.sort((a, b) => a.prep_time_min - b.prep_time_min);
  else if (sortBy === "rating_desc") list.sort((a, b) => b.rating - a.rating);

  return list;
}

function renderMenuGrid() {
  const grid = document.getElementById("menuGrid");
  const items = getFilteredMenu();

  if (items.length === 0) {
    grid.innerHTML = `<div class="card"><p class="muted">No dishes match your search or dietary filter. Try clearing filters!</p></div>`;
    return;
  }

  grid.innerHTML = items
    .map((item) => {
      const topBadge = !item.is_available
        ? `<span class="tag-pill tag-danger">Sold Out Today</span>`
        : item.is_bestseller
        ? `<span class="tag-pill tag-gold">★ Bestseller</span>`
        : `<span class="tag-pill">${esc(item.category)}</span>`;

      const tagHtml = item.dietary_tags
        .slice(0, 3)
        .map((t) => `<span class="spec-chip">${esc(t)}</span>`)
        .join("");

      return `
      <article class="dish-card ${item.is_available ? "" : "sold-out"}">
        <div class="dish-img-wrap" onclick="openDishDetail(${item.id})">
          <img src="${esc(item.image_url)}" alt="${esc(item.name)}" loading="lazy" />
          <div class="dish-top-badges">
            ${topBadge}
            <span class="tag-pill tag-sage">★ ${Number(item.rating).toFixed(1)}</span>
          </div>
        </div>
        <div class="dish-body">
          <div class="dish-meta-line">
            <span>⏱ ${item.prep_time_min} min prep</span>
            <span>🔥 ${item.calories} kcal • Spice: ${esc(item.spice_level)}</span>
          </div>
          <div class="dish-title-row">
            <h4 onclick="openDishDetail(${item.id})">${esc(item.name)}</h4>
            <span class="dish-price">${money(item.price)}</span>
          </div>
          <p class="dish-desc">${esc(item.description)}</p>
          <div class="dish-specs">${tagHtml}</div>
          <p class="dish-allergen"><strong>Allergens:</strong> ${esc(item.allergens)}</p>
          <div class="dish-footer">
            <button class="btn btn-outline btn-sm" onclick="openDishDetail(${item.id})">Details</button>
            <button class="btn btn-primary btn-sm" style="flex:1" ${item.is_available ? "" : "disabled"} onclick="addToCart(${item.id})">
              ${item.is_available ? "+ Add to Order" : "Currently Unavailable"}
            </button>
          </div>
        </div>
      </article>`;
    })
    .join("");
}

function openDishDetail(id) {
  const item = state.menu.find((m) => m.id === id);
  if (!item) return;
  const content = document.getElementById("dishDetailContent");
  content.innerHTML = `
    <div class="modal-top-actions">
      <button class="icon-close" onclick="closeDishDetail()">✕</button>
    </div>
    <img src="${esc(item.image_url)}" alt="${esc(item.name)}" style="width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:12px;margin-bottom:1rem;" />
    <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;">
      <h3>${esc(item.name)}</h3>
      <strong style="font-size:1.3rem;color:var(--primary);">${money(item.price)}</strong>
    </div>
    <p class="muted" style="margin-top:0.5rem;">${esc(item.description)}</p>
    <div class="dish-specs" style="margin-top:0.9rem;">
      <span class="spec-chip">⏱ Prep: ${item.prep_time_min} min</span>
      <span class="spec-chip">🔥 ${item.calories} kcal</span>
      <span class="spec-chip">🌶️ Spice: ${esc(item.spice_level)}</span>
      ${item.dietary_tags.map((t) => `<span class="spec-chip">${esc(t)}</span>`).join("")}
    </div>
    <p class="small muted" style="margin-top:0.75rem;"><strong>Allergen Notice:</strong> ${esc(item.allergens)}</p>
    <div class="field top-gap">
      <label for="quickDishNote">Custom Kitchen / Spice Note</label>
      <input type="text" id="quickDishNote" placeholder="e.g., Extra crispy, dressing on the side, mild spice..." />
    </div>
    <div style="margin-top:1rem;display:flex;gap:0.6rem;">
      <button class="btn btn-primary btn-full" ${item.is_available ? "" : "disabled"} onclick="addToCart(${item.id}, document.getElementById('quickDishNote').value); closeDishDetail();">
        ${item.is_available ? `Add to Tray • ${money(item.price)}` : "Currently Sold Out"}
      </button>
    </div>
  `;
  document.getElementById("dishDetailModal").classList.add("open");
}

function closeDishDetail() {
  document.getElementById("dishDetailModal").classList.remove("open");
}

// Classic Printable Menu Card
function openClassicMenuCard() {
  const sheet = document.getElementById("classicMenuSheet");
  const categories = [...new Set(state.menu.map((i) => i.category))];
  const sections = categories
    .map((cat) => {
      const items = state.menu.filter((i) => i.category === cat);
      return `
      <div>
        <h4 class="classic-cat-title">${esc(cat)}</h4>
        ${items
          .map(
            (item) => `
          <div class="classic-menu-item">
            <div>
              <strong>${esc(item.name)}</strong>
              ${item.is_bestseller ? `<span class="tag-pill tag-gold" style="margin-left:6px;">Chef's Choice</span>` : ""}
              ${!item.is_available ? `<span class="tag-pill tag-danger" style="margin-left:6px;">Sold Out</span>` : ""}
              <p class="small muted">${esc(item.description)}</p>
              <p class="small muted"><em>${esc(item.dietary_tags.join(" • "))} | ${item.calories} kcal | Allergens: ${esc(item.allergens)}</em></p>
            </div>
            <strong style="color:var(--primary);white-space:nowrap;">${money(item.price)}</strong>
          </div>
        `
          )
          .join("")}
      </div>`;
    })
    .join("");

  sheet.innerHTML = `
    <div class="classic-menu-header">
      <span class="eyebrow">Seasonal Kitchen Menu Card</span>
      <h2>Saffron &amp; Ember</h2>
      <p class="muted">Wood-Fired Modern Bistro • 428 Mercer Courtyard • Chef Matteo Bellini</p>
    </div>
    ${sections}
    <p class="small muted" style="margin-top:1.5rem;text-align:center;border-top:1px solid #dfd3c0;padding-top:0.8rem;">
      Please inform your server of any allergies. A dedicated gluten-free prep station is available upon request.
    </p>
  `;
  document.getElementById("menuCardModal").classList.add("open");
}

// ==================== CART & ORDERING ====================
function addToCart(itemId, customNote = "") {
  const item = state.menu.find((m) => m.id === itemId);
  if (!item || !item.is_available) return;
  const existing = state.cart.find((c) => c.id === itemId && c.note === customNote);
  if (existing) {
    existing.qty += 1;
  } else {
    state.cart.push({
      id: item.id,
      name: item.name,
      price: item.price,
      qty: 1,
      note: customNote.trim(),
    });
  }
  renderCart();
  showToast(`Added "${item.name}" to your tray`, "success");
}

function updateCartQty(index, delta) {
  const entry = state.cart[index];
  if (!entry) return;
  entry.qty += delta;
  if (entry.qty <= 0) {
    state.cart.splice(index, 1);
  }
  renderCart();
}

function calculateCartTotals() {
  const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  let discount = 0;
  if (state.appliedPromo && PROMO_RULES[state.appliedPromo]) {
    const rule = PROMO_RULES[state.appliedPromo];
    if (subtotal >= rule.min) {
      discount = rule.type === "percent" ? subtotal * (rule.value / 100) : Math.min(subtotal, rule.value);
    }
  }
  const taxable = Math.max(0, subtotal - discount);
  const tax = taxable * 0.08;
  const tipPct = Number(document.getElementById("orderTipSelect").value || 0);
  const tip = subtotal * tipPct;
  const total = taxable + tax + tip;
  return { subtotal, discount, tax, tip, total };
}

function renderCart() {
  const count = state.cart.reduce((s, c) => s + c.qty, 0);
  document.getElementById("cartCount").textContent = count;

  const listEl = document.getElementById("cartItemsList");
  const checkoutEl = document.getElementById("checkoutForm");

  if (state.cart.length === 0) {
    listEl.innerHTML = `<div class="card"><p class="muted">Your order tray is empty. Add signature dishes from our menu!</p></div>`;
    checkoutEl.classList.add("hidden");
    return;
  }

  checkoutEl.classList.remove("hidden");
  listEl.innerHTML = state.cart
    .map(
      (entry, idx) => `
    <div class="cart-row">
      <div class="cart-row-top">
        <div>
          <strong>${esc(entry.name)}</strong>
          <div class="small muted">${money(entry.price)} each</div>
        </div>
        <div style="display:flex;align-items:center;gap:0.6rem;">
          <div class="qty-stepper">
            <button type="button" onclick="updateCartQty(${idx}, -1)">−</button>
            <span>${entry.qty}</span>
            <button type="button" onclick="updateCartQty(${idx}, 1)">+</button>
          </div>
          <strong>${money(entry.price * entry.qty)}</strong>
        </div>
      </div>
      <input
        class="cart-note-input"
        type="text"
        value="${esc(entry.note)}"
        placeholder="Add kitchen note (e.g. no onions, extra sauce)..."
        onchange="state.cart[${idx}].note = this.value"
      />
    </div>`
    )
    .join("");

  const totals = calculateCartTotals();
  document.getElementById("cartTotalsBox").innerHTML = `
    <div class="receipt-line"><span>Subtotal</span><span>${money(totals.subtotal)}</span></div>
    ${totals.discount > 0 ? `<div class="receipt-line" style="color:var(--sage);"><span>Promo (${esc(state.appliedPromo)})</span><span>−${money(totals.discount)}</span></div>` : ""}
    <div class="receipt-line"><span>Tax (8%)</span><span>${money(totals.tax)}</span></div>
    <div class="receipt-line"><span>Staff Tip</span><span>${money(totals.tip)}</span></div>
    <div class="receipt-line receipt-total"><span>Total</span><span>${money(totals.total)}</span></div>
  `;
}

// ==================== RESERVATIONS & TABLES ====================
function renderFloorAvailability() {
  const grid = document.getElementById("customerFloorGrid");
  const s = state.tableSummary;
  document.getElementById("floorSummaryLabel").textContent =
    `${s.available || 0} Available • ${s.occupied || 0} Occupied • ${s.reserved || 0} Reserved`;

  grid.innerHTML = state.tables
    .map(
      (t) => `
    <div class="table-tile status-${esc(t.status)}">
      <strong>${esc(t.table_number)} • ${t.capacity} Seats</strong>
      <span>${esc(t.zone)}</span>
      <span style="font-weight:700;margin-top:4px;">${esc(t.status)}</span>
    </div>`
    )
    .join("");
}

function renderCustomerReservations() {
  const list = document.getElementById("customerReservationsList");
  const upcoming = state.reservations.slice(0, 5);
  if (upcoming.length === 0) {
    list.innerHTML = `<p class="muted small">No upcoming reservations yet.</p>`;
    return;
  }
  list.innerHTML = upcoming
    .map(
      (r) => `
    <div class="compact-item">
      <div>
        <strong>${esc(r.guest_name)}</strong> <span class="small muted">(${esc(r.booking_code)})</span>
        <div class="small muted">${esc(r.res_date)} at ${esc(r.res_time)} • ${r.party_size} guests • ${esc(r.zone_preference)}</div>
      </div>
      <span class="tag-pill ${r.status === "Confirmed" ? "tag-sage" : "tag-amber"}">${esc(r.status)}</span>
    </div>`
    )
    .join("");
}

// ==================== ORDER TRACKER & TABLE CONCIERGE ====================
function renderRecentOrderChips() {
  const box = document.getElementById("recentOrderChips");
  box.innerHTML = state.orders
    .slice(0, 5)
    .map(
      (o) =>
        `<button type="button" class="code-chip" onclick="trackOrderByCode('${esc(o.order_code)}')">${esc(o.order_code)} (${esc(o.status)})</button>`
    )
    .join("");
}

async function trackOrderByCode(code, silent = false) {
  if (!code) return;
  document.getElementById("trackOrderInput").value = code;
  const resultEl = document.getElementById("orderTrackerResult");
  try {
    const { order } = await api(`/api/orders/${encodeURIComponent(code)}`);
    const currentIdx = ORDER_STEPS.indexOf(order.status);

    const stepperHtml = ORDER_STEPS.map((step, i) => {
      let cls = "step-node";
      if (i < currentIdx) cls += " done";
      else if (i === currentIdx) cls += " current";
      return `<div class="${cls}">${esc(step)}</div>`;
    }).join("");

    resultEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">
        <div>
          <strong>Order ${esc(order.order_code)}</strong> • ${esc(order.customer_name)}
          <div class="small muted">${esc(order.order_type)} ${order.table_number ? `• Table ${esc(order.table_number)}` : ""} • Placed ${esc(order.created_at)}</div>
        </div>
        <span class="tag-pill tag-gold">${esc(order.status)}</span>
      </div>
      <div class="stepper">${stepperHtml}</div>
      <div class="receipt-box">
        ${order.items
          .map(
            (i) => `
          <div class="receipt-line">
            <span>${i.qty}× ${esc(i.name)} ${i.note ? `<em class="muted">(${esc(i.note)})</em>` : ""}</span>
            <span>${money(i.price * i.qty)}</span>
          </div>`
          )
          .join("")}
        <div class="receipt-line" style="border-top:1px solid var(--border);margin-top:0.4rem;padding-top:0.4rem;">
          <span>Subtotal</span><span>${money(order.subtotal)}</span>
        </div>
        ${order.discount > 0 ? `<div class="receipt-line" style="color:var(--sage);"><span>Promo (${esc(order.promo_code)})</span><span>−${money(order.discount)}</span></div>` : ""}
        <div class="receipt-line"><span>Tax</span><span>${money(order.tax)}</span></div>
        <div class="receipt-line"><span>Tip</span><span>${money(order.tip)}</span></div>
        <div class="receipt-line receipt-total"><span>Total Paid / Due</span><span>${money(order.total)}</span></div>
        ${order.special_instructions ? `<p class="small muted" style="margin-top:0.5rem;"><strong>Note:</strong> ${esc(order.special_instructions)}</p>` : ""}
      </div>
    `;
  } catch (err) {
    if (!silent) {
      resultEl.innerHTML = `<p class="small" style="color:var(--danger);">${esc(err.message)}</p>`;
    }
  }
}

async function sendQuickService(requestType) {
  const tableNumber = document.getElementById("conciergeTableSelect").value;
  const notes = document.getElementById("conciergeCustomNote").value.trim();
  try {
    await api("/api/service-requests", {
      method: "POST",
      body: JSON.stringify({ table_number: tableNumber, request_type: requestType, notes }),
    });
    document.getElementById("conciergeCustomNote").value = "";
    showToast(`Table ${tableNumber}: "${requestType}" sent to staff!`, "success");
    await refreshAllData();
  } catch (err) {
    showToast(err.message, "error");
  }
}

function renderCustomerServiceRequests() {
  const el = document.getElementById("customerServiceRequests");
  const list = state.serviceRequests.slice(0, 5);
  if (list.length === 0) {
    el.innerHTML = `<p class="muted small">No recent requests.</p>`;
    return;
  }
  el.innerHTML = list
    .map(
      (r) => `
    <div class="compact-item">
      <div>
        <strong>Table ${esc(r.table_number)} — ${esc(r.request_type)}</strong>
        ${r.notes ? `<div class="small muted">${esc(r.notes)}</div>` : ""}
      </div>
      <span class="tag-pill ${r.status === "Resolved" ? "tag-sage" : "tag-amber"}">${esc(r.status)}</span>
    </div>`
    )
    .join("");
}

// ==================== FEEDBACK & SATISFACTION ====================
function initStarPickers() {
  document.querySelectorAll(".star-group").forEach((group) => {
    const field = group.dataset.field;
    const renderStars = (val) => {
      group.innerHTML = [1, 2, 3, 4, 5]
        .map(
          (n) =>
            `<button type="button" class="star-btn ${n <= val ? "active" : ""}" data-val="${n}" aria-label="${n} stars">★</button>`
        )
        .join("");
      group.querySelectorAll(".star-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const picked = Number(btn.dataset.val);
          state.ratings[field] = picked;
          renderStars(picked);
        });
      });
    };
    renderStars(state.ratings[field] || 5);
  });
}

function populateDishDropdown() {
  const select = document.getElementById("fbFavoriteDish");
  const current = select.value;
  select.innerHTML = `<option value="">Select a dish (optional)</option>` +
    state.menu.map((m) => `<option value="${esc(m.name)}">${esc(m.name)}</option>`).join("");
  if (current) select.value = current;
}

function renderFeedbackSection() {
  const stats = state.feedbackStats;
  if (stats) {
    const bars = [
      { label: "Food Quality & Flavor", val: stats.avg_food },
      { label: "Hospitality & Speed", val: stats.avg_service },
      { label: "Ambience & Comfort", val: stats.avg_ambience },
      { label: "Cleanliness & Hygiene", val: stats.avg_cleanliness },
    ];
    document.getElementById("feedbackScorecard").innerHTML = `
      <div class="score-hero-card">
        <span class="small" style="opacity:0.8;">Overall Guest Rating</span>
        <div class="big-score">${stats.avg_overall.toFixed(1)}</div>
        <p style="margin-top:0.4rem;">Based on <strong>${stats.count}</strong> verified reviews</p>
        <p class="small" style="margin-top:0.65rem;color:#b8f3cf;">👍 ${stats.recommend_pct}% of guests recommend dining with us</p>
      </div>
      <div class="score-bars-card">
        ${bars
          .map(
            (b) => `
          <div class="bar-item">
            <label><span>${b.label}</span><span>${b.val.toFixed(1)} / 5.0</span></label>
            <div class="bar-track"><div class="bar-fill" style="width:${(b.val / 5) * 100}%"></div></div>
          </div>`
          )
          .join("")}
      </div>
    `;
  }

  const feed = document.getElementById("reviewsFeed");
  feed.innerHTML = state.feedback
    .map(
      (f) => `
    <article class="review-card">
      <div class="review-top">
        <div>
          <strong>${esc(f.title)}</strong>
          <div class="small muted">by ${esc(f.guest_name)} • ${esc(f.visit_type)} • ${esc(f.created_at)}</div>
        </div>
        <span class="review-stars">${"★".repeat(f.overall_rating)}${"☆".repeat(5 - f.overall_rating)}</span>
      </div>
      <div class="review-subscores">
        <span>Food: ${f.food_rating}/5</span> •
        <span>Service: ${f.service_rating}/5</span> •
        <span>Ambience: ${f.ambience_rating}/5</span> •
        <span>Cleanliness: ${f.cleanliness_rating}/5</span>
        ${f.favorite_dish ? `• <span class="tag-pill tag-gold">Loved: ${esc(f.favorite_dish)}</span>` : ""}
      </div>
      <p style="font-size:0.92rem;">${esc(f.comment)}</p>
      ${
        f.manager_reply
          ? `<div class="manager-reply-box"><strong>Manager Response:</strong> ${esc(f.manager_reply)}</div>`
          : ""
      }
    </article>`
    )
    .join("");
}

// ==================== RESTAURANT DETAILS & STORY ====================
function renderRestaurantInfo() {
  if (!state.info) return;
  const info = state.info;
  document.getElementById("restaurantInfoContainer").innerHTML = `
    <div class="section-header-row">
      <div>
        <span class="eyebrow">Our Craft &amp; Customer Promise</span>
        <h3>About ${esc(info.name)}</h3>
        <p class="muted">${esc(info.tagline)} • Serving since ${esc(info.established)}</p>
      </div>
    </div>

    <div class="card" style="background:linear-gradient(120deg, #fff, #fbf3e6);">
      <h4>Chef’s Hospitality Promise — ${esc(info.chef_name)}</h4>
      <p style="margin-top:0.6rem;max-width:75ch;">${esc(info.chef_note)}</p>
    </div>

    <div class="info-grid">
      <div class="card">
        <h4>📍 Location &amp; Opening Hours</h4>
        <p class="muted small" style="margin-top:0.4rem;">${esc(info.address)}</p>
        <p class="muted small">📞 ${esc(info.phone)} • ✉️ ${esc(info.email)}</p>
        <div class="amenity-list">
          ${info.hours
            .map(
              (h) => `
            <div class="amenity-row">
              <strong>${esc(h.days)}</strong>
              <span class="muted">${esc(h.time)}</span>
            </div>`
            )
            .join("")}
        </div>
      </div>

      <div class="card">
        <h4>✨ Guest Comfort &amp; Quality Standards</h4>
        <div class="amenity-list">
          ${info.amenities
            .map(
              (a) => `
            <div class="amenity-row">
              <strong>${esc(a.title)}</strong>
              <span class="muted" style="text-align:right;">${esc(a.value)}</span>
            </div>`
            )
            .join("")}
        </div>
      </div>

      <div class="card">
        <h4>🎟️ Active Dining Offers &amp; Promos</h4>
        <p class="small muted" style="margin-top:0.35rem;">Apply any code inside your Order Tray at checkout:</p>
        <div class="amenity-list">
          ${info.promos
            .map(
              (p) => `
            <div class="amenity-row">
              <code style="background:var(--primary-soft);color:var(--primary);padding:0.2rem 0.55rem;border-radius:6px;font-weight:700;">${esc(p.code)}</code>
              <span class="muted" style="text-align:right;">${esc(p.description)}</span>
            </div>`
            )
            .join("")}
        </div>
      </div>
    </div>
  `;
}

// ==================== MANAGER DASHBOARD ====================
async function loadManagerData() {
  await refreshAllData();
}

function renderManagerAll() {
  if (!state.dashboard) return;
  const d = state.dashboard;
  document.getElementById("managerKpis").innerHTML = `
    <div class="kpi-card"><span>Total Revenue</span><strong>${money(d.total_revenue)}</strong></div>
    <div class="kpi-card"><span>Active Kitchen Orders</span><strong>${d.active_orders}</strong></div>
    <div class="kpi-card"><span>Open Service Bells</span><strong style="color:${d.open_service_requests > 0 ? "var(--primary)" : "var(--sage)"};">${d.open_service_requests}</strong></div>
    <div class="kpi-card"><span>Available Tables</span><strong>${d.available_tables} / ${d.total_tables}</strong></div>
    <div class="kpi-card"><span>Upcoming Reservations</span><strong>${d.confirmed_reservations}</strong></div>
    <div class="kpi-card"><span>Guest Rating (${d.review_count})</span><strong>${d.avg_rating.toFixed(1)} ★</strong></div>
  `;

  renderManagerOrders();
  renderManagerTables();
  renderManagerMenu();
  renderManagerServiceRequests();
  renderManagerReservations();
  renderManagerReviews();
}

function renderManagerOrders() {
  const el = document.getElementById("mtab-orders");
  el.innerHTML = `<div class="kds-grid">${state.orders
    .map((o) => {
      const nextIdx = ORDER_STEPS.indexOf(o.status) + 1;
      const nextStatus = nextIdx < ORDER_STEPS.length ? ORDER_STEPS[nextIdx] : null;
      return `
      <div class="kds-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${esc(o.order_code)} • ${esc(o.customer_name)}</strong>
          <span class="tag-pill ${o.status === "Served" ? "tag-sage" : "tag-gold"}">${esc(o.status)}</span>
        </div>
        <div class="small muted">${esc(o.order_type)} ${o.table_number ? `• Table ${esc(o.table_number)}` : ""} • ${money(o.total)}</div>
        <ul style="margin:0.7rem 0;padding-left:1.1rem;font-size:0.86rem;">
          ${o.items.map((i) => `<li>${i.qty}× ${esc(i.name)} ${i.note ? `<em class="muted">(${esc(i.note)})</em>` : ""}</li>`).join("")}
        </ul>
        ${o.special_instructions ? `<p class="small" style="color:var(--primary);">Note: ${esc(o.special_instructions)}</p>` : ""}
        <div style="display:flex;gap:0.5rem;margin-top:0.75rem;flex-wrap:wrap;">
          ${nextStatus ? `<button class="btn btn-primary btn-sm" onclick="updateOrderStatus(${o.id}, '${nextStatus}')">Advance → ${nextStatus}</button>` : `<span class="small muted">✓ Completed</span>`}
        </div>
      </div>`;
    })
    .join("")}</div>`;
}

function renderManagerTables() {
  const el = document.getElementById("mtab-tables");
  el.innerHTML = `<div class="floor-grid">${state.tables
    .map(
      (t) => `
    <div class="card" style="padding:0.9rem;">
      <strong>${esc(t.table_number)} (${t.capacity} seats)</strong>
      <div class="small muted">${esc(t.zone)}</div>
      <div style="margin:0.5rem 0;">
        <span class="tag-pill ${t.status === "Available" ? "tag-sage" : t.status === "Occupied" ? "tag-danger" : "tag-amber"}">${esc(t.status)}</span>
      </div>
      <select onchange="updateTableStatus(${t.id}, this.value)" style="width:100%;padding:0.35rem;border-radius:6px;border:1px solid var(--border);">
        <option value="Available" ${t.status === "Available" ? "selected" : ""}>Available</option>
        <option value="Occupied" ${t.status === "Occupied" ? "selected" : ""}>Occupied</option>
        <option value="Reserved" ${t.status === "Reserved" ? "selected" : ""}>Reserved</option>
      </select>
    </div>`
    )
    .join("")}</div>`;
}

function renderManagerMenu() {
  const el = document.getElementById("mtab-menu");
  el.innerHTML = `
    <div class="two-col-layout">
      <div class="card">
        <h4>Menu Inventory &amp; Stock Control</h4>
        <div class="compact-list">
          ${state.menu
            .map(
              (m) => `
            <div class="compact-item">
              <div>
                <strong>${esc(m.name)}</strong> (${money(m.price)})
                <div class="small muted">${esc(m.category)} • ${m.prep_time_min} min</div>
              </div>
              <div style="display:flex;gap:0.4rem;align-items:center;">
                <button class="btn btn-sm ${m.is_available ? "btn-sage" : "btn-outline"}" onclick="toggleMenuStock(${m.id}, ${!m.is_available})">
                  ${m.is_available ? "In Stock" : "Sold Out"}
                </button>
                <button class="btn btn-sm btn-danger-soft" onclick="deleteMenuItem(${m.id})">Delete</button>
              </div>
            </div>`
            )
            .join("")}
        </div>
      </div>

      <div class="card">
        <h4>Add New Signature Dish</h4>
        <form id="addDishForm" class="styled-form" onsubmit="submitNewDish(event)">
          <div class="field"><label>Dish Name *</label><input id="newDishName" required placeholder="e.g., Wood-Fired Garlic Flatbread" /></div>
          <div class="form-row">
            <div class="field">
              <label>Category *</label>
              <select id="newDishCategory">
                <option>Starters</option>
                <option>Wood-Fired</option>
                <option>Mains &amp; Pasta</option>
                <option>Bowls &amp; Salads</option>
                <option>Desserts</option>
                <option>Beverages</option>
              </select>
            </div>
            <div class="field"><label>Price ($) *</label><input id="newDishPrice" type="number" step="0.5" min="1" required value="16.00" /></div>
          </div>
          <div class="form-row">
            <div class="field"><label>Prep Time (min)</label><input id="newDishPrep" type="number" min="2" value="14" /></div>
            <div class="field"><label>Calories</label><input id="newDishCal" type="number" min="0" value="420" /></div>
          </div>
          <div class="form-row">
            <div class="field"><label>Dietary Tags (comma-separated)</label><input id="newDishTags" placeholder="Vegetarian, Chef's Special" /></div>
            <div class="field"><label>Allergens</label><input id="newDishAllergens" value="None" /></div>
          </div>
          <div class="field">
            <label>Dish Image</label>
            <select id="newDishImage">
              <option value="/static/images/dish-burrata-bruschetta.jpg">Burrata Bruschetta Photo</option>
              <option value="/static/images/dish-truffle-tagliatelle.svg">Truffle Pasta Illustration</option>
              <option value="/static/images/dish-saffron-salmon.svg">Saffron Salmon Illustration</option>
              <option value="/static/images/dish-woodfired-pizza.svg">Wood-Fired Pizza Illustration</option>
              <option value="/static/images/dish-harvest-bowl.svg">Harvest Grain Bowl Illustration</option>
              <option value="/static/images/dish-lava-cake.jpg">Chocolate Lava Cake Photo</option>
              <option value="/static/images/dish-berry-spritz.jpg">Berry Craft Spritz Photo</option>
              <option value="/static/images/dish-calamari.svg">Crispy Calamari Illustration</option>
              <option value="/static/images/dish-herb-chicken.svg">Herb Chicken Illustration</option>
              <option value="/static/images/dish-tiramisu.svg">Espresso Tiramisu Illustration</option>
            </select>
          </div>
          <div class="field"><label>Description *</label><textarea id="newDishDesc" rows="2" required placeholder="Describe ingredients and flavor notes..."></textarea></div>
          <button type="submit" class="btn btn-primary btn-full">+ Publish Dish to Menu</button>
        </form>
      </div>
    </div>
  `;
}

function renderManagerServiceRequests() {
  const el = document.getElementById("mtab-requests");
  el.innerHTML = `<div class="card"><h4>Live Table Service Requests</h4><div class="compact-list">${state.serviceRequests
    .map(
      (r) => `
    <div class="compact-item">
      <div>
        <strong>Table ${esc(r.table_number)} — ${esc(r.request_type)}</strong>
        <div class="small muted">${esc(r.notes || "No extra notes")} • ${esc(r.created_at)}</div>
      </div>
      ${
        r.status === "Open"
          ? `<button class="btn btn-sage btn-sm" onclick="resolveServiceRequest(${r.id})">✓ Mark Resolved</button>`
          : `<span class="tag-pill tag-sage">Resolved</span>`
      }
    </div>`
    )
    .join("")}</div></div>`;
}

function renderManagerReservations() {
  const el = document.getElementById("mtab-reservations");
  el.innerHTML = `<div class="card"><h4>All Guest Reservations</h4><div class="compact-list">${state.reservations
    .map(
      (r) => `
    <div class="compact-item">
      <div>
        <strong>${esc(r.guest_name)}</strong> (${esc(r.booking_code)}) — ${r.party_size} guests
        <div class="small muted">${esc(r.res_date)} at ${esc(r.res_time)} • ${esc(r.zone_preference)} • ${esc(r.occasion)} • 📞 ${esc(r.guest_phone)}</div>
        ${r.special_requests ? `<div class="small" style="color:var(--primary);">Note: ${esc(r.special_requests)}</div>` : ""}
      </div>
      <select onchange="updateReservationStatus(${r.id}, this.value)" style="padding:0.4rem;border-radius:6px;border:1px solid var(--border);">
        <option value="Confirmed" ${r.status === "Confirmed" ? "selected" : ""}>Confirmed</option>
        <option value="Seated" ${r.status === "Seated" ? "selected" : ""}>Seated</option>
        <option value="Completed" ${r.status === "Completed" ? "selected" : ""}>Completed</option>
        <option value="Cancelled" ${r.status === "Cancelled" ? "selected" : ""}>Cancelled</option>
      </select>
    </div>`
    )
    .join("")}</div></div>`;
}

function renderManagerReviews() {
  const el = document.getElementById("mtab-reviews");
  el.innerHTML = `<div class="card"><h4>Respond to Guest Feedback</h4><div class="reviews-feed">${state.feedback
    .map(
      (f) => `
    <div class="review-card">
      <div class="review-top">
        <strong>${esc(f.title)} (${f.overall_rating}★) — ${esc(f.guest_name)}</strong>
        <span class="small muted">${esc(f.created_at)}</span>
      </div>
      <p class="small" style="margin:0.4rem 0;">${esc(f.comment)}</p>
      <div style="display:flex;gap:0.5rem;margin-top:0.5rem;">
        <input type="text" id="replyInput-${f.id}" value="${esc(f.manager_reply)}" placeholder="Write official hospitality response..." style="flex:1;padding:0.45rem 0.7rem;border:1px solid var(--border);border-radius:6px;" />
        <button class="btn btn-primary btn-sm" onclick="postManagerReply(${f.id})">Save Reply</button>
      </div>
    </div>`
    )
    .join("")}</div></div>`;
}

// ==================== MANAGER & FORM ACTIONS ====================
async function updateOrderStatus(id, status) {
  try {
    await api(`/api/orders/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    showToast(`Order moved to ${status}`, "success");
    await refreshAllData();
  } catch (e) { showToast(e.message, "error"); }
}

async function updateTableStatus(id, status) {
  try {
    await api(`/api/tables/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    showToast(`Table status updated to ${status}`, "success");
    await refreshAllData();
  } catch (e) { showToast(e.message, "error"); }
}

async function toggleMenuStock(id, isAvailable) {
  try {
    await api(`/api/menu/${id}`, { method: "PATCH", body: JSON.stringify({ is_available: isAvailable }) });
    showToast(isAvailable ? "Dish marked In Stock" : "Dish marked Sold Out", "success");
    await refreshAllData();
  } catch (e) { showToast(e.message, "error"); }
}

async function deleteMenuItem(id) {
  try {
    await api(`/api/menu/${id}`, { method: "DELETE" });
    showToast("Dish removed from menu", "success");
    await refreshAllData();
  } catch (e) { showToast(e.message, "error"); }
}

async function submitNewDish(e) {
  e.preventDefault();
  try {
    await api("/api/menu", {
      method: "POST",
      body: JSON.stringify({
        name: document.getElementById("newDishName").value,
        category: document.getElementById("newDishCategory").value,
        price: Number(document.getElementById("newDishPrice").value),
        prep_time_min: Number(document.getElementById("newDishPrep").value),
        calories: Number(document.getElementById("newDishCal").value),
        dietary_tags: document.getElementById("newDishTags").value,
        allergens: document.getElementById("newDishAllergens").value,
        image_url: document.getElementById("newDishImage").value,
        description: document.getElementById("newDishDesc").value,
      }),
    });
    showToast("New dish published to live menu!", "success");
    e.target.reset();
    await refreshAllData();
  } catch (err) { showToast(err.message, "error"); }
}

async function resolveServiceRequest(id) {
  try {
    await api(`/api/service-requests/${id}`, { method: "PATCH", body: JSON.stringify({ status: "Resolved" }) });
    showToast("Service alert resolved", "success");
    await refreshAllData();
  } catch (e) { showToast(e.message, "error"); }
}

async function updateReservationStatus(id, status) {
  try {
    await api(`/api/reservations/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    showToast(`Reservation updated to ${status}`, "success");
    await refreshAllData();
  } catch (e) { showToast(e.message, "error"); }
}

async function postManagerReply(fbId) {
  const reply = document.getElementById(`replyInput-${fbId}`).value.trim();
  try {
    await api(`/api/feedback/${fbId}`, { method: "PATCH", body: JSON.stringify({ manager_reply: reply }) });
    showToast("Manager reply published!", "success");
    await refreshAllData();
  } catch (e) { showToast(e.message, "error"); }
}

// ==================== EVENT BINDINGS ====================
function bindEvents() {
  // Category pills
  document.querySelectorAll("#categoryPills .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.activeCategory = pill.dataset.category;
      document.querySelectorAll("#categoryPills .pill").forEach((p) =>
        p.classList.toggle("active", p.dataset.category === state.activeCategory)
      );
      renderMenuGrid();
    });
  });

  document.getElementById("menuSearchInput").addEventListener("input", renderMenuGrid);
  document.getElementById("dietaryFilter").addEventListener("change", renderMenuGrid);
  document.getElementById("menuSortSelect").addEventListener("change", renderMenuGrid);

  // Cart drawer
  const openCart = () => { renderCart(); document.getElementById("cartDrawer").classList.add("open"); };
  const closeCart = () => document.getElementById("cartDrawer").classList.remove("open");
  document.getElementById("openCartBtn").addEventListener("click", openCart);
  document.getElementById("closeCartBtn").addEventListener("click", closeCart);
  document.getElementById("closeCartBackdrop").addEventListener("click", closeCart);

  document.getElementById("orderTypeSelect").addEventListener("change", (e) => {
    document.getElementById("orderTableField").classList.toggle("hidden", e.target.value !== "Dine-In");
  });
  document.getElementById("orderTipSelect").addEventListener("change", renderCart);

  document.getElementById("applyPromoBtn").addEventListener("click", () => {
    const code = document.getElementById("promoInput").value.trim().toUpperCase();
    const feedback = document.getElementById("promoFeedback");
    if (!PROMO_RULES[code]) {
      state.appliedPromo = "";
      feedback.textContent = "Invalid promo code. Try WELCOME10, CHEF15, or DESSERT5.";
      feedback.style.color = "var(--danger)";
    } else {
      const subtotal = state.cart.reduce((s, c) => s + c.price * c.qty, 0);
      if (subtotal < PROMO_RULES[code].min) {
        feedback.textContent = `${code} requires a minimum subtotal of $${PROMO_RULES[code].min}.`;
        feedback.style.color = "var(--amber)";
      } else {
        state.appliedPromo = code;
        feedback.textContent = `Applied ${code}: ${PROMO_RULES[code].label}!`;
        feedback.style.color = "var(--sage)";
      }
    }
    renderCart();
  });

  // Checkout submit
  document.getElementById("checkoutForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const totals = calculateCartTotals();
    try {
      const res = await api("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          customer_name: document.getElementById("orderCustomerName").value.trim(),
          customer_phone: document.getElementById("orderCustomerPhone").value.trim(),
          order_type: document.getElementById("orderTypeSelect").value,
          table_number: document.getElementById("orderTableSelect").value,
          promo_code: state.appliedPromo,
          tip: Number(totals.tip.toFixed(2)),
          special_instructions: document.getElementById("orderSpecialNotes").value.trim(),
          items: state.cart,
        }),
      });
      state.cart = [];
      state.appliedPromo = "";
      renderCart();
      closeCart();
      showToast(`Order ${res.order.order_code} sent to kitchen!`, "success");
      await refreshAllData();
      switchTab("service");
      trackOrderByCode(res.order.order_code);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Reservation submit
  document.getElementById("reservationForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const { reservation } = await api("/api/reservations", {
        method: "POST",
        body: JSON.stringify({
          guest_name: document.getElementById("resName").value.trim(),
          guest_phone: document.getElementById("resPhone").value.trim(),
          guest_email: document.getElementById("resEmail").value.trim(),
          party_size: Number(document.getElementById("resParty").value),
          res_date: document.getElementById("resDate").value,
          res_time: document.getElementById("resTime").value,
          zone_preference: document.getElementById("resZone").value,
          occasion: document.getElementById("resOccasion").value,
          special_requests: document.getElementById("resNotes").value.trim(),
        }),
      });
      const banner = document.getElementById("reservationSuccessBanner");
      banner.classList.remove("hidden");
      banner.innerHTML = `
        <strong>Reservation Confirmed! Code: ${esc(reservation.booking_code)}</strong>
        <p class="small">We look forward to welcoming ${esc(reservation.guest_name)} (${reservation.party_size} guests) on ${esc(reservation.res_date)} at ${esc(reservation.res_time)} in ${esc(reservation.zone_preference)}.</p>
      `;
      e.target.reset();
      document.getElementById("resDate").value = new Date().toISOString().split("T")[0];
      showToast(`Table reserved! Code ${reservation.booking_code}`, "success");
      await refreshAllData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Track order form
  document.getElementById("trackOrderForm").addEventListener("submit", (e) => {
    e.preventDefault();
    trackOrderByCode(document.getElementById("trackOrderInput").value.trim());
  });

  // Feedback submit
  document.getElementById("feedbackForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await api("/api/feedback", {
        method: "POST",
        body: JSON.stringify({
          guest_name: document.getElementById("fbName").value.trim(),
          visit_type: document.getElementById("fbVisitType").value,
          ...state.ratings,
          favorite_dish: document.getElementById("fbFavoriteDish").value,
          would_recommend: document.getElementById("fbRecommend").value === "1",
          title: document.getElementById("fbTitle").value.trim(),
          comment: document.getElementById("fbComment").value.trim(),
        }),
      });
      e.target.reset();
      state.ratings = { overall_rating: 5, food_rating: 5, service_rating: 5, ambience_rating: 5, cleanliness_rating: 5 };
      initStarPickers();
      showToast("Thank you! Your feedback has been published.", "success");
      await refreshAllData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Modals
  document.getElementById("openMenuCardBtn").addEventListener("click", openClassicMenuCard);
  document.getElementById("closeMenuCardBtn").addEventListener("click", () =>
    document.getElementById("menuCardModal").classList.remove("open")
  );
  document.getElementById("closeMenuCardBackdrop").addEventListener("click", () =>
    document.getElementById("menuCardModal").classList.remove("open")
  );
  document.getElementById("closeDishBackdrop").addEventListener("click", closeDishDetail);
}

document.addEventListener("DOMContentLoaded", initApp);
