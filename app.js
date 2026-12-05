import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// ===== CONFIGURACIÓN FIREBASE (PUNTO DE VENTA AMBEC) =====
const firebaseConfig = {
  apiKey: "AIzaSyAOpTCJtnRwBDUgDe1Cnvgkfkg-wrGZyds",
  authDomain: "punto-de-venta-ambec.firebaseapp.com",
  projectId: "punto-de-venta-ambec",
  storageBucket: "punto-de-venta-ambec.firebasestorage.app",
  messagingSenderId: "781965635029",
  appId: "1:781965635029:web:4506917bbd091f923fa15c",
  measurementId: "G-K2HQ2ZE9KS"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// Colecciones en Firestore
const colConcepts = collection(db, "ambec_pos_concepts");
const colStudents = collection(db, "ambec_pos_students");
const colSales = collection(db, "ambec_pos_sales");
const docConfig = doc(db, "ambec_pos_meta", "config");

// ===== DATOS INICIALES =====
const MONTHS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];

const DEFAULT_CONCEPTS = [
  { id: 1, name: "Mensualidad A", price: 1250 },
  { id: 2, name: "Mensualidad B", price: 1050 },
  { id: 3, name: "Inscripción", price: 600 },
  { id: 4, name: "Boletos", price: 150 }
];

const DEFAULT_CONFIG = {
  academyName: "AMBEC",
  subtitle: "Academia de Música · Comprobante de Pago",
  footer: "¡Gracias por tu pago! Conserva este ticket para aclaraciones.",
  supervisorPin: "1234",
  folioCounter: 1
};

// ===== ESTADO =====
let concepts = JSON.parse(localStorage.getItem("ambec_concepts_v3")) || DEFAULT_CONCEPTS;
let ticketConfig = { ...DEFAULT_CONFIG, ...(JSON.parse(localStorage.getItem("ambec_config")) || {}) };
let students = JSON.parse(localStorage.getItem("ambec_students")) || [];
let sales = JSON.parse(localStorage.getItem("ambec_sales")) || [];
let folioCounter = Number(ticketConfig.folioCounter || localStorage.getItem("ambec_folio") || 1);

let cart = [];
let selectedMethod = "Efectivo";
let studentFilter = "all";
let studentSearchQuery = "";
let salesSearchQuery = "";

// ===== UTILIDADES =====
const money = (n) => {
  const num = Number(n || 0);
  const sign = num < 0 ? "-" : "";
  return `${sign}$${Math.abs(num).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

function getCurrentMonthKey() {
  const now = new Date();
  return `${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
}

function getSelectedPeriodKey() {
  const month = document.getElementById("paymentMonth").value;
  return `${month} ${new Date().getFullYear()}`;
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3200);
}

function saveLocalBackup() {
  localStorage.setItem("ambec_concepts_v3", JSON.stringify(concepts));
  localStorage.setItem("ambec_config", JSON.stringify({ ...ticketConfig, folioCounter }));
  localStorage.setItem("ambec_students", JSON.stringify(students));
  localStorage.setItem("ambec_sales", JSON.stringify(sales));
  localStorage.setItem("ambec_folio", String(folioCounter));
}

async function syncConfigToCloud() {
  saveLocalBackup();
  try {
    await setDoc(docConfig, { ...ticketConfig, folioCounter }, { merge: true });
  } catch (err) {
    console.error("Error guardando config en Firestore:", err);
  }
}

async function syncConceptToCloud(c) {
  saveLocalBackup();
  try {
    await setDoc(doc(colConcepts, String(c.id)), c);
  } catch (err) {
    console.error("Error guardando concepto:", err);
  }
}

async function deleteConceptFromCloud(id) {
  saveLocalBackup();
  try {
    await deleteDoc(doc(colConcepts, String(id)));
  } catch (err) {
    console.error("Error eliminando concepto:", err);
  }
}

