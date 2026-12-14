/* search.mjs — ranked search across remedies, symptoms and rubrics.
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * (c) 2026 Dr Sohil Momin
 *
 * Why this exists: the Materia Medica tab filtered *remedy names* with
 * `String.includes`, and nothing searched a symptom or a rubric at all. A
 * repertory is read by its rubrics — "burning pain, midnight" is the question a
 * practitioner actually asks — so the one thing the app could not search was
 * the content it exists to hold.
 *
 * The four rules, each of which is a defect somewhere else in this fleet:
 *
 *  1. **Every word is required** (AND, not OR). A search that returns anything
 *     containing *any* word answers a question nobody asked. UniRep returned
 *     0 rows for every two-word query because `LIKE '%burning pain%'` needs the
 *     words adjacent; the fix there was an index, and the fix here is the same.
 *  2. **A word may be a prefix.** "anxi" finds "anxiety". That is how people
 *     type into a search box.
 *  3. **A stopword is dropped and said to be dropped.** "fear of death" should
 *     not fail because a rubric wrote "Fear, death". The reply names what was
 *     dropped, so a thin result is explained rather than mysterious.
 *  4. **A one-character query is refused, not answered.** "No matches" would
 *     read as "this word is not in your repertory", which is a different and
 *     false statement.
 *
 * Nothing here touches the DOM or IndexedDB, so it runs in a browser and under
 * node in `tools/test-search.mjs` — the same code, not a copy.
 */

/** Words too common to require. Kept short on purpose: every entry is a word
 *  whose absence from a rubric says nothing about the rubric. */
export const STOPWORDS = new Set(["a", "an", "and", "of", "the", "in", "on", "to", "for", "with"]);

/** The minimum length of a query worth answering. */
export const MIN_QUERY = 2;

/** Fold case and punctuation, and collapse whitespace. */
export function normalise(text) {
  return String(text == null ? "" : text)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")   // drop combining marks: "Médecin" → "medecin"
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Tokens of a string, in order, with repeats kept (a term said twice counts). */
export function tokenise(text) {
  const n = normalise(text);
  return n ? n.split(" ") : [];
}

/**
 * Build an index over documents.
 *
 * @param {Array<{kind:string,id:any,label:string,text:string,meta?:object}>} docs
 * @returns {{docs:Array, postings:Map<string,Map<number,number>>, lengths:number[], avg:number}}
 */
export function buildIndex(docs) {
  const postings = new Map();
  const lengths = [];
  (docs || []).forEach((doc, i) => {
    const tokens = tokenise([doc.label, doc.text].filter(Boolean).join(" "));
    lengths[i] = tokens.length;
    for (const token of tokens) {
      let bucket = postings.get(token);
      if (!bucket) postings.set(token, (bucket = new Map()));
      bucket.set(i, (bucket.get(i) || 0) + 1);
    }
  });
  const total = lengths.reduce((a, b) => a + b, 0);
  return {
    docs: (docs || []).slice(),
    postings,
    lengths,
    avg: lengths.length ? total / lengths.length : 0,
  };
}

/** Which tokens a query requires, and which were dropped as stopwords. */
export function terms(query) {
  const all = tokenise(query);
  const required = [];
  const dropped = [];
  for (const token of all) {
    if (STOPWORDS.has(token)) {
      if (!dropped.includes(token)) dropped.push(token);
    } else if (!required.includes(token)) {
      required.push(token);
    }
  }
  return { required, dropped, all };
}

/** Does a document token start with the query token? Prefix match, one way only. */
function startsWithAny(token, query) {
  return token.startsWith(query);
}

/**
 * Rank the index for a query.
 *
 * @param {object} index as returned by buildIndex
 * @param {string} query
 * @param {{kind?:string, limit?:number}} [opts]
 * @returns {{hits:Array<{kind,id,label,text,meta,score}>, dropped:string[], reason:string}}
 *   `reason` is non-empty when the query was not answered — too short, or only
 *   stopwords — and the caller should print it rather than "no matches".
 */
export function query(index, text, opts = {}) {
  const { required, dropped, all } = terms(text);
  const limit = opts.limit || 40;
  if (!all.length) return { hits: [], dropped: [], reason: "Type at least two characters." };
  if (all.join("").length < MIN_QUERY) {
    return { hits: [], dropped: [], reason: "Type at least two characters." };
  }
  if (!required.length) {
    return {
      hits: [],
      dropped,
      reason: `"${all.join(" ")}" is all common words — add a word that describes what you are looking for.`,
    };
  }

  const total = index.docs.length || 1;
  const scores = new Map();

  for (const term of required) {
    // A prefix can match several index tokens; each contributes, so a query that
    // matches a rarer full word outranks one that only matches a common stem.
    const matching = [];
    for (const [token, bucket] of index.postings) {
      if (startsWithAny(token, term)) matching.push([token, bucket]);
    }
    if (!matching.length) {
      return {
        hits: [],
        dropped,
        reason: `No document contains “${term}”.`,
      };
    }
    for (const [token, bucket] of matching) {
      const df = bucket.size;
      const idf = Math.log(1 + total / df);
      // A prefix hit on a longer word is slightly weaker than an exact one.
      const exactness = token === term ? 1 : 0.85;
      for (const [docIndex, tf] of bucket) {
        const length = index.lengths[docIndex] || 1;
        const norm = 1 + Math.log(tf);
        const sat = norm / (1 + 0.5 * (length / (index.avg || 1)));   // BM25-ish saturation
        scores.set(docIndex, (scores.get(docIndex) || 0) + idf * sat * exactness);
      }
    }
  }

  const hits = [];
  for (const [docIndex, score] of scores) {
    const doc = index.docs[docIndex];
    if (opts.kind && doc.kind !== opts.kind) continue;
    hits.push({ ...doc, score });
  }
  hits.sort((a, b) => b.score - a.score || String(a.label).localeCompare(String(b.label)));
  return { hits: hits.slice(0, limit), dropped, reason: "" };
}

/** The index of everything the app holds, one document per searchable row. */
export function indexOf({ remedies = [], symptoms = [], rubrics = [], sections = [] }) {
  const sectionTitle = new Map(sections.map((s) => [s.id, s.title || ""]));
  const remedyName = new Map(remedies.map((r) => [r.id, r.name || ""]));
  const docs = [];
  for (const r of remedies) {
    docs.push({
      kind: "remedy",
      id: r.id,
      label: r.name || "(unnamed)",
      text: [r.abbrev, r.common_name, r.kingdom, r.family, r.notes].filter(Boolean).join(" "),
      meta: { abbrev: r.abbrev || "" },
    });
  }
  for (const s of symptoms) {
    docs.push({
      kind: "symptom",
      id: s.id,
      label: s.description || s.text || s.location || "(symptom)",
      text: [s.description, s.location, s.sensation, s.modality, s.concomitant].filter(Boolean).join(" "),
      meta: { remedy_id: s.remedy_id, remedy: remedyName.get(s.remedy_id) || "" },
    });
  }
  for (const r of rubrics) {
    docs.push({
      kind: "rubric",
      id: r.id,
      label: r.text || "(rubric)",
      text: [r.parent, r.note].filter(Boolean).join(" "),
      meta: { section_id: r.section_id, section: sectionTitle.get(r.section_id) || "", graded: (r.remedies || []).length },
    });
  }
  return buildIndex(docs);
}
