
const CONFIG = {
  vaert: "Nisse (Daniel)",
  sted: "Nørregade 32, 8000 Aarhus",
  start: "2027-01-09T19:00:00",
  slut:  "2027-01-10T02:00:00",

  sheetUrl: "https://script.google.com/macros/s/AKfycbw1o9a_vYHP8piI9UdG2UZVtzLlIh3s0DB0MgoHjndZ4C3vbN5wzvYGNHhJrcf3Kt8I/exec",

  gaester: [
    "Mille", "Bob", "TC", "Simon", "Haakan", "Lars",
    "Alexander", "Smif", "Seb Juan", "Dorte", "Tine", "Jonas", "Peace Lion", "Oste",
    "No", "Peter", "Karen", "August", "Lars (Arbejde)", "Thomas", "Jonse"
  ],

  billeder: [
    { fil: "billeder/fødselsdags_billede_1.jpg", tekst: "Konfirmationen, 2026" },
    { fil: "billeder/fødselsdags_billede_2.jpg", tekst: "Mig og Bae" },
    { fil: "billeder/fødselsdags_billede_3.jpg", tekst: "Ses på grillen" },
    { fil: "billeder/fødselsdags_billede_4.jpg", tekst: "Skolefoto, 3. klasse" },
    { fil: "billeder/fødselsdags_billede_5.jpg", tekst: "Ingen kommentarer" },
    { fil: "billeder/fødselsdags_billede_6.jpg", tekst: "Tænkte at det klædte mig" },
  ],
};

const $ = (s) => document.querySelector(s);
const STORE_KEY = "fodselsdag30_tilmeldinger";
const ME_KEY = "fodselsdag30_mig";
const ADMIN_KEY = "fodselsdag30_adminkode";

function loadSignups() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
}
function saveSignups(data) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch {}
}
function updateSignup(navn, changes) {
  const signups = loadSignups();
  signups[navn] = { ...(signups[navn] || {}), ...changes };
  saveSignups(signups);
}
function getLocal(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function setLocal(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function showStep(id) {
  document.querySelectorAll(".step").forEach((s) => s.classList.remove("active"));
  $(id).classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

let guest = null;
let efterSoveplads = "#step-calendar";

const taunts = [
  "Hov, den knap virker vist ikke 🤔",
  "Er du HELT sikker?",
  "Prøv igen… eller lad være",
  "Nej er ikke en mulighed 🙃",
  "Den er hurtigere end dig",
  "Du ved godt hvad du skal trykke på 👉",
  "Ja-knappen savner dig",
];
const noTexts = ["Nej", "Måske nej?", "Nej…?", "Øhh", "Ikke denne", "Nope", "🙈"];
let fleeCount = 0;
const btnNo = $("#btn-no");
const btnYes = $("#btn-yes");

function flee(e) {
  if (e) e.preventDefault();
  fleeCount++;
  const r = btnNo.getBoundingClientRect();
  if (!btnNo.classList.contains("flee")) {
    btnNo.style.left = r.left + "px";
    btnNo.style.top = r.top + "px";
    btnNo.classList.add("flee");
  }
  const pad = 20;
  const maxX = window.innerWidth - r.width - pad;
  const maxY = window.innerHeight - r.height - pad;
  let x, y, tries = 0;
  do {
    x = pad + Math.random() * (maxX - pad);
    y = pad + Math.random() * (maxY - pad);
    tries++;
  } while (Math.hypot(x - r.left, y - r.top) < 180 && tries < 20);

  btnNo.style.left = x + "px";
  btnNo.style.top = y + "px";
  btnNo.style.transform = `rotate(${(Math.random() - 0.5) * 40}deg) scale(${Math.max(0.55, 1 - fleeCount * 0.05)})`;
  btnNo.textContent = noTexts[fleeCount % noTexts.length];
  $("#no-taunt").textContent = taunts[fleeCount % taunts.length];

  const grow = Math.min(1 + fleeCount * 0.08, 1.7);
  btnYes.style.transform = `scale(${grow})`;
}

["mouseenter", "touchstart", "focus", "click"].forEach((ev) =>
  btnNo.addEventListener(ev, flee, { passive: false })
);

btnYes.addEventListener("click", () => {
  btnNo.style.display = "none";
  confetti(160);
  renderNames();
  showStep("#step-names");
});

function renderNames() {
  const signups = loadSignups();
  const box = $("#names");
  box.innerHTML = "";
  CONFIG.gaester.forEach((navn) => {
    const b = document.createElement("button");
    b.className = "name" + (signups[navn] ? " taken" : "");
    b.textContent = navn;
    b.addEventListener("click", () => pickName(navn));
    box.appendChild(b);
  });
}

function pickName(navn) {
  updateSignup(navn, { tilmeldt: true, tidspunkt: new Date().toISOString() });
  setLocal(ME_KEY, navn);
  setGuest(navn);
  syncGuest(navn);
  confetti(80);
  efterSoveplads = "#step-calendar";
  showStep("#step-sleep");
}

function answerSleep(svar) {
  updateSignup(guest, { soveplads: svar });
  const sendt = syncGuest(guest);
  if (efterSoveplads === "#step-back") {
    renderBackSleep(guest);
    $("#back-sync").hidden = true;
    sendt.then((ok) => showSyncNote("#back-sync", ok));
  }
  showStep(efterSoveplads);
}

$("#btn-sleep-yes").addEventListener("click", () => answerSleep(true));
$("#btn-sleep-no").addEventListener("click", () => answerSleep(false));

function setGuest(navn) {
  guest = navn;
  $("#guest-name").textContent = navn;
  $("#sleep-name").textContent = navn;
  $("#btn-google").href = googleCalUrl();
}

const SYNC_FAIL_TEXT =
  "Hov, dit svar kunne ikke sendes lige nu. Det er gemt her på din enhed, og siden prøver igen næste gang du åbner den.";

let syncQueue = Promise.resolve(true);

function syncGuest(navn) {
  if (!CONFIG.sheetUrl) return Promise.resolve(true);
  updateSignup(navn, { synket: false });
  syncQueue = syncQueue.then(() => sendGuest(navn));
  return syncQueue;
}

async function sendGuest(navn) {
  const d = loadSignups()[navn];
  if (!d) return false;
  try {
    const res = await fetch(CONFIG.sheetUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ navn, soveplads: d.soveplads }),
    });
    const result = await res.json();
    if (!result.ok) throw new Error(result.fejl);
    updateSignup(navn, { synket: true });
    return true;
  } catch (err) {
    console.warn("Kunne ikke gemme svaret centralt:", err);
    updateSignup(navn, { synket: false });
    return false;
  }
}