async function syncStudentToCloud(s) {
  saveLocalBackup();
  try {
    await setDoc(doc(colStudents, String(s.id)), s);
  } catch (err) {
    console.error("Error guardando alumno:", err);
  }
}

async function deleteStudentFromCloud(id) {
  saveLocalBackup();
  try {
    await deleteDoc(doc(colStudents, String(id)));
  } catch (err) {
    console.error("Error eliminando alumno:", err);
  }
}

async function syncSaleToCloud(sale) {
  saveLocalBackup();
  try {
    await setDoc(doc(colSales, sale.folio), sale);
  } catch (err) {
    console.error("Error guardando cobro:", err);
  }
}

function requestSupervisorPin(actionName) {
  const entered = prompt(`🔐 PIN de Supervisor requerido para: ${actionName}`);
  if (entered === null) return false;
  if (entered.trim() !== String(ticketConfig.supervisorPin)) {
    showToast("❌ PIN de Supervisor incorrecto.");
    return false;
  }
  return true;
}

// ===== RELOJ EN VIVO =====
function updateClock() {
  const now = new Date();
  document.getElementById("liveDate").textContent = now.toLocaleDateString("es-MX", {
    weekday: "short", day: "2-digit", month: "short", year: "numeric"
  });
  document.getElementById("liveClock").textContent = now.toLocaleTimeString("es-MX");
}
setInterval(updateClock, 1000);
updateClock();

document.getElementById("paymentMonth").selectedIndex = new Date().getMonth();
document.getElementById("currentMonthLabel").textContent = getCurrentMonthKey();

// ===== NAVEGACIÓN DE PESTAÑAS =====
function switchTab(tabName) {
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
  document.querySelectorAll(".tab-view").forEach((v) => v.classList.toggle("active", v.id === `tab-${tabName}`));
  if (tabName === "alumnos") renderStudents();
  if (tabName === "corte") renderHistory();
  if (tabName === "precios") renderPriceEditor();
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

// ===== LÓGICA DE ESTADO DE PAGO (DÍA 1 Y DÍA 15) =====
function getStudentStatus(student, periodKey = getCurrentMonthKey()) {
  const paidMonths = student.paidMonths || [];
  if (paidMonths.includes(periodKey)) {
    return { code: "paid", label: "Pagado", cls: "status-paid" };
  }
  const todayDay = new Date().getDate();
  if (todayDay > Number(student.dueDay)) {
    return { code: "overdue", label: `Vencido (Día ${student.dueDay})`, cls: "status-overdue" };
  }
  return { code: "upcoming", label: `Pendiente (Día ${student.dueDay})`, cls: "status-upcoming" };
}

function updateStudentBadge() {
  const nameInput = document.getElementById("studentName").value.trim().toLowerCase();
  const badge = document.getElementById("studentStatusBadge");
  const found = students.find((s) => s.name.toLowerCase() === nameInput);

  if (!found) {
    badge.className = "status-pill hidden";
    badge.textContent = "";
    return;
  }

  const st = getStudentStatus(found, getSelectedPeriodKey());
  badge.className = `status-pill ${st.cls}`;
  badge.textContent = `Corte Día ${found.dueDay} · ${st.label}`;
}

document.getElementById("studentName").addEventListener("input", updateStudentBadge);
document.getElementById("paymentMonth").addEventListener("change", updateStudentBadge);

function refreshStudentDatalist() {
  const dl = document.getElementById("studentsDatalist");
  dl.innerHTML = students.map((s) => `<option value="${s.name}">`).join("");
}

// ===== MÓDULO DE ALUMNOS =====
document.getElementById("addStudentForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("newStudentName").value.trim();
  const dueDay = Number(document.getElementById("newStudentDueDay").value);
  const note = document.getElementById("newStudentNote").value.trim();

  if (!name) return;
  if (students.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
    return showToast("⚠️ Ese alumno ya está registrado.");
  }

  const newStudent = { id: Date.now(), name, dueDay, note, paidMonths: [] };
  students.push(newStudent);
  await syncStudentToCloud(newStudent);

  e.target.reset();
  refreshStudentDatalist();
  renderStudents();
  showToast(`✅ Alumno ${name} guardado en la nube (corte día ${dueDay}).`);
});

