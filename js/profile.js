// Profile page: a summary of the whole library, worked out in the browser from data/library.js and details.json.
// Loaded after app.js and uses its helpers (items, esc, mCardHTML, LIB_DETAILS, TYPE_LABEL).
function profileStats(list){
  const rated=list.filter(i=>i.rating>0);
  const avg=rated.length?rated.reduce((a,i)=>a+i.rating,0)/rated.length:0;
  return {total:list.length,done:list.filter(i=>i.watched).length,progress:list.filter(i=>!i.watched&&(i.status===2||i.status===3)).length,rated:rated.length,avg,tens:rated.filter(i=>i.rating===10).length};
}
// How my rating compares with the public scores (IMDb x10, Tomatometer, Popcornmeter / Metascore, user score).
function profileVsCritics(list){
  const pairs=[];
  list.filter(i=>i.rating>0).forEach(i=>{
    const ext=[i.type!=='game'&&i.imdbRating?i.imdbRating*10:null,i.rtScore,i.audienceScore].filter(x=>x!=null);
    if(ext.length) pairs.push(i.rating*10-ext.reduce((a,x)=>a+x,0)/ext.length);
  });
  return pairs.length?{n:pairs.length,diff:pairs.reduce((a,x)=>a+x,0)/pairs.length}:null;
}
function profileTop(list,keyFn,min){
  const acc={};
  list.filter(i=>i.rating>0).forEach(i=>keyFn(i).forEach(k=>{const a=(acc[k]=acc[k]||{n:0,sum:0});a.n++;a.sum+=i.rating;}));
  return Object.entries(acc).filter(([,a])=>a.n>=min).map(([k,a])=>({k,n:a.n,avg:a.sum/a.n})).sort((a,b)=>b.avg-a.avg||b.n-a.n).slice(0,8);
}
const _split=s=>String(s||'').split(/,\s*/).map(x=>x.trim()).filter(Boolean);
function profileList(title,rows,unit){
  if(!rows.length) return '';
  return `<div class="panel"><h3>${esc(title)}</h3><ol class="pf-list">${rows.map(r=>`<li><span>${esc(r.k)}</span><span class="pf-dim">${r.avg.toFixed(1)} avg · ${r.n} ${unit}</span></li>`).join('')}</ol></div>`;
}
function buildProfile(){
  const el=document.getElementById('profile-body');
  if(!el) return;
  const all=profileStats(items);
  const tile=(n,label)=>`<div class="pf-tile"><b>${n}</b><span>${esc(label)}</span></div>`;
  const types=['movie','show','game'].map(t=>{
    const list=items.filter(i=>i.type===t),s=profileStats(list),vs=profileVsCritics(list);
    const dist=Array.from({length:10},(_,k)=>list.filter(i=>i.rating===k+1).length);
    const max=Math.max(1,...dist);
    const doneWord=t==='game'?'played':'watched';
    return `<div class="panel pf-type pf-${t}">
      <h3>${esc(TYPE_LABEL[t])}s</h3>
      <div class="pf-tiles">${tile(s.total,'in library')}${tile(s.done,doneWord)}${tile(s.progress,'in progress')}${tile(s.avg?s.avg.toFixed(1):'—','my average')}</div>
      <div class="pf-dist" role="img" aria-label="How I rate ${esc(t)}s, 1 to 10">${dist.map((c,k)=>`<div class="pf-bar" title="${k+1}/10: ${c}"><i style="height:${Math.round(c/max*100)}%"></i><span>${k+1}</span></div>`).join('')}</div>
      <p class="pf-dim">${vs?`Compared with ${t==='game'?'Metacritic':'IMDb and Rotten Tomatoes'} on ${vs.n} titles, I rate ${Math.abs(vs.diff).toFixed(0)} points ${vs.diff>=0?'higher':'lower'} out of 100.`:''}</p>
    </div>`;
  }).join('');
  const D=typeof LIB_DETAILS==='object'?LIB_DETAILS:{};
  const det=i=>D[i.title+'||'+i.type]||{};
  const genres=profileTop(items,i=>_split(i.genre).slice(0,2),5);
  const directors=profileTop(items.filter(i=>i.type==='movie'),i=>_split(det(i).dir),2);
  const creators=profileTop(items.filter(i=>i.type==='show'),i=>_split(det(i).cr||det(i).dir).slice(0,2),2);
  const studios=profileTop(items.filter(i=>i.type==='game'),i=>_split(det(i).dev).slice(0,1),2);
  const recent=items.filter(i=>i.watched&&i.watchedAt).sort((a,b)=>b.watchedAt-a.watchedAt).slice(0,12);
  el.innerHTML=`
    <div class="pf-tiles pf-main">${tile(all.total,'titles')}${tile(all.done,'finished')}${tile(all.rated,'rated')}${tile(all.tens,'rated 10/10')}</div>
    <div class="pf-grid">${types}</div>
    <div class="pf-grid">${profileList('Favorite genres',genres,'titles')}${profileList('Directors',directors,'movies')}${profileList('Show creators',creators,'shows')}${profileList('Game studios',studios,'games')}</div>
    ${recent.length?`<h2 class="section-title pf-recent">Recently finished</h2><div class="pf-rail">${recent.map(i=>mCardHTML(i)).join('')}</div>`:''}`;
}
