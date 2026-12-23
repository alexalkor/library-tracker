// Old versions of this page kept API keys, a Twitch secret, log-in passwords and an editable copy of the library in the browser. Remove them.
try{Object.keys(localStorage).forEach(function(k){if(/^(vault_(tmdb_key|rawg_key|twitch_id|twitch_secret|igdb_token|users|current|ud_|items|next)|library_(items|next|mig_|tracker_adds))/.test(k))localStorage.removeItem(k)})}catch(e){}

// ─── Event wiring ───
// The page has no inline event handlers, so its Content-Security-Policy can forbid inline script.
// Elements say what to run in data-click / data-input / data-change / data-keydown / data-focus,
// for example data-click="closeAllDD();showPage('movies',this)". Only plain calls to page functions run,
// and arguments can only be numbers, quoted strings, null, true, false, this, this.value or event.
// Nothing is evaluated as code.
function parseCalls(src){
  const calls=[];let i=0;const ws=()=>{while(i<src.length&&/\s/.test(src[i]))i++};
  const fail=()=>{throw new Error('bad action: '+src)};
  while(true){
    ws();if(i>=src.length)break;
    const name=/^[A-Za-z_$][\w$]*/.exec(src.slice(i));if(!name)fail();i+=name[0].length;ws();
    if(name[0]==='event'&&src.startsWith('.stopPropagation()',i)){i+=18;calls.push({stop:true});}
    else{
      if(src[i]!=='(')fail();i++;const args=[];ws();
      while(src[i]!==')'){
        ws();let m;const rest=src.slice(i);
        if((m=/^-?\d+(\.\d+)?/.exec(rest))){args.push({v:Number(m[0])});i+=m[0].length;}
        else if(src[i]==="'"){let v='';i++;while(i<src.length&&src[i]!=="'"){if(src[i]==='\\'){i++;}v+=src[i++];}if(src[i]!=="'")fail();i++;args.push({v});}
        else if((m=/^(this\.value|this|event|null|true|false)\b/.exec(rest))){args.push({k:m[1]});i+=m[0].length;}
        else fail();
        ws();if(src[i]===',')i++;else if(src[i]!==')')fail();
      }
      i++;calls.push({name:name[0],args});
    }
    ws();if(src[i]===';')i++;else if(i<src.length)fail();
  }
  return calls;
}
const _actionCache=new Map();
function runActions(el,src,e){
  let calls=_actionCache.get(src);
  if(!calls){try{calls=parseCalls(src)}catch(err){console.warn(err.message);calls=[]}_actionCache.set(src,calls);}
  let stopped=false;
  for(const c of calls){
    if(c.stop){stopped=true;continue}
    const fn=window[c.name];
    if(typeof fn!=='function'){console.warn('unknown action',c.name);continue}
    fn.apply(el,c.args.map(a=>'v' in a?a.v:a.k==='this'?el:a.k==='this.value'?el.value:a.k==='event'?e:a.k==='null'?null:a.k==='true'));
  }
  return stopped;
}
[['click','click'],['input','input'],['change','change'],['keydown','keydown'],['focusin','focus']].forEach(([type,attr])=>{
  document.addEventListener(type,e=>{
    let el=e.target.closest&&e.target.closest(`[data-${attr}]`);
    while(el){
      if(runActions(el,el.dataset[attr],e)){e.stopImmediatePropagation();return}
      el=el.parentElement&&el.parentElement.closest(`[data-${attr}]`);
    }
  });
});
// Error events don't bubble, so listen in the capture phase. A poster that fails to load is swapped for a backup
// (see replacePoster); any other broken picture hides itself.
document.addEventListener('error',e=>{
  const el=e.target;if(!el.matches||!el.matches('img')) return;
  const src=el.getAttribute('src'),item=src&&items.find(i=>posterCache[metaKey(i)]===src);
  if(item) replacePoster(item,src);
  else if(el.matches('img[data-hide-broken]')) el.style.display='none';
},true);
function goTop100(t){showPage('top100',document.querySelectorAll('.nav-link')[4]);switchT100(t)}
function openCatPage(type,page,i){closeAllDD();resetCat(type);showPage(page,document.querySelectorAll('.nav-link')[i])}
function ddOpenCat(type,page,el){closeAllDD();resetCat(type);showPage(page,el.closest('.nav-dropdown').querySelector('.nav-link'))}
function ddOpenGenre(type,page,genre,el){closeAllDD();showPage(page,el.closest('.nav-dropdown').querySelector('.nav-link'));catFilterByGenre(type,genre)}
function clearSpSearch(){document.getElementById('sp-search-input').value='';handleSpSearch('')}

const ICONS={movie:'🎬',show:'📺',game:'🎮'};
const TYPE_LABEL={movie:'Movie',show:'TV Show',game:'Game'};
const BG_PALETTES={
  movie:['#2a0a0a','#3a0f0f','#1e0808'],
  show:['#050d1a','#081424','#0a1830'],
  game:['#040e08','#071610','#0a1e12'],
};
const FALLBACK_COLORS={movie:['#2a0a0a','#3a0f0f'],show:['#050d1a','#081828'],game:['#040e08','#0a1e12']};
let items=[],nextId=1,editId=null,detailItem=null,starVal=0,heroIdx=0,heroTimer=null;
const catState={movie:{search:'',sort:'added',filter:'all',genre:'All'},show:{search:'',sort:'added',filter:'all',genre:'All'},game:{search:'',sort:'added',filter:'all',genre:'All'}};

function getByType(type){return items.filter(i=>i.type===type)}
function getTopRated(type,n=5){return getByType(type).filter(i=>i.rating>0).sort((a,b)=>b.rating-a.rating||b.year-a.year).slice(0,n)}
function mixByType(arr){
  // Interleave movie/game/show in round-robin order
  const buckets={movie:[],game:[],show:[]};
  arr.forEach(i=>{if(buckets[i.type]) buckets[i.type].push(i)});
  const order=['movie','game','show'];
  const result=[];
  let idx=0;
  while(result.length < arr.length){
    let added=false;
    for(let t=0;t<order.length;t++){
      const type=order[(idx+t)%order.length];
      if(buckets[type].length){result.push(buckets[type].shift());added=true;break;}
    }
    if(!added) break;
    idx++;
  }
  return result;
}

// ─── HERO ───
function heroNav(d){
  const slides=document.querySelectorAll('.hero-slide');
  goHero((heroIdx+d+slides.length)%slides.length);
  resetHeroTimer();
}
function startHeroTimer(){clearInterval(heroTimer);heroTimer=setInterval(()=>heroNav(1),5000)}
function resetHeroTimer(){clearInterval(heroTimer);startHeroTimer()}

// ─── STATS ───

// ─── IN PROGRESS ───
let progFilterType='all';

function slideProgress(dir){
  const track=document.getElementById('progress-track');
  if(track) track.scrollBy({left:dir*260,behavior:'smooth'});
}

function setProgFilter(type){
  progFilterType=type;
  // Update pill active states
  ['all','movie','show','game'].forEach(t=>{
    const el=document.getElementById('pp-'+t);
    if(el) el.classList.toggle('active',t===type);
  });
  renderProgressTrack();
}

function buildProgress(){
  const section=document.getElementById('progress-section');
  const all=getInProgress();
  if(!all.length){section.style.display='none';return;}
  section.style.display='block';
  renderProgressTrack();
}

// ─── GENRE STATE ───
const genreFilter={};

function getGenres(type){
  const all=getTopRated(type,999);
  const genres=new Set();
  all.forEach(i=>{if(i.genre) i.genre.split(/[,\/]/).forEach(g=>{const t=g.trim();if(t) genres.add(t)})});
  return['All',...[...genres].sort()];
}

// ─── SPLIT PANEL (slider + ranked list) ───
function buildSplitPanel(sliderId, listId, tabsId, countId, type, topN){
  const all = getTopRated(type, 999);
  buildHSlider(sliderId, all.slice(0, topN));
  buildGenreTabs(tabsId, type);
  renderClistForPanel(listId, tabsId, countId, type);
}

// ─── NAV DROPDOWNS ───
const MOVIE_GENRES=['Action','Comedy','Drama','Horror','Sci-Fi','Thriller','Animation','Fantasy','Romance','Documentary','Western','Crime'];
const SHOW_GENRES=['Drama','Comedy','Thriller','Crime','Sci-Fi','Animation','Horror','Fantasy','Reality','Documentary','Historical'];
const GAME_GENRES=['Action RPG','RPG','Adventure','FPS','Strategy','Puzzle','Horror','Racing','Fighting','Sports','Simulation','Roguelike'];

const ddTimers={};
function openDD(name){
  cancelCloseDD(name);
  closeAllDD();
  const dd=document.getElementById('dd-'+name);
  if(dd){dd.classList.add('open');const m=dd.querySelector('.nav-dropdown-menu');if(m){m.style.left='0';const r=m.getBoundingClientRect();if(r.right>innerWidth-12)m.style.left=(innerWidth-12-r.right)+'px'}}
}
function scheduleCloseDD(name){
  ddTimers[name]=setTimeout(()=>{
    const dd=document.getElementById('dd-'+name);
    if(dd) dd.classList.remove('open');
  },180);
}
function cancelCloseDD(name){
  if(ddTimers[name]){clearTimeout(ddTimers[name]);delete ddTimers[name];}
}
function closeAllDD(){
  Object.keys(ddTimers).forEach(k=>{clearTimeout(ddTimers[k]);delete ddTimers[k];});
  document.querySelectorAll('.nav-dropdown').forEach(d=>d.classList.remove('open'));
}
document.addEventListener('click',e=>{if(!e.target.closest('.nav-dropdown')) closeAllDD();});
document.addEventListener('keydown',e=>{if(e.key==='Escape') closeAllDD();});

// ─── TOP 100 ───

// ── Top100 filter state ──────────────────────────────────
// ══════════════════════════════════════════════════════
// TOP 100 FILTER ENGINE — dropdown version
// ══════════════════════════════════════════════════════

const RATING_OPTIONS=[
  {val:'all', label:'All Ratings'},
  {val:'5',   label:'★★★★★  (5 stars)'},
  {val:'4',   label:'★★★★☆  (4+ stars)'},
  {val:'3',   label:'★★★☆☆  (3+ stars)'},
  {val:'2',   label:'★★☆☆☆  (2+ stars)'},
];

const t100State={
  all:{
    movie:{rating:'all', genre:'All', shown:15},
    show: {rating:'all', genre:'All', shown:15},
    game: {rating:'all', genre:'All', shown:15},
  },
  movies:{rating:'all', genre:'All', shown:15},
  shows: {rating:'all', genre:'All', shown:15},
  games: {rating:'all', genre:'All', shown:15},
};

// ── Filter logic ──

function getT100Genres(type){
  const gs=new Set();
  getTopRated(type,999).forEach(i=>{
    if(i.genre) i.genre.split(/[,\/]/).forEach(g=>{const t=g.trim();if(t)gs.add(t);});
  });
  return['All',...[...gs].sort()];
}

// ── Generic dropdown (fdr) system ──
// Each dropdown is built once and toggled open/closed.
// State lives in t100State, menus read from it.

const _fdrBuilt={};

function toggleFdr(wrapperId){
  const wrap=document.getElementById(wrapperId);
  if(!wrap) return;
  const isOpen=wrap.classList.contains('open');
  // Close all other fdrs
  document.querySelectorAll('.fdr-wrap.open').forEach(w=>{if(w.id!==wrapperId) w.classList.remove('open');});
  wrap.classList.toggle('open',!isOpen);
}

document.addEventListener('click',e=>{
  if(!e.target.closest('.fdr-wrap')) document.querySelectorAll('.fdr-wrap.open').forEach(w=>w.classList.remove('open'));
});

function buildFdrMenu(menuId, options, getActive, onSelect){
  if(_fdrBuilt[menuId]) return;
  const el=document.getElementById(menuId);
  if(!el) return;
  options.forEach(({val,label})=>{
    const btn=document.createElement('button');
    btn.className='fdr-option';
    btn.dataset.val=val;
    btn.innerHTML=`<span class="fdr-check">${getActive()===val?'✓':''}</span>${label}`;
    btn.addEventListener('click',()=>{
      onSelect(val);
      document.querySelectorAll('.fdr-wrap.open').forEach(w=>w.classList.remove('open'));
    });
    el.appendChild(btn);
  });
  _fdrBuilt[menuId]=true;
}

function syncFdrMenu(menuId, activeVal){
  const el=document.getElementById(menuId);
  if(!el) return;
  el.querySelectorAll('.fdr-option').forEach(btn=>{
    const sel=btn.dataset.val===activeVal;
    btn.classList.toggle('selected',sel);
    btn.querySelector('.fdr-check').textContent=sel?'✓':'';
  });
}

function syncFdrBtn(btnId, activeVal, isGenre){
  const btn=document.getElementById(btnId);
  if(!btn) return;
  const isDefault=activeVal==='all'||activeVal==='All';
  btn.classList.toggle('has-selection',!isDefault);
  // Update label
  const label=isGenre
    ?(isDefault?'Genre':activeVal)
    :(isDefault?'Rating':RATING_OPTIONS.find(o=>o.val===activeVal)?.label.split(' ')[0]||activeVal);
  btn.innerHTML=label+' <span class="fdr-caret">▾</span>';
}

// ── Build genre dropdown options dynamically ──
function buildGenreFdr(menuId, type, getActive, onSelect){
  if(_fdrBuilt[menuId]) return;
  const el=document.getElementById(menuId);
  if(!el) return;
  const genres=getT100Genres(type);
  // Don't lock as built if no genres yet — re-run after enrichment populates genres
  if(genres.length<=1) return;
  genres.forEach(g=>{
    const btn=document.createElement('button');
    btn.className='fdr-option';
    btn.dataset.val=g;
    const active=getActive();
    btn.innerHTML=`<span class="fdr-check">${active===g?'✓':''}</span>${g}`;
    btn.addEventListener('click',()=>{
      onSelect(g);
      document.querySelectorAll('.fdr-wrap.open').forEach(w=>w.classList.remove('open'));
    });
    el.appendChild(btn);
  });
  _fdrBuilt[menuId]=true;
}

// ── Render item row (shared) ──

// ══════ OVERALL 3-COLUMN ══════
  // no longer used — fdr handles it

function showMoreCol(type){
  t100State.all[type].shown+=10;
  renderColList(type);
}

function renderColList(type){
  const st=t100State.all[type];
  const listEl=document.getElementById('col-list-'+type);
  const countEl=document.getElementById('col-count-'+type);
  const moreBtn=document.getElementById('col-more-'+type);
  if(!listEl) return;

  // Build & sync Rating dropdown
  const rMenuId=`fdr-col-rating-menu-${type}`;
  const rBtnId =`fdr-col-rating-btn-${type}`;
  buildFdrMenu(rMenuId, RATING_OPTIONS, ()=>st.rating, val=>{
    st.rating=val; st.shown=10; syncFdrMenu(rMenuId,val); syncFdrBtn(rBtnId,val,false); renderColList(type);
  });
  syncFdrMenu(rMenuId, st.rating);
  syncFdrBtn(rBtnId, st.rating, false);

  // Build & sync Genre dropdown
  const gMenuId=`fdr-col-genre-menu-${type}`;
  const gBtnId =`fdr-col-genre-btn-${type}`;
  buildGenreFdr(gMenuId, type, ()=>st.genre, val=>{
    st.genre=val; st.shown=10; syncFdrMenu(gMenuId,val); syncFdrBtn(gBtnId,val,true); renderColList(type);
  });
  syncFdrMenu(gMenuId, st.genre);
  syncFdrBtn(gBtnId, st.genre, true);

  // Filter & render list
  let full=applyT100Filters(getTop100(type), st.rating, st.genre).slice(0,100);
  if(countEl) countEl.textContent=full.length||'';

  if(!full.length){
    listEl.innerHTML='<div style="padding:20px;text-align:center;color:var(--text3);font-size:12px">No items match</div>';
    if(moreBtn) moreBtn.style.display='none';
    return;
  }
  listEl.innerHTML=full.slice(0,st.shown).map((it,i)=>renderColItem(it,i+1)).join('');
  const rem=full.length-st.shown;
  if(moreBtn){moreBtn.style.display=rem>0?'block':'none';if(rem>0)moreBtn.textContent=`Show ${Math.min(rem,10)} more (${rem} left)`;}
}