document.querySelectorAll(".filter-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    studentFilter = btn.dataset.filter;
    renderStudents();
  });
});

document.getElementById("studentSearchInput").addEventListener("input", (e) => {
  studentSearchQuery = e.target.value.trim().toLowerCase();
  renderStudents();
});

function renderStudents() {
  const tbody = document.getElementById("studentsBody");
  const monthKey = getCurrentMonthKey();

  const filtered = students.filter((s) => {
    const st = getStudentStatus(s, monthKey);
    if (studentFilter === "1" && Number(s.dueDay) !== 1) return false;
    if (studentFilter === "15" && Number(s.dueDay) !== 15) return false;
    if (studentFilter === "pending" && st.code === "paid") return false;

    if (studentSearchQuery) {
      const searchable = `${s.name} ${s.note || ""} ${st.label} dia ${s.dueDay}`.toLowerCase();
      if (!searchable.includes(studentSearchQuery)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    const emptyMsg = studentSearchQuery
      ? `No se encontraron alumnos que coincidan con "${studentSearchQuery}".`
      : "No hay alumnos en esta vista.";
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:24px;">${emptyMsg}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map((s) => {
    const st = getStudentStatus(s, monthKey);
    return `
      <tr>
        <td><strong>${s.name}</strong></td>
        <td>${s.note || "—"}</td>
        <td>Día ${s.dueDay}</td>
        <td><span class="status-pill ${st.cls}">${st.label}</span></td>
        <td style="display:flex; gap:6px; flex-wrap:wrap;">
          <button class="btn-gold" style="padding:6px 12px;font-size:0.78rem;" onclick="quickChargeStudent(${s.id})">Cobrar</button>
          <button class="btn-ghost-danger" style="padding:6px 10px;font-size:0.78rem;" onclick="deleteStudent(${s.id})">Eliminar</button>
        </td>
      </tr>
    `;
  }).join("");
}

window.quickChargeStudent = (id) => {
  const student = students.find((s) => s.id === id);
  if (!student) return;

  document.getElementById("studentName").value = student.name;
  document.getElementById("paymentMonth").selectedIndex = new Date().getMonth();

  if (cart.length === 0) {
    const mens = concepts.find((c) => c.name.toLowerCase().includes("mensualidad"));
    if (mens) addToCart(mens);
  }

  switchTab("cobrar");
  updateStudentBadge();
  showToast(`Alumno ${student.name} listo para cobrar.`);
};

window.deleteStudent = async (id) => {
  if (!confirm("¿Eliminar este alumno del registro?")) return;
  students = students.filter((s) => s.id !== id);
  await deleteStudentFromCloud(id);
  refreshStudentDatalist();
  renderStudents();
  showToast("Alumno eliminado.");
};

// ===== CATÁLOGO, MONTO LIBRE Y CARRITO =====
function renderCatalog() {
  const grid = document.getElementById("catalogGrid");
  grid.innerHTML = "";
  concepts.forEach((c) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "concept-card";
    btn.innerHTML = `<span class="c-name">${c.name}</span><span class="c-price">${money(c.price)}</span>`;
    btn.onclick = () => addToCart(c);
    grid.appendChild(btn);
  });
}

function addToCart(concept) {
  const priceNum = Number(concept.price);
  const existing = cart.find((item) => item.name === concept.name && item.price === priceNum);
  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({ name: concept.name, price: priceNum, qty: 1 });
  }
  renderCart();
}

document.getElementById("customAmountForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const label = document.getElementById("customConceptLabel").value.trim() || "Ajuste / Abono";
  const amount = Number(document.getElementById("customConceptAmount").value);
  if (!amount || Number.isNaN(amount)) return showToast("⚠️ Ingresa un monto distinto de cero.");

  cart.push({ name: label, price: amount, qty: 1 });
  e.target.reset();
  renderCart();
  showToast("✅ Monto agregado al ticket.");
});

