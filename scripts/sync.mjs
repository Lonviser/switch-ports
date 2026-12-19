import {discover, mergePorts} from './discovery.mjs';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { parseReadme, SOURCE, RAW_SOURCE } from './parser.mjs';

const path = new URL('../public/data/catalog.json', import.meta.url);
let previous = null;
try { previous = JSON.parse(await readFile(path, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
let response;
for (let attempt = 0; attempt < 3; attempt++) {
  try {
    response = await fetch(RAW_SOURCE, { signal: AbortSignal.timeout(30000), headers: { 'User-Agent': 'SwitchPorts-Library/1.0', 'Cache-Control': 'no-cache' } });
    if (!response.ok) throw new Error(`Source HTTP ${response.status}`);
    break;
  } catch (error) { if (attempt === 2) throw error; await new Promise(r => setTimeout(r, 1000 * (attempt + 1))); }
}
const markdown = await response.text();
const base = parseReadme(markdown);
if (base.length < 100 || (previous && base.length < previous.entries.filter(e=>!e.feed).length * 0.8)) throw new Error('Source validation failed: unexpected catalogue size. Published data is preserved.');
if (new Set(base.map(e => e.category)).size < 5) throw new Error('Source validation failed: missing categories');
const now = new Date().toISOString();
const snapshots = await discover(previous,now);
const entries = mergePorts(base,snapshots.flatMap(s=>s.entries));
const feeds = snapshots.map(({feed,checkedAt,stale})=>({feed,checkedAt,stale,count:entries.filter(e=>e.feed===feed).length}));
const hash = createHash('sha256').update(markdown).update(JSON.stringify(entries.slice(base.length))).digest('hex');
const old = new Map((previous?.entries || []).map(e => [e.id, e]));
const changes = [];
for (const entry of entries) {
  const before = old.get(entry.id);
  entry.firstSeenAt = before?.firstSeenAt || now;
  const changed = before && (
    ['title','version','updatedAt','status','experimental','boost','minFirmware'].some(k => entry[k] !== before[k]) ||
    (entry.readiness ?? null) !== (before.readiness ?? null) ||
    (!Object.hasOwn(entry, 'readiness') && !Object.hasOwn(before, 'readiness') && entry.firmware !== before.firmware)
  );
  entry.changedAt = changed ? now : before?.changedAt || null;
  if (previous && (!before || changed)) changes.push({ id: entry.id, title: entry.title, kind: before ? 'updated' : 'added', at: now, version: entry.version });
}

const data = { schemaVersion: 1, feeds, source: SOURCE, sourceHash: hash, checkedAt: now, sourceChangedAt: previous?.sourceHash === hash ? previous.sourceChangedAt : now, schedule: '07:17 Europe/Minsk', entries, changes: [...changes, ...(previous?.changes || [])].slice(0, 200) };
await mkdir(new URL('../public/data/', import.meta.url), { recursive: true });
await writeFile(new URL(`${path.href}.tmp`), JSON.stringify(data, null, 2) + '\n');
await rename(new URL(`${path.href}.tmp`), path);
console.log(`Synced ${entries.length} projects in ${new Set(entries.map(e => e.category)).size} categories; ${changes.length} changes.`);
