import {
  SUPPORTED_LANGUAGES,
  verifyI18nDictionaryIntegrity,
} from "../src/i18n/dictionaries";

const result = verifyI18nDictionaryIntegrity();
if (!result.valid) {
  console.error("[verify:i18n] Integrity check FAILED:");
  for (const err of result.errors) {
    console.error("  -", err);
  }
  process.exit(1);
}

console.log(
  `[verify:i18n] OK — All ${SUPPORTED_LANGUAGES.length} languages (${SUPPORTED_LANGUAGES.join(", ")}) synchronize ${result.baseKeyCount} keys.`
);
