// Vite's Rollup input. The playable page is not this module.
// src/*.js stay classic scripts: they share one lexical scope when concatenated
// (see scripts/assemble.ts). Shipping this stub would change nothing on screen;
// the production plugin deletes the emitted chunk and writes dist/index.html.
export {};
