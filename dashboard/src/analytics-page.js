import { PLACES, INDUSTRIES } from '../../src/lib/match.js';
import { LABELS, HIDDEN } from '../../src/lib/states.js';
import { TOKENS, BASE, appbar, THEME_JS, AVATAR_JS, ICONS_JS, ico, FAVICON } from './shell.js';

// Keys are stored on every role; labels live here. Capitalising the key
// gave "Northern-europe".
const LABEL_JS = `const LABEL=${JSON.stringify({
  ...Object.fromEntries(Object.entries(PLACES).map(([k, v]) => [k, v.label])),
  ...Object.fromEntries(Object.entries(INDUSTRIES).map(([k, v]) => [k, v.label])),
  ...Object.fromEntries(Object.values(INDUSTRIES).flatMap((v) =>
    Object.entries(v.sub ?? {}).map(([k, t]) => [k, t.label]))),
  greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', workable: 'Workable',
  'workable-board': 'Workable job board',
  smartrecruiters: 'SmartRecruiters', workday: 'Workday',
  successfactors: 'SuccessFactors', teamtailor: 'Teamtailor', pinpoint: 'Pinpoint',
  other: 'Elsewhere', remote: 'Remote, region unstated',
})};
const lbl=(k)=>LABEL[k]||k;`;

/**
 * Analytics, computed in the browser from the same /api/roles payload the
 * tracker already loads. A few hundred roles is nothing to recompute, and it
 * keeps the Worker to the routes it has.
 *
 * Designed to the data rather than to a dashboard template:
 *
 * - The funnel is the page's argument, so it leads. Stage width is the count
 *   against the first stage, because the fall IS the picture and even steps
 *   would hide it.
 * - Only two colours carry meaning anywhere here (sponsors / does not), and
 *   they are blue and orange, not green and red: green/red failed CVD
 *   separation at delta-E 4.1 for deuteranopia, which is the single most
 *   common form.
 * - Everything measuring one quantity across items is ONE colour. Length
 *   already carries the magnitude; a second encoding would be decoration.
 * - A time series needs enough points to have a shape. With three days of
 *   history the cadence strip is labelled as early rather than dressed up as
 *   a trend.
 */
