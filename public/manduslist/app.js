// ============================================================
// THE LIST — main board logic
// ============================================================

import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, collection, addDoc, updateDoc, deleteDoc, doc,
  onSnapshot, query, orderBy, serverTimestamp, writeBatch, getDoc, setDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getAuth, signInAnonymously
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
signInAnonymously(auth).catch((e) => console.error("Anonymous sign-in failed:", e));

// ---------- Categories ----------
// Order here = display order. Colors cycle through the marker palette.
const COLORS = ["marker-blue", "marker-red", "marker-green", "marker-purple", "marker-amber", "marker-teal", "marker-pink"];
const CATEGORIES = [
  "Bakery", "Beverages", "Dairy", "Deli", "Frozen",
  "Fruits & Vegetables", "Health & Personal Care", "Household & Cleaning",
  "Meat & Seafood", "Pantry & Dry Goods", "Snacks", "Wine, Beer & Spirits", "Other"
].map((label, i) => ({
  id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
  label,
  color: COLORS[i % COLORS.length]
}));
const OTHER = CATEGORIES[CATEGORIES.length - 1];
const catById = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

// keyword -> category id, used to auto-guess a category from an item's name
const KEYWORD_MAP = {
  "bakery": ["bread", "bagel", "croissant", "bun", "roll", "muffin", "baguette", "tortilla", "pita", "donut", "cake", "pastry",
    "brood", "broodje", "koffiekoek", "wafel", "taart", "gebak", "stokbrood", "beschuit"],
  "beverages": ["water", "soda", "juice", "coffee", "tea", "cola", "sparkling", "lemonade", "energy drink", "kombucha",
    "frisdrank", "sap", "koffie", "thee", "limonade", "energiedrank", "bruisend"],
  "dairy": ["milk", "cheese", "yogurt", "yoghurt", "butter", "cream", "egg",
    "melk", "kaas", "boter", "room", "ei", "eieren"],
  "deli": ["ham", "salami", "turkey slice", "deli", "cold cut", "prosciutto", "pastrami",
    "vleeswaren", "charcuterie", "paté", "kalkoenfilet", "hesp"],
  "frozen": ["frozen", "ice cream", "pizza", "fries", "popsicle", "gelato",
    "diepvries", "ijs", "friet", "patat"],
  "fruits-vegetables": ["apple", "banana", "tomato", "onion", "potato", "carrot", "lettuce", "spinach", "pepper", "cucumber", "garlic", "avocado", "lemon", "lime", "berry", "berries", "grape", "broccoli", "mushroom", "fruit", "vegetable", "veggie",
    "appel", "banaan", "tomaat", "ui", "aardappel", "wortel", "sla", "spinazie", "paprika", "komkommer", "knoflook", "citroen", "limoen", "druif", "druiven", "bes", "bessen", "champignon", "groente", "groenten", "prei", "courgette", "aubergine", "peer", "framboos", "aardbei"],
  "health-personal-care": ["shampoo", "soap", "toothpaste", "deodorant", "razor", "lotion", "vitamin", "medicine", "band-aid", "tissue", "cotton",
    "zeep", "tandpasta", "scheermesje", "vitamine", "medicijn", "pleister", "watten", "maandverband"],
  "household-cleaning": ["detergent", "cleaner", "sponge", "paper towel", "toilet paper", "trash bag", "bleach", "dish soap", "foil", "cling film", "batteries", "light bulb",
    "wasmiddel", "schoonmaakmiddel", "spons", "keukenrol", "wc-papier", "toiletpapier", "vuilniszak", "bleekwater", "afwasmiddel", "folie", "batterijen", "lampje"],
  "meat-seafood": ["chicken", "beef", "pork", "steak", "sausage", "bacon", "fish", "salmon", "shrimp", "tuna", "meat", "seafood",
    "kip", "rundvlees", "varkensvlees", "biefstuk", "worst", "spek", "vis", "zalm", "garnaal", "tonijn", "vlees", "gehakt"],
  "pantry-dry-goods": ["rice", "pasta", "flour", "sugar", "oil", "sauce", "beans", "cereal", "oats", "spice", "salt", "pepper corn", "canned", "soup", "peanut butter", "jam", "honey",
    "rijst", "bloem", "suiker", "olie", "saus", "bonen", "ontbijtgranen", "havermout", "kruiden", "zout", "peper", "blik", "soep", "pindakaas", "confituur", "honing"],
  "snacks": ["chips", "cookies", "cookie", "crackers", "candy", "chocolate", "popcorn", "pretzel", "nuts", "granola bar",
    "koekjes", "koekje", "snoep", "chocolade", "noten", "notenreep"],
  "wine-beer-spirits": ["wine", "beer", "vodka", "whiskey", "whisky", "rum", "gin", "tequila", "champagne", "cider", "liquor",
    "wijn", "bier", "jenever", "likeur"]
};

