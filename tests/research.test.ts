import { expect, test } from "bun:test";
import { hash } from "../src/data/source.ts";
import { parseNowcasts, parsePanel } from "../src/research.ts";

const bytes = (value: string) => new TextEncoder().encode(value);

test("FRED-MD transformation rows are metadata, never observations", () => {
  const panel = parsePanel(bytes("sasdate,RPI,INDPRO\nTransform:,5,5\n1/1/1959,100,\n2/1/1959,101,22.5\n"));
  expect(panel.series).toEqual(["RPI", "INDPRO"]);
  expect(panel.transforms).toEqual([5, 5]);
  expect(panel.factors).toEqual([null, null]);
  expect(panel.observations).toHaveLength(2);
  expect(panel.observations[0]?.values).toEqual(["100", ""]);
  expect(panel.observations[0]?.date.toISOString()).toBe("1959-01-01T00:00:00.000Z");
});
test("FRED-QD factor flags and quarter-date convention remain distinct", () => {
  const panel = parsePanel(bytes("sasdate,GDPC1,PCDGx\nfactors,0,1\ntransform,5,5\n3/1/1959,3352.129,68.6651\n"));
  expect(panel.factors).toEqual([0, 1]);
  expect(panel.observations[0]?.date.toISOString()).toBe("1959-03-01T00:00:00.000Z");
});
test("panel schema drift and corrupt dates fail explicitly", () => {
  expect(() => parsePanel(bytes("sasdate,RPI,RPI\nTransform:,5,5\n"))).toThrow("Duplicate");
  expect(() => parsePanel(bytes("sasdate,RPI\nTransform:,9\n"))).toThrow("transformation code");
  expect(() => parsePanel(bytes("sasdate,RPI\nTransform:,5\n2/30/2024,1\n"))).toThrow("calendar date");
  expect(() => parsePanel(bytes("sasdate,RPI\nTransform:,5\n1/1/2024,1,2\n"))).toThrow("row width");
  expect(() => parsePanel(bytes("sasdate,RPI\n1/1/2024,1\n"))).toThrow("missing transformation");
});
test("nowcast vertical annotations do not shift observations or fabricate years", () => {
  const data = [
    {
      chart: { subcaption: "2026-11", yaxisname: "Month-over-month percent change", _comment: "2026-12-04 00:00" },
      categories: [{ category: [{ label: "11/30" }, { vline: "true", label: "CPI" }, { label: "12/01" }] }],
      dataset: [
        { seriesname: "CPI Inflation", data: [{ value: ".25" }, { value: "" }] },
        { seriesname: "Actual CPI Inflation", data: [{ value: "" }, { value: ".3" }] },
      ],
    },
  ];
  const source = (value: unknown) => {
    const raw = bytes(JSON.stringify(value));
    return {
      bytes: raw,
      url: "https://www.clevelandfed.org/nowcasts.json",
      sha256: hash(raw),
      retrievedAt: "2026-12-04T12:00:00.000Z",
      lastModified: null,
    };
  };
  const rows = parseNowcasts(source(data), "2026-11");
  expect(rows.map((row) => [row.update_label, row.value, row.is_actual])).toEqual([
    ["11/30", 0.25, false],
    ["12/01", null, false],
    ["11/30", null, true],
    ["12/01", 0.3, true],
  ]);
  expect(parseNowcasts(source(data), "2025-11")).toEqual([]);
  data[0]?.dataset[0]?.data.pop();
  expect(() => parseNowcasts(source(data), "")).toThrow("lengths differ");
});
