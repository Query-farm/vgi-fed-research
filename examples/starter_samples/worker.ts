/**
 * The worker entry point.
 *
 *   bin/vgi-fed-research-worker                      # stdio: what DuckDB launches by default
 *   bin/vgi-fed-research-worker --http --port 8000   # HTTP: for Docker / hosted deploys
 *   bin/vgi-fed-research-worker --help
 *
 * Attach it from DuckDB:
 *
 *   ATTACH 'fed_research' (TYPE vgi, LOCATION '/abs/path/to/bin/vgi-fed-research-worker');
 */

import { serve } from "../../src/cli.ts";
import { CATALOG_DOC_LLM, SOURCE_URL, VERSION } from "../../src/meta.ts";
import { CATALOG } from "./catalog.ts";

if (import.meta.main) {
  serve(CATALOG, { version: VERSION, doc: CATALOG_DOC_LLM, repositoryUrl: SOURCE_URL });
}