function guessCategory(name) {
  const n = name.toLowerCase();
  for (const [catId, words] of Object.entries(KEYWORD_MAP)) {
    if (words.some(w => n.includes(w))) return catId;
  }
  return OTHER.id;
}

// ---------- State ----------
let items = [];         // live items from Firestore
let historyList = [];   // [{name, category, lastUsed}] sorted most-recent-first
let isLocked = false;

// ---------- DOM ----------
const listEl = document.getElementById("board");
const inputEl = document.getElementById("item-input");
const addBtn = document.getElementById("add-btn");
const suggestionsEl = document.getElementById("suggestions");
const lockedBanner = document.getElementById("locked-banner");
const scheduledBanner = document.getElementById("scheduled-banner");
const clearBtn = document.getElementById("clear-checked-btn");
const boardCountEl = document.getElementById("board-count");
const undoToastEl = document.getElementById("undo-toast");

let editingId = null;

let scheduledLockAt = null;

function formatBrusselsTime(ms) {
  return new Intl.DateTimeFormat("nl-BE", {
    timeZone: "Europe/Brussels", day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit"
  }).format(new Date(ms));
}

function updateScheduledBanner() {
  if (scheduledLockAt && !isLocked) {
    scheduledBanner.classList.add("show");
    scheduledBanner.textContent = `🕒 Scheduled to lock at ${formatBrusselsTime(scheduledLockAt)}`;
  } else {
    scheduledBanner.classList.remove("show");
  }
}

// Checks every 15s whether a scheduled lock time has passed; if so,
// and this browser happens to have the page open, it flips the lock.
setInterval(async () => {
  if (scheduledLockAt && !isLocked && Date.now() >= scheduledLockAt) {
    await updateDoc(doc(db, "meta", "status"), { locked: true, scheduledLockAt: null });
  }
}, 15000);

// ---------- Firestore listeners ----------
onSnapshot(query(collection(db, "items"), orderBy("createdAt", "asc")), (snap) => {
  items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  render();
});

onSnapshot(query(collection(db, "history"), orderBy("lastUsed", "desc")), (snap) => {
  historyList = snap.docs.map(d => d.data());
});

onSnapshot(doc(db, "meta", "status"), (snap) => {
  const data = snap.exists() ? snap.data() : {};
  isLocked = !!data.locked;
  scheduledLockAt = data.scheduledLockAt || null;
  lockedBanner.classList.toggle("show", isLocked);
  inputEl.disabled = isLocked;
  addBtn.disabled = isLocked;
  updateScheduledBanner();
  render();
});

// ---------- Rendering ----------
function render() {
  const prevRects = new Map();
  listEl.querySelectorAll(".item-row").forEach(row => {
    prevRects.set(row.dataset.id, row.getBoundingClientRect());
  });

  listEl.innerHTML = "";

  if (items.length === 0) {
    listEl.innerHTML = `<div class="empty-state">The board's empty.<br>Add something below 👇</div>`;
    clearBtn.style.display = "none";
    boardCountEl.textContent = "";
    return;
  }

  const anyChecked = items.some(i => i.checked);
  clearBtn.style.display = anyChecked ? "block" : "none";

  const checkedCount = items.filter(i => i.checked).length;
  const remainingCount = items.length - checkedCount;
  boardCountEl.textContent = `${remainingCount} to get · ${checkedCount} in cart`;

  const grouped = {};
  for (const item of items) {
    const catId = catById[item.category] ? item.category : OTHER.id;
    (grouped[catId] = grouped[catId] || []).push(item);
  }

  for (const cat of CATEGORIES) {
    const catItems = grouped[cat.id];
    if (!catItems || catItems.length === 0) continue;

    // unchecked first, then checked, preserving add order within each group
    catItems.sort((a, b) => Number(!!a.checked) - Number(!!b.checked));

    const section = document.createElement("section");
    section.className = "category-section";
    section.dataset.categoryId = cat.id;

    section.innerHTML = `
      <div class="category-tag" style="color: var(--${cat.color})">
        <span class="dot" style="background: var(--${cat.color})"></span>
        ${cat.label}
        <span class="category-count">${catItems.filter(i => !i.checked).length}</span>
      </div>
      <ul class="item-list"></ul>
    `;

    const ul = section.querySelector(".item-list");
    for (const item of catItems) {
      ul.appendChild(renderItemRow(item, cat));
    }

    listEl.appendChild(section);
  }

  playFlipAnimation(prevRects);
}

