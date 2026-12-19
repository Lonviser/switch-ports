import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseProfiles,parseStore,discover,mergePorts} from '../scripts/discovery.mjs';

const games = '## Games (work in progress)\n- Pokopia\n- Another (experimental, needs overclocking)\n## What you need\n- Switch 1 on firmware 23.5.0 or newer';
const pkg={name:'test',title:'Test',description:'Port of a game',category:'game',url:'https://github.com/Test/Example',updated:'01/12/2026'};
const packages=JSON.stringify({packages:[pkg,{...pkg,category:'tool'},{...pkg,description:'controller support'},{...pkg,url:'javascript:x'}]});
test('profiles can share a repository and retain their identity after a status change',()=>{
  const rows=mergePorts([],parseProfiles(games));
  assert.equal(rows.length,2);
  assert.equal(rows[1].minFirmware,'23.5.0');
  assert.ok(rows[1].experimental && rows[1].boost);
  assert.equal(rows[1].id,parseProfiles(games.replace(' (experimental, needs overclocking)',''))[1].id);
});
test('only explicit ports with project links supplement the main catalogue',()=>{
  const rows=parseStore(packages);
  assert.equal(rows.length,1);
  assert.equal(rows[0].updatedAt,'2026-12-01');
  assert.equal(mergePorts([{url:'https://github.com/test/example/releases',title:'Other name'}],rows).length,1);
});
test('a malformed source retains its previous snapshot while the other can update',async()=>{
  const previous={entries:parseProfiles(games),feeds:[{feed:'Ounce2NX',checkedAt:'old'}]};
  const [profiles,store]=await discover(previous,'now',async url=>new Response(url.endsWith('.md')?'changed format':packages));
  assert.deepEqual(profiles.entries,previous.entries);
  assert.equal(profiles.checkedAt,'old');
  assert.equal(profiles.stale,true);
  assert.equal(store.entries.length,1);
  assert.equal(store.stale,false);
});