function getCartTotal() {
  return cart.reduce((sum, item) => sum + item.price * item.qty, 0);
}

function renderCart() {
  const list = document.getElementById("cartList");
  const total = getCartTotal();
  document.getElementById("cartTotal").textContent = money(total);

  if (cart.length === 0) {
    list.innerHTML = `<p class="empty-msg">Agrega mensualidad, inscripción o boletos.</p>`;
  } else {
    list.innerHTML = cart.map((item, idx) => `
      <div class="cart-item">
        <div class="cart-item-info">
          <strong>${item.qty > 1 ? `${item.qty}x ` : ""}${item.name}</strong>
          <span>${money(item.price * item.qty)}</span>
        </div>
        <div class="qty-controls">
          <button class="qty-btn" onclick="changeQty(${idx}, -1)">-</button>
          <button class="qty-btn" onclick="changeQty(${idx}, 1)">+</button>
          <button class="remove-item" onclick="removeCartItem(${idx})">×</button>
        </div>
      </div>
    `).join("");
  }
  updateChange();
}

window.changeQty = (idx, delta) => {
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  renderCart();
};

window.removeCartItem = (idx) => {
  cart.splice(idx, 1);
  renderCart();
};

document.getElementById("clearCartBtn").addEventListener("click", () => {
  cart = [];
  document.getElementById("amountReceived").value = "";
  document.getElementById("mixedCardAmount").value = "";
  document.getElementById("mixedCashReceived").value = "";
  renderCart();
});

// ===== MÉTODO DE PAGO Y CAMBIO =====
document.querySelectorAll(".method-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".method-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedMethod = btn.dataset.method;
    document.getElementById("cashSection").style.display = selectedMethod === "Efectivo" ? "block" : "none";
    document.getElementById("mixedSection").style.display = selectedMethod === "Mixto" ? "block" : "none";
    updateChange();
  });
});

function updateChange() {
  const total = getCartTotal();

  const received = Number(document.getElementById("amountReceived").value || 0);
  const change = Math.max(0, received - total);
  document.getElementById("changeAmount").textContent = money(change);

  const cardPart = Number(document.getElementById("mixedCardAmount").value || 0);
  const cashDue = Math.max(0, total - cardPart);
  const mixedCashRec = Number(document.getElementById("mixedCashReceived").value || 0);
  const mixedChange = Math.max(0, mixedCashRec - cashDue);

  document.getElementById("mixedCashDue").textContent = money(cashDue);
  document.getElementById("mixedChangeAmount").textContent = money(mixedChange);
}

document.getElementById("amountReceived").addEventListener("input", updateChange);
document.getElementById("mixedCardAmount").addEventListener("input", updateChange);
document.getElementById("mixedCashReceived").addEventListener("input", updateChange);

// ===== COBRAR E IMPRIMIR TICKET 80 MM =====
function fillAndPrintTicket(sale) {
  document.getElementById("tAcademy").textContent = ticketConfig.academyName;
  document.getElementById("tSubtitle").textContent = ticketConfig.subtitle;
  document.getElementById("tVoidBanner").style.display = sale.voided ? "block" : "none";
  document.getElementById("tFolio").textContent = sale.folio;
  document.getElementById("tDate").textContent = sale.dateStr;
  document.getElementById("tStudent").textContent = sale.student;
  document.getElementById("tPeriod").textContent = sale.period;

  document.getElementById("tItemsBody").innerHTML = sale.items.map((i) => `
    <tr>
      <td>${i.qty > 1 ? `${i.qty}x ` : ""}${i.name}</td>
      <td style="text-align:right;">${money(i.price * (i.qty || 1))}</td>
    </tr>
  `).join("");

  document.getElementById("tTotal").textContent = money(sale.total);
  document.getElementById("tMethod").textContent = sale.method;

  const isCash = sale.method === "Efectivo";
  const isMixed = sale.method === "Mixto";

  document.getElementById("tMixedCardRow").style.display = isMixed ? "flex" : "none";
  document.getElementById("tMixedCashRow").style.display = isMixed ? "flex" : "none";
  if (isMixed) {
    document.getElementById("tMixedCard").textContent = money(sale.digitalPart);
    document.getElementById("tMixedCash").textContent = money(sale.cashPart);
  }

  document.getElementById("tReceivedRow").style.display = (isCash || isMixed) ? "flex" : "none";
  document.getElementById("tChangeRow").style.display = (isCash || isMixed) ? "flex" : "none";
  document.getElementById("tReceived").textContent = money(sale.received);
  document.getElementById("tChange").textContent = money(sale.change);

  document.getElementById("tVoidReasonRow").style.display = sale.voided ? "flex" : "none";
  document.getElementById("tVoidReason").textContent = sale.voidReason || "Cancelación / Reembolso";

  document.getElementById("tFooter").textContent = ticketConfig.footer;

  window.print();
}