function playFlipAnimation(prevRects) {
  const rows = listEl.querySelectorAll(".item-row");
  const toAnimate = [];

  rows.forEach(row => {
    const prev = prevRects.get(row.dataset.id);
    if (prev) {
      const next = row.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        row.style.transition = "none";
        row.style.transform = `translate(${dx}px, ${dy}px)`;
        toAnimate.push(row);
      }
    } else {
      row.classList.add("item-enter");
    }
  });

  // Force layout before flipping the transform back, so the browser
  // animates from the offset position instead of jumping.
  requestAnimationFrame(() => {
    toAnimate.forEach(row => {
      row.style.transition = "transform 0.32s cubic-bezier(0.22, 0.8, 0.25, 1)";
      row.style.transform = "";
    });
    rows.forEach(row => row.classList.remove("item-enter"));
  });
}

function renderItemRow(item, cat) {
  const li = document.createElement("li");
  li.className = "item-row" + (item.checked ? " checked" : "");
  li.dataset.id = item.id;

  if (item.id === editingId) {
    renderEditRow(li, item);
    return li;
  }

  const categoryOptions = CATEGORIES.map(c =>
    `<option value="${c.id}" ${c.id === item.category ? "selected" : ""}>${c.label}</option>`
  ).join("");

  const qtyBadge = item.qty && item.qty > 1 ? `<span class="item-qty-badge">×${item.qty}</span>` : "";

  li.innerHTML = `
    <div class="item-check">
      ${item.checked ? "✓" : ""}
    </div>
    <div class="item-text-wrap">
      <span class="item-name" title="Tap to edit">${escapeHtml(item.name)}${qtyBadge}</span>
      <svg class="strike-svg" viewBox="0 0 100 20" preserveAspectRatio="none">
        <path d="M2,${8 + Math.random() * 4} C 30,${4 + Math.random() * 6} 70,${14 - Math.random() * 6} 98,${9 + Math.random() * 4}" />
      </svg>
    </div>
    <select class="item-cat-select" title="Move to a different category">${categoryOptions}</select>
    <div class="drag-handle" title="Drag to move to another category">
      <svg width="12" height="18" viewBox="0 0 12 18"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg>
    </div>
    <button class="item-delete-btn" title="Remove this item" aria-label="Remove item">✕</button>
  `;

  li.querySelector(".item-check").addEventListener("click", () => {
    if (isLocked) return;
    updateDoc(doc(db, "items", item.id), { checked: !item.checked });
  });

  li.querySelector(".item-name").addEventListener("click", () => {
    if (isLocked) return;
    editingId = item.id;
    render();
  });

  li.querySelector(".item-cat-select").addEventListener("change", (e) => {
    if (isLocked) { render(); return; }
    updateDoc(doc(db, "items", item.id), { category: e.target.value });
  });

  li.querySelector(".item-delete-btn").addEventListener("click", async () => {
    if (isLocked) return;
    const snapshot = { name: item.name, category: item.category, qty: item.qty || 1, checked: item.checked };
    await deleteDoc(doc(db, "items", item.id));
    showUndoToast("Item removed", async () => {
      await addDoc(collection(db, "items"), { ...snapshot, createdAt: serverTimestamp() });
    });
  });

  li.querySelector(".drag-handle").addEventListener("pointerdown", (e) => onDragHandlePointerDown(e, item, li), { passive: false });

  return li;
}

