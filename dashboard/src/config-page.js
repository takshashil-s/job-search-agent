/**
 * Profile configuration page, served at /config.
 *
 * Everything the agent needs to run, in one form. Until now the only way to
 * change any of it was hand-editing profile.json and remembering to re-upload
 * the PROFILE_JSON secret — which is exactly how a target region once sat
 * ignored for days while CI kept ranking without it.
 *
 * Saving writes the whole profile to D1 and recomputes the derived value map
 * in the same request, so the extension never prefills from answers this page
 * has replaced. `npm run sync -- --pull` brings it down to profile.json.
 */
import { INDUSTRIES, PLACES, PLACE_ALIAS, LEVELS } from '../../src/lib/match.js';
import { TOKENS, BASE, appbar, THEME_JS, AVATAR_JS, ico, FAVICON } from './shell.js';

// The picker is generated from the catalogue the ranker uses, so adding an
// industry there makes it selectable here with no second list to update.
// The whole place table, flat, straight from the catalogue the ranker uses:
// label, level and parent per key. The old copy here was a hand-written list
// that had drifted -- it offered "usa" and "remote", neither of which the
// matcher knows.
const PLACE_JS = `const PLACES=${JSON.stringify(Object.fromEntries(
  Object.entries(PLACES).map(([k, v]) => [k, [v.label, v.level, v.parent]])))};
const LEVELS=${JSON.stringify(LEVELS)};
/* Keys that moved (M49, the folded province level). A saved pick under an
   old name is shown and re-saved under its new one, never dropped. */
const PLACE_ALIAS=${JSON.stringify(PLACE_ALIAS)};
const resolvePlace=(k)=>PLACES[k]?k:(PLACE_ALIAS[k]||k);
const LEVEL_LABEL=${JSON.stringify({
    continent: 'Continent', region: 'World region', country: 'Country',
    city: 'City',
  })};`;

const INDUSTRY_JS = `const INDUSTRIES=${JSON.stringify(
  Object.entries(INDUSTRIES).map(([key, v]) => ({
    key,
    label: v.label,
    subs: Object.entries(v.sub ?? {}).map(([k, s]) => ({ key: k, label: s.label })),
  })))};`;

