import {createHash} from 'node:crypto';

const profiles = 'https://github.com/traumzip/Ounce2NX';
const key = s => s.toLowerCase().replace(/[^\p{L}\d]/gu,'');
const repo = url => url.toLowerCase().split(/[?#]/)[0].replace(/^https?:\/\/(?:www\.)?/,'').split('/').slice(0,3).join('/').replace(/\.git$|\/$/,'');
function port(feed, slug, title, category, url) {
  const id = createHash('sha256').update(feed+'|'+slug).digest('hex').slice(0,16);
  return {id,feed,title,category,system:category,kind:'port',url,version:'',updatedAt:null,dateLabel:'',
    firmware:'unknown',firmwareUrl:null,discussion:null,status:'listed',markedRecent:false,readiness:null};
}

export function parseProfiles(text) {
  const section = text.split(/^## Games\b.*$/mi)[1]?.split(/^## /m)[0] || '';
  const minFirmware = text.match(/Switch 1 on firmware (\d+\.\d+\.\d+) or newer/i)?.[1] || null;
  const entries = [];
  for (const [,line] of section.matchAll(/^[-*] (.+)$/gm)) {
    const notes = line.match(/\s+\((experimental[^)]*)\)\s*$/i);
    const name = line.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/\*/g,'').replace(notes?.[0] || '', '').trim();
    if (!key(name) || name.length>100) throw Error('Unexpected game name');
    const title = name === 'Pokopia' ? 'Pokémon Pokopia' : name;
    entries.push({...port('Ounce2NX',key(title),title,'Nintendo Switch 2',profiles),minFirmware,
      experimental:!!notes, boost:/overclock/i.test(line)});
  }
  return entries;
}

export function parseStore(text) {
  const entries = [];
  for (const game of JSON.parse(text).packages) {
    if(game.category !== 'game' || !/\bport\b/i.test(game.description) || !game.title?.trim() ||
       !/^[\w.-]+$/.test(game.name) || !/^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/?(?:[?#].*)?$/i.test(game.url)) continue;
    const entry = port('HB App Store',game.name,game.title.trim(),'Homebrew',game.url);
    const date = game.updated?.split('/').reverse().join('-');
    if (/^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date))) entry.updatedAt=date;
    entry.version=String(game.version || '');
    entry.listing='https://hb-app.store/switch/'+encodeURIComponent(game.name);
    entries.push(entry);
  }
  return entries;
}

export function mergePorts(base, extra) {
  const seen = new Set(base.map(e=>repo(e.url)));
  const titles = new Set(base.map(e=>key(e.title)+'|'+e.category));
  const result = [...base];
  for(const entry of extra) {
    const name = key(entry.title)+'|'+entry.category;
    if(titles.has(name) || (entry.feed==='HB App Store' && seen.has(repo(entry.url)))) continue;
    result.push(entry);
    seen.add(repo(entry.url));
    titles.add(name);
  }
  return result;
}

export async function discover(previous, now, request=fetch) {
  const sources=[
    ['Ounce2NX','https://raw.githubusercontent.com/traumzip/Ounce2NX/main/README.md',parseProfiles],
    ['HB App Store','https://switch.cdn.fortheusers.org/repo.json',parseStore]
  ];
  return Promise.all(sources.map(async ([feed,url,parse])=>{
    const old=previous?.entries.filter(e=>e.feed===feed) || [];
    try {
      const response=await request(url,{signal:AbortSignal.timeout(20000)});
      if(!response.ok) throw Error('HTTP '+response.status);
      const entries=parse(await response.text());
      if(!entries.length || entries.length<old.length*0.8 || new Set(entries.map(e=>e.id)).size!==entries.length)
        throw Error('Unexpected feed size or duplicate IDs');
      return {feed,entries,checkedAt:now,stale:false};
    } catch(error) {
      console.warn(feed,error.message,'Using previous snapshot');
      return {feed,entries:old,checkedAt:previous?.feeds?.find(f=>f.feed===feed)?.checkedAt || null,stale:true};
    }
  }));
}