export const ANALYTICS_PAGE = String.raw`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Analytics — Job agent</title>
${FAVICON}
<style>
${TOKENS}
${BASE}
.lede{color:var(--muted);font-size:13.5px;margin:0 0 18px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:12px;margin-bottom:16px}
.tile{padding:15px 17px}
.tile .k{display:flex;align-items:center;justify-content:space-between;gap:8px;
  font-size:11.5px;font-weight:620;color:var(--faint);text-transform:uppercase;letter-spacing:.06em}
.tile .k .ic14{color:var(--tone,var(--faint))}
.tile.t1{--tone:var(--s1-ink)} .tile.t2{--tone:var(--s2-ink)}
.tile.t3{--tone:var(--s3-ink)} .tile.t4{--tone:var(--s4-ink)}
.tile .v{color:var(--tone,var(--fg))}
.tile .v{font-size:29px;font-weight:700;letter-spacing:-.03em;line-height:1.15;margin-top:5px;
  font-variant-numeric:tabular-nums}
.tile .s{font-size:12.5px;color:var(--muted);margin-top:3px}
.tile .vrow{display:flex;align-items:center;justify-content:space-between;gap:10px}
/* A dial repeats the percentage the tile's own text already states. */
.dial{width:46px;height:46px;flex:none;margin-top:4px}
.dial circle{fill:none;stroke-width:6}
.dial .tr{stroke:var(--line2)}
.dial .arc{stroke:var(--tone,var(--s1));stroke-linecap:round;transition:stroke-dasharray .6s cubic-bezier(.3,.9,.3,1)}
.panel{padding:18px 20px;margin-bottom:14px}
.panel h2{font-size:14.5px;font-weight:660}
.panel .why{color:var(--muted);font-size:13px;margin:3px 0 16px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
@media(max-width:860px){.grid2{grid-template-columns:1fr}}

/* funnel */
.fn{display:flex;flex-direction:column;gap:3px}
.fnrow{display:grid;grid-template-columns:132px 1fr auto;gap:13px;align-items:center}
.fnrow .lbl{display:flex;align-items:center;justify-content:flex-end;gap:6px;
  font-size:13px;color:var(--muted)}
.fnrow .lbl .ic14{color:var(--faint)}
.fntrack{height:30px;position:relative;display:flex;align-items:center;
  background:var(--soft);border-radius:var(--pill);padding:2px}
.fnbar{height:26px;border-radius:var(--pill);min-width:6px;
  background:linear-gradient(90deg,color-mix(in srgb,var(--s1) 55%,transparent),var(--s1));
  box-shadow:0 4px 14px color-mix(in srgb,var(--s1) 22%,transparent);
  transition:width .5s cubic-bezier(.4,0,.2,1)}
.fnbar.empty{background:repeating-linear-gradient(45deg,var(--line),var(--line) 4px,transparent 4px,transparent 8px);
  width:100%!important;border:1px dashed var(--line2);box-sizing:border-box}
.fnrow .n{font-size:14px;font-weight:660;font-variant-numeric:tabular-nums;min-width:40px;text-align:right}
.drop{grid-column:2;font-size:11.5px;color:var(--faint);padding:1px 0 3px}

/* horizontal bars, one measure across items */
.bars{display:flex;flex-direction:column;gap:7px}
.ttl .spacer{flex:1}
.ctl{display:inline-flex;align-items:center;gap:7px;padding:6px 11px;border:1px solid var(--line);
  border-radius:var(--pill);background:var(--surface);color:var(--muted);font-size:12.5px}
.ctl select{border:0;background:none;padding:0;color:inherit;font-size:12.5px;cursor:pointer}
.ctl select:focus{outline:none}
#applied-by{margin-bottom:16px}
.brow{display:grid;grid-template-columns:104px 1fr auto;gap:12px;align-items:center;font-size:13px}
.brow .nm{color:var(--muted);text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.btrack{background:var(--soft);border-radius:var(--pill);height:12px;overflow:hidden}
.bfill{height:12px;border-radius:var(--pill);min-width:6px;
  background:linear-gradient(90deg,color-mix(in srgb,var(--s1) 50%,transparent),var(--s1));
  transition:width .45s cubic-bezier(.4,0,.2,1)}
.brow .n{font-variant-numeric:tabular-nums;color:var(--fg);font-weight:600;min-width:34px;text-align:right}

/* one segmented bar, 2px surface gaps between fills */
.seg{display:flex;gap:4px;height:16px;margin-bottom:13px}
.seg div{min-width:6px;border-radius:var(--pill);transition:width .45s}
.key{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:var(--muted)}
.key span{display:inline-flex;align-items:center;gap:7px}
.key i{width:11px;height:11px;border-radius:50%;display:inline-block}
.key b{color:var(--fg);font-variant-numeric:tabular-nums}

/* cadence strip */
.days{display:flex;gap:3px;align-items:flex-end;height:68px}
.day{flex:1;background:var(--soft);border-radius:calc(6px*var(--round)) calc(6px*var(--round)) 3px 3px;position:relative;min-height:3px;
  transition:background .12s}
.day.has{background:linear-gradient(180deg,var(--s1),color-mix(in srgb,var(--s1) 40%,transparent))}
.day:hover::after{content:attr(data-t);position:absolute;bottom:100%;left:50%;
  transform:translateX(-50%);margin-bottom:6px;background:var(--ink);color:var(--ink-fg);
  font-size:11.5px;white-space:nowrap;padding:4px 9px;border-radius:var(--pill);z-index:5}
.dayax{display:flex;justify-content:space-between;font-size:11.5px;color:var(--faint);margin-top:6px}

.histo{display:flex;gap:4px;align-items:flex-end;height:96px}
.hb{flex:1;background:linear-gradient(180deg,var(--s1),color-mix(in srgb,var(--s1) 40%,transparent));
  border-radius:calc(6px*var(--round)) calc(6px*var(--round)) 3px 3px;min-height:2px;position:relative}
.hb:hover::after{content:attr(data-t);position:absolute;bottom:100%;left:50%;
  transform:translateX(-50%);margin-bottom:6px;background:var(--ink);color:var(--ink-fg);
  font-size:11.5px;white-space:nowrap;padding:4px 9px;border-radius:var(--pill);z-index:5}
.histoax{display:flex;justify-content:space-between;font-size:11.5px;color:var(--faint);margin-top:6px}
.none{display:flex;align-items:center;gap:8px;color:var(--faint);font-size:13px;padding:14px 0}
table.tbl{width:100%;border-collapse:collapse;font-size:13px}
table.tbl th{text-align:left;font-weight:620;color:var(--faint);font-size:11.5px;
  text-transform:uppercase;letter-spacing:.05em;padding:0 0 7px}
table.tbl td{padding:6px 0;border-top:1px solid var(--line)}
table.tbl td.n{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
/* The role name leaves the dashboard, so the link says so rather than
   looking like in-page navigation. */
table.tbl td a{display:inline-flex;align-items:center;gap:5px}
table.tbl td a .ic14{width:11px;height:11px;opacity:.55}

/* by company: which of the picked company's roles to show */
.pills{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}
.pills button{border:1px solid var(--line);background:var(--surface);color:var(--muted);
  border-radius:var(--pill);padding:5px 12px;font-size:12.5px;cursor:pointer;
  display:inline-flex;align-items:center;gap:6px}
.pills button b{color:var(--fg);font-variant-numeric:tabular-nums}
.pills button[aria-selected="true"]{border-color:var(--accent);color:var(--fg);
  box-shadow:inset 0 0 0 1px var(--accent)}
.st{display:inline-block;font-size:12px;padding:2px 8px;border-radius:var(--pill);
  background:var(--soft);color:var(--muted);white-space:nowrap}
/* soft fill + ink, the pairing the tiles use: strong blue behind blue ink
   was unreadable */
.st.live{background:var(--s1-soft);color:var(--s1-ink);font-weight:560}
/* On a phone the table scrolls sideways rather than folding every cell into
   a column of single words. */
.tblwrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
.tblwrap table.tbl{min-width:640px}
.tblwrap table.tbl th,.tblwrap table.tbl td{padding-right:14px}
.tblwrap table.tbl th:last-child,.tblwrap table.tbl td:last-child{padding-right:0}
.tblwrap table.tbl td:first-child{max-width:320px}
</style></head><body>

<div class="login" id="login" hidden>
  <h1>Analytics</h1><p>Paste your dashboard token.</p>
  <input id="tok" type="password" placeholder="Token" autocomplete="current-password">
  <button id="go">Open</button><div class="err" id="lerr" hidden></div>
</div>

<div id="app" hidden>
${appbar("analytics")}
  <main>
    <p class="lede" id="lede"></p>
    <div class="tiles" id="tiles"></div>

    <section class="panel card">
      <h2 class="ttl">${ico("funnel")}<span>Pipeline</span></h2>
      <p class="why">Every role the dashboard knows about, and how far each got. Width is the count against the first stage.</p>
      <div class="fn" id="funnel"></div>
    </section>

    <div class="grid2">
      <section class="panel card">
        <h2 class="ttl">${ico("pin")}<span>Where the roles are</span></h2>
        <p class="why">Across everything synced to the dashboard.</p>
        <div class="bars" id="regions"></div>
      </section>
      <section class="panel card">
        <h2 class="ttl">${ico("spark")}<span>How the AI rated them</span></h2>
        <p class="why" id="verdict-why"></p>
        <div class="bars" id="verdicts"></div>
      </section>
    </div>

    <section class="panel card">
      <h2 class="ttl">${ico("badge")}<span>Can these employers hire you?</span></h2>
      <p class="why">Only counts postings whose text says something. Most say nothing at all, which is the honest answer.</p>
      <div class="seg" id="spon-seg"></div>
      <div class="key" id="spon-key"></div>
    </section>

    <div class="grid2">
      <section class="panel card">
        <h2 class="ttl">${ico("cal")}<span>Application cadence</span></h2>
        <p class="why" id="cadence-why"></p>
        <div class="days" id="days"></div>
        <div class="dayax" id="daysax"></div>
      </section>
      <section class="panel card">
        <h2 class="ttl">${ico("bars")}<span>Fit scores</span></h2>
        <p class="why" id="fit-why"></p>
        <div class="histo" id="histo"></div>
        <div class="histoax" id="histoax"><span>0</span><span>50</span><span>100</span></div>
      </section>
    </div>

    <section class="panel card">
      <h2 class="ttl">${ico("plane")}<span>Where you have applied</span>
        <span class="spacer"></span>
        <span class="ctl">${ico("bars", "ic14")}<select id="grp"></select></span>
      </h2>
      <p class="why" id="applied-why"></p>
      <div class="bars" id="applied-by"></div>
      <div id="applied-table"></div>
    </section>

    <section class="panel card">
      <h2 class="ttl">${ico("list")}<span>By company</span>
        <span class="spacer"></span>
        <span class="ctl">${ico("badge", "ic14")}<select id="co" aria-label="Company"></select></span>
      </h2>
      <p class="why" id="co-why"></p>
      <div class="pills" id="co-pills" role="tablist" aria-label="Which roles"></div>
      <div id="co-table"></div>
    </section>
  </main>
</div>

<script>
${LABEL_JS}
${ICONS_JS}
${THEME_JS}
${AVATAR_JS}
let token=localStorage.getItem(TOKEN_KEY)||'';
let roles=[];
const $=id=>document.getElementById(id);
const IN_FLIGHT=['applied','interviewing','offer'];
const pct=(n,d)=>d?Math.round(n/d*100):0;

async function api(path){
  const r=await fetch(path,{headers:{authorization:'Bearer '+token}});
  if(r.status===401){localStorage.removeItem(TOKEN_KEY);token='';boot();throw new Error('401');}
  return r.json();
}

function tiles(){
  const applied=roles.filter(r=>IN_FLIGHT.includes(r.state)).length;
  const replies=roles.filter(r=>['interviewing','offer'].includes(r.state)).length;
  const scored=roles.filter(r=>r.llm_fit!=null).length;
  const sponsors=roles.filter(r=>r.sponsorship==='offered').length;
  // One hue per tile, from the validated chip inks. Four different measures,
  // four different colours; each one is named right above the number.
  const dial=(p)=>{ const R=18,C=2*Math.PI*R,d=C*Math.max(0,Math.min(100,p))/100;
    return '<svg class="dial" viewBox="0 0 46 46" aria-hidden="true"><circle class="tr" cx="23" cy="23" r="'+R+'"/>'
      +'<circle class="arc" cx="23" cy="23" r="'+R+'" stroke-dasharray="'+d+' '+(C-d)+'" transform="rotate(-90 23 23)"/></svg>'; };
  const t=(k,v,s,ic,tone,p)=>'<div class="tile card '+tone+'"><div class="k"><span>'+k+'</span>'
    +ico(ic,'ic14')+'</div><div class="vrow"><div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>'
    +(p==null?'':dial(p))+'</div></div>';
  $('tiles').innerHTML=
     t('Applied',applied,applied?'of '+roles.length+' tracked':'none yet','plane','t1')
    +t('Replies',replies,replies?pct(replies,applied)+'% of applications':'no replies yet','chat','t3',applied?pct(replies,applied):null)
    +t('AI-reviewed',scored,scored?pct(scored,roles.length)+'% of the list':'none scored','spark','t4',roles.length?pct(scored,roles.length):null)
    +t('Confirmed sponsors',sponsors,sponsors?'say so in the posting':'none found yet','badge','t2');
}

function funnel(){
  const n=(f)=>roles.filter(f).length;
  const stages=[
    ['Tracked',       roles.length,                                      'doc'],
    ['AI-reviewed',   n(r=>r.llm_fit!=null),                             'spark'],
    ['Applied',       n(r=>IN_FLIGHT.includes(r.state)),                 'plane'],
    ['Interviewing',  n(r=>['interviewing','offer'].includes(r.state)),  'chat'],
    ['Offer',         n(r=>r.state==='offer'),                           'check'],
  ];
  const top=stages[0][1]||1;
  let html='';
  stages.forEach(([label,count,ic],i)=>{
    const w=Math.max(0,count/top*100);
    // A zero stage is a real state, not a rendering failure: hatch the full
    // width so it reads as "nothing here yet" rather than a broken bar.
    html+='<div class="fnrow"><div class="lbl">'+ico(ic,'ic14')+'<span>'+label+'</span></div>'
      +'<div class="fntrack"><div class="fnbar'+(count?'':' empty')+'" style="width:'+w+'%"></div></div>'
      +'<div class="n">'+count+'</div></div>';
    const next=stages[i+1];
    if(next&&count){
      const lost=count-next[1];
      html+='<div class="drop">&darr; '+(lost>0?lost+' did not continue ('+pct(next[1],count)+'% carried on)':'all carried on')+'</div>';
    }
  });
  $('funnel').innerHTML=html;
}

/* One measure across items: one colour, length carries the magnitude. */
function barChart(el,rows,empty){
  if(!rows.length){ el.innerHTML='<div class="none">'+ico('inbox')+'<span>'+empty+'</span></div>'; return; }
  const max=Math.max(...rows.map(r=>r[1]))||1;
  el.innerHTML=rows.map(([name,v])=>
    '<div class="brow"><div class="nm" title="'+esc(name)+'">'+esc(name)+'</div>'
    +'<div class="btrack"><div class="bfill" style="width:'+(v/max*100)+'%"></div></div>'
    +'<div class="n">'+v+'</div></div>').join('');
}

function regions(){
  const by={};
  for(const r of roles){ const k=r.country||r.region||'other'; by[k]=(by[k]||0)+1; }
  barChart($('regions'),Object.entries(by).sort((a,b)=>b[1]-a[1]).slice(0,12)
    .map(([k,v])=>[lbl(k),v]),'Nothing synced yet.');
}

function verdicts(){
  const order=['strong','worth applying','stretch','poor'];
  const by={};
  for(const r of roles) if(r.llm_verdict) by[r.llm_verdict]=(by[r.llm_verdict]||0)+1;
  const scored=roles.filter(r=>r.llm_fit!=null).length;
  const unscored=roles.length-scored;
  const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
  $('verdict-why').textContent=scored
    ? scored+' of '+roles.length+' have been read in full. The other '+unscored+' are ranked but not yet reviewed.'
    : 'Nothing has been reviewed yet.';
  barChart($('verdicts'),order.filter(v=>by[v]).map(v=>[cap(v),by[v]]),'Nothing reviewed yet.');
}

function sponsorship(){
  const n=(f)=>roles.filter(f).length;
  const offered=n(r=>r.sponsorship==='offered');
  const denied=n(r=>r.sponsorship==='denied');
  const silent=roles.length-offered-denied;
  const total=roles.length||1;
  // Blue and orange, not green and red: that pair fails CVD separation.
  // Every segment is also labelled, so colour is never the only signal.
  const segs=[['Sponsors you',offered,'var(--s1)'],['Rules it out',denied,'var(--s2)'],
              ['Says nothing',silent,'var(--soft)']];
  $('spon-seg').innerHTML=segs.map(([,v,c])=>'<div style="width:'+(v/total*100)+'%;background:'+c+'"></div>').join('');
  $('spon-key').innerHTML=segs.map(([l,v,c])=>
    '<span><i style="background:'+c+'"></i>'+l+' <b>'+v+'</b></span>').join('');
}

function cadence(){
  const DAYS=21;
  const today=new Date(); today.setHours(0,0,0,0);
  const buckets=[];
  for(let i=DAYS-1;i>=0;i--){
    const d=new Date(today); d.setDate(d.getDate()-i);
    buckets.push([d.toISOString().slice(0,10),0]);
  }
  const idx=new Map(buckets.map(([k],i)=>[k,i]));
  for(const r of roles){
    if(!r.tracked_at||!IN_FLIGHT.includes(r.state))continue;
    const k=r.tracked_at.slice(0,10);
    if(idx.has(k)) buckets[idx.get(k)][1]++;
  }
  const active=buckets.filter(b=>b[1]).length;
  const max=Math.max(1,...buckets.map(b=>b[1]));
  // Say what it is. Three points is not a trend, and dressing it as one
  // would be the chart lying.
  $('cadence-why').textContent=active<5
    ? 'Applications per day over three weeks. Only '+active+' day'+(active===1?'':'s')+' so far — this becomes useful with more history.'
    : 'Applications per day over the last three weeks.';
  $('days').innerHTML=buckets.map(([d,v])=>
    '<div class="day'+(v?' has':'')+'" style="height:'+(v?Math.max(8,v/max*100):4)+'%" '
    +'data-t="'+d+': '+v+' application'+(v===1?'':'s')+'"></div>').join('');
  $('daysax').innerHTML='<span>'+buckets[0][0].slice(5)+'</span><span>today</span>';
}

function fitHisto(){
  const fits=roles.filter(r=>r.llm_fit!=null).map(r=>r.llm_fit);
  if(fits.length<5){
    $('fit-why').textContent='Needs a few more reviewed roles before the spread means anything.';
    $('histo').innerHTML='<div class="none">'+ico('inbox')
      +'<span>'+fits.length+' scored so far.</span></div>';
    $('histoax').hidden=true; return;
  }
  const bins=new Array(10).fill(0);
  for(const f of fits) bins[Math.min(9,Math.floor(f/10))]++;
  const max=Math.max(...bins);
  const med=[...fits].sort((a,b)=>a-b)[Math.floor(fits.length/2)];
  $('fit-why').textContent=fits.length+' roles reviewed, median '+med
    +'. Use where the mass sits to pick a cutoff worth your time.';
  $('histo').innerHTML=bins.map((v,i)=>
    '<div class="hb" style="height:'+(v?Math.max(4,v/max*100):1)+'%" '
    +'data-t="'+(i*10)+'–'+(i*10+9)+': '+v+' role'+(v===1?'':'s')+'"></div>').join('');
}

/* What an application can be counted by. The source is the ATS the posting
 * lives on, which is the platform you actually applied through -- the thing
 * a table of company names cannot tell you. */
const GROUPS=[
  ['country','Country',    r=>r.country||r.region||'other'],
  ['continent','Continent',r=>r.continent||'other'],
  ['region','Sub-region',  r=>r.region||'other'],
  ['city','City',          r=>r.city||'—'],
  ['source','Platform',    r=>r.source||'—'],
  ['industry','Industry',  r=>r.industry||'—'],
  ['company','Company',    r=>r.company],
];
let grp='country';

const applied=()=>roles.filter(r=>IN_FLIGHT.includes(r.state));

function appliedBy(){
  const g=GROUPS.find(x=>x[0]===grp)||GROUPS[0];
  const rows=applied();
  const by={};
  for(const r of rows){ const k=g[2](r); by[k]=(by[k]||0)+1; }
  const pairs=Object.entries(by).sort((a,b)=>b[1]-a[1]||String(a[0]).localeCompare(String(b[0])));
  $('applied-why').textContent=rows.length
    ? rows.length+' application'+(rows.length===1?'':'s')+' by '+g[1].toLowerCase()
      +' — '+pairs.length+' distinct, then every one listed below.'
    : 'Nothing applied to yet. Mark a role Applied on the tracker and it appears here.';
  barChart($('applied-by'),pairs.map(([k,v])=>[grp==='company'?k:lbl(k),v]),'');
}

function appliedTable(){
  const rows=applied()
    .sort((a,b)=>String(b.tracked_at||'').localeCompare(String(a.tracked_at||'')));
  if(!rows.length){ $('applied-table').innerHTML='<div class="none">'+ico('inbox')
    +'<span>No applications recorded yet.</span></div>'; return; }
  $('applied-table').innerHTML='<table class="tbl"><tr><th>Company</th><th>Role</th>'
    +'<th>Platform</th><th>Where</th><th>State</th><th class="n">Fit</th><th class="n">Marked</th></tr>'
    +rows.map(r=>'<tr><td><b>'+esc(r.company)+'</b></td>'
      +'<td><a href="'+esc(r.url)+'" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:none">'+esc(r.title)+ico('ext','ic14')+'</a></td>'
      +'<td>'+esc(lbl(r.source||'—'))+'</td>'
      +'<td>'+esc([r.city,r.country].filter(Boolean).map(lbl).join(', ')||'—')+'</td>'
      +'<td>'+esc(r.state)+'</td>'
      +'<td class="n">'+(r.llm_fit??'–')+'</td>'
      +'<td class="n" style="color:var(--muted);font-weight:400">'
        +(r.tracked_at?new Date(r.tracked_at).toLocaleDateString():'–')+'</td></tr>').join('')
    +'</table>';
}

/* By company: every role at one employer that you applied to or that is
 * closed. The picker only offers companies that have any, busiest first,
 * because a list of 190 employers where most have nothing to show is noise. */
const CLOSED=${JSON.stringify(HIDDEN)};
const STATE_LABEL=${JSON.stringify(LABELS)};
const autoExpired=r=>r.state==='dismissed'&&/^auto:/.test(r.note||'');
const stateLabel=r=>autoExpired(r)?'Expired from inbox':(STATE_LABEL[r.state]||r.state);
const CO_VIEWS=[['all','All',r=>IN_FLIGHT.includes(r.state)||CLOSED.includes(r.state)],
  ['applied','Applied',r=>IN_FLIGHT.includes(r.state)],
  ['closed','Closed',r=>CLOSED.includes(r.state)]];
let co='', coView='all';

function companyOptions(){
  const by={};
  for(const r of roles) if(CO_VIEWS[0][2](r)) by[r.company]=(by[r.company]||0)+1;
  return Object.entries(by).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
}

function byCompany(){
  const opts=companyOptions();
  if(!opts.length){
    $('co').innerHTML=''; $('co').disabled=true; $('co-pills').innerHTML='';
    $('co-why').textContent='No company has an applied or closed role yet.';
    $('co-table').innerHTML='';
    return;
  }
  $('co').disabled=false;
  if(!opts.some(([k])=>k===co)) co=opts[0][0];
  $('co').innerHTML=opts.map(([k,n])=>'<option value="'+esc(k)+'"'+(k===co?' selected':'')+'>'
    +esc(k)+' ('+n+')</option>').join('');
  const mine=roles.filter(r=>r.company===co);
  const counts=CO_VIEWS.map(([k,,f])=>[k,mine.filter(f).length]);
  const nOf=k=>counts.find(c=>c[0]===k)[1];
  $('co-why').textContent=co+': '+nOf('applied')+' applied, '+nOf('closed')+' closed'
    +(mine.length>nOf('all')?', '+(mine.length-nOf('all'))+' more still in the inbox.':'.');
  $('co-pills').innerHTML=CO_VIEWS.map(([k,l])=>'<button type="button" role="tab" data-v="'+k+'"'
    +' aria-selected="'+(k===coView)+'">'+l+' <b>'+nOf(k)+'</b></button>').join('');
  $('co-pills').querySelectorAll('button').forEach(b=>b.onclick=()=>{ coView=b.dataset.v; byCompany(); });
  const view=CO_VIEWS.find(v=>v[0]===coView);
  const rows=mine.filter(view[2])
    .sort((a,b)=>String(b.tracked_at||'').localeCompare(String(a.tracked_at||'')));
  if(!rows.length){
    $('co-table').innerHTML='<div class="none">'+ico('inbox')+'<span>No '
      +view[1].toLowerCase()+' roles at '+esc(co)+'.</span></div>';
    return;
  }
  $('co-table').innerHTML='<div class="tblwrap"><table class="tbl"><tr><th>Role</th><th>State</th>'
    +'<th>Where</th><th>Platform</th><th class="n">Fit</th><th class="n">Marked</th></tr>'
    +rows.map(r=>'<tr><td><a href="'+esc(r.url)+'" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:none">'
        +esc(r.title)+ico('ext','ic14')+'</a></td>'
      +'<td><span class="st'+(IN_FLIGHT.includes(r.state)?' live':'')+'"'
        +(r.note?' title="'+esc(r.note)+'"':'')+'>'+esc(stateLabel(r))+'</span></td>'
      +'<td>'+esc([r.city,r.country].filter(Boolean).map(lbl).join(', ')||r.location||'—')+'</td>'
      +'<td>'+esc(lbl(r.source||'—'))+'</td>'
      +'<td class="n">'+(r.llm_fit??'–')+'</td>'
      +'<td class="n" style="color:var(--muted);font-weight:400">'
        +(r.tracked_at?new Date(r.tracked_at).toLocaleDateString():'–')+'</td></tr>').join('')
    +'</table></div>';
}

function render(){
  $('lede').textContent=roles.length
    ? roles.length+' roles on the dashboard. Everything below is computed from them.'
    : 'Nothing synced yet — run npm run sync.';
  $('grp').innerHTML=GROUPS.map(([k,l])=>'<option value="'+k+'"'+(k===grp?' selected':'')+'>'
    +'By '+l.toLowerCase()+'</option>').join('');
  $('grp').onchange=(e)=>{ grp=e.target.value; appliedBy(); };
  $('co').onchange=(e)=>{ co=e.target.value; byCompany(); };
  tiles(); funnel(); regions(); verdicts(); sponsorship(); cadence(); fitHisto();
  appliedBy(); appliedTable(); byCompany();
}
async function load(){
  const [r,prof]=await Promise.all([api('/api/roles'),api('/api/profile').catch(()=>({}))]);
  roles=r.roles||[];
  setInitials(prof&&prof.values&&prof.values.name||'');
  render();
}
function boot(){
  const ok=Boolean(token);
  $('login').hidden=ok; $('app').hidden=!ok;
  if(ok){ wireTheme(); wireAvatar(()=>{localStorage.removeItem(TOKEN_KEY);token="";boot();}); load().catch(()=>{}); }
}
$('go').onclick=async()=>{
  token=$('tok').value.trim(); if(!token)return;
  try{ await api('/api/roles'); localStorage.setItem(TOKEN_KEY,token); $('lerr').hidden=true; boot(); }
  catch(e){ $('lerr').textContent='That token was rejected.'; $('lerr').hidden=false; }
};
$('tok').addEventListener('keydown',e=>{if(e.key==='Enter')$('go').click()});
boot();
</script></body></html>`;