document.getElementById("checkoutBtn").addEventListener("click", async () => {
  const student = document.getElementById("studentName").value.trim();
  const period = document.getElementById("paymentMonth").value;
  const periodKey = getSelectedPeriodKey();
  const total = getCartTotal();

  if (!student) return showToast("⚠️ Ingresa el nombre del alumno o cliente.");
  if (cart.length === 0) return showToast("⚠️ Agrega al menos un concepto.");
  if (total <= 0) return showToast("⚠️ El total a pagar debe ser mayor a $0.00.");

  let received = total;
  let change = 0;
  let cashPart = 0;
  let digitalPart = 0;

  if (selectedMethod === "Efectivo") {
    received = Number(document.getElementById("amountReceived").value || 0);
    if (received < total) return showToast("⚠️ El efectivo recibido es menor al total.");
    change = received - total;
    cashPart = total;
  } else if (selectedMethod === "Mixto") {
    digitalPart = Number(document.getElementById("mixedCardAmount").value || 0);
    if (digitalPart <= 0 || digitalPart >= total) {
      return showToast("⚠️ En pago mixto, el monto de tarjeta debe ser mayor a $0 y menor al total.");
    }
    cashPart = total - digitalPart;
    received = Number(document.getElementById("mixedCashReceived").value || 0);
    if (received < cashPart) {
      return showToast(`⚠️ Faltan ${money(cashPart - received)} en efectivo.`);
    }
    change = received - cashPart;
  } else {
    digitalPart = total;
  }

  const hasTuition = cart.some((i) => i.name.toLowerCase().includes("mensualidad"));
  const regStudent = students.find((s) => s.name.toLowerCase() === student.toLowerCase());
  if (regStudent && hasTuition) {
    regStudent.paidMonths = regStudent.paidMonths || [];
    if (!regStudent.paidMonths.includes(periodKey)) {
      regStudent.paidMonths.push(periodKey);
    }
    await syncStudentToCloud(regStudent);
  }

  const now = new Date();
  const sale = {
    folio: `AMB-${String(folioCounter++).padStart(4, "0")}`,
    timestamp: now.getTime(),
    dateStr: now.toLocaleString("es-MX"),
    timeStr: now.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }),
    student,
    period,
    periodKey,
    hasTuition,
    items: cart.map((i) => ({ ...i })),
    total,
    method: selectedMethod,
    cashPart,
    digitalPart,
    received,
    change,
    voided: false,
    voidReason: ""
  };

  sales.unshift(sale);
  await syncSaleToCloud(sale);
  await syncConfigToCloud();

  showToast(`✅ Cobro ${sale.folio} guardado en la nube · Cajón abierto`);
  fillAndPrintTicket(sale);

  cart = [];
  document.getElementById("studentName").value = "";
  document.getElementById("amountReceived").value = "";
  document.getElementById("mixedCardAmount").value = "";
  document.getElementById("mixedCashReceived").value = "";
  updateStudentBadge();
  renderCart();
});

