import { TOKENS, BASE, appbar, THEME_JS, AVATAR_JS, ICONS_JS, ico, FAVICON } from './shell.js';

/** The public template every copy comes from, and checks for updates against. */
export const TEMPLATE_REPO = 'takshashil-s/job-search-agent';

/**
 * About: which template version this dashboard runs, who made it, and
 * updates. The browser asks GitHub's public API for the latest template
 * release (or, before the first release, the latest commit on main) itself (each visitor has their own rate allowance, which a shared
 * Worker IP would not). "Update now" asks the Worker to start the repo's
 * Update now workflow, then reloads once the redeployed dashboard reports a
 * newer TEMPLATE_SHA.
 */
export const ABOUT_PAGE = String.raw`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>About — Job agent</title>
${FAVICON}
<style>
${TOKENS}
${BASE}
.panel{padding:20px 22px;margin-bottom:14px;max-width:820px}
.panel h2{font-size:14.5px;font-weight:660}
.panel .why{color:var(--muted);font-size:13.5px;margin:4px 0 16px;line-height:1.55}
.facts{display:grid;grid-template-columns:140px 1fr;gap:9px 16px;margin:0;font-size:13.5px}
.facts dt{color:var(--faint);font-weight:600}
.facts dd{margin:0;color:var(--fg)}
.facts a,.ups a,.status a{color:var(--accent);text-decoration:none}
.facts a:hover,.ups a:hover,.status a:hover{text-decoration:underline}
.facts code,.hint code{font-size:12.5px;background:var(--soft);border-radius:5px;padding:1px 6px}
.row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.btn{border:0;border-radius:var(--pill);padding:9px 18px;font-weight:620;font-size:13.5px;cursor:pointer;
  background:var(--fg);color:var(--surface);display:inline-flex;align-items:center;gap:8px}
.btn svg{width:14px;height:14px;fill:currentColor}
.btn.ghost{background:none;color:var(--fg);border:1px solid var(--line2)}
.btn:disabled{opacity:.5;cursor:default}
.status{font-size:13.5px;color:var(--muted)}
.status.ok{color:var(--good)} .status.err{color:var(--bad)}
.result{margin-top:16px}
.result .head{font-size:14px;font-weight:620;margin:0 0 8px}
.ups{list-style:none;margin:0 0 16px;padding:0;border:1px solid var(--line);border-radius:var(--r-sm)}
.ups li{display:flex;justify-content:space-between;gap:14px;padding:9px 13px;font-size:13px;border-top:1px solid var(--line)}
.ups li:first-child{border-top:0}
.ups .when{color:var(--faint);white-space:nowrap}
.hint{color:var(--muted);font-size:13px;line-height:1.55;margin:0}
@media(max-width:640px){.facts{grid-template-columns:1fr}.facts dt{margin-top:6px}}
</style></head><body>

<div class="login" id="login" hidden>
  <h1>About</h1><p>Paste your dashboard token.</p>
  <input id="tok" type="password" placeholder="Token" autocomplete="current-password">
  <button id="go">Open</button><div class="err" id="lerr" hidden></div>
</div>

<div id="app" hidden>
${appbar('about')}
  <main>
    <section class="panel card">
      <h2 class="ttl">${ico('info')}<span>job-search-agent</span></h2>
      <p class="why">A free personal job-search agent. Every night it collects new postings from company career
        boards, ranks them against your resume, has an AI read the best ones, and emails you a shortlist.
        It runs entirely on your own accounts.</p>
      <dl class="facts">
        <dt>Version</dt><dd id="ver">…</dd>
        <dt>Dashboard deployed</dt><dd id="deployed">…</dd>
        <dt>Your copy</dt><dd id="repo">…</dd>
        <dt>Created by</dt><dd>Takshashil Shambharkar · <a href="https://github.com/${TEMPLATE_REPO}" target="_blank" rel="noopener">github.com/${TEMPLATE_REPO}</a></dd>
        <dt>Licence</dt><dd><a href="https://github.com/${TEMPLATE_REPO}/blob/main/LICENSE" target="_blank" rel="noopener">Apache License 2.0</a></dd>
      </dl>
    </section>

    <section class="panel card">
      <h2 class="ttl">${ico('refresh')}<span>Updates</span></h2>
      <p class="why">New features and fixes arrive in the template. Your employer lists, discovered job boards
        and Cloudflare settings are always kept, and an update is only applied if all the tests pass.</p>
      <div class="row">
        <button class="btn ghost" id="check">${ico('refresh')}Check for updates</button>
        <span class="status" id="status"></span>
      </div>
      <div class="result" id="result"></div>
    </section>
  </main>
</div>

<script>
${ICONS_JS}
${THEME_JS}
${AVATAR_JS}
const TEMPLATE=${JSON.stringify(TEMPLATE_REPO)};
let token=localStorage.getItem(TOKEN_KEY)||'';
let about=null;
const $=id=>document.getElementById(id);
const short=s=>s?String(s).slice(0,7):'';
const day=iso=>iso?new Date(iso).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):'';
const link=(href,text)=>'<a href="'+esc(href)+'" target="_blank" rel="noopener">'+esc(text)+'</a>';
const setStatus=(html,cls)=>{ $('status').className='status'+(cls?' '+cls:''); $('status').innerHTML=html; };

async function api(path,opts={}){
  const r=await fetch(path,{...opts,headers:{authorization:'Bearer '+token,'content-type':'application/json'}});
  if(r.status===401){localStorage.removeItem(TOKEN_KEY);token='';boot();throw new Error('401');}
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(j.error||('HTTP '+r.status));
  return j;
}
async function gh(path,missingOk){
  const r=await fetch('https://api.github.com/repos/'+TEMPLATE+path,{headers:{accept:'application/vnd.github+json'}});
  if(missingOk&&r.status===404) return null;
  if(r.status===403||r.status===429) throw new Error('GitHub is limiting update checks from this network for now. Try again in an hour.');
  if(!r.ok) throw new Error('GitHub answered '+r.status+'.');
  return r.json();
}

function facts(){
  $('ver').innerHTML=about.templateVersion
    ? link('https://github.com/'+TEMPLATE+'/releases/tag/'+about.templateVersion,about.templateVersion)
      +' · '+link('https://github.com/'+TEMPLATE+'/commit/'+about.templateSha,short(about.templateSha))
    : about.templateSha
    ? 'Template '+link('https://github.com/'+TEMPLATE+'/commit/'+about.templateSha,short(about.templateSha))
    : 'Not recorded yet <span class="hint">(run <code>npm run update</code> once)</span>';
  $('deployed').textContent=day(about.deployedAt)||'Unknown';
  $('repo').innerHTML=about.repo
    ? link('https://github.com/'+about.repo,'github.com/'+about.repo)+(about.commit?' · '+link('https://github.com/'+about.repo+'/commit/'+about.commit,short(about.commit)):'')
    : 'Unknown';
}

function unknownVersion(latestLine){
  setStatus('Version unknown.');
  $('result').innerHTML='<p class="hint">This dashboard does not know which template version it runs yet. Run <code>npm run update</code> in your project folder once; it brings you up to date and records the version, and from then on this page can compare. '+latestLine+'</p>';
}

// Copies install releases, so a release is what this page offers. Before the
// template's first release, updates come from its main branch, commit by commit.
async function check(){
  const btn=$('check'); btn.disabled=true; $('result').innerHTML=''; setStatus('Checking…');
  try{
    const rel=await gh('/releases/latest',true);
    if(rel) await checkRelease(rel); else await checkMain();
  }catch(e){ setStatus(esc(e.message),'err'); }
  finally{ btn.disabled=false; }
}

async function checkRelease(rel){
  const name=r=>r.name||r.tag_name;
  const latestLine='Latest release: '+link(rel.html_url,name(rel))+' ('+day(rel.published_at)+').';
  if(!about.templateSha) return unknownVersion(latestLine);
  if(about.templateVersion===rel.tag_name){ setStatus('You are up to date. '+latestLine,'ok'); return; }
  const cmp=await gh('/compare/'+about.templateSha+'...'+encodeURIComponent(rel.tag_name));
  if(!cmp.ahead_by){ setStatus('You are up to date. '+latestLine,'ok'); return; }
  // Every release newer than this one, newest first. A copy that last updated
  // from main has no release to count from, so it is offered the latest.
  let newer=[rel];
  if(about.templateVersion){
    newer=[];
    for(const r of await gh('/releases?per_page=30')){
      if(r.draft||r.prerelease) continue;
      if(r.tag_name===about.templateVersion) break;
      newer.push(r);
    }
  }
  const items=newer.slice(0,12).map(r=>'<li><span>'+link(r.html_url,name(r))
    +'</span><span class="when">'+esc(day(r.published_at))+'</span></li>').join('');
  setStatus(rel.tag_name+' is available.');
  offer(items,newer.length>12?'<p class="hint">…and '+(newer.length-12)+' more. '+link('https://github.com/'+TEMPLATE+'/releases','See every release')+'.</p>':'');
}

async function checkMain(){
  const latest=await gh('/commits/main');
  const latestLine='Latest template: '+link(latest.html_url,short(latest.sha))+' ('+day(latest.commit.committer.date)+').';
  if(!about.templateSha) return unknownVersion(latestLine);
  if(latest.sha===about.templateSha){ setStatus('You are up to date. '+latestLine,'ok'); return; }
  const cmp=await gh('/compare/'+about.templateSha+'...main');
  if(!cmp.ahead_by){ setStatus('You are up to date. '+latestLine,'ok'); return; }
  const items=cmp.commits.slice().reverse().slice(0,12).map(c=>'<li><span>'+esc(c.commit.message.split('\n')[0])
    +'</span><span class="when">'+esc(day(c.commit.committer.date))+'</span></li>').join('');
  setStatus(cmp.ahead_by+' update'+(cmp.ahead_by===1?'':'s')+' available.');
  offer(items,cmp.ahead_by>12?'<p class="hint">…and '+(cmp.ahead_by-12)+' more. '+link(cmp.html_url,'See them all on GitHub')+'.</p>':'');
}

function offer(items,more){
  $('result').innerHTML='<p class="head">What is new</p><ul class="ups">'+items+'</ul>'
    +more
    +(about.oneClick
      ? '<div class="row"><button class="btn" id="update">'+ico('refresh')+'Update now</button>'
        +'<span class="hint">About 5 minutes. Your settings are kept, and nothing changes unless the tests pass.</span></div>'
      : '<p class="hint">To install: run <code>npm run update</code> in your project folder. '
        +'To update from this page with one click instead, run <code>npm run setup</code> again and choose one-click updates.</p>');
  if(about.oneClick) $('update').onclick=updateNow;
}

async function updateNow(){
  const btn=$('update'); btn.disabled=true; $('check').disabled=true;
  setStatus('Starting the update…');
  try{
    const r=await api('/api/update',{method:'POST'});
    setStatus('Updating. GitHub is applying the update, testing it and redeploying this dashboard; this takes about 5 minutes. '
      +'This page reloads by itself when the new version is live. '+link(r.runs,'Watch it on GitHub')+'.');
    poll(Date.now());
  }catch(e){ setStatus(esc(e.message),'err'); btn.disabled=false; $('check').disabled=false; }
}
function poll(started){
  setTimeout(async()=>{
    try{ const a=await api('/api/about'); if(a.templateSha&&a.templateSha!==about.templateSha){ location.reload(); return; } }catch(e){}
    if(Date.now()-started<25*60000) poll(started);
    else setStatus('The new version is not live after 25 minutes. Check the run on GitHub; if it failed, run npm run update on your computer to see why.','err');
  },20000);
}

async function load(){
  about=await api('/api/about');
  const prof=await api('/api/profile').catch(()=>({}));
  setInitials(prof&&prof.values&&prof.values.name||'');
  facts();
  check();
}
$('check').onclick=check;
function boot(){
  const ok=Boolean(token);
  $('login').hidden=ok; $('app').hidden=!ok;
  if(ok){ wireTheme(); wireAvatar(()=>{localStorage.removeItem(TOKEN_KEY);token="";boot();}); load().catch(e=>setStatus(esc(e.message),'err')); }
}
$('go').onclick=async()=>{
  token=$('tok').value.trim(); if(!token)return;
  try{ await api('/api/about'); localStorage.setItem(TOKEN_KEY,token); $('lerr').hidden=true; boot(); }
  catch(e){ $('lerr').textContent='That token was rejected.'; $('lerr').hidden=false; }
};
$('tok').addEventListener('keydown',e=>{if(e.key==='Enter')$('go').click()});
boot();
</script></body></html>`;
