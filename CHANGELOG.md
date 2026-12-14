# Changelog

## Unreleased — 2026-12-14

**Search now reaches the rubrics — the content the app exists to hold.**

P1-29 asked for "search and lift text out of the source books" across four readers. Three of
the four already had it (`app-organon-reader` searches phrases across nine editions,
`app-thermals` searches its quoted sentences through search-kit, `open-materia-medica` has
`assets/search-core.js` with `tools/test-search.js` guarding it). This one did not: the Materia
Medica tab filtered **remedy names** with `String.includes`, and nothing searched a symptom or a
rubric at all. A repertory is read by its rubrics, so the one thing the app could not search was
its own content.

`js/search.mjs` — one ranked index over remedies, symptoms and rubrics, no dependencies, no DOM:

- **Every word is required** (AND, not OR). UniRep shipped the opposite defect: `LIKE
  '%burning pain%'` needs the words adjacent, so every two-word query returned 0 rows.
- **A word may be a prefix**, so "anxi" finds "anxiety", ranked slightly below an exact hit.
- **A stopword is dropped and the reply says so** — "fear of death" must not fail because a
  rubric wrote "Fear, death", and a thin answer should be explained rather than mysterious.
- **A one-character query is refused, not answered**: "no matches" would read as "this word is
  not in your repertory", which is a different and false statement.
- tf-idf with length normalisation, so the same word in a short rubric outranks the same word
  buried in a long one.

Wired into the Materia Medica tab: the search box now returns grouped **Remedies / Symptoms /
Rubrics** with their chapter and graded-remedy count; a rubric opens its chapter in the
Repertory tab, a symptom opens its remedy. `js/search.mjs` is in the service worker's cache list
(`mmb-v7`), so it works offline like everything else here.

`tools/test-search.mjs` — 27 assertions, and the suite was **mutation-tested three ways**: OR
semantics → 2 failures, exact-match-only → crash, guard removed → 1 failure. Restored, 27/27.

## 1.2.0 — 2026-11-28

- **Licence: PolyForm Perimeter 1.0.1.** Noncommercial 1.0.0 forbade the app's main use — a
  practitioner taking it into a paid clinic — and a sole practice counts as commercial. It also
  granted no way to become licensed, so the honest reader had to stop at the door. Perimeter
  permits any purpose, including paid practice, while keeping the one restriction worth keeping:
  you may not provide to others a product that competes with the software. `LICENSE`, the About
  tab, `docs/GUIDE.md`, the README, the landing page and `docs/play/` all carry it, with the same
  `Required Notice: Copyright 2026 Dr Sohil Momin` line.
- **Version 1.2.0,** in `VERSION`, the header chip, the About tab and the landing page metadata.
- **Copies already shipped stay under 1.0.0.** A licence cannot be widened retroactively, so
  anything downloaded before this release keeps the noncommercial terms it arrived with; update
  to this version to get the Perimeter terms.
- **The SPDX header on `build-apps.yml` reads `LicenseRef-PolyForm-Perimeter-1.0.1`.** Perimeter
  is not on the SPDX licence list (Noncommercial and Small Business are), so a `LicenseRef-`
  identifier is the accurate way to name it rather than inventing a list identifier.

## 1.1.0 — 2026-11-28

- **Version 1.1.0.** This is the version the app itself reports — in the header chip, in the
  About tab and in `js/docs.js` — so `VERSION` and this changelog now say the same thing.
  Builds and the rolling `app-latest` release are named from `VERSION`.
- **Licence: PolyForm Noncommercial 1.0.0.** One text everywhere: the canonical licence from
  polyformproject.org with the `Required Notice: Copyright 2026 Dr Sohil Momin` line. Free for
  any noncommercial purpose; commercial use, sublicensing and resale are not permitted.
  `LICENSE`, the app's About tab (`js/docs.js`), `docs/GUIDE.md`, the README, the landing page
  and the deploy copy under `docs/play/` all carry it.

## 1.0.0 — 2026-10-25

- **Licence: PolyForm Noncommercial 1.0.0.** Every repository now carries the canonical text
  from polyformproject.org with the Required Notice line, and the four places a repo states
  its licence agree: LICENSE, the SPDX headers, the README and package.json.
- **The public demo is the app.** A build now fails if `docs/play/index.html` is not the app,
  because a demo running older code is two code paths for one program.