// ===== CORTE DE CAJA, EXPORTAR EXCEL (.CSV) Y ANULACIÓN =====
document.getElementById("salesSearchInput").addEventListener("input", (e) => {
  salesSearchQuery = e.target.value.trim().toLowerCase();
  renderHistory();
});

function escapeCsvField(val) {
  const str = String(val ?? "");
  return `"${str.replace(/"/g, '""')}"`;
}

function exportSalesToCsv() {
  if (sales.length === 0) {
    return showToast("⚠️ No hay cobros en el corte para exportar.");
  }

  const headers = [
    "Folio",
    "Fecha y Hora",
    "Alumno / Cliente",
    "Periodo",
    "Conceptos",
    "Método de Pago",
    "Efectivo ($)",
    "Tarjeta / Transferencia ($)",
    "Recibido ($)",
    "Cambio ($)",
    "Total ($)",
    "Estado",
    "Motivo Anulación"
  ];

  const rows = sales.map((s) => {
    const itemsText = s.items
      .map((i) => `${i.qty > 1 ? `${i.qty}x ` : ""}${i.name} (${Number(i.price * (i.qty || 1)).toFixed(2)})`)
      .join(" | ");

    const cashVal = typeof s.cashPart === "number" ? s.cashPart : (s.method === "Efectivo" ? s.total : 0);
    const digitalVal = typeof s.digitalPart === "number" ? s.digitalPart : (s.method !== "Efectivo" ? s.total : 0);

    return [
      s.folio,
      s.dateStr || s.timeStr || "",
      s.student,
      s.period,
      itemsText,
      s.method,
      Number(cashVal).toFixed(2),
      Number(digitalVal).toFixed(2),
      Number(s.received || 0).toFixed(2),
      Number(s.change || 0).toFixed(2),
      Number(s.total || 0).toFixed(2),
      s.voided ? "Anulado" : "Activo",
      s.voided ? (s.voidReason || "Cancelación / Reembolso") : ""
    ].map(escapeCsvField).join(",");
  });

  const csvContent = "\uFEFF" + [headers.map(escapeCsvField).join(","), ...rows].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const todayStr = new Date().toISOString().slice(0, 10);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `corte-pagos-ambec-${todayStr}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  showToast(`📊 Excel (.CSV) descargado (${sales.length} registros).`);
}

document.getElementById("exportExcelBtn").addEventListener("click", exportSalesToCsv);

function renderHistory() {
  const activeSales = sales.filter((x) => !x.voided);
  const voidedCount = sales.length - activeSales.length;

  const total = activeSales.reduce((s, x) => s + x.total, 0);
  const cash = activeSales.reduce((s, x) => {
    if (typeof x.cashPart === "number") return s + x.cashPart;
    return s + (x.method === "Efectivo" ? x.total : 0);
  }, 0);
  const digital = total - cash;

  document.getElementById("statTotal").textContent = money(total);
  document.getElementById("statCash").textContent = money(cash);
  document.getElementById("statDigital").textContent = money(digital);
  document.getElementById("statCount").textContent = `${activeSales.length} / ${voidedCount}`;

  const tbody = document.getElementById("historyBody");
  if (sales.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:24px;">Aún no hay cobros registrados hoy.</td></tr>`;
    return;
  }

  const rowsWithIndex = sales
    .map((s, realIdx) => ({ s, realIdx }))
    .filter(({ s }) => {
      if (!salesSearchQuery) return true;
      const itemsText = s.items.map((i) => `${i.qty > 1 ? `${i.qty}x ` : ""}${i.name}`).join(", ");
      const searchable = `${s.folio} ${s.student} ${s.period} ${itemsText} ${s.method} ${s.voided ? "anulado" : "activo"}`.toLowerCase();
      return searchable.includes(salesSearchQuery);
    });

  if (rowsWithIndex.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#94a3b8;padding:24px;">No se encontraron cobros con "${salesSearchQuery}".</td></tr>`;
    return;
  }

  tbody.innerHTML = rowsWithIndex.map(({ s, realIdx }) => {
    const methodLabel = s.method === "Mixto"
      ? `Mixto (Tarj: ${money(s.digitalPart)} / Efec: ${money(s.cashPart)})`
      : s.method;

    const statusTag = s.voided
      ? `<span class="status-pill status-overdue">ANULADO</span><span class="void-note">Motivo: ${s.voidReason || "Cancelación"}</span>`
      : "";

    const actionBtn = s.voided
      ? `<button class="btn-outline-gold" style="padding:5px 10px;font-size:0.78rem;" onclick="reprintSale(${realIdx})">Ticket Anulado</button>`
      : `
        <button class="btn-gold" style="padding:5px 10px;font-size:0.78rem;" onclick="reprintSale(${realIdx})">Reimprimir</button>
        <button class="btn-ghost-danger" style="padding:5px 10px;font-size:0.78rem;" onclick="voidSale(${realIdx})">Anular / Reembolso</button>
      `;

    return `
      <tr class="${s.voided ? "voided-row" : ""}">
        <td><strong>${s.folio}</strong>${statusTag}</td>
        <td>${s.timeStr}</td>
        <td>${s.student} (${s.period})</td>
        <td>${s.items.map((i) => `${i.qty > 1 ? `${i.qty}x ` : ""}${i.name}`).join(", ")}</td>
        <td>${methodLabel}</td>
        <td class="${s.voided ? "voided-amount" : "gold-text"}"><strong>${money(s.total)}</strong></td>
        <td style="display:flex; gap:6px; flex-wrap:wrap;">${actionBtn}</td>
      </tr>
    `;
  }).join("");
}