function showSyncNote(selector, ok) {
  const note = $(selector);
  note.textContent = SYNC_FAIL_TEXT;
  note.hidden = ok;
}

function toUtcStamp(localIso) {
  const d = new Date(localIso + "+01:00");
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function buildIcs() {
  const titel = `${CONFIG.vaert}s 30 års fødselsdag 🎉`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//30aar//DA",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:30aar-${Date.now()}@fest`,
    `DTSTAMP:${toUtcStamp(new Date().toISOString().slice(0, 19))}`,
    `DTSTART:${toUtcStamp(CONFIG.start)}`,
    `DTEND:${toUtcStamp(CONFIG.slut)}`,
    `SUMMARY:${titel}`,
    `LOCATION:${CONFIG.sted}`,
    `DESCRIPTION:Du er tilmeldt som ${guest}. Glæder mig til at se dig!`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Om en uge: 30 års fest!", "TRIGGER:-P7D", "END:VALARM",
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:I morgen: 30 års fest!", "TRIGGER:-P1D", "END:VALARM",
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Om 3 timer: 30 års fest!", "TRIGGER:-PT3H", "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

function googleCalUrl() {
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: `${CONFIG.vaert}s 30 års fødselsdag 🎉`,
    dates: `${toUtcStamp(CONFIG.start)}/${toUtcStamp(CONFIG.slut)}`,
    details: `Du er tilmeldt som ${guest || ""}. Glæder mig til at se dig!`,
    location: CONFIG.sted,
  });
  return "https://calendar.google.com/calendar/render?" + p.toString();
}

