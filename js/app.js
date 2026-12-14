/* app.js — Materia Medica Builder UI.
 * Tabs: Dashboard · Materia Medica · Repertory · Cases · Marking · Author · Data
 */
import * as DB from "./db.js";
import * as B from "./builders.js";
import * as IMP from "./importers.js";
import { buildXLSX, buildPDF, buildHTML, buildSQLite, buildSQL, buildCSV, zip } from "./exporters.js";
import { APP, MAKER, LICENCE, HOWTO, FAQ, DEDICATION } from "./docs.js";
import { WORKFLOW, ARCHITECTURE, MARKING_SCALE } from "./diagrams.js";
import { startTour } from "./tour.js";
import * as MS from "./search.mjs";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
const now = () => new Date().toISOString();

const ICON = {
  leaf: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.4 5.1-6"/></svg>',
  book: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"/></svg>',
  clip: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>',
};
function emptyState(text, icon) { return '<div class="empty">' + (icon || "") + '<span>' + esc(text) + "</span></div>"; }

const S = { remedies: [], symptoms: [], sections: [], rubrics: [], cases: [], author: { ...DB.DEFAULT_AUTHOR }, marking: null, tab: "dashboard", remSel: null, secSel: null, remQuery: "" };

/* ---------------- small helpers ---------------- */
function toast(msg, bad) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false; t.className = "toast" + (bad ? " bad" : "");
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 3200);
}
function download(filename, data, mime) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function slug(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "materia-medica"; }
const stampName = () => new Date().toISOString().slice(0, 10);
function scheme() { return S.marking ? DB.activeScheme(S.marking) : { levels: [] }; }
function gradeOptions(sel) {
  const sc = scheme();
  return '<option value="">–</option>' + (sc.levels || []).map(l => `<option value="${l.v}"${String(sel) === String(l.v) ? " selected" : ""}>${esc(l.label)}</option>`).join("");
}
function remedyName(id) { const r = S.remedies.find(x => x.id === id); return r ? (r.name || r.abbrev) : ""; }
function remedyAbbrev(id) { const r = S.remedies.find(x => x.id === id); return r ? (r.abbrev || r.name) : ""; }

/* The search index is built once per reload and thrown away on the next one.
 * Rebuilding it per keystroke would re-tokenise every rubric on every letter. */
let SEARCH = null;
function searchIndex() {
  if (!SEARCH) SEARCH = MS.indexOf({ remedies: S.remedies, symptoms: S.symptoms, rubrics: S.rubrics, sections: S.sections });
  return SEARCH;
}

/* ---------------- load / render ---------------- */
async function reload() {
  [S.remedies, S.symptoms, S.sections, S.rubrics, S.cases] = await Promise.all([
    DB.db.all("remedies"), DB.db.all("symptoms"), DB.db.all("sections"), DB.db.all("rubrics"), DB.db.all("cases"),
  ]);
  S.remedies = S.remedies || []; S.symptoms = S.symptoms || []; S.sections = S.sections || []; S.rubrics = S.rubrics || []; S.cases = S.cases || [];
  S.sections.sort((a, b) => (a.order || 0) - (b.order || 0) || (a.id - b.id));
  S.author = await DB.getSetting("author", { ...DB.DEFAULT_AUTHOR });
  S.marking = await DB.getMarking();
  SEARCH = null;   // the index is a view of the rows that were just loaded
  if (S.remSel == null && S.remedies.length) S.remSel = S.remedies[0].id;
  if (S.secSel == null && S.sections.length) S.secSel = S.sections[0].id;
}
function render() {
  renderHeader();
  $$(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === S.tab));
  $$(".panel").forEach(p => { p.hidden = p.id !== "tab-" + S.tab; });
  if (S.tab === "dashboard") renderDashboard();
  if (S.tab === "mm") renderMM();
  if (S.tab === "rep") renderRep();
  if (S.tab === "cases") renderCases();
  if (S.tab === "marking") renderMarking();
  if (S.tab === "author") renderAuthor();
  if (S.tab === "data") renderData();
  if (S.tab === "help") renderHelp();
  if (S.tab === "about") renderAbout();
}
function renderHeader() {
  $("#app-title").textContent = S.author.book_title || "Materia Medica Builder";
  $("#app-sub").textContent = S.author.name ? (S.author.name + (S.author.credentials ? ", " + S.author.credentials : "")) : "Your own materia medica & repertory — offline, private, exportable.";
  $("#author-chip").textContent = S.author.name || "Set author →";
  const fa = $("#foot-author"); if (fa) fa.textContent = S.author.copyright || (S.author.name ? "\u00a9 " + (S.author.year || new Date().getFullYear()) + " " + S.author.name : "");
  const ht = $("#hero-title"); if (ht) ht.textContent = S.author.book_title || "Build your own materia medica";
  const vc = $("#version-chip"); if (vc) vc.textContent = "v" + APP.version;
  const ft = $("#foot-title"); if (ft) ft.textContent = APP.name;
  const fm = $("#foot-maker"); if (fm) fm.textContent = "by " + MAKER.name + (MAKER.credentials ? ", " + MAKER.credentials : "");
  const fl = $("#foot-legal"); if (fl) fl.textContent = "\u00a9 " + LICENCE.year + " " + LICENCE.holder + " \u00b7 " + LICENCE.name + " \u2014 " + LICENCE.short;
  const fr = $("#foot-repo"); if (fr && fr.setAttribute) fr.href = APP.repo;
}