// ---------- Inline rename + quantity editing ----------
function renderEditRow(li, item) {
  let qty = item.qty || 1;

  li.classList.add("editing");
  li.innerHTML = `
    <div class="item-edit-row">
      <div class="qty-stepper">
        <button type="button" class="qty-btn qty-dec" aria-label="Decrease quantity">–</button>
        <span class="qty-value">${qty}</span>
        <button type="button" class="qty-btn qty-inc" aria-label="Increase quantity">+</button>
      </div>
      <input type="text" class="item-edit-input" value="${escapeAttr(item.name)}" />
      <button type="button" class="item-edit-save" aria-label="Save">✓</button>
      <button type="button" class="item-edit-cancel" aria-label="Cancel">✕</button>
    </div>
  `;

  const qtyValueEl = li.querySelector(".qty-value");
  const input = li.querySelector(".item-edit-input");

  li.querySelector(".qty-dec").addEventListener("click", () => {
    qty = Math.max(1, qty - 1);
    qtyValueEl.textContent = qty;
  });
  li.querySelector(".qty-inc").addEventListener("click", () => {
    qty = Math.min(99, qty + 1);
    qtyValueEl.textContent = qty;
  });

  const save = () => {
    const newName = input.value.trim();
    editingId = null;
    if (!newName) { render(); return; }
    updateDoc(doc(db, "items", item.id), { name: newName, qty });
    render();
  };
  const cancel = () => {
    editingId = null;
    render();
  };

  li.querySelector(".item-edit-save").addEventListener("click", save);
  li.querySelector(".item-edit-cancel").addEventListener("click", cancel);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") save();
    if (e.key === "Escape") cancel();
  });

  requestAnimationFrame(() => { input.focus(); input.select(); });
}

function moveItemToCategory(itemId, categoryId) {
  updateDoc(doc(db, "items", itemId), { category: categoryId });
}

// ---------- Custom drag (mouse + touch, unified via Pointer Events) ----------
let dragState = null;

function onDragHandlePointerDown(e, item, li) {
  if (isLocked) return;
  e.preventDefault();

  try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* not critical if unsupported */ }

  const rect = li.getBoundingClientRect();
  const ghost = li.cloneNode(true);
  ghost.classList.add("drag-ghost");
  ghost.style.width = rect.width + "px";
  ghost.style.left = rect.left + "px";
  ghost.style.top = rect.top + "px";
  document.body.appendChild(ghost);

  dragState = {
    itemId: item.id,
    pointerId: e.pointerId,
    originRow: li,
    ghost,
    baseLeft: rect.left,
    baseTop: rect.top,
    offsetX: e.clientX - rect.left,
    offsetY: e.clientY - rect.top,
    hoveredSection: null
  };

  li.classList.add("drag-source-hidden");
  requestAnimationFrame(() => ghost.classList.add("lifted"));

  window.addEventListener("pointermove", onDragPointerMove, { passive: false });
  window.addEventListener("pointerup", onDragPointerUp);
  window.addEventListener("pointercancel", onDragPointerUp);
}

function onDragPointerMove(e) {
  if (!dragState) return;
  e.preventDefault();

  const x = e.clientX - dragState.offsetX;
  const y = e.clientY - dragState.offsetY;
  const dx = x - dragState.baseLeft;
  const dy = y - dragState.baseTop;
  dragState.lastDx = dx;
  dragState.lastDy = dy;
  dragState.ghost.style.transform = `translate(${dx}px, ${dy}px) scale(1.03) rotate(${Math.max(-4, Math.min(4, dx * 0.02))}deg)`;

  const under = document.elementFromPoint(e.clientX, e.clientY);
  const section = under ? under.closest(".category-section") : null;

  if (dragState.hoveredSection && dragState.hoveredSection !== section) {
    dragState.hoveredSection.classList.remove("drop-target-hover");
  }
  if (section) section.classList.add("drop-target-hover");
  dragState.hoveredSection = section;

  const edge = 70;
  if (e.clientY < edge) window.scrollBy(0, -14);
  else if (e.clientY > window.innerHeight - edge) window.scrollBy(0, 14);
}

