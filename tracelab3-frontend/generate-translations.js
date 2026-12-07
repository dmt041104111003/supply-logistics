// Validate the Vietnamese runtime catalog. Use Angular extraction separately
// to discover new message IDs, then translate them without changing placeholders.
const { readFileSync } = require('node:fs');
const catalog = JSON.parse(readFileSync('src/assets/locale/vi.json', 'utf8'));
const entries = Object.entries(catalog.translations ?? {});

if (catalog.locale !== 'vi' || !entries.length ||
    entries.some(([id, value]) => !id || typeof value !== 'string' || !value.trim())) {
  throw new Error('Invalid Vietnamese translation catalog');
}
console.log(`Vietnamese runtime catalog validated (${entries.length} entries).`);