window.voidSale = async (idx) => {
  const sale = sales[idx];
  if (!sale || sale.voided) return;
  if (!requestSupervisorPin(`Anular ticket ${sale.folio}`)) return;

  const reason = prompt("Motivo de anulación / reembolso (ej. Tarjeta equivocada, Reembolso, Error de captura):");
  if (reason === null) return;

  sale.voided = true;
  sale.voidReason = reason.trim() || "Reembolso / Cancelación";

  if (sale.hasTuition && sale.periodKey) {
    const regStudent = students.find((s) => s.name.toLowerCase() === sale.student.toLowerCase());
    if (regStudent && Array.isArray(regStudent.paidMonths)) {
      regStudent.paidMonths = regStudent.paidMonths.filter((m) => m !== sale.periodKey);
      await syncStudentToCloud(regStudent);
    }
  }

  await syncSaleToCloud(sale);
  renderHistory();
  updateStudentBadge();
  showToast(`↩️ Ticket ${sale.folio} anulado en la nube.`);
};

window.reprintSale = (idx) => fillAndPrintTicket(sales[idx]);

document.getElementById("clearHistoryBtn").addEventListener("click", async () => {
  if (!requestSupervisorPin("Reiniciar el Corte de Caja")) return;
  if (confirm("¿Seguro que deseas reiniciar el corte de caja actual?")) {
    const oldSales = [...sales];
    sales = [];
    saveLocalBackup();
    for (const s of oldSales) {
      try {
        await deleteDoc(doc(colSales, s.folio));
      } catch (err) {
        console.error("Error borrando venta:", err);
      }
    }
    renderHistory();
    showToast("Corte de caja reiniciado.");
  }
});

// ===== EDITOR DE PRECIOS Y CONFIGURACIÓN =====
function renderPriceEditor() {
  const list = document.getElementById("priceEditorList");
  list.innerHTML = concepts.map((c, idx) => `
    <div class="price-row">
      <input type="text" value="${c.name}" onchange="updateConcept(${idx}, 'name', this.value)" />
      <input type="number" min="0" step="1" value="${c.price}" onchange="updateConcept(${idx}, 'price', this.value)" />
      <button type="button" class="btn-ghost-danger" onclick="deleteConcept(${idx})">Eliminar</button>
    </div>
  `).join("");

  document.getElementById("cfgAcademyName").value = ticketConfig.academyName;
  document.getElementById("cfgSubtitle").value = ticketConfig.subtitle;
  document.getElementById("cfgFooter").value = ticketConfig.footer;
  document.getElementById("cfgSupervisorPin").value = ticketConfig.supervisorPin;
}