function onDragPointerUp() {
  if (!dragState) return;
  const { ghost, originRow, hoveredSection, itemId } = dragState;

  window.removeEventListener("pointermove", onDragPointerMove);
  window.removeEventListener("pointerup", onDragPointerUp);
  window.removeEventListener("pointercancel", onDragPointerUp);

  if (hoveredSection) hoveredSection.classList.remove("drop-target-hover");
  originRow.classList.remove("drag-source-hidden");

  ghost.style.transform = `translate(${dragState.lastDx || 0}px, ${dragState.lastDy || 0}px) scale(1)`;
  ghost.classList.add("dropping");
  ghost.classList.remove("lifted");
  setTimeout(() => ghost.remove(), 200);

  if (hoveredSection && hoveredSection.dataset.categoryId) {
    const newCat = hoveredSection.dataset.categoryId;
    const item = items.find(i => i.id === itemId);
    if (item && item.category !== newCat) {
      moveItemToCategory(itemId, newCat);
    }
  }

  dragState = null;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, "&quot;");
}

// ---------- Undo toast ----------
let undoTimeout = null;

function showUndoToast(message, undoFn) {
  clearTimeout(undoTimeout);
  undoToastEl.innerHTML = `<span>${escapeHtml(message)}</span><button type="button" class="undo-btn">Undo</button>`;
  undoToastEl.querySelector(".undo-btn").addEventListener("click", async () => {
    clearTimeout(undoTimeout);
    hideUndoToast();
    await undoFn();
  });
  undoToastEl.classList.add("show");
  undoTimeout = setTimeout(hideUndoToast, 5000);
}

function hideUndoToast() {
  undoToastEl.classList.remove("show");
}

// ---------- Adding items ----------
async function addItem(rawName) {
  const name = rawName.trim();
  if (!name || isLocked) return;

  const existingHistory = historyList.find(h => h.name.toLowerCase() === name.toLowerCase());
  const category = existingHistory ? existingHistory.category : guessCategory(name);

  await addDoc(collection(db, "items"), {
    name,
    category,
    checked: false,
    createdAt: serverTimestamp()
  });

  const historyId = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "item";
  await setDoc(doc(db, "history", historyId), { name, category, lastUsed: serverTimestamp() }, { merge: true });

  inputEl.value = "";
  suggestionsEl.innerHTML = "";
}

addBtn.addEventListener("click", () => addItem(inputEl.value));
inputEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") addItem(inputEl.value);
});

// ---------- Autocomplete ----------
function renderChips(list) {
  suggestionsEl.innerHTML = "";
  for (const match of list) {
    const cat = catById[match.category] || OTHER;
    const chip = document.createElement("button");
    chip.className = "suggestion-chip";
    chip.type = "button";
    chip.innerHTML = `<span class="cat-dot" style="background: var(--${cat.color})"></span>${escapeHtml(match.name)}`;
    chip.addEventListener("click", () => addItem(match.name));
    suggestionsEl.appendChild(chip);
  }
}

inputEl.addEventListener("input", () => {
  const val = inputEl.value.trim().toLowerCase();
  if (!val) {
    showFrequentChips();
    return;
  }
  const matches = historyList
    .filter(h => h.name.toLowerCase().includes(val))
    .slice(0, 6);
  renderChips(matches);
});

// Quick-add row: when the input is focused but empty, surface recently/
// frequently used items that aren't already sitting unchecked on the board.
function showFrequentChips() {
  const onBoardUnchecked = new Set(items.filter(i => !i.checked).map(i => i.name.toLowerCase()));
  const frequent = historyList.filter(h => !onBoardUnchecked.has(h.name.toLowerCase())).slice(0, 8);
  renderChips(frequent);
}

inputEl.addEventListener("focus", () => {
  if (!inputEl.value.trim()) showFrequentChips();
});

inputEl.addEventListener("blur", () => {
  setTimeout(() => {
    if (!inputEl.value.trim()) suggestionsEl.innerHTML = "";
  }, 200);
});

// ---------- Clear checked ----------
clearBtn.addEventListener("click", async () => {
  const checkedItems = items.filter(i => i.checked);
  if (checkedItems.length === 0) return;
  const snapshot = checkedItems.map(i => ({ name: i.name, category: i.category, qty: i.qty || 1, checked: true }));
  const batch = writeBatch(db);
  for (const item of checkedItems) batch.delete(doc(db, "items", item.id));
  await batch.commit();
  showUndoToast(`${snapshot.length} item${snapshot.length > 1 ? "s" : ""} cleared`, async () => {
    const restoreBatch = writeBatch(db);
    for (const s of snapshot) {
      restoreBatch.set(doc(collection(db, "items")), { ...s, createdAt: serverTimestamp() });
    }
    await restoreBatch.commit();
  });
});
