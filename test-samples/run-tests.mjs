import fs from "node:fs";
import path from "node:path";
import engine from "../extractor.js";
import { fileURLToPath } from "node:url";

const { parsePois, mapUrl } = engine;
const dirname = path.dirname(fileURLToPath(import.meta.url));
const samples = fs.readdirSync(dirname)
  .filter((file) => file.endsWith(".json"))
  .map((file) => JSON.parse(fs.readFileSync(path.join(dirname, file), "utf8")));

let failed = false;

for (const sample of samples) {
  const pois = parsePois(sample.input, sample.city || "");
  const names = pois.map((poi) => poi.name);
  const missing = sample.expectedPois.filter((name) => !names.includes(name));
  const unexpected = sample.unexpectedPois.filter((name) => names.includes(name));
  const extras = names.filter((name) => !sample.expectedPois.includes(name));
  const duplicates = names.filter((name,i) => names.indexOf(name) !== i);
  const urls = pois.map((poi) => mapUrl(poi));
  const forbiddenMapTerms = sample.forbiddenMapTerms || [];
  const forbiddenUrls = forbiddenMapTerms.filter((term) => {
    const encoded = encodeURIComponent(term);
    return urls.some((url) => url.includes(term) || url.includes(encoded));
  });

  if (duplicates.length || missing.length || unexpected.length || extras.length || forbiddenUrls.length) {
    failed = true;
    console.error(`FAIL ${sample.name}`);
    if (duplicates.length) console.error("  Duplicates:", duplicates);
    if (missing.length) console.error(`  Missing: ${missing.join(", ")}`);
    if (unexpected.length) console.error(`  Unexpected: ${unexpected.join(", ")}`);
    if (extras.length) console.error(`  Extras: ${extras.join(", ")}`);
    if (forbiddenUrls.length) console.error(`  Forbidden map terms: ${forbiddenUrls.join(", ")}`);
    console.error(`  Actual: ${names.join(", ")}`);
  } else {
    console.log(`PASS ${sample.name}: ${names.length} POIs`);
  }
}

if (failed) process.exitCode = 1;
else console.log("All " + samples.length + " samples passed.");
