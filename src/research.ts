/** Typed research adapters for formats whose economic metadata is part of the file. */
import { bool, dateDay, float64, int32, utf8 } from "@query-farm/vgi";
import { integer, str } from "./data/publications.ts";
import { type Artifact, jsonArtifact, provenance, SourceError } from "./data/source.ts";
import { PROVENANCE, type Row, rowsFunction } from "./data/table.ts";
import { array, isoDate, number, object, text } from "./data/values.ts";
import { archiveMember, parseCsv } from "./data/workbook.ts";
import { registry } from "./datasets.ts";

export interface Panel {
  series: string[];
  transforms: number[];
  factors: (number | null)[];
  observations: { date: Date; sourcePeriod: string; values: string[] }[];
}

export function parsePanel(bytes: Uint8Array): Panel {
  const rows = parseCsv(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  const header = rows[0];
  if (header?.[0]?.trim().toLowerCase() !== "sasdate" || header.length < 2)
    throw new SourceError("FRED panel must start with a sasdate header and series identifiers");
  const series = header.slice(1);
  if (series.some((s) => !s) || new Set(series).size !== series.length)
    throw new SourceError("Duplicate or empty panel series identifier");
  let transformRow: string[] | undefined;
  let factorRow: string[] | undefined;
  const observations: Panel["observations"] = [];
  const dates = new Set<string>();
  for (const row of rows.slice(1)) {
    if (row.every((cell) => !cell.trim())) continue;
    if (row.length !== header.length) throw new SourceError("FRED panel row width differs from its header");
    const label = row[0]?.trim() ?? "";
    if (/^transform:?$/i.test(label)) {
      if (transformRow || observations.length) throw new SourceError("Unexpected transformation metadata row");
      transformRow = row.slice(1);
    } else if (/^factors:?$/i.test(label)) {
      if (factorRow || observations.length) throw new SourceError("Unexpected factor metadata row");
      factorRow = row.slice(1);
    } else {
      const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(label);
      if (!match) throw new SourceError(`Unknown panel date or metadata label: ${label}`);
      const iso = isoDate(`${match[3]}-${match[1]?.padStart(2, "0")}-${match[2]?.padStart(2, "0")}`, "panel date");
      if (dates.has(iso)) throw new SourceError(`Duplicate panel observation date: ${iso}`);
      dates.add(iso);
      observations.push({ date: new Date(`${iso}T00:00:00.000Z`), sourcePeriod: label, values: row.slice(1) });
    }
  }
  if (!transformRow) throw new SourceError("Panel is missing transformation codes");
  const transforms = transformRow.map((code) => {
    if (!/^[1-7]$/.test(code.trim())) throw new SourceError(`Invalid panel transformation code: ${code}`);
    return Number(code);
  });
  const factors = factorRow
    ? factorRow.map((flag) => {
        if (!/^[01]$/.test(flag.trim())) throw new SourceError(`Invalid panel factor flag: ${flag}`);
        return Number(flag);
      })
    : series.map(() => null);
  return { series, transforms, factors, observations };
}

export const panelObservations = rowsFunction<{
  frequency: string;
  file_id: string;
  member: string;
  series_id: string;
}>({
  name: "panel_observations",
  title: "FRED Research Panels",
  category: "research",
  paged: true,
  description: "Read FRED-MD or FRED-QD observations together with native transformation and factor metadata.",
  docs: "frequency and file_id are required; choose monthly for FRED-MD or quarterly for FRED-QD and discover files through the corresponding dataset directory. member selects a CSV inside a historical archive; it defaults to empty. series_id is an optional exact series filter, default all. Values are untransformed levels with missing source values as NULL. transformation_code is the publisher's 1–7 transformation instruction; factor_flag is the source 0/1 flag when supplied. observation_date preserves sasdate literally: quarterly dates may be the first day of a quarter's final month. vintage_file preserves the filename or archive member, not an inferred public release date. Some panel identifiers are derived series rather than direct FRED IDs.",
  keywords: "FRED-MD, FRED-QD, macroeconomics, transformation codes, vintages, factors",
  args: { frequency: utf8(), file_id: utf8(), member: utf8(), series_id: utf8() },
  argDefaults: { member: "", series_id: "" },
  argDocs: {
    frequency: "monthly or quarterly.",
    file_id: "Exact file ID from fred_md or fred_qd published files.",
    member: "Exact CSV archive member; empty for a direct CSV.",
    series_id: "Exact panel series identifier; empty selects all.",
  },
  argConstraints: { frequency: { choices: ["monthly", "quarterly"] }, file_id: { pattern: "^[0-9a-f]{20}$" } },
  columns: [
    str("series_id", "Original panel column identifier, including derived-series suffixes."),
    {
      name: "observation_date",
      type: dateDay(),
      sql: "DATE",
      nullable: false,
      description: "Publisher sasdate, preserving the source month/day convention.",
    },
    str("source_period", "Unmodified sasdate text."),
    { name: "value", type: float64(), sql: "DOUBLE", description: "Untransformed observation; missing remains null." },
    integer("transformation_code", "Publisher code 1–7; not applied by the worker."),
    {
      name: "factor_flag",
      type: int32,
      sql: "INTEGER",
      description: "Publisher factor flag when provided, otherwise null.",
    },
    str("vintage_file", "Exact source filename or archive member identifying the panel edition."),
    ...PROVENANCE,
  ],
  load: async (a, window) => {
    const { artifact, file } = await registry.artifact(a.frequency === "monthly" ? "fred_md" : "fred_qd", a.file_id);
    const filename = a.member || new URL(file.url).pathname.split("/").at(-1) || "";
    if (!/\.csv$/i.test(filename)) throw new SourceError("Select a CSV file or CSV archive member");
    const panel = parsePanel(a.member ? archiveMember(artifact.bytes, a.member) : artifact.bytes);
    const selected = panel.series.map((id, i) => ({ id, i })).filter((s) => !a.series_id || s.id === a.series_id);
    if (a.series_id && !selected.length) throw new SourceError(`Unknown panel series_id: ${a.series_id}`);
    return (function* () {
      const end = Math.min(panel.observations.length * selected.length, window.offset + window.limit);
      for (let position = window.offset; position < end; position++) {
        const observation = panel.observations[Math.floor(position / selected.length)];
        const series = selected[position % selected.length];
        if (!observation || !series) throw new SourceError("Panel cursor is outside the source dimensions");
        yield {
          series_id: series.id,
          observation_date: observation.date,
          source_period: observation.sourcePeriod,
          value: number(observation.values[series.i], series.id),
          transformation_code: panel.transforms[series.i] ?? null,
          factor_flag: panel.factors[series.i] ?? null,
          vintage_file: filename,
          ...provenance(artifact),
        };
      }
    })();
  },
  examples: [
    {
      sql: "SELECT observation_date, value, transformation_code FROM fed_research.research.panel_observations('monthly', '5f2284e9950edb91d06c', series_id := 'INDPRO') ORDER BY observation_date",
      description: "Read industrial production from a published FRED-MD panel without applying transformations",
    },
  ],
});

export function parseNowcasts(artifact: Artifact, target: string): Row[] {
  const rows: Row[] = [];
  for (const chartValue of array(jsonArtifact(artifact), "nowcast charts")) {
    const chart = object(chartValue, "nowcast chart");
    const metadata = object(chart.chart, "chart metadata");
    const period = text(metadata.subcaption, "target period", true);
    if (target && period !== target) continue;
    const groups = array(chart.categories, "chart categories");
    if (groups.length !== 1) throw new SourceError("Expected one chart category group");
    const labels = array(object(groups[0], "category group").category, "categories")
      .map((v) => object(v, "category"))
      .filter((v) => v.vline !== "true" && v.vline !== true && v.vline !== "1");
    for (const seriesValue of array(chart.dataset, "chart dataset")) {
      const series = object(seriesValue, "chart series");
      const name = text(series.seriesname, "seriesname", true);
      const points = array(series.data, "chart data");
      if (points.length !== labels.length)
        throw new SourceError(`Chart label/value lengths differ for ${period}/${name}`);
      for (let i = 0; i < points.length; i++) {
        const point = object(points[i], "nowcast point");
        rows.push({
          target_period: period,
          series_name: name,
          is_actual: name?.startsWith("Actual ") ?? false,
          point_number: i + 1,
          update_label: text(labels[i]?.label, "update label", true),
          value: number(point.value, "nowcast value"),
          units: text(metadata.yaxisname, "units", true),
          source_generated_at: text(metadata._comment, "source generated time"),
          source_tooltip: text(point.tooltext, "source tooltip"),
          ...provenance(artifact),
        });
      }
    }
  }
  return rows;
}

export const inflationNowcasts = rowsFunction<{ measure: string; target_period: string }>({
  name: "inflation_nowcasts",
  title: "Inflation Nowcasts",
  category: "research",
  description:
    "Read Cleveland Fed CPI and PCE chart histories with target periods, update labels and actual-value flags.",
  docs: "measure is required: month, quarter or year selects the corresponding publisher chart feed. target_period is an optional exact source label, default all. Preserve the publisher's target labels (for example 2026-11 or 2026:Q3), units and MM/DD update labels. Yearless update labels are not converted into fabricated observation dates. Actual series are marked separately from nowcasts. source_generated_at is the chart file's own timestamp text; it is not proof of historical public availability. Vertical chart annotations are excluded before aligning labels to values. Missing estimates remain NULL. These public website feeds may change structure and are validated on read.",
  keywords: "Cleveland Fed, inflation, nowcast, CPI, PCE, chart history",
  args: { measure: utf8(), target_period: utf8() },
  argDefaults: { target_period: "" },
  argDocs: {
    measure: "month, quarter or year chart feed.",
    target_period: "Optional exact publisher target-period label; empty returns all.",
  },
  argConstraints: { measure: { choices: ["month", "quarter", "year"] } },
  columns: [
    str("target_period", "Publisher forecast-target label."),
    str("series_name", "Original chart series name."),
    {
      name: "is_actual",
      type: bool,
      sql: "BOOLEAN",
      nullable: false,
      description: "True for an Actual chart series, false for a nowcast series.",
    },
    integer("point_number", "One-based point order within the target period and series."),
    str("update_label", "Original update label, often MM/DD without a year."),
    {
      name: "value",
      type: float64(),
      sql: "DOUBLE",
      description: "Nowcast or actual percentage value; null when missing.",
    },
    str("units", "Publisher y-axis units, preserving monthly, annualized and year-over-year distinctions."),
    str("source_generated_at", "Unmodified chart generation timestamp, with no inferred timezone.", true),
    str("source_tooltip", "Original tooltip text, including publication annotations.", true),
    ...PROVENANCE,
  ],
  load: async (a) =>
    parseNowcasts(
      await registry.sources.get(
        `https://www.clevelandfed.org/-/media/files/webcharts/inflationnowcasting/nowcast_${a.measure}.json?sc_lang=en`,
      ),
      a.target_period,
    ),
  examples: [
    {
      sql: "SELECT series_name, update_label, value, units FROM fed_research.research.inflation_nowcasts('month', target_period := '2026-11') ORDER BY series_name, point_number",
      description: "Inspect November 2026 CPI and PCE nowcasts with their source update labels",
    },
  ],
});
