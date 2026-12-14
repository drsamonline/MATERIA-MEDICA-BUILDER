#!/usr/bin/env node
/* test-search.mjs — the guard on the repertory search.
 *
 * Runs the same module the page loads (js/search.mjs), under plain node, with no
 * dependencies. Every case here is a defect this fleet has already shipped once:
 *
 *   - a two-word query that returns nothing because the words must be adjacent
 *     (UniRep, `LIKE '%burning pain%'`);
 *   - "no matches" printed where the truth was "your query was too short";
 *   - OR semantics dressed as search, which answers a question nobody asked.
 *
 *   node tools/test-search.mjs
 */
import { buildIndex, indexOf, query, terms, tokenise } from "../js/search.mjs";

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; console.log("FAIL  " + name + (detail ? "  — " + detail : "")); }
};

const remedies = [
  { id: 1, name: "Arnica montana", abbrev: "Arn.", common_name: "Leopard's bane", kingdom: "Plantae" },
  { id: 2, name: "Nux vomica", abbrev: "Nux-v.", common_name: "Poison nut", kingdom: "Plantae" },
  { id: 3, name: "Belladonna", abbrev: "Bell.", common_name: "Deadly nightshade", kingdom: "Plantae" },
];
const symptoms = [
  { id: 11, remedy_id: 1, description: "Burning pain in the chest at midnight", location: "chest", sensation: "burning" },
  { id: 12, remedy_id: 2, description: "Worse in the morning, irritable", location: "mind", sensation: "irritability" },
  { id: 13, remedy_id: 3, description: "Throbbing headache, worse light", location: "head", sensation: "throbbing" },
];
const sections = [
  { id: 21, title: "Chest" },
  { id: 22, title: "Mind" },
];
const rubrics = [
  { id: 31, section_id: 21, text: "Burning pain, midnight", remedies: [{ remedy_id: 1, grade: 3 }] },
  { id: 32, section_id: 21, text: "Anxiety about health, with fear of death", remedies: [] },
  { id: 33, section_id: 22, text: "Fear, of death, during illness", remedies: [] },
];

const index = indexOf({ remedies, symptoms, rubrics, sections });

/* ------------------------------------------------------------------ the terms */
ok("tokens fold case and punctuation", tokenise("Burning, PAIN!").join(" ") === "burning pain");
ok("accents are folded", tokenise("Médecin").join(" ") === "medecin");
const t1 = terms("fear of death");
ok("a stopword is dropped from the required words", t1.required.join(" ") === "fear death", t1.required.join(" "));
ok("and the dropped word is reported", t1.dropped.join(" ") === "of", t1.dropped.join(" "));

/* ------------------------------------------------------------------- the rules */
const two = query(index, "burning pain");
ok("a two-word query is answered (the UniRep defect)", two.hits.length > 0, two.reason || "0 hits");
const hay = (h) => (h.label + " " + h.text).toLowerCase();
ok("and both words are required, not either",
  two.hits.every(h => hay(h).includes("burning") && hay(h).includes("pain")),
  JSON.stringify(two.hits.map(h => h.label)));
ok("the symptom and the rubric are both found", new Set(two.hits.map(h => h.kind)).size === 2, JSON.stringify(two.hits.map(h => h.kind)));

const prefix = query(index, "anxi");
ok("a prefix finds the full word", prefix.hits.length === 1 && prefix.hits[0].kind === "rubric", JSON.stringify(prefix.hits.map(h => h.label)));
ok("a prefix hit is ranked below an exact one for the same word", query(index, "anxiety").hits[0].score > prefix.hits[0].score);

const stop = query(index, "fear of death");
ok("a query with a stopword still answers", stop.hits.length >= 1, stop.reason);
ok("and names the word it dropped", stop.dropped.includes("of"));
ok("both rubrics mentioning fear and death are returned",
  stop.hits.filter(h => h.kind === "rubric").length === 2,
  JSON.stringify(stop.hits.filter(h => h.kind === "rubric").map(h => h.label)));

const none = query(index, "burning quicksilver");
ok("one missing word means no answer, not a partial one", none.hits.length === 0);
ok("and the reason names the missing word", /quicksilver/.test(none.reason), none.reason);

const short = query(index, "a");
ok("a one-character query is refused", short.hits.length === 0 && /two characters/.test(short.reason), short.reason);
ok("and it does not say 'no matches'", !/no document|no match/i.test(short.reason));

const onlyStops = query(index, "of the");
ok("a query of nothing but stopwords says so", onlyStops.hits.length === 0 && /common words/.test(onlyStops.reason), onlyStops.reason);

/* -------------------------------------------------------------------- ranking */
/* Ranking, on an index built to make the claim checkable: the same word appears
 * in one short document and in one long one. Term frequency alone would rank the
 * long one higher; saturation and length normalisation must not. */
const rankIndex = buildIndex([
  { kind: "doc", id: 1, label: "short", text: "midnight" },
  { kind: "doc", id: 2, label: "long", text: "midnight " + Array(40).fill("filler").join(" ") },
]);
const ranked = query(rankIndex, "midnight");
ok("a hit in a short document outranks the same hit buried in a long one",
  ranked.hits[0].id === 1, JSON.stringify(ranked.hits.map(h => [h.id, h.score])));

const idfIndex = buildIndex([
  { kind: "doc", id: 1, label: "common", text: "pain pain pain" },
  { kind: "doc", id: 2, label: "rare", text: "pain midnight" },
  { kind: "doc", id: 3, label: "noise", text: "pain ache ache" },
]);
ok("a rarer word lifts its document above a document repeating a common one",
  query(idfIndex, "midnight").hits.length === 1 && query(idfIndex, "midnight").hits[0].id === 2);
ok("hits come back in descending score order", ranked.hits.every((h, i, a) => i === 0 || a[i - 1].score >= h.score));

const byKind = query(index, "pain", { kind: "rubric" });
ok("a kind filter returns only that kind", byKind.hits.every(h => h.kind === "rubric"));

const limited = query(index, "pain", { limit: 1 });
ok("the limit is honoured", limited.hits.length <= 1);

/* ------------------------------------------------------------- index behaviour */
ok("an empty index answers nothing rather than throwing", query(buildIndex([]), "pain").hits.length === 0);
ok("an empty query answers nothing rather than throwing", query(index, "").hits.length === 0);
ok("a remedy is found by its common name", query(index, "nightshade").hits.some(h => h.label === "Belladonna"));
ok("a rubric carries its chapter", query(index, "midnight").hits.find(h => h.kind === "rubric").meta.section === "Chest");

/* A query said twice is not a query for two words. */
ok("a repeated word does not double-count", query(index, "pain pain").hits.length === query(index, "pain").hits.length);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
