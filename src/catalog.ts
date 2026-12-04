import type { CatalogDescriptor } from "@query-farm/vgi";
import { publicationSchema } from "./data/publications.ts";
import { registry } from "./datasets.ts";
import { CATALOG_COMMENT, CATALOG_NAME, CATALOG_TAGS, SCHEMA_TAGS, SOURCE_URL } from "./meta.ts";
import { inflationNowcasts, panelObservations } from "./research.ts";
export const CATALOG: CatalogDescriptor = {
  name: CATALOG_NAME,
  comment: CATALOG_COMMENT,
  tags: CATALOG_TAGS,
  sourceUrl: SOURCE_URL,
  schemas: [
    {
      path: ["research"],
      comment: "Typed macroeconomic panel and inflation-nowcast observations.",
      functions: [panelObservations, inflationNowcasts],
      tags: {
        ...SCHEMA_TAGS,
        "vgi.title": "Research Observations",
        "vgi.categories": JSON.stringify([
          { name: "research", title: "Research", description: "Macroeconomic panels and inflation nowcasts." },
        ]),
        "vgi.example_queries": JSON.stringify([
          ...(panelObservations.meta.examples ?? []),
          ...(inflationNowcasts.meta.examples ?? []),
        ]),
      },
    },
    publicationSchema(registry, {
      dataset: "dallas_house_prices",
      sheet: "HPI",
      archiveDataset: "fred_md",
      file: "da5ade9d76391449c00e",
      archive: "ee09f6f3a8b5c5162a9d",
      member: "",
    }),
  ],
};