window.updateConcept = async (idx, field, val) => {
  if (!requestSupervisorPin("Modificar tarifa")) {
    renderPriceEditor();
    return;
  }
  concepts[idx][field] = field === "price" ? Number(val || 0) : val.trim();
  await syncConceptToCloud(concepts[idx]);
  renderCatalog();
  showToast("💾 Precio actualizado en la nube.");
};

window.deleteConcept = async (idx) => {
  if (!requestSupervisorPin("Eliminar concepto")) return;
  const removed = concepts[idx];
  concepts.splice(idx, 1);
  if (removed) await deleteConceptFromCloud(removed.id);
  renderPriceEditor();
  renderCatalog();
  showToast("Concepto eliminado.");
};

document.getElementById("addConceptForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!requestSupervisorPin("Agregar nuevo concepto")) return;
  const name = document.getElementById("newConceptName").value.trim();
  const price = Number(document.getElementById("newConceptPrice").value || 0);
  if (!name) return;
  const newConcept = { id: Date.now(), name, price };
  concepts.push(newConcept);
  await syncConceptToCloud(newConcept);
  e.target.reset();
  renderPriceEditor();
  renderCatalog();
  showToast("✅ Concepto agregado en la nube.");
});

document.getElementById("saveTicketCfgBtn").addEventListener("click", async () => {
  ticketConfig.academyName = document.getElementById("cfgAcademyName").value.trim() || "AMBEC";
  ticketConfig.subtitle = document.getElementById("cfgSubtitle").value.trim();
  ticketConfig.footer = document.getElementById("cfgFooter").value.trim();
  const newPin = document.getElementById("cfgSupervisorPin").value.trim();
  if (newPin) ticketConfig.supervisorPin = newPin;

  document.getElementById("headerAcademyName").textContent = ticketConfig.academyName;
  await syncConfigToCloud();
  showToast("💾 Configuración guardada en la nube.");
});

// ===== ESCUCHA EN TIEMPO REAL CON FIRESTORE =====
function startCloudListeners() {
  onSnapshot(colConcepts, (snap) => {
    if (!snap.empty) {
      concepts = snap.docs.map((d) => d.data()).sort((a, b) => a.id - b.id);
      saveLocalBackup();
      renderCatalog();
      if (document.getElementById("tab-precios").classList.contains("active")) {
        renderPriceEditor();
      }
    } else {
      DEFAULT_CONCEPTS.forEach((c) => syncConceptToCloud(c));
    }
  });

  onSnapshot(colStudents, (snap) => {
    students = snap.docs.map((d) => d.data());
    saveLocalBackup();
    refreshStudentDatalist();
    updateStudentBadge();
    if (document.getElementById("tab-alumnos").classList.contains("active")) {
      renderStudents();
    }
  });

  onSnapshot(colSales, (snap) => {
    sales = snap.docs.map((d) => d.data()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    saveLocalBackup();
    if (document.getElementById("tab-corte").classList.contains("active")) {
      renderHistory();
    }
  });

  onSnapshot(docConfig, (snap) => {
    if (snap.exists()) {
      const data = snap.data();
      ticketConfig = { ...DEFAULT_CONFIG, ...data };
      if (data.folioCounter) folioCounter = Number(data.folioCounter);
      document.getElementById("headerAcademyName").textContent = ticketConfig.academyName;
      saveLocalBackup();
    } else {
      syncConfigToCloud();
    }
  });
}

// ===== INICIO =====
document.getElementById("headerAcademyName").textContent = ticketConfig.academyName;
refreshStudentDatalist();
renderCatalog();
renderCart();
startCloudListeners();