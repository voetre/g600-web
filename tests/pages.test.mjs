import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { files, PAGES, ROOT } from '../tools/pages.mjs'; import { DEVICES } from '../src/devices/index.js';
test('every mouse is covered by exactly one page', () => assert.deepEqual(PAGES.flatMap(p => p.ids).sort(), DEVICES.map(d => d.id).sort()));
test('generated pages are up to date (run: node tools/pages.mjs)', () => { for (const [f, t] of Object.entries(files())) assert.equal(fs.readFileSync(ROOT + f, 'utf8'), t, f); });
test('titles and descriptions differ, and shared pictures exist', () => { const all = Object.entries(files()).filter(([f]) => f.endsWith('.html')).map(([, t]) => t); for (const re of [/<title>(.*?)<\/title>/, /name="description" content="(.*?)"/]) assert.equal(new Set(all.map(t => t.match(re)[1])).size, all.length); for (const t of all) assert.ok(fs.existsSync(ROOT + t.match(/og:image" content="https:\/\/[^/]+\/(.*?)"/)[1])); });
