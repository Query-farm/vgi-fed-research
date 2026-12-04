/** Rebuild synthetic publication fixtures. No downloaded research records are committed. */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { zipSync } from "fflate";
import * as XLSX from "xlsx";
import { hash } from "../src/data/source.ts";

const root = join(import.meta.dir, "../test/fixtures");
await mkdir(root, { recursive: true });
const landing = "https://www.dallasfed.org/research/international/houseprice";
const url = "https://www.dallasfed.org/~/media/documents/research/international/houseprice/hp2602.xlsx";
const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  workbook,
  XLSX.utils.aoa_to_sheet([
    ["id", "value", "weight", "missing"],
    ...Array.from({ length: 5000 }, (_, i) => [
      String(i).padStart(6, "0"),
      i === 0 ? "9007199254740993" : i,
      1.25,
      i % 2 ? null : "#N/A",
    ]),
  ]),
  "HPI",
);
XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([]), "Empty");
for (const [source, bytes] of [
  [landing, new TextEncoder().encode(`<html><a href="${url}">Synthetic publication fixture</a></html>`)],
  [url, new Uint8Array(XLSX.write(workbook, { type: "array", bookType: "xlsx", compression: true }))],
] as const) {
  await Bun.write(join(root, `${hash(source)}.bin`), bytes);
  await Bun.write(
    join(root, `${hash(source)}.json`),
    `${JSON.stringify({ url: source, retrievedAt: "2026-12-04T12:00:00.000Z", kind: "synthetic" }, null, 2)}\n`,
  );
}

// A small synthetic archive exercises the same parser and catalog path as published ZIP bundles.
const archiveUrl =
  "https://www.stlouisfed.org/-/media/project/frbstl/stlouisfed/research/fred-md/fred-md_appendix0324.zip";
const archiveLanding = "https://www.stlouisfed.org/research/economists/mccracken/fred-databases";
const archiveBytes = zipSync({ "synthetic/data.csv": new TextEncoder().encode("id,value\n001,2\n") });
const landingPath = join(root, `${hash(archiveLanding)}.bin`);
const oldHtml = `<html><a href="${url}">Synthetic base file</a></html>`;
await Bun.write(landingPath, oldHtml + `<a href="${archiveUrl}">Synthetic archive</a>`);
for (const source of [archiveLanding, archiveUrl]) {
  if (source === archiveUrl) await Bun.write(join(root, `${hash(source)}.bin`), archiveBytes);
  await Bun.write(
    join(root, `${hash(source)}.json`),
    `${JSON.stringify({ url: source, retrievedAt: "2026-12-04T12:00:00.000Z", kind: "synthetic" }, null, 2)}\n`,
  );
}

const panelRoot = "https://www.stlouisfed.org/research/economists/mccracken/fred-databases";
const panelUrl = "https://www.stlouisfed.org/-/media/project/frbstl/stlouisfed/research/fred-md/monthly/2026-11-md.csv";
const quarterUrl =
  "https://www.stlouisfed.org/-/media/project/frbstl/stlouisfed/research/fred-md/quarterly/2026-11-qd.csv";
const nowcastUrl =
  "https://www.clevelandfed.org/-/media/files/webcharts/inflationnowcasting/nowcast_month.json?sc_lang=en";
const nowcasts = [
  {
    chart: { subcaption: "2026-11", yaxisname: "Month-over-month percent change", _comment: "2026-12-04 00:00" },
    categories: [{ category: [{ label: "11/30" }, { vline: "true", label: "Release" }, { label: "12/01" }] }],
    dataset: [
      {
        seriesname: "CPI Inflation",
        data: [
          { value: "0.25", tooltext: "First estimate" },
          { value: "", tooltext: "Missing estimate" },
        ],
      },
      { seriesname: "Actual CPI Inflation", data: [{ value: "" }, { value: "0.3" }] },
    ],
  },
];
const panelPage = `<html><a href="${panelUrl}">Current monthly</a><a href="${quarterUrl}">Current quarterly</a><a href="${archiveUrl}">Synthetic appendix archive</a></html>`;
for (const [source, body] of [
  [panelRoot, panelPage],
  [panelUrl, "sasdate,INDPRO,RPI\nTransform:,5,5\n1/1/1959,20.5,100\n2/1/1959,,101\n3/1/1959,21.5,102\n"],
  [
    quarterUrl,
    "sasdate,GDPC1,PCDGx\nfactors,0,1\ntransform,5,5\n3/1/1959,3352.129,68.6651\n6/1/1959,3493.707,69.002\n",
  ],
  [nowcastUrl, JSON.stringify(nowcasts)],
]) {
  if (!source || body === undefined) throw new Error("Invalid research fixture");
  await Bun.write(join(root, `${hash(source)}.bin`), body);
  await Bun.write(
    join(root, `${hash(source)}.json`),
    `${JSON.stringify({ url: source, retrievedAt: "2026-12-04T12:00:00.000Z", kind: "synthetic" }, null, 2)}\n`,
  );
}
