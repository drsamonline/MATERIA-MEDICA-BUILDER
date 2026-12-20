/* test-node.js — the entry point a checker looks for.
 *
 * The suite is `tools/test-search.mjs`, which is where it belongs; this file exists because every
 * tool in the fleet runs `node test-node.js` by convention, and a repository whose suite is
 * somewhere else reads as a repository with no suite.
 */
"use strict";
require("./tools/test-search.mjs");