$("#btn-ics").addEventListener("click", () => {
  const blob = new Blob([buildIcs()], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "30-aars-fodselsdag.ics";
  document.body.appendChild(a);
  a.click();
  a.remove();
});

$("#btn-to-gift").addEventListener("click", () => showStep("#step-gift"));

$("#btn-gift").addEventListener("click", () => {
  $("#done-sync").hidden = true;
  syncQueue.then((ok) => showSyncNote("#done-sync", ok));
  confetti(220);
  showStep("#step-done");
});

function currentGuest() {
  const mig = getLocal(ME_KEY);
  return mig && loadSignups()[mig]?.tilmeldt ? mig : null;
}

function showWelcomeBack(navn) {
  setGuest(navn);
  $("#back-name").textContent = navn;
  $("#not-me-name").textContent = navn;
  $("#back-sync").hidden = true;
  renderBackSleep(navn);
  confetti(60);
  showStep("#step-back");
}

function renderBackSleep(navn) {
  const svar = loadSignups()[navn]?.soveplads;
  $("#back-sleep").textContent =
    svar === true ? "🛏️ Du har bedt om en soveplads."
    : svar === false ? "Du har sagt nej tak til en soveplads."
    : "Du har ikke svaret på, om du skal bruge en soveplads.";
  $("#btn-back-sleep").textContent =
    svar == null ? "🛏️ Svar om soveplads" : "🛏️ Skift svar om soveplads";
}

$("#btn-back-cal").addEventListener("click", () => showStep("#step-calendar"));
$("#btn-back-sleep").addEventListener("click", () => {
  efterSoveplads = "#step-back";
  showStep("#step-sleep");
});
$("#btn-not-me").addEventListener("click", () => {
  renderNames();
  showStep("#step-names");
});

function openAdmin() {
  document.body.classList.add("admin-mode");
  showStep("#step-admin");
  if (!CONFIG.sheetUrl) {
    $("#admin-form").hidden = true;
    $("#admin-status").textContent =
      "sheetUrl er ikke udfyldt i CONFIG endnu, så du ser kun tilmeldinger gemt i denne browser.";
    const lokale = Object.entries(loadSignups())
      .filter(([, d]) => d.tilmeldt)
      .map(([navn, d]) => ({ navn, kommer: true, soveplads: d.soveplads ?? null }));
    renderAdmin(lokale);
    return;
  }
  const kode = new URLSearchParams(location.search).get("admin") || getLocal(ADMIN_KEY) || "";
  $("#admin-code").value = kode;
  if (kode) loadAdmin(kode);
}

$("#admin-form").addEventListener("submit", (e) => {
  e.preventDefault();
  loadAdmin($("#admin-code").value.trim());
});

async function loadAdmin(kode) {
  const status = $("#admin-status");
  if (!kode) {
    status.textContent = "Skriv din admin-kode først.";
    return;
  }
  status.textContent = "Henter tilmeldinger…";
  let result;
  try {
    const res = await fetch(`${CONFIG.sheetUrl}?kode=${encodeURIComponent(kode)}&t=${Date.now()}`);
    result = await res.json();
  } catch (err) {
    console.warn(err);
    status.textContent =
      "Kunne ikke hente tilmeldinger. Tjek at sheetUrl er rigtig, og at webappen er udrullet med adgang for \"Alle\".";
    return;
  }
  if (!result.ok) {
    status.textContent = "Kunne ikke hente tilmeldinger: " + (result.fejl || "ukendt fejl");
    return;
  }
  setLocal(ADMIN_KEY, kode);
  renderAdmin(result.tilmeldinger);
  $("#admin-submit").textContent = "Opdater";
  status.textContent =
    "Hentet kl. " + new Date().toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" });
}

function renderAdmin(rows) {
  const key = (n) => String(n).trim().toLowerCase();
  const svar = new Map(rows.map((r) => [key(r.navn), r]));
  const navne = [...CONFIG.gaester];
  rows.forEach((r) => {
    if (!navne.some((n) => key(n) === key(r.navn))) navne.push(r.navn);
  });

  const status = (r) => (!r ? "mangler" : r.kommer === false ? "afbud" : "kommer");
  const rank = { kommer: 0, mangler: 1, afbud: 2 };
  const liste = navne
    .map((navn) => {
      const r = svar.get(key(navn));
      return { navn, r, s: status(r) };
    })
    .sort((a, b) => rank[a.s] - rank[b.s]);

  const kommer = liste.filter((x) => x.s === "kommer").length;
  const mangler = liste.filter((x) => x.s === "mangler").length;
  const sover = liste.filter((x) => x.s === "kommer" && x.r.soveplads === true).length;

  const stats = $("#admin-stats");
  stats.replaceChildren(
    ...[
      ["Kommer", `${kommer} af ${navne.length}`],
      ["Mangler svar", mangler],
      ["Soveplads", sover],
    ].map(([label, value]) => {
      const box = el("div");
      box.append(el("span", "label", label), el("span", "value", String(value)));
      return box;
    })
  );
  stats.hidden = false;

  $("#admin-list").replaceChildren(
    ...liste.map(({ navn, r, s }) => {
      const li = el("li", s === "kommer" ? "" : "missing");
      const chips = el("span", "chips");
      chips.append(
        s === "kommer" ? el("span", "chip yes", "Kommer ✓")
        : s === "afbud" ? el("span", "chip", "Kommer ikke")
        : el("span", "chip", "Har ikke svaret")
      );
      if (s === "kommer" && r.soveplads === true) chips.append(el("span", "chip sleep", "🛏️ Soveplads"));
      li.append(el("span", "who", navn), chips);
      return li;
    })
  );
}

const fallbackEmojis = ["🤡", "😵‍💫", "🙈", "🥴", "💀", "🫠"];

function renderGallery() {
  const g = $("#gallery");
  CONFIG.billeder.forEach((b, i) => {
    const card = document.createElement("div");
    card.className = "polaroid";
    card.style.setProperty("--rot", `${(Math.random() - 0.5) * 10}deg`);
    const wrap = document.createElement("div");
    wrap.className = "img";
    const img = new Image();
    img.src = b.fil;
    img.alt = b.tekst;
    img.draggable = false;
    img.onerror = () => { wrap.textContent = fallbackEmojis[i % fallbackEmojis.length]; };
    wrap.appendChild(img);
    const p = document.createElement("p");
    p.textContent = b.tekst;
    card.append(wrap, p);
    g.appendChild(card);
  });
}

function renderFloaters() {
  const box = $("#floaters");
  const count = Math.min(18, Math.max(10, Math.round(innerWidth / 80)));
  for (let i = 0; i < count; i++) {
    const b = CONFIG.billeder[i % CONFIG.billeder.length];
    const f = document.createElement("div");
    f.className = "floater";
    const varighed = 18 + Math.random() * 14;
    f.style.left = `${((i + 0.5) / count) * 100 + (Math.random() - 0.5) * 6}%`;
    f.style.setProperty("--r1", `${(Math.random() - 0.5) * 40}deg`);
    f.style.setProperty("--r2", `${(Math.random() - 0.5) * 40}deg`);
    f.style.setProperty("--s", (0.8 + Math.random() * 0.4).toFixed(2));
    f.style.animationDuration = `${varighed}s`;
    f.style.animationDelay = `${-((i * 0.618) % 1) * varighed}s`;
    const img = new Image();
    img.src = b.fil;
    img.onerror = () => f.remove();
    f.appendChild(img);
    box.appendChild(f);
  }
}

const canvas = $("#confetti");
const ctx = canvas.getContext("2d");
let pieces = [];
const colors = ["#7f9670", "#9fb98b", "#f2ed97", "#fbf8cb", "#2f3a27"];

function resize() { canvas.width = innerWidth; canvas.height = innerHeight; }
addEventListener("resize", resize);
resize();

function confetti(n) {
  for (let i = 0; i < n; i++) {
    pieces.push({
      x: innerWidth / 2 + (Math.random() - 0.5) * 200,
      y: innerHeight / 2.5,
      vx: (Math.random() - 0.5) * 16,
      vy: -Math.random() * 14 - 4,
      s: 6 + Math.random() * 8,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 0.3,
      c: colors[(Math.random() * colors.length) | 0],
      life: 0,
    });
  }
  if (pieces.length === n) requestAnimationFrame(tick);
}

function tick() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  pieces.forEach((p) => {
    p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life++;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.c;
    ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
    ctx.restore();
  });
  pieces = pieces.filter((p) => p.y < innerHeight + 40 && p.life < 400);
  if (pieces.length) requestAnimationFrame(tick);
  else ctx.clearRect(0, 0, canvas.width, canvas.height);
}

renderGallery();
renderFloaters();

if (new URLSearchParams(location.search).has("admin")) {
  openAdmin();
} else {
  const mig = currentGuest();
  if (mig) showWelcomeBack(mig);
  Object.entries(loadSignups())
    .filter(([, d]) => d.synket === false)
    .forEach(([navn]) => {
      const sendt = syncGuest(navn);
      if (navn === mig) sendt.then((ok) => showSyncNote("#back-sync", ok));
    });
}