function buildTop100(){
  buildTop100AccordionAll();
  ['movies','shows','games'].forEach(tab=>{
    delete _fdrBuilt[`fdr-tab-rating-menu-${tab}`];
    delete _fdrBuilt[`fdr-tab-genre-menu-${tab}`];
    t100State[tab].shown=15;
    renderT100List(tab);
    // inject show-more button if missing
    const bodyEl=document.getElementById('t100-body-'+tab);
    if(bodyEl&&!document.getElementById('t100-more-'+tab)){
      const btn=document.createElement('button');
      btn.className='t100-show-more';btn.id='t100-more-'+tab;btn.style.display='none';
      btn.onclick=()=>showMoreT100(tab);bodyEl.appendChild(btn);
    }
  });
}
function buildTop100AccordionAll(){
  ['movie','show','game'].forEach(type=>{
    // Reset build guards so menus re-populate after genre enrichment
    delete _fdrBuilt[`fdr-col-rating-menu-${type}`];
    delete _fdrBuilt[`fdr-col-genre-menu-${type}`];
    t100State.all[type].shown=15;
    renderColList(type);
  });
}

// ══════ CATEGORY TABS ══════
  // no longer used

function showMoreT100(tab){
  t100State[tab].shown+=10;
  renderT100List(tab);
}

function renderT100List(tab){
  const type={movies:'movie',shows:'show',games:'game'}[tab];
  const st=t100State[tab];
  const listEl=document.getElementById('t100-list-'+tab);
  const moreEl=document.getElementById('t100-more-'+tab);
  if(!listEl) return;

  // Rating dropdown
  const rMenuId=`fdr-tab-rating-menu-${tab}`;
  const rBtnId =`fdr-tab-rating-btn-${tab}`;
  buildFdrMenu(rMenuId, RATING_OPTIONS, ()=>st.rating, val=>{
    st.rating=val; st.shown=10; syncFdrMenu(rMenuId,val); syncFdrBtn(rBtnId,val,false); renderT100List(tab);
  });
  syncFdrMenu(rMenuId, st.rating);
  syncFdrBtn(rBtnId, st.rating, false);

  // Genre dropdown
  const gMenuId=`fdr-tab-genre-menu-${tab}`;
  const gBtnId =`fdr-tab-genre-btn-${tab}`;
  buildGenreFdr(gMenuId, type, ()=>st.genre, val=>{
    st.genre=val; st.shown=10; syncFdrMenu(gMenuId,val); syncFdrBtn(gBtnId,val,true); renderT100List(tab);
  });
  syncFdrMenu(gMenuId, st.genre);
  syncFdrBtn(gBtnId, st.genre, true);

  let full=applyT100Filters(getTop100(type), st.rating, st.genre).slice(0,100);
  if(!full.length){
    listEl.innerHTML='<div style="padding:24px;text-align:center;color:var(--text3);font-size:13px">No items match</div>';
    if(moreEl) moreEl.style.display='none';
    return;
  }
  const visible=full.slice(0,st.shown);
  listEl.innerHTML=`<div class="big-list" style="margin:0 24px">${visible.map((it,i)=>renderBigItem(it,i+1,false)).join('')}</div>`;
  const rem=full.length-st.shown;
  if(moreEl){
    moreEl.style.display=rem>0?'block':'none';
    if(rem>0) moreEl.textContent=`Show ${Math.min(rem,10)} more (${rem} left)`;
  }
}
function switchT100(tab){
  document.querySelectorAll('.t100-tab').forEach(b=>b.classList.remove('active'));
  document.querySelectorAll('.t100-body').forEach(b=>b.classList.remove('active'));
  const tabEl=document.getElementById('t100-tab-'+tab);
  if(tabEl) tabEl.classList.add('active');
  const bodyEl=document.getElementById('t100-body-'+tab);
  if(bodyEl) bodyEl.classList.add('active');
  if(tab==='all'){
    buildTop100AccordionAll();
  } else {
    // Reset genre dropdown so it rebuilds with latest genres
    delete _fdrBuilt[`fdr-tab-rating-menu-${tab}`];
    delete _fdrBuilt[`fdr-tab-genre-menu-${tab}`];
    t100State[tab].shown=15;
    renderT100List(tab);
  }
}

// ─── H-SLIDER ───
function buildHSlider(id,itemList){
  const el=document.getElementById(id);
  if(!el) return;
  if(!itemList.length){el.innerHTML='<div style="padding:20px;color:var(--text3);font-size:13px">Nothing here yet</div>';return}
  el.innerHTML=itemList.map(item=>mCardHTML(item)).join('');
}
function slideH(id,dir){
  const el=document.getElementById(id);
  if(el) el.scrollBy({left:dir*340,behavior:'smooth'});
}

// Keys now managed in poster system below
// posterCache and metaCache defined in poster system

// loadMetaCache and metaKey defined in poster system

// ══════════════════════════════════════════════════════════════
// POSTER + META SYSTEM
// Posters come from data/library.js. Titles without one are looked up once on free, keyless sources
// (Steam, TVMaze, iTunes, Wikipedia) and remembered in this browser.
// ══════════════════════════════════════════════════════════════

