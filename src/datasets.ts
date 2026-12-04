/** Curated official entry points reviewed 2026-12-04; file lists are refreshed from publisher pages. */

import { type Dataset, Registry } from "./data/registry.ts";
import manifest from "./dataset-manifest.json";
export const DATASETS: Dataset[] = manifest.map((entry) => ({
  ...entry,
  fredCoverage: entry.fredCoverage as Dataset["fredCoverage"],
  filePattern: new RegExp(entry.filePattern, "i"),
}));
export const registry = new Registry(DATASETS, [
  "www.dallasfed.org",
  "www.frbsf.org",
  "www.clevelandfed.org",
  "www.richmondfed.org",
  "www.atlantafed.org",
  "www.kansascityfed.org",
  "www.chicagofed.org",
  "data.chicagofed.org",
  "api.data.chicagofed.org",
  "www.stlouisfed.org",
]);