/* ---------------- dashboard ---------------- */
function renderDashboard() {
  const cured = S.cases.filter(c => /cured|improved/i.test(c.outcome || "")).length;
  const stats = [
    ["Remedies", S.remedies.length], ["Symptoms", S.symptoms.length],
    ["Chapters", S.sections.length], ["Rubrics", S.rubrics.length],
    ["Cases", S.cases.length], ["Success", S.cases.length ? Math.round(cured / S.cases.length * 100) + "%" : "—"],
  ];
  $("#dash-stats").innerHTML = stats.map(([k, v]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join("");
  const recent = S.cases.slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).slice(0, 5);
  $("#dash-cases").innerHTML = recent.length
    ? `<table><thead><tr><th>Initials</th><th>Remedy</th><th>Outcome</th><th>Date</th></tr></thead><tbody>`
      + recent.map(c => `<tr><td>${esc(c.patient_initials)}</td><td>${esc(remedyName(c.prescribed_remedy_id))}</td><td>${esc(c.outcome)}</td><td>${esc((c.date || "").slice(0, 10))}</td></tr>`).join("")
      + `</tbody></table>`
    : emptyState("No cases yet.", ICON.clip);
}

/* ---------------- materia medica ---------------- */
function renderMM() {
  const q = S.remQuery;
  if (!q) {
    $("#rem-list").innerHTML = S.remedies.length ? S.remedies.map(r => {
      const n = S.symptoms.filter(s => s.remedy_id === r.id).length;
      return `<button class="list-item${r.id === S.remSel ? " sel" : ""}" data-rem="${r.id}">
        <span class="li-title">${esc(r.name)}</span>
        <span class="li-sub">${esc(r.abbrev || "")}${r.abbrev ? " · " : ""}${n} symptom${n === 1 ? "" : "s"}</span></button>`;
    }).join("") : emptyState("No remedies yet — add one.", ICON.leaf);
    renderRemDetail();
    return;
  }

  /* A query searches everything: remedies by name and common name, symptoms by
   * their description, and rubrics — which the app could not search at all. */
  const result = MS.query(searchIndex(), q, { limit: 60 });
  if (result.reason) {
    $("#rem-list").innerHTML = `<div class="list-note">${esc(result.reason)}</div>`;
    renderRemDetail();
    return;
  }
  const groups = [["remedy", "Remedies"], ["symptom", "Symptoms"], ["rubric", "Rubrics"]];
  const dropped = result.dropped.length
    ? `<div class="list-note">Ignored the common word${result.dropped.length === 1 ? "" : "s"} ${esc(result.dropped.join(", "))}.</div>`
    : "";
  const body = groups.map(([kind, title]) => {
    const rows = result.hits.filter(h => h.kind === kind);
    if (!rows.length) return "";
    return `<div class="list-group">${title} <span class="muted small">(${rows.length})</span></div>` + rows.map(h => {
      if (kind === "remedy") {
        const n = S.symptoms.filter(s => s.remedy_id === h.id).length;
        return `<button class="list-item${h.id === S.remSel ? " sel" : ""}" data-rem="${h.id}">
          <span class="li-title">${esc(h.label)}</span>
          <span class="li-sub">${esc(h.meta.abbrev || "")}${h.meta.abbrev ? " · " : ""}${n} symptom${n === 1 ? "" : "s"}</span></button>`;
      }
      if (kind === "symptom") {
        return `<button class="list-item" data-rem="${h.meta.remedy_id}">
          <span class="li-title">${esc(h.label)}</span>
          <span class="li-sub">${esc(h.meta.remedy || "remedy")} · symptom</span></button>`;
      }
      return `<button class="list-item" data-rub-go="${h.id}" data-sec="${h.meta.section_id}">
        <span class="li-title">${esc(h.label)}</span>
        <span class="li-sub">${esc(h.meta.section || "chapter")} · rubric${h.meta.graded ? " · " + h.meta.graded + " graded" : ""}</span></button>`;
    }).join("");
  }).join("");
  $("#rem-list").innerHTML = (dropped + body) || emptyState("Nothing matches that.", ICON.leaf);
  renderRemDetail();
}
function renderRemDetail() {
  const r = S.remedies.find(x => x.id === S.remSel);
  const d = $("#rem-detail");
  if (!r) { d.innerHTML = emptyState("Select a remedy, or add a new one.", ICON.leaf); return; }
  const syms = S.symptoms.filter(s => s.remedy_id === r.id);
  d.innerHTML = `
    <div class="detail-head">
      <h2 contenteditable="false">${esc(r.name)}</h2>
      <button class="btn danger small" data-rem-del="${r.id}">Delete remedy</button>
    </div>
    <div class="form-grid tight">
      <label>Name<input data-store="remedies" data-id="${r.id}" data-field="name" value="${esc(r.name)}"></label>
      <label>Abbreviation<input data-store="remedies" data-id="${r.id}" data-field="abbrev" value="${esc(r.abbrev || "")}"></label>
      <label>Common name<input data-store="remedies" data-id="${r.id}" data-field="common_name" value="${esc(r.common_name || "")}"></label>
      <label>Kingdom<input data-store="remedies" data-id="${r.id}" data-field="kingdom" value="${esc(r.kingdom || "")}"></label>
      <label>Family<input data-store="remedies" data-id="${r.id}" data-field="family" value="${esc(r.family || "")}"></label>
      <label>Source<input data-store="remedies" data-id="${r.id}" data-field="source" value="${esc(r.source || "")}"></label>
      <label class="full">Notes<textarea data-store="remedies" data-id="${r.id}" data-field="notes" rows="2">${esc(r.notes || "")}</textarea></label>
    </div>
    <div class="sub-head"><h3>Symptoms <span class="muted small">(${syms.length})</span></h3>
      <button class="btn small" data-sym-add="${r.id}">+ Add symptom</button></div>
    <div class="sym-list">
      ${syms.length ? syms.map(s => `
        <div class="sym-row">
          <input class="w-chapter" data-store="symptoms" data-id="${s.id}" data-field="chapter" value="${esc(s.chapter || "General")}" placeholder="Chapter">
          <textarea class="w-text" data-store="symptoms" data-id="${s.id}" data-field="text" rows="2" placeholder="Symptom text">${esc(s.text || "")}</textarea>
          <select class="w-grade" data-store="symptoms" data-id="${s.id}" data-field="grade">${gradeOptions(s.grade)}</select>
          <input class="w-mod" data-store="symptoms" data-id="${s.id}" data-field="modalities" value="${esc((s.modalities || []).map(m => (m.dir && m.dir !== "ws" ? m.dir + " " : "") + m.text).join("; "))}" placeholder="worse night; better motion">
          <button class="btn danger small" data-sym-del="${s.id}">×</button>
        </div>`).join("") : `<p class="muted small">No symptoms recorded for this remedy.</p>`}
    </div>`;
}

/* ---------------- repertory ---------------- */
function renderRep() {
  const sel = $("#sec-select");
  sel.innerHTML = S.sections.length
    ? S.sections.map(s => `<option value="${s.id}"${s.id === S.secSel ? " selected" : ""}>${esc(s.title)}</option>`).join("")
    : `<option value="">— no chapters —</option>`;
  const sec = S.sections.find(x => x.id === S.secSel);
  const list = $("#rub-list");
  if (!sec) { list.innerHTML = emptyState("No chapters yet. Add one to begin your repertory.", ICON.book); return; }
  const rubs = S.rubrics.filter(r => r.section_id === sec.id);
  list.innerHTML = rubs.length ? rubs.map(r => {
    const chips = (r.remedies || []).map((l, i) => `
      <span class="rx-chip">
        <span class="rx-name">${esc(remedyAbbrev(l.remedy_id))}</span>
        <select data-link-grade="${r.id}:${i}" class="rx-grade" title="Grade">${gradeOptions(l.grade)}</select>
        <button class="rx-x" data-link-del="${r.id}:${i}" title="Remove">×</button>
      </span>`).join("");
    return `<div class="rub-row" data-rubric="${r.id}">
      <div class="rub-fields">
        <input class="rub-text" data-store="rubrics" data-id="${r.id}" data-field="text" value="${esc(r.text)}" placeholder="Rubric text">
        <input class="rub-parent" data-store="rubrics" data-id="${r.id}" data-field="parent" value="${esc(r.parent || "")}" placeholder="Parent (optional)">
        <button class="btn danger small" data-rub-del="${r.id}">×</button>
      </div>
      <input class="rub-note" data-store="rubrics" data-id="${r.id}" data-field="note" value="${esc(r.note || "")}" placeholder="Note (optional)">
      <div class="rx-wrap">
        ${chips}
        <input class="rx-add" list="remedy-names" data-link-add="${r.id}" placeholder="+ remedy" autocomplete="off">
      </div>
    </div>`;
  }).join("") : emptyState("No rubrics in this chapter yet.", ICON.book);
  ensureDatalist();
}
function ensureDatalist() {
  let dl = $("#remedy-names");
  if (!dl) { dl = document.createElement("datalist"); dl.id = "remedy-names"; document.body.appendChild(dl); }
  dl.innerHTML = S.remedies.map(r => `<option value="${esc(r.abbrev || r.name)}">${esc(r.name)}</option>`).join("");
}

/* ---------------- cases ---------------- */
function renderCases() {
  const sel = $("#case-remedy");
  sel.innerHTML = `<option value="">—</option>` + S.remedies.map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join("");
  const filter = $("#case-filter").value;
  const rows = S.cases.filter(c => !filter || c.outcome === filter).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  $("#case-list").innerHTML = rows.length
    ? `<table><thead><tr><th>Initials</th><th>Age</th><th>Remedy</th><th>Potency</th><th>Outcome</th><th>Date</th><th></th></tr></thead><tbody>`
      + rows.map(c => `<tr><td>${esc(c.patient_initials)}</td><td>${esc(c.age)}</td><td>${esc(remedyName(c.prescribed_remedy_id))}</td><td>${esc(c.potency)}</td><td>${esc(c.outcome)}</td><td>${esc((c.date || "").slice(0, 10))}</td>
        <td class="row-actions"><button class="btn small" data-case-edit="${c.id}">Edit</button><button class="btn danger small" data-case-del="${c.id}">×</button></td></tr>`).join("")
      + `</tbody></table>`
    : emptyState(`No cases${filter ? " with that outcome" : " yet."}`, ICON.clip);
}

/* ---------------- marking ---------------- */
function renderMarking() {
  const root = $("#marking-root");
  const m = S.marking;
  const diagram = `<figure class="diagram">${MARKING_SCALE}</figure>`;
  root.innerHTML = diagram + m.schemes.map(sc => `
    <div class="scheme${sc.id === m.active ? " active" : ""}" data-scheme="${sc.id}">
      <div class="scheme-head">
        <label class="check"><input type="radio" name="active-scheme" ${sc.id === m.active ? "checked" : ""} data-scheme-active="${sc.id}"> Active</label>
        <input class="scheme-name" data-store="scheme" data-id="${sc.id}" data-field="name" value="${esc(sc.name)}">
        <button class="btn danger small" data-scheme-del="${sc.id}">Delete</button>
      </div>
      <p class="muted small">${esc(sc.description || "")}</p>
      <table class="mark-table"><thead><tr><th>Value</th><th>Label</th><th>Style</th><th></th></tr></thead><tbody>
        ${sc.levels.map((l, i) => `<tr>
          <td><input type="number" class="w-v" data-store="level" data-id="${sc.id}:${i}" data-field="v" value="${l.v}"></td>
          <td><input class="w-l" data-store="level" data-id="${sc.id}:${i}" data-field="label" value="${esc(l.label)}"></td>
          <td><select data-store="level" data-id="${sc.id}:${i}" data-field="style">${DB.STYLES.map(st => `<option value="${st}"${st === l.style ? " selected" : ""}>${st}</option>`).join("")}</select></td>
          <td><button class="btn danger small" data-level-del="${sc.id}:${i}">×</button></td>
        </tr>`).join("")}
      </tbody></table>
      <button class="btn small" data-level-add="${sc.id}">+ Add level</button>
      <div class="preview">Preview: ${sc.levels.map(l => `<span class="${styleClass(l.style)}">${esc(l.label)}</span>`).join(" &nbsp; ")}</div>
    </div>`).join("");
}
function styleClass(style) { return { italic: "st-i", bold: "st-b", caps: "st-c", "bold-italic": "st-bi", superscript: "st-sup" }[style] || ""; }

/* ---------------- author ---------------- */
function renderAuthor() {
  const a = S.author;
  ["book_title", "edition", "year", "name", "credentials", "clinic", "email", "website", "copyright", "license"].forEach(k => {
    const el = $("#a-" + k); if (el) el.value = a[k] == null ? "" : a[k];
  });
}

/* ---------------- data ---------------- */
function renderData() {
  const fmt = $("#exp-format").value;
  $("#csv-one-wrap").hidden = fmt !== "csv-one";
  $("#scope-wrap").hidden = !["pdf", "html"].includes(fmt);
  const notes = {
    "json-native": "A complete backup — re-import it here to restore everything.",
    "json-omm-rep": "Matches the OMM reader schema (sections → rubrics → remedy_table).",
    "json-omm-mm": "Matches the OMM reader schema (remedies → symptoms).",
    "json-omm-both": "A zip with both OMM files.",
    "csv-bundle": "A zip with remedies.csv, symptoms.csv, repertory.csv and cases.csv.",
    "csv-one": "One dataset as a single CSV file.",
    "xlsx": "An Excel workbook: Info, Remedies, Symptoms, Repertory, Cases, Marking.",
    "pdf": "A printable document with your author details and copyright.",
    "html": "A self-contained, styled HTML document you can open or host.",
    "sql": "Portable INSERT statements — load into SQLite, Postgres or MySQL.",
    "sqlite": "A real SQLite database file with remedy, symptom, rubric and case tables.",
  };
  $("#exp-note").textContent = notes[fmt] || "";
}

/* ---------------- help ---------------- */
function docBlock(b) {
  if (b.h) return `<h3>${esc(b.h)}</h3>`;
  if (b.p) return `<p>${esc(b.p)}</p>`;
  if (b.list) return `<ul>${b.list.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
  if (b.steps) return `<ol>${b.steps.map(x => `<li>${esc(x)}</li>`).join("")}</ol>`;
  if (b.table) return `<div class="table-scroll"><table><thead><tr>${b.table.head.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>`
    + b.table.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("") + `</tbody></table></div>`;
  return "";
}
function renderHelp() {
  const faq = FAQ.map(f => `<div class="faq"><b>${esc(f.q)}</b><p>${esc(f.a)}</p></div>`).join("");
  $("#help-root").innerHTML =
    `<figure class="diagram">${WORKFLOW}<figcaption>How the pieces fit together.</figcaption></figure>`
    + HOWTO.map(docBlock).join("")
    + `<h3>Under the hood</h3><figure class="diagram">${ARCHITECTURE}<figcaption>A browser-only app — nothing leaves the device unless you export it.</figcaption></figure>`
    + `<h3>Questions</h3>` + faq;
}

/* ---------------- about ---------------- */
function renderAbout() {
  const links = [
    `<a href="${esc(MAKER.githubUrl)}" target="_blank" rel="noopener">GitHub @${esc(MAKER.github)}</a>`,
    `<a href="mailto:${esc(MAKER.email)}">${esc(MAKER.email)}</a>`,
    `<a href="${esc(MAKER.website)}" target="_blank" rel="noopener">Website</a>`,
  ].join("");
  const chips = ["Offline-first", "Zero dependencies", "Vanilla JS", "No tracking", "PWA"].map(t => `<span>${esc(t)}</span>`).join("");
  $("#about-root").innerHTML = `
    <div class="card-block dedication">
      <h2>${esc(DEDICATION.title)}</h2>
      <p class="ded-lead">${esc(DEDICATION.lead)}</p>
      ${DEDICATION.paragraphs.map(t => `<p>${esc(t)}</p>`).join("")}
      <p class="ded-sign">&mdash; ${esc(DEDICATION.signoff)}</p>
    </div>
    <div class="card-block">
      <div class="maker">
        <div class="monogram">${esc(MAKER.initials)}</div>
        <div class="maker-body">
          <h3>${esc(MAKER.name)}</h3>
          <div class="role">${esc(MAKER.role)}${MAKER.credentials ? " · " + esc(MAKER.credentials) : ""}</div>
          <p class="tagline">&ldquo;${esc(MAKER.tagline)}&rdquo;</p>
          <p>${esc(MAKER.blurb)}</p>
          <div class="kv">${links}</div>
        </div>
      </div>
    </div>
    <div class="card-block">
      <h2>About this app</h2>
      <p><b>${esc(APP.name)}</b> <span class="version-chip">v${esc(APP.version)}</span></p>
      <p class="muted">${esc(APP.tagline)}</p>
      <div class="badge-row kv">${chips}</div>
      <div class="kv">
        <a href="${esc(APP.repo)}" target="_blank" rel="noopener">Source code</a>
        <a href="${esc(APP.live)}" target="_blank" rel="noopener">Live app</a>
        <button class="linklike" id="about-tour" type="button">Take the tour</button>
      </div>
    </div>
    <div class="card-block">
      <h2>How it is built</h2>
      <figure class="diagram">${ARCHITECTURE}</figure>
    </div>
    <div class="card-block">
      <h2>Licence</h2>
      <div class="licence">
        <div class="licence-head">
          <b>${esc(LICENCE.name)}</b>
          <span class="spacer"></span>
          <span class="muted small">&copy; ${esc(LICENCE.year)} ${esc(LICENCE.holder)}</span>
        </div>
        <div class="licence-body">
          <p>${esc(LICENCE.summary)}</p>
          <ul>${LICENCE.clauses.map(c => `<li>${esc(c)}</li>`).join("")}</ul>
          <details><summary class="muted small">Full licence text</summary><pre>${esc(LICENCE.full)}</pre></details>
        </div>
      </div>
    </div>`;
  const bt = $("#about-tour"); if (bt) bt.addEventListener("click", openTour);
}

function openTour() { startTour({ onFinish: () => DB.setSetting("tourDone", true) }); }

/* ================= events ================= */
function bind() {
  $$(".tab").forEach(b => b.addEventListener("click", () => { S.tab = b.dataset.tab; render(); }));
  document.addEventListener("click", (e) => {
    const g = e.target && e.target.closest ? e.target.closest("[data-goto]") : null;
    if (g) { S.tab = g.dataset.goto; render(); }
  });

  /* theme */
  $("#theme-btn").addEventListener("click", () => {
    const order = ["auto", "light", "dark"];
    const cur = document.documentElement.getAttribute("data-theme") || "auto";
    const next = order[(order.indexOf(cur) + 1) % order.length];
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (_) {}
  });

  /* generic inline save */
  document.addEventListener("change", onFieldChange);
  document.addEventListener("input", onFieldInput);

  /* materia medica */
  $("#rem-search").addEventListener("input", e => { S.remQuery = e.target.value; renderMM(); });
  $("#rem-new").addEventListener("click", async () => {
    const id = await DB.db.put("remedies", { name: "New remedy", abbrev: "", common_name: "", kingdom: "", family: "", source: "", notes: "", created_at: now(), updated_at: now() });
    S.remSel = id; await reload(); S.tab = "mm"; render();
    const inp = $('.detail-head ~ .form-grid input[data-field="name"]'); if (inp) inp.focus();
  });
  $("#rem-list").addEventListener("click", e => {
    const rub = e.target.closest("[data-rub-go]");
    if (rub) { S.secSel = Number(rub.dataset.sec); S.tab = "rep"; render(); return; }
    const b = e.target.closest("[data-rem]");
    if (b) { S.remSel = Number(b.dataset.rem); renderMM(); }
  });
  $("#rem-detail").addEventListener("click", async e => {
    const del = e.target.closest("[data-rem-del]");
    if (del) { if (!confirm("Delete this remedy and its symptoms?")) return; const id = Number(del.dataset.remDel);
      for (const s of S.symptoms.filter(s => s.remedy_id === id)) await DB.db.del("symptoms", s.id);
      for (const r of S.rubrics) { const links = (r.remedies || []).filter(l => l.remedy_id !== id); if (links.length !== (r.remedies || []).length) { r.remedies = links; await DB.db.put("rubrics", r); } }
      await DB.db.del("remedies", id); S.remSel = null; await reload(); renderMM(); return; }
    const add = e.target.closest("[data-sym-add]");
    if (add) { await DB.db.put("symptoms", { remedy_id: Number(add.dataset.symAdd), chapter: "General", text: "", grade: null, modalities: [], notes: "", created_at: now() }); await reload(); renderMM(); return; }
    const sd = e.target.closest("[data-sym-del]");
    if (sd) { await DB.db.del("symptoms", Number(sd.dataset.symDel)); await reload(); renderMM(); }
  });

  /* repertory */
  $("#sec-select").addEventListener("change", e => { S.secSel = Number(e.target.value); renderRep(); });
  $("#sec-new").addEventListener("click", async () => {
    const title = prompt("Chapter title (e.g. Mind, Head, Stomach):"); if (!title) return;
    const id = await DB.db.put("sections", { title, order: S.sections.length + 1, created_at: now() });
    S.secSel = id; await reload(); renderRep();
  });
  $("#sec-rename").addEventListener("click", async () => {
    const sec = S.sections.find(x => x.id === S.secSel); if (!sec) return;
    const title = prompt("Rename chapter:", sec.title); if (!title) return;
    sec.title = title; await DB.db.put("sections", sec); await reload(); renderRep();
  });
  $("#sec-del").addEventListener("click", async () => {
    const sec = S.sections.find(x => x.id === S.secSel); if (!sec) return;
    if (!confirm(`Delete chapter “${sec.title}” and its rubrics?`)) return;
    for (const r of S.rubrics.filter(r => r.section_id === sec.id)) await DB.db.del("rubrics", r.id);
    await DB.db.del("sections", sec.id); S.secSel = null; await reload(); renderRep();
  });
  $("#rub-new").addEventListener("click", async () => {
    if (!S.secSel) { toast("Add a chapter first.", true); return; }
    await DB.db.put("rubrics", { section_id: S.secSel, text: "", parent: null, note: "", remedies: [], created_at: now() });
    await reload(); renderRep();
    const inputs = $$("#rub-list .rub-text"); const last = inputs[inputs.length - 1]; if (last) last.focus();
  });
  $("#rub-list").addEventListener("click", async e => {
    const rd = e.target.closest("[data-rub-del]"); if (rd) { await DB.db.del("rubrics", Number(rd.dataset.rubDel)); await reload(); renderRep(); return; }
    const ld = e.target.closest("[data-link-del]"); if (ld) {
      const [rid, i] = ld.dataset.linkDel.split(":").map(Number); const r = S.rubrics.find(x => x.id === rid); if (!r) return;
      r.remedies.splice(i, 1); await DB.db.put("rubrics", r); await reload(); renderRep(); return;
    }
  });
  $("#rub-list").addEventListener("change", async e => {
    const g = e.target.closest("[data-link-grade]"); if (g) {
      const [rid, i] = g.dataset.linkGrade.split(":").map(Number); const r = S.rubrics.find(x => x.id === rid); if (!r) return;
      r.remedies[i].grade = g.value === "" ? null : Number(g.value); await DB.db.put("rubrics", r); return;
    }
    const a = e.target.closest("[data-link-add]"); if (a && a.value.trim()) {
      const rid = Number(a.dataset.linkAdd); const r = S.rubrics.find(x => x.id === rid); if (!r) return;
      const token = a.value.trim().toLowerCase();
      const rem = S.remedies.find(x => (x.abbrev || "").toLowerCase() === token || x.name.toLowerCase() === token);
      if (!rem) { toast("No remedy matches “" + a.value + "”. Add it in Materia Medica first.", true); a.value = ""; return; }
      if ((r.remedies || []).some(l => l.remedy_id === rem.id)) { a.value = ""; return; }
      r.remedies = r.remedies || []; r.remedies.push({ remedy_id: rem.id, grade: null, polarity: "+", note: "" });
      await DB.db.put("rubrics", r); await reload(); renderRep();
    }
  });

  /* cases */
  $("#case-form").addEventListener("submit", onCaseSubmit);
  $("#case-reset").addEventListener("click", () => { $("#case-form").reset(); $("#case-id").value = ""; $("#case-form-title").textContent = "Log a case"; });
  $("#case-filter").addEventListener("change", renderCases);
  $("#case-list").addEventListener("click", async e => {
    const ed = e.target.closest("[data-case-edit]"); if (ed) {
      const c = S.cases.find(x => x.id === Number(ed.dataset.caseEdit)); if (!c) return;
      $("#case-id").value = c.id; $("#case-initials").value = c.patient_initials || ""; $("#case-age").value = c.age || "";
      $("#case-gender").value = c.gender || ""; $("#case-remedy").value = c.prescribed_remedy_id || "";
      $("#case-potency").value = c.potency || ""; $("#case-dosage").value = c.dosage || ""; $("#case-outcome").value = c.outcome || "";
      $("#case-date").value = (c.date || "").slice(0, 10); $("#case-complaint").value = c.chief_complaint || ""; $("#case-notes").value = c.follow_up_notes || "";
      $("#case-form-title").textContent = "Edit case"; $("#case-form").scrollIntoView({ behavior: "smooth", block: "start" }); return;
    }
    const dd = e.target.closest("[data-case-del]"); if (dd) { if (!confirm("Delete this case?")) return; await DB.db.del("cases", Number(dd.dataset.caseDel)); await reload(); renderCases(); }
  });

  /* marking */
  $("#scheme-new").addEventListener("click", async () => {
    const name = prompt("Name your marking scheme:"); if (!name) return;
    const id = "u" + Date.now();
    S.marking.schemes.push({ id, name, description: "Custom scheme.", levels: [{ v: 1, label: "1", style: "plain" }, { v: 2, label: "2", style: "italic" }, { v: 3, label: "3", style: "bold" }] });
    await DB.setMarking(S.marking); renderMarking();
  });
  $("#marking-root").addEventListener("change", async e => {
    const act = e.target.closest("[data-scheme-active]"); if (act) { S.marking.active = act.dataset.schemeActive; await DB.setMarking(S.marking); renderMarking(); return; }
    if (e.target.dataset.store === "scheme") { const sc = S.marking.schemes.find(s => s.id === e.target.dataset.id); sc.name = e.target.value; await DB.setMarking(S.marking); return; }
    if (e.target.dataset.store === "level") {
      const [sid, i] = e.target.dataset.id.split(":"); const sc = S.marking.schemes.find(s => s.id === sid); const lv = sc.levels[Number(i)];
      const f = e.target.dataset.field; lv[f] = f === "v" ? Number(e.target.value) : e.target.value; await DB.setMarking(S.marking); renderMarking(); return;
    }
  });
  $("#marking-root").addEventListener("click", async e => {
    const sd = e.target.closest("[data-scheme-del]"); if (sd) {
      if (S.marking.schemes.length <= 1) { toast("Keep at least one scheme.", true); return; }
      if (!confirm("Delete this scheme?")) return;
      const id = sd.dataset.schemeDel; S.marking.schemes = S.marking.schemes.filter(s => s.id !== id);
      if (S.marking.active === id) S.marking.active = S.marking.schemes[0].id;
      await DB.setMarking(S.marking); renderMarking(); return;
    }
    const la = e.target.closest("[data-level-add]"); if (la) { const sc = S.marking.schemes.find(s => s.id === la.dataset.levelAdd); const maxv = Math.max(0, ...sc.levels.map(l => Number(l.v))); sc.levels.push({ v: maxv + 1, label: String(maxv + 1), style: "plain" }); await DB.setMarking(S.marking); renderMarking(); return; }
    const ld = e.target.closest("[data-level-del]"); if (ld) { const [sid, i] = ld.dataset.levelDel.split(":"); const sc = S.marking.schemes.find(s => s.id === sid); if (sc.levels.length <= 1) { toast("A scheme needs at least one level.", true); return; } sc.levels.splice(Number(i), 1); await DB.setMarking(S.marking); renderMarking(); return; }
  });

  /* author */
  $("#author-form").addEventListener("submit", async e => {
    e.preventDefault();
    const a = {};
    ["book_title", "edition", "year", "name", "credentials", "clinic", "email", "website", "copyright", "license"].forEach(k => { a[k] = $("#a-" + k).value; });
    S.author = a; await DB.setSetting("author", a); renderHeader(); toast("Author details saved.");
  });

  /* data */
  const ts = $("#tour-start"); if (ts) ts.addEventListener("click", openTour);
  const htour = $("#hero-tour"); if (htour) htour.addEventListener("click", openTour);
  const hp = $("#help-print"); if (hp) hp.addEventListener("click", () => { if (window.print) window.print(); });

  $("#exp-format").addEventListener("change", renderData);
  $("#export-btn").addEventListener("click", doExport);
  $("#import-btn").addEventListener("click", doImport);
  $("#clear-btn").addEventListener("click", async () => {
    if (!confirm("Erase ALL data from this browser? This cannot be undone.")) return;
    if (!confirm("Really erase everything? Export a backup first if unsure.")) return;
    await DB.db.clearAll(); S.remSel = S.secSel = null; await reload(); render(); toast("All data erased.");
  });
}

async function onFieldChange(e) {
  const t = e.target;
  if (!t.dataset || !t.dataset.store) return;
  const store = t.dataset.store;
  if (store === "scheme" || store === "level") return; // handled by marking listener
  if (store === "rubrics" || store === "remedies" || store === "symptoms") {
    const id = Number(t.dataset.id); const field = t.dataset.field;
    const row = (store === "rubrics" ? S.rubrics : store === "remedies" ? S.remedies : S.symptoms).find(x => x.id === id);
    if (!row) return;
    if (field === "grade") row.grade = t.value === "" ? null : Number(t.value);
    else if (field === "modalities") row.modalities = t.value.split(";").map(x => x.trim()).filter(Boolean).map(x => { const m = x.match(/^(worse|better|ws)\s+(.*)$/i); return m ? { dir: m[1].toLowerCase(), text: m[2] } : { dir: "ws", text: x }; });
    else row[field] = t.value;
    row.updated_at = now();
    await DB.db.put(store, row);
    if (store === "remedies" && field === "name") renderMM();
  }
}
function onFieldInput(e) {
  const t = e.target;
  if (t.dataset && t.dataset.store === "remedies" && t.dataset.field === "name") {
    const li = $(".list-item.sel .li-title"); if (li) li.textContent = t.value;
  }
}

async function onCaseSubmit(e) {
  e.preventDefault();
  const id = $("#case-id").value;
  const rec = {
    patient_initials: $("#case-initials").value, age: $("#case-age").value === "" ? "" : Number($("#case-age").value),
    gender: $("#case-gender").value, chief_complaint: $("#case-complaint").value,
    prescribed_remedy_id: $("#case-remedy").value === "" ? null : Number($("#case-remedy").value),
    potency: $("#case-potency").value, dosage: $("#case-dosage").value, outcome: $("#case-outcome").value,
    follow_up_notes: $("#case-notes").value, date: $("#case-date").value || stampName(),
  };
  if (id) rec.id = Number(id);
  await DB.db.put("cases", rec);
  $("#case-form").reset(); $("#case-id").value = ""; $("#case-form-title").textContent = "Log a case";
  await reload(); renderCases(); toast("Case saved.");
}

/* ---------------- export ---------------- */
async function doExport() {
  const data = await B.assemble(DB.db);
  data.author = S.author; data.marking = S.marking;
  const base = slug(S.author.book_title || "materia-medica") + "-" + stampName();
  const fmt = $("#exp-format").value;
  const scope = { remedies: $("#scope-mm").checked, repertory: $("#scope-rep").checked };
  try {
    if (fmt === "json-native") download(base + ".json", B.buildNativeJSON(data), "application/json");
    else if (fmt === "json-omm-rep") download(base + "-repertory.json", B.buildOMMRepertory(data), "application/json");
    else if (fmt === "json-omm-mm") download(base + "-materia-medica.json", B.buildOMMMateriaMedica(data), "application/json");
    else if (fmt === "json-omm-both") download(base + "-omm.zip", zip([
      { name: base + "-repertory.json", data: B.buildOMMRepertory(data) },
      { name: base + "-materia-medica.json", data: B.buildOMMMateriaMedica(data) },
    ]), "application/zip");
    else if (fmt === "csv-bundle") {
      const sets = B.buildCsvSets(data);
      download(base + "-csv.zip", zip(Object.entries(sets).map(([k, rows]) => ({ name: k + ".csv", data: buildCSV(rows[0], rows.slice(1)) }))), "application/zip");
    }
    else if (fmt === "csv-one") { const set = $("#exp-csv-set").value || "remedies"; const sets = B.buildCsvSets(data); const rows = sets[set]; download(base + "-" + set + ".csv", buildCSV(rows[0], rows.slice(1)), "text/csv"); }
    else if (fmt === "xlsx") download(base + ".xlsx", buildXLSX(B.buildXlsxSheets(data)), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    else if (fmt === "pdf") download(base + ".pdf", buildPDF(B.buildPdfDoc(data, scope)), "application/pdf");
    else if (fmt === "html") download(base + ".html", buildHTML(B.buildHtmlDoc(data, scope)), "text/html");
    else if (fmt === "sql") download(base + ".sql", buildSQL({ generated: new Date().toISOString(), author: S.author, tables: B.buildSqlTables(data) }, "sqlite"), "application/sql");
    else if (fmt === "sqlite") download(base + ".sqlite", buildSQLite(B.buildSqlTables(data)), "application/vnd.sqlite3");
    toast("Exported.");
  } catch (err) { console.error(err); toast("Export failed: " + err.message, true); }
}

/* ---------------- import ---------------- */
async function doImport() {
  const f = $("#imp-file").files[0];
  if (!f) { toast("Choose a file first.", true); return; }
  const type = $("#imp-type").value;
  const mode = $("#imp-mode").value;
  const text = await f.text();
  let bundle;
  try {
    if (type === "json") { bundle = IMP.bundleFromJSON(JSON.parse(text)); }
    else { bundle = IMP.bundleFromCSV(type.replace("csv-", ""), text); }
  } catch (err) { toast("Could not read file: " + err.message, true); return; }
  const n = (bundle.remedies || []).length + (bundle.symptoms || []).length + (bundle.sections || []).reduce((a, s) => a + s.rubrics.length, 0) + (bundle.cases || []).length;
  if (!confirm(`Import ${n} record(s) from ${f.name}${mode === "replace" ? ", replacing ALL current data" : ""}?`)) return;
  try { await applyBundle(bundle, mode); await reload(); render(); toast("Imported."); }
  catch (err) { console.error(err); toast("Import failed: " + err.message, true); }
}

async function applyBundle(b, mode) {
  if (mode === "replace") await DB.db.clearAll();
  if (b.author) { const cur = await DB.getSetting("author", { ...DB.DEFAULT_AUTHOR }); await DB.setSetting("author", { ...cur, ...b.author }); }
  if (b.marking) await DB.setSetting("marking", b.marking);

  const existing = await DB.db.all("remedies");
  const byName = {}; existing.forEach(r => { byName[r.name.toLowerCase()] = r; });
  async function ensureRemedy(name, extra) {
    if (!name) return null; const key = String(name).toLowerCase();
    if (byName[key]) return byName[key].id;
    const rec = { name, abbrev: (extra && extra.abbrev) || "", common_name: (extra && extra.common_name) || "", kingdom: (extra && extra.kingdom) || "", family: (extra && extra.family) || "", source: (extra && extra.source) || "", notes: (extra && extra.notes) || "", created_at: now(), updated_at: now() };
    const id = await DB.db.put("remedies", rec); byName[key] = { id, name }; return id;
  }
  for (const r of (b.remedies || [])) await ensureRemedy(r.name, r);
  for (const s of (b.symptoms || [])) {
    const rid = await ensureRemedy(s.remedy);
    await DB.db.put("symptoms", { remedy_id: rid, chapter: s.chapter || "General", text: s.text || "", grade: s.grade == null ? null : s.grade, modalities: s.modalities || [], notes: s.notes || "", created_at: now() });
  }
  let ord = 0;
  for (const sec of (b.sections || [])) {
    ord++;
    const sid = await DB.db.put("sections", { title: sec.title || ("Chapter " + ord), order: sec.order || ord, created_at: now() });
    for (const r of (sec.rubrics || [])) {
      const links = [];
      for (const l of (r.remedies || [])) { const rid = await ensureRemedy(l.remedy); if (rid) links.push({ remedy_id: rid, grade: l.grade == null ? null : l.grade, polarity: l.polarity || "+", note: l.note || "" }); }
      await DB.db.put("rubrics", { section_id: sid, text: r.text || "", parent: r.parent || null, note: r.note || "", remedies: links, created_at: now() });
    }
  }
  for (const c of (b.cases || [])) {
    const rec = { ...c };
    if (c.prescribed_remedy_name) rec.prescribed_remedy_id = await ensureRemedy(c.prescribed_remedy_name);
    delete rec.prescribed_remedy_name;
    if (rec.id == null) delete rec.id;
    await DB.db.put("cases", rec);
  }
}

/* ---------------- boot ---------------- */
async function boot() {
  try { const t = localStorage.getItem("theme"); if (t) document.documentElement.setAttribute("data-theme", t); } catch (_) {}
  await DB.openDB();
  try { const fixed = await DB.migrateLegacy(); if (fixed) console.info("Migrated", fixed, "legacy records."); } catch (e) { console.warn(e); }
  try { await DB.seedIfEmpty(); } catch (e) { console.warn(e); }
  await reload();
  bind();
  S.tab = "dashboard";
  render();
  try {
    const seen = await DB.getSetting("tourDone", false);
    if (!seen) setTimeout(openTour, 600);
  } catch (_) {}
  $("#case-date").value = stampName();
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}
boot();