const metaCache={};
const posterCache={};
// Text and links from outside sites (Wikipedia, TVMaze, iTunes, Steam) or an old browser cache are cleaned
// before they reach the page: posters must be plain https links, genres plain text, years whole numbers.
function safeUrl(u){return typeof u==='string'&&/^https:\/\/[^\s"'()<>\\`]+$/.test(u)?u:null}
function cleanMeta(m){
  if(!m||typeof m!=='object') return null;
  const genre=typeof m.genre==='string'?m.genre.replace(/[<>&"'`]/g,'').slice(0,60):null;
  const year=Number.isInteger(m.year)&&m.year>1800&&m.year<2100?m.year:null;
  return {poster:safeUrl(m.poster),genre:genre||null,year};
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

function loadMetaCache(){
  try{
    const d=localStorage.getItem('vault_meta');
    if(d){
      const raw=JSON.parse(d);
      // Only restore entries that have a real poster URL
      Object.entries(raw).forEach(([k,v])=>{
        const m=cleanMeta(v);
        if(m&&m.poster){metaCache[k]=m;posterCache[k]=m.poster;}
      });
    }
  }catch(e){}
}
function saveMetaCache(){
  try{
    const toSave={};
    Object.entries(metaCache).forEach(([k,v])=>{if(v?.poster) toSave[k]=v;});
    localStorage.setItem('vault_meta',JSON.stringify(toSave));
  }catch(e){}
}
loadMetaCache();

// ── AbortSignal helper (works in all modern browsers) ──
function abortAfter(ms){
  try{return AbortSignal.timeout(ms);}
  catch(e){const c=new AbortController();setTimeout(()=>c.abort(),ms);return c.signal;}
}

// ── Wikipedia poster fetch (no API key needed) ──

async function fetchWikiPoster(item){
  const titles=normalizeTitles(item);
  const typeHint=item.type==='movie'?'film':item.type==='show'?'TV series':'video game';

  async function summaryThumb(title){
    try{
      const url=`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g,'_'))}`;
      const r=await fetch(url,{signal:abortAfter(4000)});
      if(!r.ok) return null;
      const d=await r.json();
      if(d.type==='disambiguation'||!d.thumbnail?.source) return null;
      return d.thumbnail.source.replace(/\/\d+px-/,'/600px-');
    }catch(e){return null;}
  }

  async function searchThenSummary(query){
    try{
      const url=`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&format=json&origin=*`;
      const r=await fetch(url,{signal:abortAfter(5000)});
      if(!r.ok) return null;
      const d=await r.json();
      for(const hit of d.query?.search||[]){
        const thumb=await summaryThumb(hit.title);
        if(thumb) return thumb;
      }
    }catch(e){}
    return null;
  }

  // Try each normalized title with search and direct lookup
  for(const title of titles){
    const url=await searchThenSummary(`${title} ${typeHint}`);
    if(url) return {poster:url};
    const direct=await summaryThumb(title);
    if(direct) return {poster:direct};
  }

  // Last resort: search without type hint
  for(const title of titles.slice(0,2)){
    const url=await searchThenSummary(title);
    if(url) return {poster:url};
  }

  return null;
}

// ── Title normalizer: expand abbreviations and add aliases ──
function normalizeTitles(item){
  const t=item.title;
  const y=item.year;
  const type=item.type;
  const titles=[t]; // always start with original

  // Common abbreviation expansions
  const expansions={
    'cod ghosts':['Call of Duty: Ghosts','Call of Duty Ghosts'],
    'cod mw 2019':['Call of Duty: Modern Warfare','Call of Duty Modern Warfare 2019'],
    'cod mw':['Call of Duty: Modern Warfare'],
    'half-life 2 part2':['Half-Life 2: Episode Two','Half-Life 2 Episode Two'],
    'half-life 2 part 2':['Half-Life 2: Episode Two'],
    'half life 2 part2':['Half-Life 2: Episode Two'],
    'half-life alyx':['Half-Life: Alyx'],
    'half life alyx':['Half-Life: Alyx'],
    'star wars battlefield 1':['Star Wars Battlefront','Star Wars: Battlefront'],
    'star wars andor':['Andor'],
    'la casa de papel':['Money Heist','Money Heist: La Casa de Papel'],
    'gta v':['Grand Theft Auto V'],
    'gta 5':['Grand Theft Auto V'],
    'rdr2':['Red Dead Redemption 2'],
    'cod warzone':['Call of Duty: Warzone'],
    'bf1':['Battlefield 1'],
    'bf 1':['Battlefield 1'],
    'witcher 3':['The Witcher 3: Wild Hunt'],
  };

  const key=t.toLowerCase().trim();
  if(expansions[key]){
    titles.push(...expansions[key]);
  }

  // Generic cleanup rules
  const clean=t.replace(/^(the|a|an) /i,'').trim();
  if(clean!==t) titles.push(clean);

  // Add year-qualified version
  if(y) titles.push(`${t} (${y})`);

  // Type suffix for disambiguation
  const suffix=type==='movie'?'film':type==='show'?'TV series':'video game';
  titles.push(`${titles[0]} ${suffix}`);

  return [...new Set(titles)]; // deduplicate
}

// ── TVMaze: free, no key, CORS-open — perfect for TV shows ──
async function fetchTVMazePoster(item){
  const titles = normalizeTitles(item).slice(0, 4);
  for(const title of titles){
    try{
      // Multi-search returns scored results — pick the best match
      const r = await fetch(
        `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(title)}`,
        {signal: abortAfter(5000)}
      );
      if(!r.ok) continue;
      const results = await r.json();
      if(!results?.length) continue;
      // Find best: highest score whose name contains our title (or vice-versa)
      const tl = title.toLowerCase();
      const hit = results.find(x => {
          const n = (x.show?.name||'').toLowerCase();
          return n === tl || n.includes(tl) || tl.includes(n);
        })?.show
        || results[0]?.show;
      const img = hit?.image?.original || hit?.image?.medium;
      if(img) return {poster: img, genre: (hit.genres||[]).slice(0,2).join(', ')||null, year: hit.premiered?parseInt(hit.premiered):null};
    }catch(e){ continue; }
  }
  return null;
}

// ── iTunes: movies use 600x900bb (portrait), shows use 600x600bb (square) ──
async function fetchItunesPoster(item){
  const titles = normalizeTitles(item).slice(0, 4);
  const titleLow = item.title.toLowerCase();
  for(const title of titles){
    try{
      const q = encodeURIComponent(title);
      if(item.type === 'movie'){
        const r = await fetch(`https://itunes.apple.com/search?term=${q}&media=movie&entity=movie&limit=5`, {signal: abortAfter(5000)});
        if(!r.ok) continue;
        const d = await r.json();
        // Prefer exact title match, then contains, then first result
        const hit = d.results?.find(x => (x.trackName||'').toLowerCase() === title.toLowerCase())
          || d.results?.find(x => (x.trackName||'').toLowerCase().includes(titleLow))
          || d.results?.[0];
        if(hit?.artworkUrl100){
          // Movies have portrait art — 600x900bb is valid
          return {poster: hit.artworkUrl100.replace('100x100bb', '600x900bb')};
        }
      } else {
        // TV shows — try tvSeason first (better art than tvShow entity)
        const r = await fetch(`https://itunes.apple.com/search?term=${q}&media=tvShow&entity=tvSeason&limit=5`, {signal: abortAfter(5000)});
        if(!r.ok) continue;
        const d = await r.json();
        const tl = title.toLowerCase();
        const hit = d.results?.find(x => {
            const n = (x.collectionName||'').toLowerCase().replace(/ season \d+/i,'').trim();
            return n === tl || n.includes(tl) || tl.includes(n);
          }) || d.results?.[0];
        if(hit?.artworkUrl100){
          // Shows use square art — 600x600bb is the correct format
          return {poster: hit.artworkUrl100.replace('100x100bb', '600x600bb')};
        }
      }
    }catch(e){ continue; }
  }
  return null;
}

// ── Steam search: free CDN art, no CORS restriction on image fetch ──
async function fetchSteamPoster(item){
  const titles = normalizeTitles(item).slice(0, 3);
  for(const title of titles){
    try{
      // Steam store search API
      const q = encodeURIComponent(title);
      const r = await fetch(
        `https://store.steampowered.com/api/storesearch/?term=${q}&l=english&cc=US`,
        {signal: abortAfter(5000), mode:'cors'}
      );
      if(!r.ok) continue;
      const d = await r.json();
      const items = d.items||[];
      if(!items.length) continue;
      const tl = title.toLowerCase();
      const hit = items.find(x=>(x.name||'').toLowerCase()===tl)
        || items.find(x=>(x.name||'').toLowerCase().includes(tl))
        || items[0];
      if(!hit?.id) continue;
      // Steam library portrait art (600x900) — direct CDN, no CORS issue
      const poster=`https://cdn.cloudflare.steamstatic.com/steam/apps/${hit.id}/library_600x900_2x.jpg`;
      // Verify it exists with a HEAD request
      const check=await fetch(poster,{method:'HEAD',signal:abortAfter(3000)});
      if(check.ok) return {poster};
      // Fallback to header image (460x215 landscape)
      const header=`https://cdn.cloudflare.steamstatic.com/steam/apps/${hit.id}/header.jpg`;
      const check2=await fetch(header,{method:'HEAD',signal:abortAfter(3000)});
      if(check2.ok) return {poster:header};
    }catch(e){ continue; }
  }
  return null;
}

// ── TMDB fetch (requires user's own API key) ──

// ── Main enrichment: TMDB → iTunes → Wikipedia ──
async function enrichMeta(item){
  const key=metaKey(item);
  if(metaCache[key]?.poster) return metaCache[key];

  let meta=null;
  try{
    if(item.type==='game'){
      // Games: Steam → Wikipedia
      if(!meta?.poster){
        const steam=await fetchSteamPoster(item);
        if(steam?.poster) meta={...(meta||{}),poster:steam.poster};
      }
      if(!meta?.poster){
        const wiki=await fetchWikiPoster(item);
        if(wiki?.poster) meta={...(meta||{}),poster:wiki.poster};
      }
    } else if(item.type==='show'){
      // Shows: TMDB → TVMaze → iTunes (600x600) → Wikipedia
      if(!meta?.poster){
        const tv=await fetchTVMazePoster(item);
        if(tv) meta={poster:tv.poster,genre:tv.genre||meta?.genre||null,year:tv.year||meta?.year||null};
      }
      if(!meta?.poster){
        const it=await fetchItunesPoster(item);
        if(it?.poster) meta={poster:it.poster,genre:meta?.genre||null,year:meta?.year||null};
      }
      if(!meta?.poster){
        const wiki=await fetchWikiPoster(item);
        if(wiki?.poster) meta={poster:wiki.poster,genre:meta?.genre||null,year:meta?.year||null};
      }
    } else {
      // Movies: TMDB → iTunes (600x900) → Wikipedia
      if(!meta?.poster){
        const it=await fetchItunesPoster(item);
        if(it?.poster) meta={poster:it.poster,genre:meta?.genre||null,year:meta?.year||null};
      }
      if(!meta?.poster){
        const wiki=await fetchWikiPoster(item);
        if(wiki?.poster) meta={poster:wiki.poster,genre:meta?.genre||null,year:meta?.year||null};
      }
    }

    meta=cleanMeta(meta);
    if(meta?.poster&&!badPosters.has(meta.poster)){
      metaCache[key]=meta;
      posterCache[key]=meta.poster;
      saveMetaCache();
      return meta;
    }
  }catch(e){}
  return {...(meta||{}),poster:posterCache[key]=titleCard(item)};
}

// ── Posters never stay empty: item.poster → item.poster2 (second source) → live lookup above → a drawn card with the title ──
// ponytail: only <img> posters report a failure, a small list thumbnail alone doesn't; probe those too if broken ones are ever seen
const badPosters=new Set();
async function replacePoster(item,bad){
  if(badPosters.has(bad)) return;
  badPosters.add(bad);
  const key=metaKey(item);
  let next=[item.poster,item.poster2].find(u=>u&&!badPosters.has(u));
  if(!next){delete metaCache[key];next=(await enrichMeta(item)).poster}
  posterCache[key]=next;
  if(metaCache[key]) metaCache[key].poster=next;
  document.querySelectorAll('img').forEach(i=>{if(i.getAttribute('src')===bad){i.src=next;i.style.display=''}});
  document.querySelectorAll('[style*="background-image"]').forEach(el=>{if(el.style.backgroundImage.includes(bad)) el.style.backgroundImage=`url("${next}")`});
}
function titleCard(item){
  const pal=BG_PALETTES[item.type]||['#222','#333'],lines=[''];
  showName(item).split(/\s+/).forEach(w=>{const l=lines[lines.length-1];if(l&&(l+' '+w).length>13) lines.push(w);else lines[lines.length-1]=l?l+' '+w:w});
  const size=Math.min(56,Math.floor(620/Math.max(...lines.map(l=>l.length)))),top=300-(lines.length-1)*size*.6;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${pal[1]}"/><stop offset="1" stop-color="${pal[0]}"/></linearGradient></defs><rect width="400" height="600" fill="url(#g)"/><g fill="#fff" font-family="sans-serif" font-weight="700" font-size="${size}" text-anchor="middle">${lines.map((l,i)=>`<text x="200" y="${top+i*size*1.2}">${esc(l)}</text>`).join('')}</g>${item.year?`<text x="200" y="560" fill="#fff" fill-opacity=".6" font-family="sans-serif" font-size="26" text-anchor="middle">${item.year}</text>`:''}</svg>`;
  return 'data:image/svg+xml,'+encodeURIComponent(svg).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16));
}

// ── applyMeta: write enriched data back to item ──
function applyMeta(item,meta){
  if(!meta) return;
  if(meta.poster) posterCache[metaKey(item)]=meta.poster;
  let changed=false;
  if(meta.genre&&!item.genre){item.genre=meta.genre;changed=true;}
  if(meta.year&&!item.year){item.year=meta.year;changed=true;}
  if(changed){
    
    document.querySelectorAll(`.mcard[data-id="${item.id}"] .mcard-genre`).forEach(el=>el.textContent=item.genre);
    document.querySelectorAll(`.mcard[data-id="${item.id}"] .mcard-body`).forEach(body=>{
      if(!body.querySelector('.mcard-genre')&&item.genre){
        const t=body.querySelector('.mcard-title');
        if(t){const g=document.createElement('div');g.className='mcard-genre';g.textContent=item.genre;t.after(g);}
      }
    });
  }
}

// ── applyAndEnrich: called during render ──
function applyAndEnrich(item){
  const key=metaKey(item);
  const cached=metaCache[key];
  if(cached&&typeof cached==='object'&&cached.poster){
    posterCache[key]=cached.poster;
    applyMeta(item,cached);
    return;
  }
  // Always try to fetch if no poster in cache
  enrichMeta(item).then(meta=>{
    if(meta){
      applyMeta(item,meta);
      if(meta.poster) patchDOMPoster(item,meta.poster);
    }
  });
}

async function fetchPoster(item){const meta=await enrichMeta(item);return meta?.poster||null;}

// ── patchDOMPoster: update all live DOM elements when poster arrives ──
let _posterLoadCount=0;

async function enrichAllItems(){
  // Include null entries (previous failures) so they get retried
  const todo=items.filter(i=>!metaCache[metaKey(i)]||!metaCache[metaKey(i)].poster);
  if(!todo.length){
    // Already cached - just rebuild genre bars
    ['movie','show','game'].forEach(t=>buildCatGenreBar(t));
    return;
  }
  const BATCH=6,DELAY=200;
  for(let i=0;i<todo.length;i+=BATCH){
    await Promise.all(todo.slice(i,i+BATCH).map(it=>enrichMeta(it).then(m=>{if(m){applyMeta(it,m);if(m.poster)patchDOMPoster(it,m.poster);}})));
    // Rebuild genre bars progressively as genres come in
    ['movie','show','game'].forEach(t=>buildCatGenreBar(t));
    if(i+BATCH<todo.length) await new Promise(r=>setTimeout(r,DELAY));
  }
  // Reset fdr guards so genre dropdowns rebuild with enriched data
  ['movie','show','game'].forEach(type=>{
    delete _fdrBuilt[`fdr-col-rating-menu-${type}`];
    delete _fdrBuilt[`fdr-col-genre-menu-${type}`];
  });
  ['movies','shows','games'].forEach(tab=>{
    delete _fdrBuilt[`fdr-tab-rating-menu-${tab}`];
    delete _fdrBuilt[`fdr-tab-genre-menu-${tab}`];
  });
  renderAll();
  buildTop100();
  ['movie','show','game'].forEach(t=>buildCatGenreBar(t));
}

// ─── CATEGORY PAGES ───
function getCatGenres(type){
  const all=getByType(type);
  const genres=new Set();
  all.forEach(i=>{if(i.genre) i.genre.split(/[,\/]/).forEach(g=>{const t=g.trim();if(t) genres.add(t)})});
  return['All',...[...genres].sort()];
}
// Map of cat-page slider/list IDs per type
const CAT_SLIDER={movie:'movie-top-slider',show:'show-top-slider',game:'game-top-slider'};
const CAT_LIST={movie:'cat-movie-list',show:'cat-show-list',game:'cat-game-list'};
const CAT_TABS={movie:'cat-movie-genre-tabs',show:'cat-show-genre-tabs',game:'cat-game-genre-tabs'};
const CAT_COUNT={movie:'cat-movie-list-count',show:'cat-show-list-count',game:'cat-game-list-count'};

function buildCatGenreBar(type){
  const barId=type+'-genre-bar';
  const el=document.getElementById(barId);
  if(!el) return;
  const genres=getCatGenres(type);
  // Always ensure "All" is first; if no genres yet show placeholder
  const active=catState[type].genre||'All';
  el.innerHTML=genres.map(g=>`<button class="cat-gbutton${g===active?' active':''}" data-type="${type}" data-genre="${g}">${g}</button>`).join('');
  el.querySelectorAll('.cat-gbutton').forEach(b=>b.addEventListener('click',function(){
    const t=this.dataset.type;
    const g=this.dataset.genre;
    catState[t].genre=g;
    // Rebuild genre bar (update active state)
    buildCatGenreBar(t);
    // Rebuild slider with genre filter applied
    const topItems=getTopRatedByGenre(t,g,12);
    buildHSlider(CAT_SLIDER[t],topItems);
    // Rebuild ranked list with genre filter
    genreFilter[t]=g;
    renderClistForPanel(CAT_LIST[t],CAT_TABS[t],CAT_COUNT[t],t);
    // Rebuild grid
    renderCatGrid(t);
  }));
}

function getTopRatedByGenre(type,genre,n){
  let all=getTopRated(type,999);
  if(genre&&genre!=='All') all=all.filter(i=>i.genre&&i.genre.toLowerCase().includes(genre.toLowerCase()));
  return all.slice(0,n);
}
function clearCatSearch(type){
  const si=document.getElementById(type+'-search');
  if(si) si.value='';
  const clr=document.getElementById(type+'-search-clear');
  if(clr) clr.classList.remove('visible');
  catState[type].search='';
  renderCat(type);
}
function resetCat(type){
  // Clear all state for this category
  catState[type].search='';
  catState[type].genre='All';
  catState[type].filter='all';
  catState[type].sort='added';
  // Clear the toolbar search input
  const si=document.getElementById(type+'-search');
  if(si){ si.value=''; const clr=si.nextElementSibling; if(clr) clr.classList.remove('visible'); }
  // Reset sort select
  const ss=document.getElementById(type+'-sort');
  if(ss) ss.value='added';
  // Reset filter buttons
  const prefix=type==='movie'?'mf':type==='show'?'sf':'gf';
  document.querySelectorAll('[id^="'+prefix+'-"]').forEach(b=>b.classList.remove('active'));
  const allBtn=document.getElementById(prefix+'-all');
  if(allBtn) allBtn.classList.add('active');
  renderCat(type);
}
function catSearch(type,q){
  catState[type].search=q;
  const si=document.getElementById(type+'-search');
  const clrBtn=document.getElementById(type+'-search-clear');
  if(clrBtn) clrBtn.classList.toggle('visible',q.length>0);
  renderCat(type);
}
function catSort(type,s){catState[type].sort=s;renderCat(type)}
function catFilter(type,f,btn){
  catState[type].filter=f;
  const prefix=type==='movie'?'mf':type==='show'?'sf':'gf';
  document.querySelectorAll(`[id^="${prefix}-"]`).forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  renderCat(type);
}

// ─── DETAIL MODAL ───

// ─── ADD/EDIT ───
document.querySelectorAll('.modal-bg').forEach(m=>m.addEventListener('click',e=>{if(e.target===m)m.classList.remove('open')}));

// ─── IMPORT ───
function exportJSON(){
  const blob=new Blob([JSON.stringify({items,exported:new Date().toISOString()},null,2)],{type:'application/json'});
  dl(blob,'library-export.json');toast('Exported JSON');
}
function exportCSV(){
  const header='title,type,year,genre,rating,watched,review';
  const rows=items.map(i=>[i.title,i.type,i.year||'',i.genre||'',i.rating||'',i.watched?'1':'0',(i.review||'').replace(/,/g,';')].join(','));
  const blob=new Blob([[header,...rows].join('\n')],{type:'text/csv'});
  dl(blob,'library-export.csv');toast('Exported CSV');
}
function dl(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click()}

// ─── TOAST ───
let toastT;
function toast(msg,bg){
  const el=document.getElementById('toast');
  el.textContent=msg;
  if(bg) el.style.background=bg;
  else el.style.background='';
  el.classList.add('show');
  clearTimeout(toastT);
  toastT=setTimeout(()=>el.classList.remove('show'),2500);
}

// ─── PAGE NAV ───
function showPage(name,btn){
  closeNavSearch();
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.getElementById('page-'+name).classList.add('active');
  document.querySelectorAll('.nav-link').forEach(b=>{
    b.classList.remove('active','movie-active','show-active','game-active');
  });
  if(btn){
    if(name==='movies') btn.classList.add('movie-active');
    else if(name==='shows') btn.classList.add('show-active');
    else if(name==='games') btn.classList.add('game-active');
    else btn.classList.add('active');
  }
  if(name==='movies') renderCat('movie');
  if(name==='shows') renderCat('show');
  if(name==='games') renderCat('game');
  if(name==='top100') buildTop100();
  if(name==='profile'&&typeof buildProfile==='function') buildProfile();
  updateNavSearchVisibility();
}

// ─── RENDER ALL ───
function renderAll(){
  buildHero();buildStats();buildProgress();buildNavDropdowns();
  // home split panels
  buildSplitPanel('home-movie-slider','home-movie-list','home-movie-genre-tabs','home-movie-list-count','movie',12);
  buildSplitPanel('home-show-slider','home-show-list','home-show-genre-tabs','home-show-list-count','show',12);
  buildSplitPanel('home-game-slider','home-game-list','home-game-genre-tabs','home-game-list-count','game',12);
  buildCompletedSection();
  buildBacklogSection();
  buildTop100();
  // renderCat handles genre bar + slider + list + grid for each cat page
  renderCat('movie');renderCat('show');renderCat('game');
}

// ═══════════════════════════════════════════════════
//  USER AUTH SYSTEM (localStorage-based multi-user)
// ═══════════════════════════════════════════════════

// ═══════════════════════════════════════════════════
//  ITEM PAGE
// ═══════════════════════════════════════════════════
let currentItemId=null;
let pageStack=[];

function goBack(){
  const prev=pageStack.pop();
  if(prev){
    document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
    document.getElementById('page-'+prev).classList.add('active');
  } else {
    showPage('home',document.querySelector('.nav-link'));
  }
}

// Replace openDetail with item page navigation

async function openItemPage(id){
  const item=items.find(i=>i.id===id);
  if(!item) return;
  // Switch to item page
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.getElementById('page-item').classList.add('active');
  window.scrollTo(0,0);

  // ── Poster ──
  const posterEl=document.getElementById('ip-poster');
  const iconEl=document.getElementById('ip-icon');
  iconEl.textContent=ICONS[item.type];
  posterEl.style.backgroundImage='none';
  // Remove any existing img
  posterEl.querySelectorAll('img').forEach(i=>i.remove());
  fetchPoster(item).then(url=>{
    if(url){
      iconEl.textContent='';
      const img=document.createElement('img');
      img.src=url;img.alt=showName(item);img.style.cssText='width:100%;height:100%;object-fit:cover;position:absolute;inset:0;border-radius:12px';
      posterEl.appendChild(img);
    }
  });

  // ── Type badge ──
  const badge=document.getElementById('ip-type-badge');
  badge.className='item-type-badge '+item.type;
  badge.textContent=TYPE_LABEL[item.type];

  // ── Title ──
  const ipTitle=document.getElementById('ip-title');
  ipTitle.textContent=showName(item);ipTitle.title=fullName(item);

  // ── Subtitle row: genre + category + file rating (shown immediately) ──
  renderSubtitleRow(item, item.genre||'');

  // ── Genres ──
  const genresEl=document.getElementById('ip-genres');
  genresEl.innerHTML=(item.genre||'').split(/[,\/]/).map(g=>g.trim()).filter(Boolean).map(g=>`<span class="item-genre-tag">${g}</span>`).join('');

  // ── Basic meta row ──
  const metaRow=document.getElementById('ip-meta-row');
  metaRow.innerHTML='';

  // ── Description + extended details from TMDB ──
  document.getElementById('ip-description').textContent='Loading details…';
  document.getElementById('ip-details-grid').innerHTML='';
  document.getElementById('ip-tagline').style.display='none';
  document.getElementById('ip-global-rating').style.display='none';

  // Ratings row: show immediately from item data
  renderRatingsRow(item, null);

  // Details come from details.json
  fetchItemDetails(item).then(details=>{
    if(!details){
      renderSubtitleRow(item, item.genre||'');
      const descEl=document.getElementById('ip-description');
      fetchWikiDescription(item.title,item.type).then(w=>{descEl.textContent=w||item.review||'No description available.';});
    } else {
      renderItemDetails(item, details);
    }
  });

}

// ─── SUBTITLE ROW: genre + category + user file rating ───

// ─── WIKIPEDIA description fetch ───
const wikiDescCache={};
async function fetchWikiDescription(title, type){
  const key=title+'|'+type;
  if(wikiDescCache[key]!==undefined) return wikiDescCache[key];
  wikiDescCache[key]=null;
  try{
    // Try exact title first, then with type hint
    const queries=[title, title+' '+(type==='movie'?'film':type==='show'?'TV series':'video game')];
    for(const q of queries){
      const url=`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q)}`;
      const r=await fetch(url);
      if(!r.ok) continue;
      const d=await r.json();
      // Skip disambiguation pages
      if(d.type==='disambiguation') continue;
      if(d.extract&&d.extract.length>80){
        // Trim to ~3 sentences
        const sentences=d.extract.split(/(?<=[.!?])\s+/);
        const desc=sentences.slice(0,3).join(' ');
        wikiDescCache[key]=desc;
        return desc;
      }
    }
    wikiDescCache[key]=null;
    return null;
  }catch(e){ wikiDescCache[key]=null; return null; }
}

// ═══════════════════════════════════════════════════
//  GLOBAL SEARCH
// ═══════════════════════════════════════════════════
const spState={query:'',type:'all',status:'all',rating:'all',sort:'relevance'};
let gSearchTimer=null;

function searchItems(query, maxType){
  if(!query.trim()) return [];
  const q=query.toLowerCase();
  return items.filter(i=>{
    const inTitle=q.trim().split(/\s+/).every(w=>searchText(i).includes(w));
    const inGenre=(i.genre||'').toLowerCase().includes(q);
    return inTitle||inGenre;
  }).sort((a,b)=>{
    // Exact title match first
    const aExact=[a.title,showName(a)].some(t=>t.toLowerCase()===q);
    const bExact=[b.title,showName(b)].some(t=>t.toLowerCase()===q);
    if(aExact!==bExact) return aExact?-1:1;
    // Starts-with next
    const aStarts=[a.title,showName(a)].some(t=>t.toLowerCase().startsWith(q));
    const bStarts=[b.title,showName(b)].some(t=>t.toLowerCase().startsWith(q));
    if(aStarts!==bStarts) return aStarts?-1:1;
    // Then by rating
    return (b.rating||0)-(a.rating||0);
  }).slice(0, maxType||999);
}

function closeGSearch(){
  document.querySelectorAll('.gsearch-results').forEach(b=>b.classList.remove('visible'));
}

function gSearchKeydown(e){
  if(e.key==='Enter'){
    const q=e.target.value.trim();
    if(q) openSearchPage(q);
  }
  if(e.key==='Escape') closeGSearch();
}

// Close search results when clicking outside
document.addEventListener('click',e=>{
  if(!e.target.closest('.gsearch-inner')) closeGSearch();
});

// ─── SEARCH PAGE ───
function openSearchPage(query){
  closeGSearch();
  spState.query=query||'';
  spState.type='all'; spState.status='all'; spState.rating='all'; spState.sort='relevance';
  // Reset filter buttons
  document.querySelectorAll('.sp-filter-btn').forEach(b=>b.classList.remove('active'));
  document.querySelectorAll('[data-type="all"],[data-status="all"],[data-rating="all"]').forEach(b=>b.classList.add('active'));
  const si=document.getElementById('sp-search-input');
  if(si){ si.value=spState.query; si.nextElementSibling.classList.toggle('visible',!!spState.query); }
  document.getElementById('sp-sort').value='relevance';
  // Navigate to search page
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.getElementById('page-search').classList.add('active');
  document.querySelectorAll('.nav-link').forEach(b=>b.classList.remove('active','movie-active','show-active','game-active'));
  renderSpResults();
}

function handleSpSearch(q){
  spState.query=q;
  renderSpResults();
}

function setSpFilter(filterType, val, btn){
  spState[filterType]=val;
  // Deactivate siblings in same group
  const grpId='sp-'+filterType+'-filters';
  const grp=document.getElementById(grpId);
  if(grp) grp.querySelectorAll('.sp-filter-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  renderSpResults();
}

// ═══════════════════════════════════════════════════
//  TOP 100 ACCORDION (Overall tab only)
// ═══════════════════════════════════════════════════

// Accordion open/close toggle

// ─── NAV SEARCH ICON + OVERLAY ───

function closeNavSearch(){
  const overlay = document.getElementById('nav-search-overlay');
  if(overlay) overlay.classList.remove('visible');
}

// Show/hide nav search icon based on active page
// Home page has its own inline search bar — icon not needed there

// ═══ INLINE NAV SEARCH ═══
function handleNavInlineSearch(input){
  const q=input.value;
  const clr=document.getElementById('nav-inline-clear');
  if(clr) clr.classList.toggle('visible',q.length>0);
  clearTimeout(gSearchTimer);
  gSearchTimer=setTimeout(()=>showGResultsFor(q,'gsearch-results-nav'),120);
}
function clearNavInlineSearch(){
  const inp=document.getElementById('nav-inline-input');
  if(inp) inp.value='';
  const clr=document.getElementById('nav-inline-clear');
  if(clr) clr.classList.remove('visible');
  const box=document.getElementById('gsearch-results-nav');
  if(box) box.classList.remove('visible');
}

function box_closeAll(){
  document.querySelectorAll('.gsearch-results').forEach(b=>b.classList.remove('visible'));
  clearNavInlineSearch();
  closeGSearch();
}
document.addEventListener('click',e=>{
  if(!e.target.closest('.nav-search-inline')&&!e.target.closest('.gsearch-inner'))
    box_closeAll();
});

// ═══ IMDB / PEOPLE RATINGS ═══

// ═══ RATINGS ROW on item page (4 chips: Alkor / IMDb / Tomatometer / Popcornmeter) ═══

// ═══ MCARD RATINGS BADGES ═══

// ═══ GETTERS for completed / backlog ═══
function getCompleted(n=40){
  return mixByType(items.filter(i=>i.watched)).slice(0,n);
}

// ═══ BUILD COMPLETED & BACKLOG PANELS ═══
function buildCompletedSection(){
  const list=getCompleted();
  const countEl=document.getElementById('completed-count');
  const lcountEl=document.getElementById('completed-list-count');
  if(countEl) countEl.textContent=`${items.filter(i=>i.watched).length} total`;
  buildHSlider('completed-slider',list);
  // Right-side ranked list: most recently completed
  const listEl=document.getElementById('completed-list');
  if(listEl){
    const recent=items.filter(i=>i.watched).sort((a,b)=>b.added-a.added).slice(0,20);
    if(lcountEl) lcountEl.textContent=recent.length+' items';
    listEl.innerHTML=recent.map((item,i)=>{
      applyAndEnrich(item);
      const poster=posterCache[metaKey(item)];
      const bg=poster?`background-image:url(${poster});background-size:cover;background-position:center;`:`background:${FALLBACK_COLORS[item.type][0]}`;
      return`<div class="clist-item" data-click="openDetail(${item.id})">
        <div class="clist-rank">${i+1}</div>
        <div class="cthumb" data-id="${item.id}" style="width:26px;height:36px;border-radius:4px;flex-shrink:0;${bg};display:flex;align-items:center;justify-content:center;font-size:13px">${poster?'':ICONS[item.type]}</div>
        <div class="clist-title" title="${fullName(item)}">${showName(item)}</div>
        <div class="clist-year" style="flex-shrink:0"><span class="type-dot ${item.type}" style="display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:3px"></span>${item.year||''}</div>
        <div class="clist-score">${item.rating||''}</div>
      </div>`;
    }).join('');
  }
}

// ═══════════════════════════════════════════════════════
//  WORLD TOP 100 — pre-seeded with IMDb/RT/Audience scores
//  Alkor rating left 0 unless item was in personal collection
// ═══════════════════════════════════════════════════════

// ── API Key Management ──

// ── On load: set input values from saved keys ──

// ═══════════════════════════════════════════════════════════════
//  REDESIGN LAYER — later declarations override the originals above.
//  Data, fetchers and page logic above are untouched.
// ═══════════════════════════════════════════════════════════════

// ── Storage: own keys, one-time copy from the old library with ratings ×2 (5★ → 10) ──

// ── Theme ──
function initTheme(){
  let saved=null;try{saved=localStorage.getItem('library_theme')}catch(e){}
  const r=document.documentElement;
  if(saved) r.dataset.theme=saved;
  else if(!r.dataset.theme) r.dataset.theme='dark';
}
function toggleTheme(){
  const r=document.documentElement;
  const cur=r.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
  const next=cur==='dark'?'light':'dark';
  r.dataset.theme=next;
  try{localStorage.setItem('library_theme',next)}catch(e){}
}

// ── Personal panel, sign-in and community reviews removed ──
function updateNavSearchVisibility(){}

// ── Rating helpers (1–10) ──
function scoreLabel(r){
  if(!r) return 'not rated';
  if(r>=10) return 'Favorite';
  if(r>=8) return 'Great';
  if(r>=6) return 'Good';
  if(r>=4) return 'OK';
  return 'Meh';
}
function scoreHTML(r){return `${r}<small>/10</small>`}
RATING_OPTIONS.splice(0,RATING_OPTIONS.length,
  {val:'all',label:'All Ratings'},
  {val:'10', label:'10/10 only'},
  {val:'8',  label:'8+ and up'},
  {val:'6',  label:'6+ and up'},
  {val:'4',  label:'4+ and up'},
);
function applyT100Filters(list, rating, genre){
  let r=list;
  if(rating==='10') r=r.filter(i=>i.rating===10);
  else if(rating&&rating!=='all') r=r.filter(i=>i.rating>=Number(rating));
  if(genre&&genre!=='All') r=r.filter(i=>i.genre&&i.genre.toLowerCase().includes(genre.toLowerCase()));
  return r;
}

// ── Wide backdrops for the hero and item banner ──
let BACKDROPS={};
try{BACKDROPS=JSON.parse(localStorage.getItem('library_backdrops')||'{}')||{}}catch(e){BACKDROPS={}}
function saveBackdrops(){try{localStorage.setItem('library_backdrops',JSON.stringify(BACKDROPS))}catch(e){}}
const _bdPending={};
async function bdScreen(item){
  const titles=normalizeTitles(item).slice(0,3);
  if(item.type==='show'){
    for(const t of titles){
      try{
        const r=await fetch(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(t)}`,{signal:abortAfter(5000)});
        if(!r.ok) continue;
        const s=await r.json();
        if(!s?.id) continue;
        const ir=await fetch(`https://api.tvmaze.com/shows/${s.id}/images`,{signal:abortAfter(5000)});
        if(!ir.ok) continue;
        const imgs=await ir.json();
        const bg=imgs.filter(x=>x.type==='background').sort((a,b)=>(b.resolutions?.original?.width||0)-(a.resolutions?.original?.width||0))[0];
        const url=bg?.resolutions?.original?.url;
        if(url) return url;
      }catch(e){}
    }
  }
  return null;
}
async function bdGame(item){
  const titles=normalizeTitles(item).slice(0,3);
  for(const t of titles){
    try{
      const r=await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(t)}&l=english&cc=US`,{signal:abortAfter(5000),mode:'cors'});
      if(!r.ok) continue;
      const list=(await r.json()).items||[];
      const tl=t.toLowerCase();
      const hit=list.find(x=>(x.name||'').toLowerCase()===tl)||list.find(x=>(x.name||'').toLowerCase().includes(tl))||list[0];
      if(!hit?.id) continue;
      const url=`https://cdn.cloudflare.steamstatic.com/steam/apps/${hit.id}/library_hero.jpg`;
      const c=await fetch(url,{method:'HEAD',signal:abortAfter(3000)});
      if(c.ok) return url;
    }catch(e){}
  }
  return null;
}
function fetchBackdrop(item){
  const k=metaKey(item);
  if(BACKDROPS[k]) return Promise.resolve(BACKDROPS[k]);
  if(_bdPending[k]) return _bdPending[k];
  _bdPending[k]=(async()=>{
    let url=null;
    try{url=item.type==='game'?await bdGame(item):await bdScreen(item);}catch(e){}
    if(url){BACKDROPS[k]=url;saveBackdrops();}
    return url;
  })();
  return _bdPending[k];
}
function setBackdropImg(imgEl,url){
  if(!imgEl||!url) return;
  imgEl.onload=()=>imgEl.classList.add('loaded');
  imgEl.onerror=()=>imgEl.classList.remove('loaded');
  imgEl.src=url;
}

// ── HERO ──
function buildHero(){
  const track=document.getElementById('hero-track');
  const dots=document.getElementById('hero-dots');
  const heroItems=getHeroItems();
  if(!heroItems.length){track.innerHTML='<div class="hero-empty">Add items to see them here</div>';dots.innerHTML='';return}
  track.innerHTML=heroItems.map((item,i)=>{
    const pal=BG_PALETTES[item.type];
    const poster=posterCache[metaKey(item)];
    const bd=BACKDROPS[metaKey(item)];
    const meta=[];
    if(item.rating) meta.push(`<span class="hero-score">${scoreHTML(item.rating)}</span>`);
    if(item.year) meta.push(`<span>${item.year}</span>`);
    if(item.genre) meta.push(`<span>${item.genre}</span>`);
    meta.push(`<span>${item.watched?(item.type==='game'?'Played':'Watched'):item.status===2?'In progress':'In backlog'}</span>`);
    const metaHTML=meta.map((m,j)=>j?`<span class="hero-dot"></span>${m}`:m).join('');
    return`<div class="hero-slide${i===0?' active':''}" data-hero-id="${item.id}" data-click="openDetail(${item.id})">
      <div class="hero-fallback" style="background:radial-gradient(ellipse at 75% 40%,${pal[1]},${pal[0]} 55%,#0b0b0f)"><span>${ICONS[item.type]}</span></div>
      <div class="hero-bg" id="hero-bg-${item.id}" style="${poster?`background-image:url('${poster}')`:''}"></div>
      <img class="hero-backdrop${bd?' loaded':''}" id="hero-bd-${item.id}" alt="" decoding="async" ${bd?`src="${bd}"`:''}>
      <div class="hero-overlay"></div>
      <div class="wrap hero-inner">
        <div class="hero-content">
          <div class="hero-badge ${item.type}"><i></i>${TYPE_LABEL[item.type]}</div>
          <div class="hero-title">${showName(item)}</div>
          <div class="hero-meta">${metaHTML}</div>
          ${item.review?`<div class="hero-review">"${item.review}"</div>`:''}
          <div class="hero-actions">
            <button class="btn gold" data-click="event.stopPropagation();openDetail(${item.id})">View Details</button>
          </div>
        </div>
        <div class="hero-poster" id="hero-poster-${item.id}">${poster?`<img src="${poster}" alt="">`:''}</div>
      </div>
    </div>`;
  }).join('');
  dots.innerHTML=heroItems.map((_,i)=>`<button class="${i===0?'active':''}" data-click="goHero(${i});resetHeroTimer()" aria-label="Slide ${i+1}"></button>`).join('');
  heroIdx=0;startHeroTimer();
  heroItems.forEach(item=>{
    if(BACKDROPS[metaKey(item)]) return;
    fetchBackdrop(item).then(url=>setBackdropImg(document.getElementById('hero-bd-'+item.id),url));
  });
}
function goHero(idx){
  const slides=document.querySelectorAll('.hero-slide');
  if(!slides.length) return;
  heroIdx=Math.max(0,Math.min(idx,slides.length-1));
  slides.forEach((s,i)=>s.classList.toggle('active',i===heroIdx));
  document.querySelectorAll('#hero-dots button').forEach((d,i)=>d.classList.toggle('active',i===heroIdx));
}

// ── LIBRARY OVERVIEW: one card per category ──

// ── CARDS & LIST ROWS ──
function renderColItem(item, rank){
  const rc=rank===1?'gold':rank===2?'silver':rank===3?'bronze':'';
  applyAndEnrich(item);
  const poster=posterCache[metaKey(item)];
  const bg=poster?`background-image:url(${poster});background-size:cover;background-position:center`:'';
  return`<div class="t100-col-item" data-click="openDetail(${item.id})">
    <div class="tci-rank ${rc}">${rank}</div>
    <div class="tci-thumb" data-id="${item.id}" style="${bg}">${poster?'':ICONS[item.type]}</div>
    <div class="tci-info">
      <div class="tci-title" title="${fullName(item)}">${showName(item)}</div>
      <div class="tci-meta">${[item.year,item.genre?item.genre.split(/[,\/]/)[0].trim():''].filter(Boolean).join(' · ')}</div>
    </div>
    <div class="tci-score">${item.rating}</div>
  </div>`;
}
function renderBigItem(item, rank){
  const rc=rank===1?'gold':rank===2?'silver':rank===3?'bronze':'';
  applyAndEnrich(item);
  const poster=posterCache[metaKey(item)];
  const bg=poster?`background-image:url(${poster});background-size:cover;background-position:center`:'';
  const badges=ratingBadgesHTML(item).replace('<div class="mcard-ratings">','').replace(/<\/div>$/,'');
  const src=badges?[badges]:[];
  return`<div class="big-item" data-click="openDetail(${item.id})">
    <div class="big-rank ${rc}">${rank}</div>
    <div class="big-icon-sm" data-id="${item.id}" style="${bg}">${poster?'':ICONS[item.type]}</div>
    <div class="big-info">
      <div class="big-title" title="${fullName(item)}">${showName(item)}</div>
      <div class="big-meta">${item.year?`<span>${item.year}</span>`:''}${item.genre?`<span>${item.genre.split(/[,\/]/)[0].trim()}</span>`:''}</div>
    </div>
    <div class="big-right"><div class="big-score">${item.rating}<sub>/10</sub></div>${src.length?`<div class="big-src">${src.join('')}</div>`:''}</div>
  </div>`;
}

// ── CATEGORY GRID (adds a count to the grid header) ──
function renderCatGrid(type){
  const list=getCatItems(type);
  const el=document.getElementById(type+'-grid');
  const cnt=document.getElementById(type+'-grid-count');
  if(cnt) cnt.textContent=`${list.length} of ${getByType(type).length}`;
  const g=catState[type].genre||'All';
  const plural={movie:'Movies',show:'Shows',game:'Games'}[type];
  const gt=document.getElementById(type+'-grid-title');
  if(gt) gt.textContent=g==='All'?`All ${plural}`:`${g} ${plural}`;
  const rt=document.getElementById(`cat-${type}-rank-title`);
  if(rt) rt.textContent=g==='All'?`Top ${plural}`:`Top ${g}`;
  if(!el) return;
  if(!list.length){
    el.innerHTML=`<div class="empty-state" style="grid-column:1/-1"><span class="ei">${ICONS[type]}</span><h3>Nothing found</h3><p>Try adjusting your filters or add something new.</p></div>`;
  } else {
    el.innerHTML=list.map(i=>mCardHTML(i)).join('');
  }
}

// ── SEARCH ──
function showGResultsFor(q,boxId){
  const box=document.getElementById(boxId);
  if(!box) return;
  if(!q.trim()){box.classList.remove('visible');return;}
  const all=searchItems(q,999);
  const top=all.slice(0,5);
  if(!top.length){
    box.innerHTML='<div class="gsr-empty">No results for “<strong>'+esc(q)+'</strong>”</div>';
    box.classList.add('visible');return;
  }
  const qSafe=esc(q.replace(/\\/g,'\\\\').replace(/'/g,"\\'"));
  const rows=top.map(item=>{
    const poster=posterCache[metaKey(item)];
    const bg=poster?`background-image:url(${poster});background-size:cover;background-position:center`:'';
    return`<div class="gsr-item" data-click="box_closeAll();openDetail(${item.id})">
      <div class="gsr-thumb" style="${bg}">${poster?'':ICONS[item.type]}</div>
      <div class="gsr-info">
        <div class="gsr-title" title="${fullName(item)}">${showName(item)}</div>
        <div class="gsr-meta">
          <span class="gsr-badge ${item.type}">${TYPE_LABEL[item.type]}</span>
          ${item.year?`<span>${item.year}</span>`:''}
          ${item.rating?`<span class="gsr-stars">${item.rating}/10</span>`:''}
        </div>
      </div>
      <span class="gsr-arrow">›</span>
    </div>`;
  }).join('');
  const extra=all.length-5;
  box.innerHTML=rows+`<div class="gsr-footer">
    <span class="gsr-count">${all.length} result${all.length!==1?'s':''}</span>
    <button class="gsr-see-all" data-click="box_closeAll();openSearchPage('${qSafe}')">${extra>0?`See all ${all.length} →`:'Full search →'}</button>
  </div>`;
  box.classList.add('visible');
}
function renderSpResults(){
  const q=spState.query;
  let results=q.trim()?searchItems(q):items.slice();
  if(spState.type!=='all') results=results.filter(i=>i.type===spState.type);
  if(spState.status==='watched') results=results.filter(i=>i.watched);
  if(spState.status==='unwatched') results=results.filter(i=>!i.watched);
  if(spState.rating==='10') results=results.filter(i=>i.rating>=10);
  if(spState.rating==='6') results=results.filter(i=>i.rating>=6);
  const sort=document.getElementById('sp-sort')?.value||'relevance';
  if(sort==='rating') results.sort((a,b)=>(b.rating||0)-(a.rating||0));
  else if(sort==='title') results.sort((a,b)=>showName(a).localeCompare(showName(b),undefined,{numeric:true}));
  else if(sort==='year') results.sort((a,b)=>(b.year||0)-(a.year||0));
  const countEl=document.getElementById('sp-result-count');
  if(countEl) countEl.textContent=`${results.length} result${results.length!==1?'s':''}${q?' for "'+q+'"':''}`;
  const grid=document.getElementById('sp-grid');
  if(!grid) return;
  if(!results.length){
    grid.innerHTML='<div class="empty-state" style="grid-column:1/-1"><span class="ei">⌕</span><h3>Nothing found</h3><p>Try different search terms or adjust the filters.</p></div>';
    return;
  }
  grid.innerHTML=results.map(i=>mCardHTML(i)).join('');
}

// ── ITEM PAGE ──
function renderRatingsRowScreen(item, externalRatings){
  const el=document.getElementById('ip-ratings-row');
  if(!el) return;
  const imdb     = item.imdbRating    ||(externalRatings?.imdb)    ||null;
  const tomato   = item.rtScore       ||(externalRatings?.tomato)  ||null;
  const audience = item.audienceScore ||(externalRatings?.audience) ||null;
  const isGame = item.type==='game';
  const pips=Array.from({length:10},(_,i)=>`<i class="${i<item.rating?'on':''}"></i>`).join('');
  el.innerHTML=`
    <div class="rating-chip alkor${!item.rating?' empty':''}">
      <div class="rating-chip-src"><i></i>Alkor</div>
      <div class="rating-chip-val">${item.rating?scoreHTML(item.rating):'—'}</div>
      <div class="rating-pips">${pips}</div>
      <div class="rating-chip-sub">${scoreLabel(item.rating)}</div>
    </div>
    <div class="rating-chip imdb${!imdb?' empty':''}">
      <div class="rating-chip-src"><i></i>IMDb</div>
      <div class="rating-chip-val">${imdb?`${imdb}<small>/10</small>`:'—'}</div>
      <div class="rating-chip-sub">${imdb?'user score':isGame?'n/a':'not available'}</div>
    </div>
    <div class="rating-chip tomato${!tomato?' empty':''}">
      <div class="rating-chip-src"><i></i>Tomatometer</div>
      <div class="rating-chip-val">${tomato!=null?tomato+'<small>%</small>':'—'}</div>
      <div class="rating-chip-sub">${tomato!=null?'critics score':isGame?'n/a':'not available'}</div>
    </div>
    <div class="rating-chip popcorn${!audience?' empty':''}">
      <div class="rating-chip-src"><i></i>Popcornmeter</div>
      <div class="rating-chip-val">${audience!=null?audience+'<small>%</small>':'—'}</div>
      <div class="rating-chip-sub">${audience!=null?'audience score':'not available'}</div>
    </div>`;
}
function decorateItemPage(item){
  const bg=document.getElementById('ip-banner-bg');
  const img=document.getElementById('ip-banner-img');
  const k=metaKey(item);
  const pal=FALLBACK_COLORS[item.type];
  bg.style.backgroundImage=posterCache[k]?`url('${posterCache[k]}')`:`linear-gradient(135deg,${pal[0]},${pal[1]})`;
  img.classList.remove('loaded');img.removeAttribute('src');
  fetchPoster(item).then(url=>{if(url&&currentItemId===item.id) bg.style.backgroundImage=`url('${url}')`;});
  fetchBackdrop(item).then(url=>{if(currentItemId===item.id) setBackdropImg(img,url);});
  renderItemActions(item);
  const rw=document.getElementById('ip-review-wrap');
  document.getElementById('ip-review').textContent=item.review||'';
  rw.hidden=!item.review;
}
function openDetail(id){
  const item=items.find(i=>i.id===id);
  if(!item) return;
  currentItemId=id;
  detailItem=item;
  const activePage=document.querySelector('.page.active');
  if(activePage&&activePage.id!=='page-item') pageStack.push(activePage.id.replace('page-',''));
  openItemPage(id);
  decorateItemPage(item);
}

// ── Live poster patching (hero uses blurred poster + side poster; backdrop handled separately) ──
function patchDOMPoster(item,poster){
  if(!poster) return;
  _posterLoadCount++;
  document.querySelectorAll(`.mcard[data-id="${item.id}"] .mcard-poster`).forEach(el=>{
    if(!el.querySelector('.mcard-poster-img')){
      const img=document.createElement('img');
      img.className='mcard-poster-img';img.src=poster;img.loading='lazy';img.alt='';
      el.prepend(img);
    }
    const ic=el.querySelector('.mcard-icon'); if(ic) ic.style.display='none';
    const pl=el.querySelector('.mcard-plabel'); if(pl) pl.style.display='none';
  });
  const setBg=el=>{el.style.backgroundImage=`url(${poster})`;el.style.backgroundSize='cover';el.style.backgroundPosition='center';el.textContent='';};
  document.querySelectorAll(`.pcard[data-id="${item.id}"] .pcard-icon`).forEach(setBg);
  document.querySelectorAll(`.cthumb[data-id="${item.id}"]`).forEach(setBg);
  document.querySelectorAll(`.big-icon-sm[data-id="${item.id}"]`).forEach(setBg);
  document.querySelectorAll(`.tci-thumb[data-id="${item.id}"]`).forEach(el=>{
    if(!el.querySelector('img')){
      const img=document.createElement('img');img.src=poster;img.loading='lazy';img.alt='';
      el.innerHTML='';el.appendChild(img);
    }
  });
  const heroBg=document.getElementById(`hero-bg-${item.id}`);
  if(heroBg) heroBg.style.backgroundImage=`url('${poster}')`;
  const heroPoster=document.getElementById(`hero-poster-${item.id}`);
  if(heroPoster&&!heroPoster.querySelector('img')) heroPoster.innerHTML=`<img src="${poster}" alt="">`;
}

// ── ADD / EDIT ──
document.addEventListener('keydown',e=>{if(e.key==='Escape') document.querySelectorAll('.modal-bg.open').forEach(m=>m.classList.remove('open'));});

// Nav dropdown genres select the category's genre filter (grid + ranked sidebar)
function catFilterByGenre(type, genre){
  catState[type].genre=genre;
  renderCat(type);
  window.scrollTo(0,0);
}

// ── Category ranking: every title in the selected genre, ranked by your rating, then by source scores ──
function srcScore(i){
  const v=[];
  if(i.imdbRating) v.push(i.imdbRating*10);
  if(i.rtScore) v.push(i.rtScore);
  if(i.audienceScore) v.push(i.audienceScore);
  return v.length?v.reduce((a,b)=>a+b,0)/v.length:0;
}
function getCatRanked(type,genre){
  let all=getByType(type);
  if(genre&&genre!=='All') all=all.filter(i=>i.genre&&i.genre.toLowerCase().includes(genre.toLowerCase()));
  return all.filter(i=>i.rating>0||srcScore(i)>0)
    .sort((a,b)=>(b.rating||0)-(a.rating||0)||srcScore(b)-srcScore(a)||showName(a).localeCompare(showName(b),undefined,{numeric:true}));
}

function renderClistForPanel(listId,tabsId,countId,type){
  if(!listId.startsWith('cat-')) return renderClistHome(listId,countId,type);
  const g=catState[type].genre||'All';
  const all=getCatRanked(type,g);
  const cnt=document.getElementById(countId);
  if(cnt) cnt.textContent=all.length?`${all.length} titles`:'';
  const el=document.getElementById(listId);
  if(!el) return;
  if(!all.length){el.innerHTML=`<div class="muted-note" style="text-align:center">No rated or scored ${g==='All'?'':g+' '}titles yet</div>`;return;}
  el.innerHTML=all.map((item,i)=>clistRowHTML(item,i)).join('');
}
// Home shelves keep the original "your ratings" ranking
function renderClistHome(listId,countId,type){
  const activeGenre=genreFilter['home-'+type]||'All';
  let all=getTopRated(type,999);
  if(activeGenre!=='All') all=all.filter(i=>i.genre&&i.genre.toLowerCase().includes(activeGenre.toLowerCase()));
  const cnt=document.getElementById(countId);
  if(cnt) cnt.textContent=all.length?`${all.length} rated`:'';
  const el=document.getElementById(listId);
  if(!el) return;
  if(!all.length){el.innerHTML=`<div class="muted-note" style="text-align:center">No results</div>`;return;}
  el.innerHTML=all.map((item,i)=>clistRowHTML(item,i)).join('');
}
function buildGenreTabs(tabsId,type){
  const el=document.getElementById(tabsId);
  if(!el) return;
  const genres=getGenres(type);
  const active=genreFilter['home-'+type]||'All';
  const listId=tabsId.replace('genre-tabs','list');
  const countId=tabsId.replace('genre-tabs','list-count');
  el.innerHTML=genres.slice(0,14).map(g=>`<button class="gtab${g===active?' active':''}" data-genre="${g}">${g}</button>`).join('');
  el.querySelectorAll('.gtab').forEach(b=>b.addEventListener('click',function(){
    genreFilter['home-'+type]=this.dataset.genre;
    buildGenreTabs(tabsId,type);
    renderClistHome(listId,countId,type);
  }));
}

// ── Nav dropdowns: genres grouped into compact columns with counts ──
// Each rule is [group title, regex]; first match wins, anything else goes to "More".
const DD_RULES={
  movie:[['Action & Adventure',/^(action|adventure|war|western)/i],['Crime & Drama',/(crime|drama|mystery|thriller|biograph|histor|noir)/i],['Sci-Fi & Fantasy',/(sci-fi|fantasy|horror)/i],['Light & Family',/(comedy|romance|animation|family|music)/i]],
  show:[['Action & Adventure',/^(action|adventure|war|western)/i],['Crime & Drama',/(crime|drama|mystery|thriller|biograph|histor|noir)/i],['Sci-Fi & Fantasy',/(sci-fi|fantasy|horror)/i],['Light & Family',/(comedy|romance|animation|family|music)/i]],
  game:[['Shooters',/(fps|shooter)/i],['RPG',/rpg/i],['Strategy & Sim',/(strateg|tactic|rts|sim|manage|tycoon|4x|tower|moba|deckbuild|command|virtual life|sandbox)/i],['Racing & Sports',/(racing|sport|basketball)/i],['Action',/(action|beat|stealth|survival|horror|roguelike|fighting|open-world)/i],['Adventure & Platform',/(adventure|platform|metroid|point|puzzle)/i]]
};
function ddGroupGenres(type,genres){
  const rules=DD_RULES[type]||[];
  const groups=rules.map(([t])=>({title:t,items:[]}));
  const more={title:'More',items:[]};
  const items=getByType(type);
  genres.forEach(g=>{
    const n=items.filter(i=>i.genre&&i.genre.toLowerCase().includes(g.toLowerCase())).length;
    const idx=rules.findIndex(([,re])=>re.test(g));
    (idx>=0?groups[idx]:more).items.push({g,n});
  });
  return [...groups,more].filter(x=>x.items.length).map(x=>({title:x.title,items:x.items.sort((p,q)=>q.n-p.n||p.g.localeCompare(q.g))}));
}
function buildNavDropdowns(){
  const defs=[['dd-movies-menu','movie','movies',MOVIE_GENRES],['dd-shows-menu','show','shows',SHOW_GENRES],['dd-games-menu','game','games',GAME_GENRES]];
  defs.forEach(([menuId,type,pageName,fallback])=>{
    const el=document.getElementById(menuId);
    if(!el) return;
    let genres=getCatGenres(type).slice(1);
    if(!genres.length) genres=fallback;
    const label=pageName.charAt(0).toUpperCase()+pageName.slice(1);
    const MAX=type==='game'?6:8;
    const groups=ddGroupGenres(type,genres);
    const total=getByType(type).length;
    const item=(g,n)=>`<button class="nav-dropdown-item" data-click="ddOpenGenre('${type}','${pageName}','${esc(g.replace(/\\/g,'\\\\').replace(/'/g,"\\'"))}',this)">${esc(g)}<span class="nav-dd-count">${n}</span></button>`;
    el.style.setProperty('--dd-cols',type==='game'?4:3);
    el.innerHTML=`<button class="nav-dd-head" data-click="ddOpenCat('${type}','${pageName}',this)"><span class="nav-dd-dot" style="background:var(--${type})"></span>All ${label}<span class="nav-dd-total">${total} titles</span></button>
      <div class="nav-dd-grid">`+groups.map(gr=>{
        const shown=gr.items.slice(0,MAX),rest=gr.items.length-shown.length;
        return `<div class="nav-dd-group"><div class="nav-dd-title">${esc(gr.title)}</div>`+shown.map(x=>item(x.g,x.n)).join('')+
          (rest>0?`<button class="nav-dropdown-item more" data-click="ddOpenCat('${type}','${pageName}',this)">+ ${rest} more…</button>`:'')+`</div>`;
      }).join('')+`</div>`;
  });
}

// ── Category page render (backlog first in the summary line) ──
function renderCat(type){
  buildCatGenreBar(type);
  const activeGenre=catState[type].genre||'All';
  genreFilter[type]=activeGenre;
  renderClistForPanel(CAT_LIST[type],CAT_TABS[type],CAT_COUNT[type],type);
  renderCatGrid(type);
  const sub=document.getElementById(type+'s-hero-sub');
  if(sub){
    const t=getByType(type);
    const w=t.filter(i=>i.watched).length;
    sub.textContent=`${t.length-w} in backlog · ${t.length} titles · ${w} ${type==='game'?'played':'watched'}`;
  }
}

// ── Overview cards: backlog is the headline number ──
function buildStats(){
  const defs=[['movie','Movies','Watched','movies'],['show','Shows','Watched','shows'],['game','Games','Played','games']];
  document.getElementById('home-stats').innerHTML=defs.map(([t,label,done,page],i)=>{
    const all=getByType(t);
    const w=all.filter(x=>x.watched).length;
    const b=all.length-w;
    const pct=all.length?Math.round(w/all.length*100):0;
    return`<button class="ov-card" style="--c:var(--${t})" data-click="openCatPage('${t}','${page}',${i+1})">
      <div class="ov-head"><span class="ov-label">${label}</span><span class="ov-go">Browse →</span></div>
      <div class="ov-total">${b}<small>in backlog</small></div>
      <div class="ov-bar" title="${pct}% ${done.toLowerCase()}"><i style="width:${pct}%"></i></div>
      <div class="ov-rows">
        <span><i style="background:var(--line-2)"></i>Overall <b>${all.length}</b></span>
        <span><i style="background:var(--c)"></i>${done} <b>${w}</b></span>
        <span style="margin-left:auto"><b>${pct}%</b> done</span>
      </div>
    </button>`;
  }).join('');
}

// ═══ Verified source data (IMDb, Rotten Tomatoes, Metacritic, Steam) — collected Oct 2026 ═══
// Posters and backdrops come from data/library.js (item.poster, item.backdrop).
function applySources(){
  items.forEach(it=>{
    const k=metaKey(it);
    if(it.poster){posterCache[k]=it.poster;metaCache[k]={...(metaCache[k]||{}),poster:it.poster};}
    if(it.backdrop&&!BACKDROPS[k]) BACKDROPS[k]=it.backdrop;
  });
}

// Games use Metacritic: critics Metascore + user score
function ratingBadgesHTML(item){
  const parts=[];
  if(item.type==='game'){
    if(item.rtScore)       parts.push(`<span class="mr-badge imdb" title="Metascore">MC ${item.rtScore}</span>`);
    if(item.audienceScore) parts.push(`<span class="mr-badge popcorn" title="Metacritic user score">User ${item.audienceScore}%</span>`);
  } else {
    if(item.imdbRating)    parts.push(`<span class="mr-badge imdb" title="IMDb">IMDb ${item.imdbRating}</span>`);
    if(item.rtScore)       parts.push(`<span class="mr-badge tomato" title="Tomatometer">🍅 ${item.rtScore}%</span>`);
    if(item.audienceScore) parts.push(`<span class="mr-badge popcorn" title="Popcornmeter">🍿 ${item.audienceScore}%</span>`);
  }
  return parts.length?`<div class="mcard-ratings">${parts.join('')}</div>`:'';
}
function renderRatingsRow(item, ext){
  if(item.type!=='game') return renderRatingsRowScreen(item, ext);
  const el=document.getElementById('ip-ratings-row');
  if(!el) return;
  const pips=Array.from({length:10},(_,i)=>`<i class="${i<item.rating?'on':''}"></i>`).join('');
  const c=item.rtScore, u=item.audienceScore;
  el.innerHTML=`
    <div class="rating-chip alkor${!item.rating?' empty':''}">
      <div class="rating-chip-src"><i></i>Alkor</div>
      <div class="rating-chip-val">${item.rating?scoreHTML(item.rating):'—'}</div>
      <div class="rating-pips">${pips}</div>
      <div class="rating-chip-sub">${scoreLabel(item.rating)}</div>
    </div>
    <div class="rating-chip imdb${c==null?' empty':''}">
      <div class="rating-chip-src"><i></i>Metascore</div>
      <div class="rating-chip-val">${c!=null?c+'<small>/100</small>':'—'}</div>
      <div class="rating-chip-sub">${c!=null?'critics · Metacritic':'not available'}</div>
    </div>
    <div class="rating-chip popcorn${u==null?' empty':''}">
      <div class="rating-chip-src"><i></i>User score</div>
      <div class="rating-chip-val">${u!=null?(u/10).toFixed(1)+'<small>/10</small>':'—'}</div>
      <div class="rating-chip-sub">${u!=null?'players · Metacritic':'not available'}</div>
    </div>`;
}

// ═══ Watch status: watched / partially (some seasons) / in progress / not watched ═══
// status: 0 not watched, 1 watched, 2 in progress, 3 partially watched (seasonsWatched lists seasons)
function seasonsText(arr){
  if(!arr||!arr.length) return '';
  const s=[...arr].sort((a,b)=>a-b);
  return 'S'+s.join(', S');
}
function statusInfo(item){
  const game=item.type==='game';
  if(item.watched) return {cls:'watched',icon:'✓',label:game?'Played':'Watched'};
  if(item.status===3) return {cls:'partial',icon:seasonsText(item.seasonsWatched)||'◐',label:(seasonsText(item.seasonsWatched)||'Some seasons')+' watched'};
  if(item.status===2||(item.progress>0&&item.progress<100)) return {cls:'inprog',icon:'▶',label:game?'Playing':'In progress'+(item.progress?` · ${item.progress}%`:'')};
  return {cls:'unwatched',icon:'○',label:game?'Not played':'Not watched'};
}
function statusChip(item){const s=statusInfo(item);return `<span class="st-chip ${s.cls}">${s.cls==='partial'?'◐':s.icon} ${s.label}</span>`;}
function getInProgress(){return items.filter(i=>!i.watched&&(i.status===2||i.status===3||(i.progress>0&&i.progress<100)))}
function buildBacklogSection(){
  const backlogItems=items.filter(i=>!i.watched&&i.status!==2&&i.status!==3);
  const list=mixByType(backlogItems).slice(0,40);
  const countEl=document.getElementById('backlog-count');
  const lcountEl=document.getElementById('backlog-list-count');
  if(countEl) countEl.textContent=`${backlogItems.length} total`;
  buildHSlider('backlog-slider',list);
  const listEl=document.getElementById('backlog-list');
  if(listEl){
    const sample=mixByType(backlogItems).slice(0,20);
    if(lcountEl) lcountEl.textContent=sample.length+' items';
    listEl.innerHTML=sample.map((item,i)=>clistRowHTML(item,i)).join('');
  }
}

// card + row markup with the status icon
function mCardHTML(item){
  const pal=FALLBACK_COLORS[item.type];
  applyAndEnrich(item);
  const poster=posterCache[metaKey(item)];
  const sub=[item.year,TYPE_LABEL[item.type]].filter(Boolean).join(' · ');
  const st=statusInfo(item);
  return`<div class="mcard" data-id="${item.id}" title="${fullName(item)}" data-click="openDetail(${item.id})">
    <div class="mcard-poster" style="background:linear-gradient(160deg,${pal[0]},${pal[1]})">
      ${poster?`<img class="mcard-poster-img" src="${poster}" alt="" loading="lazy" data-hide-broken>`:''}
      <div class="mcard-icon" style="${poster?'display:none':''}">${ICONS[item.type]}</div>
      <div class="mcard-plabel" style="${poster?'display:none':''}">${showName(item)}</div>
      <div class="mcard-status ${st.cls}" title="${st.label}">${st.icon}</div>
      ${item.rating?`<div class="mcard-score-badge" title="Alkor rating">${scoreHTML(item.rating)}</div>`:''}
    </div>
    <div class="mcard-body">
      <div class="mcard-title">${showName(item)}</div>
      ${item.genre?`<div class="mcard-genre">${item.genre}</div>`:''}
      <div class="mcard-sub">${sub}</div>
      ${ratingBadgesHTML(item)}
    </div>
  </div>`;
}
function clistRowHTML(item,i){
  const rc=i===0?'gold':i===1?'silver':i===2?'bronze':'';
  applyAndEnrich(item);
  const poster=posterCache[metaKey(item)];
  const thumbStyle=poster?`background-image:url(${poster});background-size:cover;background-position:center;`:`background:${FALLBACK_COLORS[item.type][0]}`;
  const score=item.rating?`<div class="clist-score" title="Alkor rating">${item.rating}</div>`
    :item.imdbRating?`<div class="clist-score src" title="IMDb">${item.imdbRating}</div>`
    :item.rtScore?`<div class="clist-score src" title="${item.type==='game'?'Metascore':'Tomatometer'}">${item.rtScore}${item.type==='game'?'':'%'}</div>`
    :item.audienceScore?`<div class="clist-score src" title="Audience">${item.audienceScore}%</div>`:'';
  const st=statusInfo(item);
  return`<div class="clist-item" data-click="openDetail(${item.id})">
    <div class="clist-rank ${rc}">${i+1}</div>
    <div class="cthumb" data-id="${item.id}" style="width:26px;height:38px;border-radius:4px;flex-shrink:0;${thumbStyle};display:flex;align-items:center;justify-content:center;font-size:13px">${poster?'':ICONS[item.type]}</div>
    <div class="clist-title" title="${fullName(item)}">${showName(item)}</div>
    <div class="clist-year">${item.year||''}</div>
    ${score}
    <div class="clist-watched ${st.cls==='watched'?'yes':st.cls==='unwatched'?'no':st.cls}" title="${st.label}">${st.icon}</div>
  </div>`;
}
function renderProgressTrack(){
  const all=mixByType(getInProgress());
  const filtered=progFilterType==='all'?all:all.filter(i=>i.type===progFilterType);
  const track=document.getElementById('progress-track');
  const countEl=document.getElementById('in-progress-count');
  if(countEl) countEl.textContent=filtered.length?`${filtered.length} items`:'';
  if(!filtered.length){track.innerHTML=`<div class="muted-note">Nothing in progress here</div>`;return;}
  track.innerHTML=filtered.map(item=>{
    applyAndEnrich(item);
    const poster=posterCache[metaKey(item)];
    const bg=poster?`background-image:url(${poster});background-size:cover;background-position:center;`:'';
    const partial=item.status===3;
    const pct=partial?0:(item.progress||0);
    return`<div class="pcard" data-id="${item.id}" data-click="openDetail(${item.id})">
      <div class="pcard-icon" style="${bg}">${poster?'':ICONS[item.type]}</div>
      <div class="pcard-info">
        <div class="pcard-type ${item.type}">${TYPE_LABEL[item.type]}</div>
        <div class="pcard-title" title="${fullName(item)}">${showName(item)}</div>
        ${partial?'':`<div class="pcard-bar-wrap"><div class="pcard-bar ${item.type}" style="width:${pct}%"></div></div>`}
        <div class="pcard-prog">${partial?statusInfo(item).label:pct?pct+'% complete':'Started'}</div>
      </div>
    </div>`;
  }).join('');
}
function renderSubtitleRow(item, genres){
  const el=document.getElementById('ip-subtitle-row');
  if(!el) return;
  const parts=[];
  const firstGenre=(genres||item.genre||'').split(/[,\/]/)[0]?.trim();
  if(firstGenre) parts.push(`<span class="item-sub-genre">${firstGenre}</span>`);
  parts.push(`<span class="item-sub-category">${TYPE_LABEL[item.type]}</span>`);
  parts.push(statusChip(item));
  if(item.rating>0) parts.push(`<span class="hero-score">${scoreHTML(item.rating)}</span><span>${scoreLabel(item.rating)}</span>`);
  el.innerHTML=parts.join('<span class="item-sub-sep">·</span>');
}

// edit modal: seasons field for shows, partial status

// ═══ One-time update (Oct 18 2026): Top 100 tracker sync — adds missing titles + Alex's ratings, never deletes ═══
// [type, title, year, played/watched (1/0), rating 1-10, genre, [aliases already used in the library]]

// ═══ One-time update (Oct 18 2026): rest of the Top 100 lists — adds unrated titles as not watched/played, never edits or deletes ═══

// ═══ One-time update (Oct 17 2026): shows added / statuses set by Alex ═══

// Category filter: All / Watched / In Progress / Unwatched (unwatched = not started)
function isInProgress(i){return !i.watched&&(i.status===2||i.status===3||(i.progress>0&&i.progress<100))}
function getCatItems(type){
  const st=catState[type];
  let res=getByType(type);
  if(st.filter==='watched') res=res.filter(i=>i.watched);
  if(st.filter==='inprogress') res=res.filter(isInProgress);
  if(st.filter==='unwatched') res=res.filter(i=>!i.watched&&!isInProgress(i));
  if(st.genre&&st.genre!=='All') res=res.filter(i=>i.genre&&i.genre.toLowerCase().includes(st.genre.toLowerCase()));
  if(st.search) res=res.filter(i=>searchText(i).includes(st.search.toLowerCase())||i.genre?.toLowerCase().includes(st.search.toLowerCase()));
  if(st.sort==='title') res.sort((a,b)=>showName(a).localeCompare(showName(b),undefined,{numeric:true}));
  else if(st.sort==='year') res.sort((a,b)=>(b.year||0)-(a.year||0));
  else if(st.sort==='rating') res.sort((a,b)=>(b.rating||0)-(a.rating||0));
  else res.sort((a,b)=>b.added-a.added);
  return res;
}

// ═══ details.json (overview, credits, runtime, backdrops) — served next to index.html ═══
let LIB_DETAILS={};
function tmdbImg(p,size){return p?`https://image.tmdb.org/t/p/${size||'w1280'}/${p}`:null}
function hrsMin(m){if(!m)return null;const h=Math.floor(m/60),mm=m%60;return (h?h+'h ':'')+(mm?mm+'m':'').trim()}
async function fetchItemDetails(item){
  const d=LIB_DETAILS[metaKey(item)];
  if(!d) return null;
  const desc=d.ov||d.d||'';
  if(item.type==='game'){
    return {description:desc,tagline:'',genres:item.genre||'',developer:d.dev||'',publisher:d.pub||'',platforms:d.plat||'',esrb:d.age||'',metacritic:item.rtScore||null,type:'game'};
  }
  if(item.type==='movie'){
    return {description:desc,tagline:d.tg||'',genres:item.genre||'',runtime:hrsMin(d.rt),director:d.dir||'',cast:d.cast||'',esrb:d.age||'',type:'movie'};
  }
  return {description:desc,tagline:d.tg||'',genres:item.genre||'',episodeRuntime:d.rt?d.rt+' min/ep':null,creator:d.cr||d.dir||'',cast:d.cast||'',network:d.net||'',status:d.st||'',esrb:d.age||'',type:'show'};
}
function renderItemDetails(item, d){
  if(!d) return;
  renderSubtitleRow(item, d.genres||item.genre||'');
  const descEl=document.getElementById('ip-description');
  if(d.description) descEl.textContent=d.description;
  else fetchWikiDescription(item.title,item.type).then(w=>{descEl.textContent=w||'No description available.'});
  const tl=document.getElementById('ip-tagline');
  if(d.tagline){tl.textContent='“'+d.tagline+'”';tl.style.display='block';}
  const genre=d.genres||item.genre||'';
  document.getElementById('ip-genres').innerHTML=genre.split(/[,\/]/).map(g=>g.trim()).filter(Boolean).map(g=>`<span class="item-genre-tag">${g}</span>`).join('');
  const metas=[];
  if(item.year) metas.push(`<span><strong>${item.year}</strong></span>`);
  if(d.runtime) metas.push(`<span><strong>${d.runtime}</strong></span>`);
  if(d.episodeRuntime) metas.push(`<span><strong>${d.episodeRuntime}</strong></span>`);
  if(d.esrb) metas.push(`<span>Rated <strong>${d.esrb}</strong></span>`);
  if(d.network) metas.push(`<span><strong>${d.network}</strong></span>`);
  document.getElementById('ip-meta-row').innerHTML=metas.join('');
  const pairs=[];
  if(item.type==='movie'){
    if(d.director) pairs.push(['Director',d.director]);
    if(d.cast) pairs.push(['Cast',d.cast]);
    if(d.runtime) pairs.push(['Runtime',d.runtime]);
    if(d.esrb) pairs.push(['Rated',d.esrb]);
  } else if(item.type==='show'){
    if(d.creator) pairs.push(['Created by',d.creator]);
    if(d.cast) pairs.push(['Cast',d.cast]);
    if(d.network) pairs.push(['Network',d.network]);
    if(d.status) pairs.push(['Status',d.status]);
    if(d.episodeRuntime) pairs.push(['Episode',d.episodeRuntime]);
    if(d.esrb) pairs.push(['Rated',d.esrb]);
  } else {
    if(d.developer) pairs.push(['Developer',d.developer]);
    if(d.publisher) pairs.push(['Publisher',d.publisher]);
    if(d.platforms) pairs.push(['Platforms',d.platforms]);
    if(d.esrb) pairs.push(['Rated',d.esrb]);
  }
  if(item.year) pairs.push(['Released',item.year]);
  document.getElementById('ip-details-grid').innerHTML=pairs.map(([l,v])=>`<div class="idetail-row"><div class="idetail-label">${l}</div><div class="idetail-val">${v}</div></div>`).join('');
}

// ═══ Featured titles on the home slider ═══
async function loadDetails(){
  try{
    const r=await fetch('details.json',{cache:'no-cache'});
    if(r.ok) LIB_DETAILS=await r.json();
    let changed=false;
    Object.entries(LIB_DETAILS).forEach(([k,d])=>{if(d.b&&!BACKDROPS[k]){BACKDROPS[k]=tmdbImg(d.b);changed=true;}});
    if(changed){saveBackdrops();buildHero();}
  }catch(e){}
}
function getHeroItems(){
  const f=items.filter(i=>i.featured).sort((a,b)=>(a.featuredOrder??999)-(b.featuredOrder??999)||(b.added||0)-(a.added||0));
  if(f.length) return f.slice(0,10);
  const def=MIG_20261018.map(([t,ty])=>items.find(i=>i.type===ty&&i.title.toLowerCase()===t.toLowerCase())).filter(Boolean);
  if(def.length) return def;
  const r=items.filter(i=>i.rating>=8&&i.review);
  return r.length>0?r.sort(()=>Math.random()-.5).slice(0,6):items.slice(0,6);
}
const MIG_20261018=[
  ['Slow Horses','show'],['The Gentlemen','show'],['MobLand','show'],
  ['Spider-Man: Brand New Day','movie'],['Mayday','movie'],['The Sheep Detectives','movie'],
];
// edit modal: featured checkbox

// ═══ One-time update (Oct 18 2026, b): full sync from library_merged.csv ═══
// Ratings/status from the CSV, duplicate entries merged, canonical titles, Top-100 rank kept on items,
// and profiles (scores, genre, poster, credits, overview) for items that had none. Sources: IMDb, Rotten Tomatoes, Metacritic, Wikipedia.
// broken posters replaced with Metacritic cover art
// renamed items keep using the data stored under their previous title
// poster codes: I: IMDb image id, S: Steam app id, M: Metacritic image path, U: full URL
 // [removeId,type,title,keepId]
 // id -> previous title
 // [id,type,title,year,rating(0-10),status 0 planned/1 done/2 in progress,top100Rank]

// ═══ Oct 18 2026 (c): duplicate handling ═══
// Titles are compared loosely (case, accents, punctuation, a leading "The" and "(remake)" ignored) and by year:
// the same name from a different year (Doom 1993 vs Doom 2016, Batman 1989 vs The Batman 2022) is a separate entry.
function libNorm(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\(remake\)/g,'remake').replace(/^the\s+/,'').replace(/[^a-z0-9]/g,'')}
function metaKey(item){return item.title+'||'+item.type}


// ═══ Hero poster deck: next posters peek out behind the current one; on switch the top card tucks behind ═══
(function(){
const css=`@media (min-width:721px){.hero .hero-poster{visibility:hidden;transform:none}.hero .hero-poster:empty{display:block}}
.hero-deck{position:absolute;z-index:3;pointer-events:none}
.hd-card{position:absolute;inset:0;border-radius:12px;overflow:hidden;background:#1b1b24;box-shadow:0 30px 60px rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.12);transform-origin:50% 85%;transition:transform .8s cubic-bezier(.45,0,.15,1),filter .8s,opacity .6s;will-change:transform}
.hd-card img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.hd-card.top{pointer-events:auto;cursor:pointer}
.hd-fb{position:absolute;inset:0;display:grid;place-items:center;font-size:64px}
.hd-fb span{opacity:.35}
.hero-dots{gap:4px}.hero-dots button{width:12px}.hero-dots button.active{width:26px}
@media (prefers-reduced-motion:reduce){.hd-card{transition:opacity .3s}}`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
const POS=[{x:0,y:0,r:1.5,s:1,b:1},{x:28,y:-14,r:5,s:.94,b:.72},{x:52,y:-26,r:9,s:.88,b:.5}];
const OUT='translate(-62%,14px) rotate(-10deg) scale(.95)';
const reduce=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let timers=[];
function cards(){return [...document.querySelectorAll('#hero-deck .hd-card')]}
function setDepth(c,d,n){
  const p=POS[Math.min(d,2)];
  c.style.transform=`translate(${p.x}px,${p.y}px) rotate(${p.r}deg) scale(${p.s})`;
  c.style.filter=`brightness(${p.b})`;
  c.style.opacity=d<3?'1':'0';
  c.style.zIndex=String(n-d);
  c.classList.toggle('top',d===0);
}
function layout(){const cs=cards(),n=cs.length;cs.forEach((c,i)=>setDepth(c,(i-heroIdx+n)%n,n))}
function place(){
  const deck=document.getElementById('hero-deck');if(!deck) return;
  const hero=deck.parentElement;
  const ref=document.querySelector('.hero-slide.active .hero-poster')||document.querySelector('.hero-poster');
  if(!ref||getComputedStyle(ref).display==='none'||!cards().length){deck.style.display='none';return}
  deck.style.display='';
  const h=hero.getBoundingClientRect(),r=ref.getBoundingClientRect();
  Object.assign(deck.style,{left:(r.left-h.left-50)+'px',top:(r.top-h.top)+'px',width:r.width+'px',height:r.height+'px'});
}
// slider: your featured picks first, then filled up to 20 with well-rated movies and shows (no games), alternating
const HERO_EXCLUDE=['shameless','everything everywhere all at once','daredevil: born again','avatar 2','the wire','john wick'];
const HERO_PIN=['severance','obsession']; // always shown, at the end of the slider
const _getHeroItems=getHeroItems;
getHeroItems=function(){
  const MAX=20,skip=i=>i.type==='game'||HERO_EXCLUDE.includes(String(i.title).toLowerCase()),base=_getHeroItems().filter(i=>!skip(i)).slice(0,MAX),seen=new Set(base.map(i=>i.id)),out=base.slice();
  const pool={movie:[],show:[]};
  items.filter(i=>!seen.has(i.id)&&!skip(i)&&pool[i.type]&&posterCache[metaKey(i)]&&(i.rating||0)>=8)
    .sort((a,b)=>(b.watchedAt||b.added||0)-(a.watchedAt||a.added||0))
    .forEach(i=>pool[i.type].push(i));
  const order=['movie','show'];let k=0;
  while(out.length<MAX-HERO_PIN.length&&(pool.movie.length||pool.show.length)){const t=order[k++%2];if(pool[t].length) out.push(pool[t].shift())}
  HERO_PIN.forEach(t=>{const it=items.find(i=>(i.type==='movie'||i.type==='show')&&String(i.title).toLowerCase()===t);if(it&&!out.includes(it)) out.push(it)});
  return out.slice(0,MAX);
};
const _buildHero=buildHero;
buildHero=function(){
  _buildHero();
  const track=document.getElementById('hero-track');if(!track) return;
  const hero=track.parentElement;
  let deck=document.getElementById('hero-deck');
  if(!deck){deck=document.createElement('div');deck.id='hero-deck';deck.className='hero-deck';deck.setAttribute('aria-hidden','true');hero.appendChild(deck)}
  const list=getHeroItems();
  deck.innerHTML=list.map(it=>{
    const p=posterCache[metaKey(it)],pal=BG_PALETTES[it.type]||['#222','#333'];
    return `<div class="hd-card" data-id="${it.id}" data-click="openDetail(${it.id})">${p?`<img src="${p}" alt="" decoding="async">`:`<div class="hd-fb" style="background:linear-gradient(160deg,${pal[1]},${pal[0]})"><span>${ICONS[it.type]||''}</span></div>`}</div>`;
  }).join('');
  timers.forEach(clearTimeout);timers=[];
  layout();place();requestAnimationFrame(place);setTimeout(place,400);
};
const _goHero=goHero;
goHero=function(idx){
  const prev=heroIdx;_goHero(idx);
  const cs=cards(),n=cs.length,cur=heroIdx;
  if(!n||cur===prev) return;
  timers.forEach(clearTimeout);timers=[];
  if(reduce()||n<2){layout();return}
  const fwd=((cur-prev+n)%n)<=n/2;
  const out=cs[prev],inn=cs[cur];
  const AWAY='translate(64%,-10%) rotate(11deg) scale(.9)',SWING='transform .45s cubic-bezier(.3,0,.25,1),filter .45s';
  out.classList.remove('top');
  if(fwd){
    // the top card swings out to the right and tucks in at the back while the next one steps forward
    cs.forEach((c,i)=>{if(c!==out) setDepth(c,(i-cur+n)%n,n)});
    out.style.transition=SWING;out.style.zIndex=String(n+1);out.style.transform=AWAY;out.style.filter='brightness(.75)';
    timers.push(setTimeout(()=>{out.style.transition='';out.style.zIndex='0';setDepth(out,(prev-cur+n)%n,n);out.style.zIndex='0'},450));
    timers.push(setTimeout(()=>setDepth(out,(prev-cur+n)%n,n),1300));
  }else{
    // going back: the card at the back swings out on the right and lands on top
    cs.forEach((c,i)=>{if(c!==inn) setDepth(c,(i-cur+n)%n,n)});
    inn.style.transition=SWING;inn.style.zIndex='0';inn.style.opacity='1';inn.style.filter='brightness(.75)';inn.style.transform=AWAY;
    timers.push(setTimeout(()=>{inn.style.transition='';setDepth(inn,0,n);inn.style.zIndex=String(n+1)},450));
    timers.push(setTimeout(()=>{inn.style.zIndex=String(n)},1300));
  }
};
window.addEventListener('resize',place);
})();

// ═══ Oct 26 2026: ratings synced from the Top 100 Tracker + duplicates merged ═══
// full state from the tracker, every title: [site id, type, title (before this update), year, rating 0-10, done 1/0]
// matched by title + type (+ year); the id only breaks ties, since ids differ between browsers
// duplicates: [remove id, type, title, keep id] — the kept entry takes over the featured flag and notes
// proper titles: [id, type, old title, new title]

// ═══ Oct 26 2026 (b): second sync from the Top 100 Tracker — ratings, new titles, Steam library ═══
// rating/status changes: [type, title, year, rating 0-10, done 1/0]
// games you own on Steam that were already in the library: [type, title, year]
// new titles: [type, title, year, rating, done, on Steam] — posters and genres load automatically

// ═══ 2026-10-26c: full profiles (scores, posters, overviews, credits) for the 120 titles added from the tracker ═══

// ═══ Store badges: which store library a game is in. item.steam / item.epic flags (or item.stores array).
//     Cards + item page show a badge per store; searching "steam" or "epic" lists the games you own there. ═══
const STORE_DEFS={
  steam:{label:'Steam',title:'Bought on Steam (in your Steam library)',cls:'store-steam'},
  epic:{label:'Epic',title:'Owned on Epic Games Store',cls:'store-epic'},
};
function itemStores(item){
  const s=new Set(Array.isArray(item.stores)?item.stores:[]);
  Object.keys(STORE_DEFS).forEach(k=>{if(item[k]===true) s.add(k)});
  return Object.keys(STORE_DEFS).filter(k=>s.has(k));
}
(function(){
  const st=document.createElement('style');
  st.textContent='.store-chip{display:inline-flex;align-items:center;gap:4px;font-family:var(--mono);font-size:10px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;padding:1px 6px 1px 4px;border-radius:5px;white-space:nowrap;margin-right:4px;vertical-align:middle}'
   +'.store-chip svg{width:10px;height:10px;flex:none}'
   +'.store-steam{background:#1b2838;color:#c7d5e0}.store-steam svg{color:#66c0f4}'
   +'.store-epic{background:#f2f2f2;color:#121212;box-shadow:inset 0 0 0 1px rgba(0,0,0,.18)}';
  document.head.appendChild(st);
})();
const STORE_ICON='<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M3 4h10l-1 9H4zM5.5 4a2.5 2.5 0 0 1 5 0h-1.2a1.3 1.3 0 0 0-2.6 0z"/></svg>';
function storeChipsHTML(item){
  return itemStores(item).map(k=>{const d=STORE_DEFS[k];return `<span class="store-chip ${d.cls}" title="${d.title}">${STORE_ICON}${d.label}</span>`}).join('');
}
const _mCardHTML_store=mCardHTML;
mCardHTML=function(item){
  const h=_mCardHTML_store(item), c=storeChipsHTML(item);
  return c?h.replace('<div class="mcard-sub">','<div class="mcard-sub">'+c):h;
};
const _renderSubtitleRow_store=renderSubtitleRow;
renderSubtitleRow=function(item,genres){
  _renderSubtitleRow_store(item,genres);
  const el=document.getElementById('ip-subtitle-row'), c=storeChipsHTML(item);
  if(el&&c) el.insertAdjacentHTML('beforeend','<span class="item-sub-sep">·</span>'+c);
};
function storeQuery(q){q=(q||'').trim().toLowerCase();return STORE_DEFS[q]?q:null}
const _getCatItems_store=getCatItems;
getCatItems=function(type){
  const st=catState[type], sk=storeQuery(st.search);
  if(!sk) return _getCatItems_store(type);
  const q=st.search;st.search='';
  try{return _getCatItems_store(type).filter(i=>itemStores(i).includes(sk))}finally{st.search=q}
};
const _searchItems_store=searchItems;
searchItems=function(query,max){
  const sk=storeQuery(query);
  if(sk) return items.filter(i=>itemStores(i).includes(sk)).sort((a,b)=>showName(a).localeCompare(showName(b),undefined,{numeric:true})).slice(0,max||999);
  return _searchItems_store(query,max);
};

// ═══ 2026-10-26d: titles aligned with official names (IMDb for movies/shows, Steam or publisher for games).
//     Aliases keep scores, posters and details pointing at their existing data keys. ═══

// ═══ Oct 26 2026 (e): home shelves reshuffle on every visit (hero slider stays as set),
//     one title per franchise on the Top shelves, Continue extended ═══
const _HOME_SEED=Math.floor(Math.random()*1e9);
function homeRand(id){let h=(_HOME_SEED^(id*2654435761))>>>0;h=Math.imul(h^(h>>>16),2246822507)>>>0;h=Math.imul(h^(h>>>13),3266489909)>>>0;return ((h^(h>>>16))>>>0)/4294967296}
function homeShuffle(arr){return arr.slice().sort((a,b)=>homeRand(a.id)-homeRand(b.id))}
// franchise key: known series by keyword, otherwise the title with subtitles and sequel numbers stripped
const FRANCHISE_KEYS=['star wars','matrix','mission: impossible','mission impossible','lord of the rings','hobbit','avengers','dune','spider-man','spider man','batman','dark knight','alien','terminator','toy story','john wick','kill bill','godfather','harry potter','indiana jones','raiders of the lost ark','back to the future','ted','aquaman','thor','venom','escape room','kingsman','king\'s man','minions','mad max','jurassic','predator','aliens','blade runner','how to train your dragon','call of duty','half-life','portal','uncharted','last of us','tomb raider','assassin\'s creed','far cry','battlefield','battlefront','mass effect','dead space','resident evil','hitman','bioshock','borderlands','fallout','elder scrolls','witcher','metro','wolfenstein','doom','dark souls','elden ring','mafia','need for speed','saints row','titanfall','deus ex','grand theft auto','red dead','f.e.a.r.','s.t.a.l.k.e.r.','max payne','mirror\'s edge','horizon zero dawn','god of war','marvel\'s spider-man','the room','south park','super mario','zelda','final fantasy','halo','gears','metroid','diablo','starcraft','warcraft','dead space','life is strange','the walking dead','plague tale','hades','hollow knight','outlast','serious sam','just cause','watch dogs','destiny','forza','wasteland','evil within','until dawn','alan wake','sims','superhot','mortal kombat','street fighter','twin peaks','the office','planet earth','fargo','flash','witcher'];
// Display name: `name` in the data where the official title doesn't start with its series ("James Bond: Skyfall"), else the title.
// `title` stays the key for scores, details and posters. fullName is the hover text.
function showName(i){return String(i.name||i.title)}
function fullName(i){return showName(i)+(i.name&&!i.name.includes(i.title)?' (original title: '+i.title+')':'')}
function searchText(i){return (showName(i)+' '+i.title).toLowerCase()}
function franchiseKey(item){
  if(item.series) return item.type+'|'+item.series; // set in the data where the titles don't show it (James Bond, Ocean's)
  let t=String(item.title||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[’`]/g,"'");
  t=t.replace(/^(the|a|an)\s+/,'');
  const hit=FRANCHISE_KEYS.map(k=>k.replace(/^(the|a|an)\s+/,'')).filter(k=>new RegExp('(^|[^a-z])'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'($|[^a-z])').test(t)).sort((a,b)=>b.length-a.length)[0];
  if(hit) return item.type+'|'+hit.replace(/marvel's /,'').replace('spider man','spider-man').replace('mission impossible','mission: impossible').replace('dark knight','batman').replace("king's man",'kingsman').replace('raiders of the lost ark','indiana jones').replace('battlefront','star wars').replace(/^aliens$/,'alien');
  t=t.split(/\s*[:(]\s*|\s+-\s+/)[0].replace(/\s+(part\s+)?([0-9]+|[ivx]+)$/,'').replace(/\s+(remake|remastered|reloaded|revolutions|resurrections)$/,'').trim();
  return item.type+'|'+t;
}
function onePerFranchise(list){const seen=new Set();return list.filter(i=>{const k=franchiseKey(i);if(seen.has(k)) return false;seen.add(k);return true})}
// top-rated, ties shuffled per visit
function homeTopRated(type){return ownerRank(type,getTopRated(type,999).sort((a,b)=>(b.rating||0)-(a.rating||0)||homeRand(a.id)-homeRand(b.id)))}
// The owner's own order (LIBRARY.top = {movie:[titles],show:[titles]}) goes first, even for a title with no rating yet; the rest keep their order
function ownerRank(type,list){
  const own=((LIBRARY.top||{})[type]||[]).map(t=>items.find(i=>i.type===type&&libNorm(i.title)===libNorm(t))).filter(Boolean);
  return [...own,...list.filter(i=>!own.includes(i))];
}
// Top 100 lists: one title per film or show series: the owner's pick, else the highest rated (the first film on a tie)
function getTop100(type){
  const l=ownerRank(type,getTopRated(type,999));
  if(type==='game') return l;
  const own=(LIBRARY.top||{})[type]||[];
  return onePerFranchise(l).map(i=>own.includes(i.title)?i:l.filter(x=>x.rating===i.rating&&franchiseKey(x)===franchiseKey(i)).sort((a,b)=>a.year-b.year)[0]);
}
buildSplitPanel=function(sliderId,listId,tabsId,countId,type,topN){
  buildHSlider(sliderId,onePerFranchise(homeTopRated(type)).slice(0,Math.max(topN*2,32)));
  buildGenreTabs(tabsId,type);
  renderClistHome(listId,countId,type);
};
renderClistHome=function(listId,countId,type){
  const g=genreFilter['home-'+type]||'All';
  let all=onePerFranchise(homeTopRated(type));
  if(g!=='All') all=all.filter(i=>i.genre&&i.genre.toLowerCase().includes(g.toLowerCase()));
  const cnt=document.getElementById(countId);
  if(cnt) cnt.textContent=all.length?`${all.length} rated`:'';
  const el=document.getElementById(listId);
  if(!el) return;
  el.innerHTML=all.length?all.map((it,i)=>clistRowHTML(it,i)).join(''):`<div class="muted-note" style="text-align:center">No results</div>`;
};
buildCompletedSection=function(){
  const done=items.filter(i=>i.watched);
  const c=document.getElementById('completed-count');if(c) c.textContent=`${done.length} total`;
  buildHSlider('completed-slider',mixByType(homeShuffle(done)).slice(0,80));
  const listEl=document.getElementById('completed-list');
  if(listEl){
    const sample=mixByType(homeShuffle(done).slice(20,60)).slice(0,20);
    const lc=document.getElementById('completed-list-count');if(lc) lc.textContent=sample.length+' items';
    listEl.innerHTML=sample.map((it,i)=>clistRowHTML(it,i)).join('');
  }
};
buildBacklogSection=function(){
  const bl=items.filter(i=>!i.watched&&i.status!==2&&i.status!==3);
  const c=document.getElementById('backlog-count');if(c) c.textContent=`${bl.length} total`;
  buildHSlider('backlog-slider',mixByType(homeShuffle(bl)).slice(0,80));
  const listEl=document.getElementById('backlog-list');
  if(listEl){
    const sample=mixByType(homeShuffle(bl).slice(40,80)).slice(0,20);
    const lc=document.getElementById('backlog-list-count');if(lc) lc.textContent=sample.length+' items';
    listEl.innerHTML=sample.map((it,i)=>clistRowHTML(it,i)).join('');
  }
};
// Continue: in-progress titles (LEGO Star Wars and Life is Strange hidden), topped up to 20 with your highest-rated titles not started yet
const CONTINUE_HIDE=['lego star wars: the skywalker saga','lego star wars','life is strange'];
function continueList(){
  const ip=getInProgress().filter(i=>!CONTINUE_HIDE.includes(String(i.title).toLowerCase()));
  const ids=new Set(ip.map(i=>i.id));
  const extra=homeShuffle(items.filter(i=>!ids.has(i.id)&&!i.watched&&!isInProgress(i)&&(i.rating||0)>=8&&!CONTINUE_HIDE.includes(String(i.title).toLowerCase())));
  return [...mixByType(ip),...mixByType(extra)].slice(0,Math.max(40,ip.length));
}
renderProgressTrack=function(){
  const all=continueList();
  const filtered=progFilterType==='all'?all:all.filter(i=>i.type===progFilterType);
  const track=document.getElementById('progress-track');
  const countEl=document.getElementById('in-progress-count');
  if(countEl) countEl.textContent=filtered.length?`${filtered.length} items`:'';
  if(!filtered.length){track.innerHTML=`<div class="muted-note">Nothing in progress here</div>`;return;}
  track.innerHTML=filtered.map(item=>{
    applyAndEnrich(item);
    const poster=posterCache[metaKey(item)];
    const bg=poster?`background-image:url(${poster});background-size:cover;background-position:center;`:'';
    const started=isInProgress(item),partial=item.status===3,pct=partial?0:(item.progress||0);
    return`<div class="pcard" data-id="${item.id}" data-click="openDetail(${item.id})">
      <div class="pcard-icon" style="${bg}">${poster?'':ICONS[item.type]}</div>
      <div class="pcard-info">
        <div class="pcard-type ${item.type}">${TYPE_LABEL[item.type]}</div>
        <div class="pcard-title" title="${fullName(item)}">${showName(item)}</div>
        ${partial?'':`<div class="pcard-bar-wrap"><div class="pcard-bar ${item.type}" style="width:${pct}%"></div></div>`}
        <div class="pcard-prog">${!started?'Not started':partial?statusInfo(item).label:pct?pct+'% complete':'Started'}</div>
      </div>
    </div>`;
  }).join('');
};
const _buildProgress_e=buildProgress;
buildProgress=function(){
  const s=document.getElementById('progress-section');
  if(!continueList().length){if(s) s.style.display='none';return}
  if(s) s.style.display='block';
  renderProgressTrack();
};
// ═══ Oct 26 2026 (f): hero slider is manual. The list below comes from the Top 100 Tracker's hero picker
//     (Claude copies it here when syncing). Order = slider order. Movies and shows only; anime and cartoons are skipped. ═══
const HERO_LIST=LIBRARY.hero;
const HERO_ANIMATED=new Set(["movie|Coco", "movie|Finding Nemo", "movie|Grave of the Fireflies", "movie|How to Train Your Dragon", "movie|Klaus", "movie|Minions", "movie|Minions: The Rise of Gru", "movie|Monsters, Inc.", "movie|Princess Mononoke", "movie|Spider-Man: Across the Spider-Verse", "movie|Spider-Man: Into the Spider-Verse", "movie|Spirited Away", "movie|The Incredibles", "movie|The Iron Giant", "movie|The Lion King", "movie|Toy Story", "movie|Toy Story 3", "movie|Up", "movie|WALL-E", "movie|WALL·E", "movie|Your Name", "movie|Your Name.", "show|Arcane", "show|Archer", "show|Attack on Titan", "show|Avatar: The Last Airbender", "show|Batman: The Animated Series", "show|BoJack Horseman", "show|Cowboy Bebop", "show|Cyberpunk 2077", "show|Cyberpunk: Edgerunners", "show|Death Note", "show|Family Guy", "show|Frieren: Beyond Journey's End", "show|Fullmetal Alchemist: Brotherhood", "show|Futurama", "show|Gravity Falls", "show|Hunter X Hunter", "show|Hunter x Hunter", "show|Invincible", "show|Neon Genesis Evangelion", "show|One Piece", "show|One Punch Man", "show|Rick and Morty", "show|South Park", "show|The Simpsons", "show|Vinland Saga", "show|X-Men '97"].map(k=>libNorm(k.split('|')[0])+'|'+libNorm(k.split('|').slice(1).join('|'))));
function heroIsAnimated(i){return /animation|anime/i.test(i.genre||'')||HERO_ANIMATED.has(libNorm(i.type)+'|'+libNorm(i.title))}
getHeroItems=function(){
  const out=[];
  HERO_LIST.forEach(([type,title])=>{
    const it=items.find(i=>i.type===type&&libNorm(i.title)===libNorm(title));
    if(it&&!heroIsAnimated(it)&&!out.includes(it)) out.push(it);
  });
  return out;
};
// the edit form's "Show on the home slider" box no longer controls the slider, so it is hidden
(function(){const b=document.getElementById('f-featured');const row=b&&b.closest('.fg');if(row) row.hidden=true})();

// The library is read-only: it comes from data/library.js.
function load(){items=LIBRARY.items.map(i=>({...i,seasonsWatched:(i.seasonsWatched||[]).slice()}));nextId=items.reduce((m,i)=>Math.max(m,i.id),0)+1;}
function renderItemActions(){const el=document.getElementById('ip-actions');if(el)el.innerHTML='';}

// Nav dropdowns open on hover.
['movies','shows','games'].forEach(k=>{
  const dd=document.getElementById('dd-'+k),menu=document.getElementById('dd-'+k+'-menu');
  dd.addEventListener('mouseenter',()=>openDD(k));dd.addEventListener('mouseleave',()=>scheduleCloseDD(k));dd.addEventListener('mouseover',()=>cancelCloseDD(k));
  menu.addEventListener('mouseenter',()=>cancelCloseDD(k));menu.addEventListener('mouseleave',()=>scheduleCloseDD(k));
});

// ─── INIT ───
initTheme();
load();
applySources();
items.forEach(i=>{const m=metaCache[metaKey(i)];if(m){applyMeta(i,m);if(m.poster) posterCache[metaKey(i)]=m.poster;}});
renderAll();
['movie','show','game'].forEach(t=>buildCatGenreBar(t));
enrichAllItems();
loadDetails();