export const CONFIG_PAGE = String.raw`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Profile — Job Agent</title>
${FAVICON}
<style>
${TOKENS}
${BASE}
.top{position:sticky;top:0;z-index:20;background:var(--bg);
  border-bottom:1px solid var(--line);padding:14px 22px}
.bar{display:flex;align-items:center;gap:14px;max-width:860px;margin:0 auto;flex-wrap:wrap}
h1{font-size:16px;font-weight:650;margin:0;letter-spacing:-.01em}
.spacer{flex:1}
a.back{color:var(--muted);text-decoration:none;font-size:13.5px}
a.back:hover{color:var(--accent)}
/* The one near-black control per screen, same as the tracker's. */
.save{background:var(--ink);color:var(--ink-fg);border:0;border-radius:var(--pill);
  padding:9px 19px;font-weight:600;font-size:13.5px;cursor:pointer;transition:opacity .12s}
.save:hover{opacity:.86}
.save[disabled]{opacity:.6;cursor:default}
.stamp{font-size:12px;color:var(--faint)}

/* Left-aligned, not centred: the frame already has a sidebar, and a centred
   column inside it reads as a stray gap rather than a margin. */
main{max-width:940px;margin:0;padding:4px 22px 40px}
section{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);
  padding:18px 20px;margin-bottom:14px;box-shadow:none}
section h2{font-size:14px;font-weight:650;margin:0 0 3px;letter-spacing:-.01em}
section .hint{color:var(--muted);font-size:13px;margin:0 0 15px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:13px}
.grid.one{grid-template-columns:1fr}
label{display:block;font-size:12.5px;font-weight:600;color:var(--muted);margin-bottom:5px}
label .opt{font-weight:400;color:var(--faint)}
input[type=text],input[type=email],input[type=url],select,textarea{
  width:100%;padding:8px 11px;border:1px solid var(--line2);border-radius:8px;
  background:var(--bg);color:var(--fg)}
input:focus,select:focus,textarea:focus{outline:2px solid var(--accent-soft);border-color:var(--accent)}
textarea{resize:vertical;min-height:72px;font-family:ui-monospace,Consolas,monospace;font-size:13px}
textarea.prose{font-family:inherit;font-size:14px}
.sub{font-size:12px;color:var(--faint);margin-top:4px}
.checks{display:flex;flex-wrap:wrap;gap:8px}
.chk{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line2);
  border-radius:999px;padding:6px 13px;cursor:pointer;font-size:13.5px;user-select:none}
.chk input{margin:0;accent-color:var(--accent)}
.chk.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent);font-weight:600}
.chk.sm{padding:4px 10px;font-size:12.5px}
.indblk{margin-top:14px;padding:12px 13px;border:1px solid var(--line);border-radius:10px}
.indblk:first-child{margin-top:0}
.indhd{font-size:13px;font-weight:600;margin-bottom:9px}
.indblk label{margin-top:11px}
details.adv{border-top:1px solid var(--line);padding-top:12px}
details.adv summary{cursor:pointer;font-weight:600;font-size:13.5px;color:var(--muted)}
details.adv[open] summary{margin-bottom:10px}
details.adv .row{align-items:flex-start;margin-top:8px}
details.adv .row input{margin-top:3px}
.placepick{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.placepick select{border:1px solid var(--line2);border-radius:var(--pill);
  padding:7px 11px;background:var(--surface);font-size:13px;max-width:190px}
.placepick select:disabled{opacity:.45}
.placepick button{border:0;border-radius:var(--pill);padding:8px 16px;cursor:pointer;
  background:var(--ink);color:var(--ink-fg);font-size:13px;font-weight:600}
.placepick button:disabled{opacity:.4;cursor:default}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:11px}
.chips .none{font-size:12px;color:var(--faint)}
.chip2{display:inline-flex;align-items:center;gap:8px;border:1px solid var(--line2);
  border-radius:var(--pill);padding:5px 7px 5px 13px;font-size:12.5px;background:var(--bg)}
.chip2 .path{color:var(--faint)}
.chip2 b{font-weight:620}
.chip2 button{border:0;background:none;cursor:pointer;color:var(--muted);
  font-size:15px;line-height:1;padding:0 4px;border-radius:50%}
.chip2 button:hover{color:var(--bad)}
.row{display:flex;align-items:center;gap:9px;margin-bottom:9px}
.row label{margin:0;font-weight:500;color:var(--fg);font-size:14px}
.note{border-left:3px solid var(--warn);background:var(--warn-soft);
  border-radius:0 7px 7px 0;padding:11px 14px;font-size:13px;margin:14px 0}
.note b{color:var(--fg)}
#msg{position:fixed;left:50%;transform:translateX(-50%);bottom:24px;z-index:40;
  padding:11px 20px;border-radius:9px;font-size:14px;font-weight:500;
  box-shadow:0 4px 16px rgba(16,24,40,.18);max-width:90vw}
#msg.ok{background:var(--good);color:#fff}
#msg.err{background:var(--bad);color:#fff}
#msg.info{background:var(--fg);color:var(--bg)}
section.start{border-color:var(--accent)}
.drop{display:flex;align-items:center;gap:12px;border:1.5px dashed var(--line2);border-radius:10px;
  padding:18px 16px;cursor:pointer;font-size:13.5px;font-weight:400;color:var(--muted);margin:0}
.drop:hover,.drop.over{border-color:var(--accent);background:var(--accent-soft)}
.drop input{position:absolute;width:1px;height:1px;opacity:0}
.drop b{color:var(--accent)}
.parsebar{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.parsebar .sub{margin:0}
#parse_out{border-left:3px solid var(--accent);background:var(--accent-soft);
  border-radius:0 7px 7px 0;padding:11px 14px;font-size:13px}
#parse_out.warn{border-left-color:var(--warn);background:var(--warn-soft)}
#parse_out ul{margin:6px 0 0;padding-left:18px}
.login{max-width:360px;margin:16vh auto;padding:0 22px}
.login input{margin-bottom:10px}
.login button{width:100%;padding:10px;border:0;border-radius:8px;
  background:var(--accent);color:#fff;font-weight:600;cursor:pointer}
@media(max-width:700px){ .grid{grid-template-columns:1fr} main{padding:14px} }
</style></head><body>

<div class="login" id="login" hidden>
  <h1>Job Agent — profile</h1>
  <p style="color:var(--muted);font-size:14px">Paste your dashboard token.</p>
  <input id="tok" type="password" placeholder="Token" autocomplete="current-password">
  <button id="go">Open</button>
  <div style="color:var(--bad);font-size:13.5px;margin-top:10px" id="lerr" hidden></div>
</div>

<div id="app" hidden>
${appbar("config")}

  <main>
    <section class="start">
      <h2 class="ttl">${ico("doc")}<span>Start here: resume and expectations</span></h2>
      <p class="hint">Upload the resume and describe, in plain words, what this person wants.
        Both are read together and every section below is filled in and saved — titles,
        places, skills, exclusions, work authorisation, contact details. Review it, change
        anything, and Save. The nightly run reads this profile directly.</p>
      <div class="grid one">
        <div>
          <label for="f_file">Resume <span class="opt">PDF, DOCX or TXT</span></label>
          <label class="drop" id="drop" for="f_file">
            <input id="f_file" type="file" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain">
            <span id="drop_text"><b>Choose a file</b> or drop it here — it is parsed as soon as it lands.</span>
          </label>
        </div>
        <div><label for="f_expectations">Expectations <span class="opt">plain text, any order</span></label>
          <textarea id="f_expectations" class="prose" rows="7" placeholder="e.g. Looking for Senior Product Designer or Design Lead roles. Open to London, Berlin or fully remote; not interested in agencies or crypto. Expecting 90-110k, 60-day notice. UK citizen, would need a visa for Germany. Prefer health-tech, 200-5,000 people; would love a product-led scale-up."></textarea></div>
        <div class="parsebar">
          <button type="button" class="save" id="parse_btn">Parse again</button>
          <span class="sub" id="parse_status">Re-reads the resume text below with the current expectations.</span>
        </div>
        <div id="parse_out" hidden></div>
      </div>
    </section>

    <section>
      <h2 class="ttl">${ico("user")}<span>Identity</span></h2>
      <p class="hint">What gets typed into an application form.</p>
      <div class="grid">
        <div><label for="f_name">Full name</label><input id="f_name" type="text"></div>
        <div><label for="f_email">Email</label><input id="f_email" type="email"></div>
        <div><label for="f_phone">Phone <span class="opt">include the country code</span></label><input id="f_phone" type="text" placeholder="+1 555 010 0000"></div>
        <div><label for="f_location">Location</label><input id="f_location" type="text" placeholder="City, State, Country">
          <div class="sub">The country is read from the last comma-separated part.</div></div>
        <div><label for="f_linkedin">LinkedIn <span class="opt">optional</span></label><input id="f_linkedin" type="url"></div>
        <div><label for="f_github">GitHub <span class="opt">optional</span></label><input id="f_github" type="url"></div>
        <div><label for="f_portfolio">Portfolio <span class="opt">optional</span></label><input id="f_portfolio" type="url"></div>
      </div>
    </section>

    <section>
      <h2 class="ttl">${ico("bag")}<span>What you want</span></h2>
      <p class="hint">This drives ranking. One title per line — matching is order-sensitive, so list both “Senior Data Engineer” and “Data Engineer, Senior” if you want both.</p>
      <div class="grid one">
        <div><label for="f_primary">Primary titles <span class="opt">+0.25 to the score</span></label>
          <textarea id="f_primary" rows="6"></textarea></div>
        <div><label for="f_fallback">Fallback titles <span class="opt">+0.12</span></label>
          <textarea id="f_fallback" rows="6"></textarea></div>
        <div>
          <label>Where you will work</label>
          <div class="sub" style="margin:0 0 9px">Narrow as far as you like and press Add:
            a continent, or one city, or both. A place means itself and everything under it,
            until you add something under it — Europe is all of Europe, Europe plus Germany
            is Germany. Add nothing and everywhere counts, and nowhere is marked down.
            Somewhere you can already work skips the sponsorship penalty entirely.</div>
          <div class="placepick" id="f_placepick"></div>
          <div class="chips" id="f_places"></div>
        </div>
        <div class="row"><input type="checkbox" id="f_remote"><label for="f_remote">Remote roles count, even when no region is named</label></div>
        <div><label for="f_seniority">Seniority</label><input id="f_seniority" type="text"></div>
        <div><label for="f_notes">Notes for the matcher <span class="opt">feeds the query vector</span></label>
          <textarea id="f_notes" class="prose" rows="3"></textarea></div>
        <div><label for="f_stack">Skills and stack <span class="opt">one per line</span></label>
          <textarea id="f_stack" rows="5"></textarea></div>
        <details class="adv"><summary>Advanced</summary>
          <div><label>Posting languages</label>
            <div class="row"><input type="radio" name="f_langs" id="f_langs_any" value="any"><label for="f_langs_any"><b>Any language</b> (recommended): a posting in German, French, Japanese and so on is matched against your resume too.</label></div>
            <div class="row"><input type="radio" name="f_langs" id="f_langs_en" value="english"><label for="f_langs_en"><b>English only</b>: ranks about twice as fast, but postings in other languages rarely reach your shortlist.</label></div>
            <div class="sub">After a change, the next nightly run re-reads every saved posting once, which takes a few extra minutes.</div>
          </div>
        </details>
      </div>
    </section>

    <section>
      <h2 class="ttl">${ico("bag")}<span>Industries</span></h2>
      <p class="hint">Tick the sectors you are targeting, then the sub-sectors inside them.
        Every role is tagged with what its employer was detected as, so you can filter the
        tracker by it and see it in the digest. A targeted sector is also worth a small
        bonus to the score — a matched sub-sector a slightly larger one. Nothing is ever
        penalised for being outside your list: most employers never say what sector they
        are in, so an untagged one means unknown, not wrong.</p>
      <div class="grid one">
        <div>
          <label>Target industries</label>
          <div class="checks" id="f_industries"></div>
          <div class="sub">Detection reads the company name first, then how the employer
            describes its own business in the opening of a posting. Sub-sectors of an
            unticked industry are not saved.</div>
        </div>
        <div id="f_industry_companies"></div>
      </div>
    </section>

    <section>
      <h2 class="ttl">${ico("bag")}<span>Employers</span></h2>
      <p class="hint">Which companies' career boards to watch. The parser fills both lists from the resume and
        expectations; <b>npm run discover-companies</b> (or the weekly workflow) finds each one's live board.
        The Workable searches need no list: they run on the titles above.</p>
      <div class="grid">
        <div><label for="f_target_companies">Named by the candidate <span class="opt">one per line</span></label>
          <textarea id="f_target_companies" rows="8"></textarea></div>
        <div><label for="f_suggested_companies">Suggested by the parser <span class="opt">one per line</span></label>
          <textarea id="f_suggested_companies" rows="8"></textarea></div>
      </div>
    </section>

    <section>
      <h2 class="ttl">${ico("ban")}<span>Exclusions</span></h2>
      <p class="hint">Matched as whole words, case-insensitively. One per line.</p>
      <div class="grid">
        <div><label for="f_ex_titles">Titles to exclude</label><textarea id="f_ex_titles" rows="8"></textarea></div>
        <div><label for="f_ex_companies">Companies to exclude</label><textarea id="f_ex_companies" rows="8"></textarea></div>
      </div>
    </section>

    <section>
      <h2 class="ttl">${ico("chat")}<span>Application answers</span></h2>
      <p class="hint">Used by prefill, and some of it by ranking — a posting that rules out sponsorship is penalised when you need it.</p>
      <div class="grid">
        <div><label for="f_current_company">Current company</label><input id="f_current_company" type="text"></div>
        <div><label for="f_current_title">Current title</label><input id="f_current_title" type="text"></div>
        <div><label for="f_notice">Notice period</label><input id="f_notice" type="text" placeholder="30 days"></div>
        <div><label for="f_heard">How did you hear about us</label><input id="f_heard" type="text"></div>
        <div><label for="f_salary">Salary expectation</label><input id="f_salary" type="text"></div>
        <div><label for="f_countries">Countries you can already work in <span class="opt">one per line</span></label>
          <textarea id="f_countries" rows="3"></textarea></div>
        <div class="grid one" style="grid-column:1/-1">
          <div><label for="f_workauth">Work authorisation, in words</label>
            <textarea id="f_workauth" class="prose" rows="2"></textarea></div>
        </div>
      </div>
      <div style="margin-top:14px">
        <div class="row"><input type="checkbox" id="f_sponsor"><label for="f_sponsor">I need visa sponsorship outside those countries</label></div>
        <div class="row"><input type="checkbox" id="f_relocate"><label for="f_relocate">Willing to relocate</label></div>
        <div class="row"><input type="checkbox" id="f_hybrid"><label for="f_hybrid">Willing to work hybrid / in-office</label></div>
      </div>
    </section>

    <section>
      <h2 class="ttl">${ico("id")}<span>Voluntary demographics</span></h2>
      <p class="hint">Only used on diversity questions. Turn sharing off and every one of them answers “I do not wish to answer”.</p>
      <div class="row"><input type="checkbox" id="f_share"><label for="f_share">Share these on application forms</label></div>
      <div class="grid" id="demo_fields">
        <div><label for="f_gender">Gender</label><input id="f_gender" type="text"></div>
        <div><label for="f_nationality">Nationality</label><input id="f_nationality" type="text"></div>
        <div><label for="f_ethnicity">Ethnicity</label><input id="f_ethnicity" type="text"></div>
        <div><label for="f_ethnicity_uk">Ethnicity (UK forms)</label><input id="f_ethnicity_uk" type="text"></div>
        <div><label for="f_veteran">Veteran status</label><input id="f_veteran" type="text"></div>
        <div><label for="f_disability">Disability</label><input id="f_disability" type="text"></div>
      </div>
    </section>

    <section>
      <h2 class="ttl">${ico("doc")}<span>Resume</span></h2>
      <p class="hint">Plain text, used to build the query vector that ranks every posting. This is the single biggest influence on what you get shown.</p>
      <div><label for="f_resume_text">Resume text</label>
        <textarea id="f_resume_text" class="prose" rows="14"></textarea>
        <div class="sub" id="resume_len"></div></div>
    </section>
  </main>
</div>

<div id="msg" hidden></div>

<script>
${PLACE_JS}
${INDUSTRY_JS}
${THEME_JS}
${AVATAR_JS}
const KEY=TOKEN_KEY;
// npm run setup opens /config#token=...: the fragment never reaches the server.
const hashToken=new URLSearchParams(location.hash.slice(1)).get('token');
if(hashToken){localStorage.setItem(KEY,hashToken);history.replaceState(null,'',location.pathname+location.search);}
let token=localStorage.getItem(KEY)||'';
let profile=null;
const $=(id)=>document.getElementById(id);

function toast(text,cls='info',ms=3200){
  const m=$('msg'); m.textContent=text; m.className=cls; m.hidden=false;
  clearTimeout(toast._t); toast._t=setTimeout(()=>{m.hidden=true},ms);
}
async function api(path,opts={}){
  const r=await fetch(path,{...opts,headers:{'content-type':'application/json',
    authorization:'Bearer '+token,...(opts.headers||{})}});
  if(r.status===401){localStorage.removeItem(KEY);token='';boot();throw new Error('unauthorised');}
  const body=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(body.error||('HTTP '+r.status));
  return body;
}

/* A textarea of one-per-line values <-> an array, blanks dropped. */
const toLines=(a)=>(a||[]).join('\n');
const fromLines=(s)=>s.split('\n').map(x=>x.trim()).filter(Boolean);

/* Five levels, and a wall of checkboxes does not survive that many. The
 * picker is five dependent dropdowns plus Add: narrow as far as you mean to
 * go, press Add, and the choice becomes a chip showing its full path. Each
 * select offers only what sits under the one before it, so finding a city
 * is five short lists rather than one long one.
 *
 * What is stored is a flat list of keys at any mix of levels, because the
 * ranker's rule is per key, not per level: a place means itself and
 * everything under it until something under it is also picked.
 */
let places=[];
const pLabel=(k)=>(PLACES[k]||[k])[0];
const pLevel=(k)=>(PLACES[k]||[,''])[1];
const pParent=(k)=>(PLACES[k]||[,,null])[2]||null;
const pPath=(k)=>{const out=[];for(let x=k;x;x=pParent(x))out.unshift(x);return out;};
const childrenOf=(parent)=>Object.keys(PLACES)
  .filter(k=>(pParent(k)||null)===(parent||null))
  .sort((a,b)=>pLabel(a).localeCompare(pLabel(b)));

function paintPicker(){
  // Each level lists what sits under the level above. A level with nothing
  // under it is disabled rather than hidden, so the ladder stays the same
  // shape as you move through it -- most countries have no states.
  const chosen={};
  for(const lv of LEVELS){
    const sel=document.getElementById('pick_'+lv);
    if(sel) chosen[lv]=sel.value;
  }
  let parent=null, html='';
  for(const lv of LEVELS){
    const opts=childrenOf(parent).filter(k=>pLevel(k)===lv);
    // A country with no states must not break the chain to its cities.
    const skip=!opts.length&&parent;
    const value=opts.includes(chosen[lv])?chosen[lv]:'';
    html+='<select id="pick_'+lv+'"'+(opts.length?'':' disabled')+'>'
      +'<option value="">'+esc(LEVEL_LABEL[lv])+(opts.length?'':' — none')+'</option>'
      +opts.map(k=>'<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'
        +esc(pLabel(k))+'</option>').join('')+'</select>';
    if(value) parent=value; else if(!skip) break;
  }
  html+='<button id="pick_add" type="button">Add</button>';
  $('f_placepick').innerHTML=html;
  for(const lv of LEVELS){
    const sel=document.getElementById('pick_'+lv);
    if(sel) sel.onchange=paintPicker;
  }
  const deepest=[...LEVELS].reverse()
    .map(lv=>document.getElementById('pick_'+lv)?.value).find(Boolean);
  const add=document.getElementById('pick_add');
  add.disabled=!deepest||places.includes(deepest);
  add.onclick=()=>{ if(deepest&&!places.includes(deepest)){ places.push(deepest); paintPlaces(); } };
}

function paintPlaces(){
  $('f_places').innerHTML=places.length
    ? places.map(k=>{
        const path=pPath(k);
        const lead=path.slice(0,-1).map(pLabel).join(' \u203a ');
        return '<span class="chip2">'+(lead?'<span class="path">'+esc(lead)+' \u203a </span>':'')
          +'<b>'+esc(pLabel(k))+'</b>'
          +'<button type="button" data-k="'+esc(k)+'" title="Remove">\u00d7</button></span>';
      }).join('')
    : '<span class="none">Nowhere picked, so everywhere counts and nothing is marked down.</span>';
  $('f_places').querySelectorAll('button[data-k]').forEach(b=>{
    b.onclick=()=>{ places=places.filter(k=>k!==b.dataset.k); paintPlaces(); };
  });
  paintPicker();
}

/* The older profile shape was three flat lists meaning a plain union, so
 * "europe and nordics" was all of Europe. Folding them keeps that: a key
 * that sits under another in the same list is dropped. */
function loadPlaces(w){
  if(Array.isArray(w.places)) places=[...new Set(w.places.map(resolvePlace))].filter(k=>PLACES[k]);
  else{
    const legacy=[...new Set([...(w.regions||[]),...(w.countries||[]),...(w.cities||[])]
      .map(resolvePlace))].filter(k=>PLACES[k]);
    places=legacy.filter(k=>!legacy.some(o=>o!==k&&pPath(k).includes(o)));
  }
  paintPlaces();
}

function paintIndustries(selected,companies,subs){
  $('f_industries').innerHTML=INDUSTRIES.map(i=>
    '<label class="chk'+(selected.includes(i.key)?' on':'')+'" data-r="'+i.key+'">'
    +'<input type="checkbox" '+(selected.includes(i.key)?'checked':'')+'>'
    +esc(i.label)+'</label>').join('');
  $('f_industries').querySelectorAll('.chk').forEach(el=>{
    el.querySelector('input').onchange=(e)=>{
      el.classList.toggle('on',e.target.checked);
      // Re-read what is typed and ticked before repainting, or ticking a
      // second industry would wipe the list you just entered for the first.
      paintIndustryDetail(pickedIndustries(),collectIndustryCompanies(),pickedSubIndustries());
    };
  });
  paintIndustryDetail(selected,companies||{},subs||[]);
}
const pickedIndustries=()=>[...$('f_industries').querySelectorAll('.chk')]
  .filter(el=>el.querySelector('input').checked).map(el=>el.dataset.r);
const pickedSubIndustries=()=>[...$('f_industry_companies').querySelectorAll('.chk[data-s]')]
  .filter(el=>el.querySelector('input').checked).map(el=>el.dataset.s);

/**
 * One block per selected industry: its sub-sectors, and a company list for
 * employers whose name and boilerplate give nothing away -- Stripe and Adyen
 * never say "bank". An entry in that list always beats detection.
 *
 * Sub-sectors live here rather than in the row above because a sub-sector
 * without its industry means nothing: picking one is a refinement of a choice
 * already made, not a choice of its own.
 */
function paintIndustryDetail(selected,companies,subs){
  const find=(k)=>INDUSTRIES.find(i=>i.key===k)||{key:k,label:k,subs:[]};
  // A company list per sector AND per ticked sub-sector, because that is what
  // the ranker reads: a name listed under a sub-sector is tagged with both
  // levels, one listed under the sector with the sector alone.
  const list=(k,label)=>'<label for="ic_'+esc(k)+'">Known '+esc(label)
    +' employers <span class="opt">one per line</span></label>'
    +'<textarea id="ic_'+esc(k)+'" data-k="'+esc(k)+'" rows="4">'
    +esc((companies[k]||[]).join('\n'))+'</textarea>';
  $('f_industry_companies').innerHTML=selected.length
    ? selected.map(k=>{const i=find(k);return '<div class="indblk">'
        +'<div class="indhd">'+esc(i.label)+'</div>'
        +((i.subs||[]).length
          ? '<div class="checks">'+i.subs.map(s=>
              '<label class="chk sm'+(subs.includes(s.key)?' on':'')+'" data-s="'+esc(s.key)+'">'
              +'<input type="checkbox" '+(subs.includes(s.key)?'checked':'')+'>'
              +esc(s.label)+'</label>').join('')+'</div>'
          : '')
        +list(k,i.label)
        +(i.subs||[]).filter(s=>subs.includes(s.key)).map(s=>list(s.key,s.label)).join('')
        +'</div>';}).join('')
    : '<div class="sub">Pick an industry above to choose its sub-sectors and list the'
      +' employers it should always include.</div>';
  $('f_industry_companies').querySelectorAll('.chk[data-s]').forEach(el=>{
    el.querySelector('input').onchange=(e)=>{
      el.classList.toggle('on',e.target.checked);
      // Ticking a sub-sector adds its company list, so repaint -- reading
      // what is already typed first, exactly as the industry row does.
      paintIndustryDetail(pickedIndustries(),collectIndustryCompanies(),pickedSubIndustries());
    };
  });
}
const collectIndustryCompanies=()=>Object.fromEntries(
  [...$('f_industry_companies').querySelectorAll('textarea')]
    .map(el=>[el.dataset.k,fromLines(el.value)]).filter(([,v])=>v.length));

function fill(p){
  const id=p.identity||{}, w=p.want||{}, t=w.titles||{}, a=p.answers||{}, d=p.demographics||{}, ex=p.exclude||{};
  $('f_name').value=id.name||''; $('f_email').value=id.email||'';
  $('f_phone').value=id.phone||''; $('f_location').value=id.location||'';
  $('f_linkedin').value=id.linkedin||''; $('f_github').value=id.github||'';
  $('f_portfolio').value=id.portfolio||'';

  // titles may be a flat array in an older profile.
  const primary=Array.isArray(t)?t:(t.primary||[]);
  $('f_primary').value=toLines(primary);
  $('f_fallback').value=toLines(Array.isArray(t)?[]:(t.fallback||[]));
  loadPlaces(w);
  $('f_remote').checked=w.remote_ok!==false;
  $('f_seniority').value=w.seniority||''; $('f_notes').value=w.notes||'';
  $('f_stack').value=toLines(w.stack);
  $(w.posting_languages==='english'?'f_langs_en':'f_langs_any').checked=true;
  $('f_target_companies').value=toLines(w.target_companies);
  $('f_suggested_companies').value=toLines(w.suggested_companies);
  paintIndustries(w.industries||[],w.industry_companies||{},w.sub_industries||[]);

  $('f_ex_titles').value=toLines(ex.titles); $('f_ex_companies').value=toLines(ex.companies);

  $('f_current_company').value=a.current_company||''; $('f_current_title').value=a.current_title||'';
  $('f_notice').value=a.notice_period||''; $('f_heard').value=a.how_did_you_hear||'';
  $('f_salary').value=a.salary_expectation||''; $('f_countries').value=toLines(a.authorized_countries);
  $('f_workauth').value=a.work_authorization||'';
  $('f_sponsor').checked=Boolean(a.needs_sponsorship);
  $('f_relocate').checked=Boolean(a.willing_to_relocate);
  $('f_hybrid').checked=Boolean(a.hybrid_ok);

  $('f_share').checked=Boolean(d.share);
  $('f_gender').value=d.gender||''; $('f_nationality').value=d.nationality||'';
  $('f_ethnicity').value=d.ethnicity||''; $('f_ethnicity_uk').value=d.ethnicity_uk||'';
  $('f_veteran').value=d.veteran_status||''; $('f_disability').value=d.disability||'';

  $('f_resume_text').value=p.resume_text||'';
  $('f_expectations').value=p.expectations||'';
  resumeLen();
  demoToggle();
}

function collect(){
  // Spread the loaded profile first: fields this page does not expose
  // (resume_file, conditional titles, _comment) must survive a save.
  const p=JSON.parse(JSON.stringify(profile||{}));
  p.identity={...(p.identity||{}),
    name:$('f_name').value.trim(), email:$('f_email').value.trim(),
    phone:$('f_phone').value.trim(), location:$('f_location').value.trim(),
    linkedin:$('f_linkedin').value.trim(), github:$('f_github').value.trim(),
    portfolio:$('f_portfolio').value.trim()};

  p.want={...(p.want||{})};
  const keepConditional=(p.want.titles&&!Array.isArray(p.want.titles))?p.want.titles.conditional:undefined;
  p.want.titles={primary:fromLines($('f_primary').value),
    fallback:fromLines($('f_fallback').value),
    ...(keepConditional?{conditional:keepConditional}:{})};
  p.want.places=places;
  // The three lists this replaced would otherwise sit there contradicting it.
  delete p.want.regions; delete p.want.countries; delete p.want.cities;
  p.want.remote_ok=$('f_remote').checked;
  p.want.seniority=$('f_seniority').value.trim();
  p.want.notes=$('f_notes').value.trim();
  p.want.stack=fromLines($('f_stack').value);
  p.want.posting_languages=$('f_langs_en').checked?'english':'any';
  p.want.target_companies=fromLines($('f_target_companies').value);
  p.want.suggested_companies=fromLines($('f_suggested_companies').value);
  p.want.industries=pickedIndustries();
  p.want.sub_industries=pickedSubIndustries();
  p.want.industry_companies=collectIndustryCompanies();

  p.exclude={...(p.exclude||{}),
    titles:fromLines($('f_ex_titles').value), companies:fromLines($('f_ex_companies').value)};

  p.answers={...(p.answers||{}),
    current_company:$('f_current_company').value.trim(),
    current_title:$('f_current_title').value.trim(),
    notice_period:$('f_notice').value.trim(),
    how_did_you_hear:$('f_heard').value.trim(),
    salary_expectation:$('f_salary').value.trim(),
    authorized_countries:fromLines($('f_countries').value),
    work_authorization:$('f_workauth').value.trim(),
    needs_sponsorship:$('f_sponsor').checked,
    willing_to_relocate:$('f_relocate').checked,
    hybrid_ok:$('f_hybrid').checked};

  p.demographics={...(p.demographics||{}),
    share:$('f_share').checked,
    gender:$('f_gender').value.trim(), nationality:$('f_nationality').value.trim(),
    ethnicity:$('f_ethnicity').value.trim(), ethnicity_uk:$('f_ethnicity_uk').value.trim(),
    veteran_status:$('f_veteran').value.trim(), disability:$('f_disability').value.trim()};

  p.resume_text=$('f_resume_text').value;
  p.expectations=$('f_expectations').value.trim();
  return p;
}

/* ---- resume upload + parse ------------------------------------------
 * PDF goes to the Worker as base64 and Gemini reads it natively. DOCX is a
 * zip Gemini will not take, so word/document.xml is pulled out here with the
 * browser's own DecompressionStream -- no library -- and sent as text. */
const b64=(buf)=>{let s='';const u=new Uint8Array(buf);
  for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));
  return btoa(s);};

async function unzipEntry(buf,name){
  const v=new DataView(buf), u8=new Uint8Array(buf);
  let eocd=-1;
  for(let i=u8.length-22;i>=Math.max(0,u8.length-66000);i--){ if(v.getUint32(i,true)===0x06054b50){eocd=i;break;} }
  if(eocd<0)throw new Error('not a valid .docx (zip directory missing)');
  let p=v.getUint32(eocd+16,true); const n=v.getUint16(eocd+10,true);
  const dec=new TextDecoder();
  for(let k=0;k<n;k++){
    const method=v.getUint16(p+10,true), size=v.getUint32(p+20,true);
    const nl=v.getUint16(p+28,true), xl=v.getUint16(p+30,true), cl=v.getUint16(p+32,true);
    const off=v.getUint32(p+42,true);
    const fname=dec.decode(u8.subarray(p+46,p+46+nl));
    if(fname===name){
      const start=off+30+v.getUint16(off+26,true)+v.getUint16(off+28,true);
      const data=u8.subarray(start,start+size);
      if(method===0)return dec.decode(data);
      if(method!==8)throw new Error('unsupported .docx compression');
      const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(stream).text();
    }
    p+=46+nl+xl+cl;
  }
  throw new Error('no document text in this .docx');
}

function docxText(xml){
  const ent={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
  return xml.replace(/<w:tab\/>/g,'\t').replace(/<w:br[^>]*\/>/g,'\n')
    .replace(/<\/w:p>/g,'\n').replace(/<[^>]+>/g,'')
    .replace(/&(amp|lt|gt|quot|apos);/g,(m,k)=>ent[k])
    .replace(/&#(x?)([0-9a-f]+);/gi,(m,x,d)=>String.fromCodePoint(parseInt(d,x?16:10)))
    .replace(/\n{3,}/g,'\n\n').trim();
}

async function readResumeFile(f){
  const name=f.name.toLowerCase();
  if(f.size>8*1024*1024)throw new Error('That file is over 8 MB.');
  if(name.endsWith('.pdf')||f.type==='application/pdf')
    return {file:{mime:'application/pdf',name:f.name,data:b64(await f.arrayBuffer())}};
  if(name.endsWith('.docx'))
    return {resume_text:docxText(await unzipEntry(await f.arrayBuffer(),'word/document.xml'))};
  if(name.endsWith('.doc'))throw new Error('Old .doc files cannot be read — save it as .docx or PDF.');
  return {resume_text:await f.text()};
}

let parsing=false;
async function runParse(payload,label){
  if(parsing)return; parsing=true;
  const btn=$('parse_btn'), st=$('parse_status'), out=$('parse_out');
  btn.disabled=true; out.hidden=true;
  st.textContent='Reading '+label+'… this takes 10–40 seconds.';
  try{
    const d=await api('/api/parse',{method:'POST',body:JSON.stringify({
      ...payload, expectations:$('f_expectations').value.trim(), base:collect()})});
    profile=d.profile; fill(profile); setInitials((profile.identity||{}).name||'');
    if(d.saved) stamp(d.updatedAt);
    const p=profile, w=p.want||{}, t=w.titles||{};
    const facts=[
      ['Name',(p.identity||{}).name],
      ['Target titles',(t.primary||[]).slice(0,4).join(', ')],
      ['Places',(w.places||[]).map(pLabel).join(', ')||'anywhere'],
      ['Skills',(w.stack||[]).length+' listed'],
      ['Employers to watch',((w.target_companies||[]).length+(w.suggested_companies||[]).length)+' listed'],
      ['Excluded titles',(p.exclude?.titles||[]).length+' listed'],
      ['Sponsorship',p.answers?.needs_sponsorship?'needed outside '+((p.answers.authorized_countries||[]).join(', ')||'—'):'not needed'],
    ].filter(([,v])=>v);
    out.className=d.saved?'':'warn';
    out.innerHTML=(d.saved?'<b>Parsed and saved.</b> Review the sections below; Save again after any change.'
        :'<b>Parsed, but not saved yet</b> — fix these, then press Save:<ul>'
          +(d.problems||[]).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>')
      +'<ul>'+facts.map(([k,v])=>'<li><b>'+esc(k)+':</b> '+esc(v)+'</li>').join('')+'</ul>'
      +(d.provider==='groq'?'<div class="sub">Read by the Groq backup (Gemini was busy or not set up).'
        +' Worth a careful look; Parse again later to have Gemini read it.</div>':'');
    out.hidden=false;
    st.textContent='Re-reads the resume text below with the current expectations.';
    toast(d.saved?'Profile filled from the resume and saved.':'Profile filled — a few fields need you.',d.saved?'ok':'info',5000);
  }catch(e){ st.textContent='Parse failed: '+e.message; toast(e.message,'err',8000); }
  finally{ btn.disabled=false; parsing=false; }
}

async function onFile(f){
  if(!f)return;
  $('drop_text').innerHTML='<b>'+esc(f.name)+'</b> — reading…';
  try{ await runParse(await readResumeFile(f),f.name); }
  catch(e){ toast(e.message,'err',8000); $('parse_status').textContent=e.message; }
  finally{ $('drop_text').innerHTML='<b>'+esc(f.name)+'</b> — choose another file to replace it.'; $('f_file').value=''; }
}
$('f_file').addEventListener('change',e=>onFile(e.target.files[0]));
['dragenter','dragover'].forEach(ev=>$('drop').addEventListener(ev,e=>{e.preventDefault();$('drop').classList.add('over');}));
['dragleave','drop'].forEach(ev=>$('drop').addEventListener(ev,e=>{e.preventDefault();$('drop').classList.remove('over');}));
$('drop').addEventListener('drop',e=>onFile(e.dataTransfer.files[0]));
$('parse_btn').addEventListener('click',()=>{
  const text=$('f_resume_text').value.trim(), exp=$('f_expectations').value.trim();
  if(!text&&!exp){ toast('Upload a resume first, or write some expectations.','err'); return; }
  runParse({resume_text:text},text?'the resume text':'the expectations');
});

function resumeLen(){
  const n=$('f_resume_text').value.trim().length;
  $('resume_len').textContent=n?n.toLocaleString()+' characters'
    +(n<400?' — short. Ranking quality depends on this.':''):'Empty — ranking falls back to the fields above.';
}
function demoToggle(){
  const on=$('f_share').checked;
  $('demo_fields').style.opacity=on?'1':'.45';
  $('demo_fields').querySelectorAll('input').forEach(i=>{i.disabled=!on});
}

$('f_resume_text').addEventListener('input',resumeLen);
$('f_share').addEventListener('change',demoToggle);

async function doSave(){
  const btn=$('save'); btn.disabled=true; btn.textContent='Saving…';
  try{
    const out=await api('/api/config',{method:'PUT',body:JSON.stringify({profile:collect()})});
    profile=collect();
    stamp(out.updatedAt);
    toast("Saved. Tonight's run will use it.",'ok',6000);
  }catch(e){ toast(e.message,'err',8000); }
  finally{ btn.disabled=false; btn.textContent='Save'; }
}

function stamp(iso){
  $('stamp').textContent=iso?'saved '+new Date(iso).toLocaleString():'never saved here';
}

async function load(){
  const d=await api('/api/config');
  if(!d.profile){
    toast('No profile on the dashboard yet — run npm run sync to upload the one on your machine.','err',9000);
    profile={}; fill({}); stamp(null); return;
  }
  profile=d.profile; fill(profile); stamp(d.updatedAt);
  setInitials((profile.identity||{}).name||'');
}
function mountExtras(){
  // The bar's slot was renamed when appbar() replaced nav(); this kept
  // looking for the old id, so mountExtras() bailed, the page shipped with no
  // Save button at all, and stamp() then threw on the missing #stamp.
  const slot=document.getElementById('bar-extra');
  if(!slot||slot.dataset.ready)return;
  slot.dataset.ready='1';
  slot.outerHTML='<span class="stamp" id="stamp"></span>'
    +'<button class="save" id="save">Save</button>';
  document.getElementById('save').onclick=doSave;
}
function boot(){
  const ok=Boolean(token);
  $('login').hidden=ok; $('app').hidden=!ok;
  if(ok){ mountExtras(); wireTheme(); wireAvatar(()=>{localStorage.removeItem(TOKEN_KEY);token="";boot();}); load().catch(e=>toast(e.message,'err',8000)); }
}
$('go').onclick=async()=>{
  token=$('tok').value.trim(); if(!token)return;
  try{ await api('/api/config'); localStorage.setItem(KEY,token); $('lerr').hidden=true; boot(); }
  catch(e){ $('lerr').textContent='That token was rejected.'; $('lerr').hidden=false; }
};
$('tok').addEventListener('keydown',e=>{if(e.key==='Enter')$('go').click()});
boot();
</script></body></html>`;
