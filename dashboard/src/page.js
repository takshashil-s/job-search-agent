import { INDUSTRIES, PLACES } from '../../src/lib/match.js';

// key -> label, serialised into the page so the filter and the chips read
// from the same catalogue the ranker tagged the roles with.
const INDUSTRY_LABEL_JS = `const INDUSTRY_LABEL=${JSON.stringify(
  Object.fromEntries(Object.entries(INDUSTRIES).map(([k, v]) => [k, v.label])))};
// label + parent for every place, at every level, in one table: the five
// filters all read from it, and a key's parent is what lets one narrow the
// next. 'remote' and 'other' are not places, but a role can carry them.
const PLACE=${JSON.stringify({
    ...Object.fromEntries(Object.entries(PLACES)
      .map(([k, v]) => [k, [v.label, v.parent]])),
    remote: ['Remote, region unstated', null],
    other: ['Elsewhere', null],
  })};
const plabel=(k)=>(PLACE[k]||[k])[0];
const pparent=(k)=>(PLACE[k]||[])[1]||null;
const ppath=(k)=>{const out=[];for(let x=k;x;x=pparent(x))out.push(x);return out;};
/* Which filters a change invalidates. Picking a continent cannot leave a
   city from another one still filtering, so this is a list per level. */
const BELOW={continent:['region','country','city'],
  region:['country','city'],country:['city'],
  industry:['subind']};
const ABOVE=(dim)=>Object.keys(BELOW).filter(k=>BELOW[k].includes(dim));
const SUB_LABEL=${JSON.stringify(Object.fromEntries(
    Object.values(INDUSTRIES).flatMap((v) => Object.entries(v.sub ?? {})
      .map(([k, s]) => [k, s.label]))))};
const SUB_INDUSTRY=${JSON.stringify(Object.fromEntries(Object.entries(INDUSTRIES)
    .flatMap(([ik, v]) => Object.keys(v.sub ?? {}).map((sk) => [sk, ik]))))};`;
import { TOKENS, BASE, appbar, THEME_JS, AVATAR_JS, ICONS_JS, ico, FAVICON } from './shell.js';
import { FIT_JS, FIT_OPS } from './fit-filter.js';

/**
 * The tracker.
 *
 * All filtering, sorting and searching happens in the browser against one
 * payload — a few hundred roles is nothing to recompute, and it keeps the
 * Worker to a handful of routes.
 *
 * Two things shape the interaction. Marking a role is the only thing done
 * dozens of times here, so it is one click, optimistic, and undoable: a
 * misclick that silently hides a good role is the worst outcome this page
 * can produce. And the keyboard path exists because clearing an inbox of
 * thirty is a rhythm, not thirty separate decisions.
 */
export const PAGE = String.raw`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Job tracker</title>
${FAVICON}
<style>
${TOKENS}
${BASE}

/* ---------- overview card ---------- */
/* .panel, never .card: this page redefines .card as the role row, which is
   a four-column grid, and the overview laid itself out as one. */
.ov{padding:15px 17px 16px;margin-bottom:14px}
/* The bar slot holds two controls; as a bare inline span they wrapped. */
#bar-extra{display:flex;align-items:center;gap:8px;flex:none}
.ovhead{display:flex;align-items:center;gap:10px;margin-bottom:12px}
.ovhead h2{font-size:15px;font-weight:660}
.ovhead .synced{margin-left:auto;font-size:12.5px;color:var(--faint)}
/* Each tile is a raised card on the panel's own white, the way the reference
   frames its headline numbers: the border carries the shape, the shadow the
   lift. */
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.stat{background:var(--surface);border:1px solid var(--glass-line);border-radius:var(--r-sm);
  padding:13px 15px;box-shadow:var(--shadow-tile);
  display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.stat .v{font-size:27px;font-weight:700;letter-spacing:-.035em;line-height:1.15;
  font-variant-numeric:tabular-nums}
.stat .k{font-size:12px;color:var(--muted);margin-top:2px}

/* ---------- tabs + filters ---------- */
.tabs{display:inline-flex;gap:4px;overflow-x:auto;scrollbar-width:none;max-width:100%;
  background:var(--bg);border-radius:var(--pill);padding:4px}
.tabs::-webkit-scrollbar{display:none}
.tab{display:inline-flex;align-items:center;gap:7px;border:1px solid transparent;
  background:none;border-radius:var(--pill);padding:7px 13px;
  color:var(--muted);cursor:pointer;white-space:nowrap;font-size:13.5px;
  transition:background .12s,color .12s}
.tab:hover{color:var(--fg)}
.tab .n{font-size:11.5px;background:var(--surface);border-radius:var(--pill);
  padding:1px 7px;color:var(--faint);font-variant-numeric:tabular-nums}
/* One hue per state, the same map the donut uses: blue applied, green
   interviewing, pink offers, orange closed, red rejected. Inbox and All are
   aggregates and stay neutral. The label is always there beside it. */
.tab .ic14{color:var(--tone,var(--faint))}
.tab.k1{--tone:var(--s1-ink)} .tab.k2{--tone:var(--s2-ink)}
.tab.k3{--tone:var(--s3-ink)} .tab.k4{--tone:var(--s4-ink)}
.tab.kbad{--tone:var(--bad)}
.tab[aria-selected="true"]{background:var(--surface);border-color:var(--line);
  color:var(--fg);font-weight:640;box-shadow:var(--shadow)}
.tab[aria-selected="true"] .n{background:var(--accent-soft);color:var(--accent)}
/* The filters used to float between the tabs and the list with nothing
   around them, which read as page furniture rather than a control surface. */
.filterbar{background:var(--bg);border:1px solid var(--line);border-radius:var(--r);
  padding:11px 13px 9px;margin:12px 0 14px;transition:border-color .15s,box-shadow .15s}
.filterbar.on{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.filters{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.filterbar .hint{margin:9px 0 0}
kbd{font:11.5px ui-monospace,monospace;border:1px solid var(--line2);border-bottom-width:2px;
  border-radius:5px;padding:1px 5px;background:var(--bg);color:var(--muted)}
.ctl{display:inline-flex;align-items:center;gap:7px;padding:8px 13px;border:1px solid var(--line);
  border-radius:var(--pill);background:var(--surface);cursor:pointer;color:var(--muted);
  font-size:13px;white-space:nowrap;transition:all .12s}
.ctl:hover{color:var(--fg);border-color:var(--line2)}
.ctl svg{width:14px;height:14px;fill:currentColor;flex:none}
.ctl[aria-pressed="true"]{border-color:var(--accent);color:var(--accent);
  background:var(--accent-soft);font-weight:620}
.ctl select{border:0;background:none;padding:0;cursor:pointer;color:inherit;font-size:13px}
.ctl select:focus{outline:none}
.fitf input{width:52px;border:0;border-bottom:1px solid var(--line2);background:none;color:var(--fg);
  font-size:13px;padding:0 2px;-moz-appearance:textfield}
.fitf input:focus{outline:none;border-bottom-color:var(--accent)}
.fitf input::-webkit-outer-spin-button,.fitf input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.hint{color:var(--muted);font-size:12.5px;margin:0 0 12px;display:flex;align-items:center;gap:7px;flex-wrap:wrap}

/* Two grouped filters instead of seven loose ones. Each is a pill that says
   what it is holding, and opens a panel of levels you tick. */
.ctl.grp{position:relative;user-select:none}
.ctl.grp.on{border-color:var(--accent);color:var(--accent);background:var(--accent-soft);font-weight:620}
.ctl .sum b{font-weight:620}
.pop{position:absolute;top:calc(100% + 6px);left:0;z-index:30;cursor:default;
  background:var(--raised);border:1px solid var(--line2);border-radius:14px;
  box-shadow:var(--shadow-lg);padding:13px 14px;width:min(430px,85vw);
  max-height:min(440px,62vh);overflow:auto;color:var(--fg);font-weight:400}
.pop .psearch{width:100%;padding:7px 11px;margin-bottom:11px;font-size:13px;
  border:1px solid var(--line2);border-radius:var(--pill);background:var(--bg)}
.pop .psearch:focus{outline:2px solid var(--accent-soft);border-color:var(--accent)}
.pop .lvl{margin-bottom:12px}
.pop .lvl[hidden]{display:none!important}
.pop .nohits{font-size:12.5px;color:var(--faint);padding:4px 0 2px}
.pop .lvl:last-of-type{margin-bottom:4px}
.pop .cap{font-size:11.5px;font-weight:620;letter-spacing:.04em;text-transform:uppercase;
  color:var(--faint);margin-bottom:6px}
.pop .checks{display:flex;flex-wrap:wrap;gap:6px}
.pop .chk{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line2);
  border-radius:var(--pill);padding:4px 10px;cursor:pointer;font-size:12.5px}
.pop .chk input{margin:0;accent-color:var(--accent)}
.pop .chk.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent);font-weight:620}
.pop .chk .n{color:var(--faint);font-variant-numeric:tabular-nums}
.pop .chk.on .n{color:var(--accent)}
.pop .empty-lvl{font-size:12px;color:var(--faint)}
.pop .popfoot{display:flex;justify-content:space-between;align-items:center;
  border-top:1px solid var(--line);margin-top:10px;padding-top:10px;font-size:12.5px}
.pop .popfoot button{border:0;background:none;color:var(--accent);cursor:pointer;
  font-size:12.5px;font-weight:600;padding:2px 4px}
/* On a phone the panel is wider than the room to the right of its pill, so
   it stops hanging off the pill and spans the screen instead. Fixed also
   takes it out of the scrolling content column, which would clip it. */
@media(max-width:620px){
  /* top must be overridden too: on a fixed element the base rule's
     calc(100% + 6px) resolves against the VIEWPORT and lands below the fold. */
  .pop{position:fixed;inset:auto 12px 12px;width:auto;max-height:58vh}
}

/* ---------- two-column body ---------- */
.body{display:grid;grid-template-columns:minmax(0,1fr) 304px;gap:16px;align-items:start;padding-bottom:40px}
@media(max-width:1180px){.body{grid-template-columns:1fr} aside{order:-1;position:static}}

/* ---------- role card ---------- */
/* The left edge repeats the verdict already shown by the ring and the chip.
   Redundant on purpose: it makes the list scannable without making colour
   the only thing carrying the verdict. Transparent by default so an unscored
   card keeps the same geometry. */
.card{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);
  border-left:3px solid var(--edge,transparent);
  padding:15px 17px;margin-bottom:10px;box-shadow:none;
  display:grid;grid-template-columns:50px minmax(0,1fr) auto auto;gap:16px;align-items:start;
  transition:border-color .13s,box-shadow .13s,opacity .2s;scroll-margin-top:16px}
.card:hover{border-color:var(--line2);box-shadow:var(--shadow)}
.card.sel{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.card.done{opacity:.55}
.card.v-strong{--edge:var(--good)}
.card.v-worth{--edge:var(--accent)}
.card.v-stretch{--edge:var(--warn)}
.card.v-poor{--edge:var(--bad)}
/* The ring holds the number and nothing else. A label beneath it used to be
   pulled up by a negative margin into the absolutely-positioned number, and
   the two overlapped. */
.ring{position:relative;width:46px;height:46px}
.ring svg{display:block;transform:rotate(-90deg)}
.ring .n{position:absolute;inset:0;display:grid;place-items:center;
  font-size:14.5px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.role{text-decoration:none;font-size:15.5px;letter-spacing:-.012em;line-height:1.35;display:inline-block}
.role .co{color:var(--fg);font-weight:650}
.role .sep{color:var(--faint);margin:0 5px}
.role .ti{color:var(--muted);font-weight:550}
.role:hover .co,.role:hover .ti{color:var(--accent)}
.dates{white-space:nowrap}
.dates .dot{margin-right:9px}
.where{color:var(--muted);font-size:12.5px;margin-top:5px;display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.where .dot{color:var(--faint)}
.where code{font-size:11px;color:var(--faint);font-family:ui-monospace,monospace}
.tags{display:flex;gap:7px;flex-wrap:wrap;margin-top:9px;align-items:center}
.tag{font-size:11.5px;font-weight:620;border-radius:var(--pill);padding:3px 10px;
  border:1px solid var(--line);color:var(--muted);background:var(--bg)}
.tag.strong{color:var(--good);border-color:transparent;background:var(--good-soft)}
.tag.licensed{color:var(--good);border-color:var(--good-soft);background:none}
.tag.worth{color:var(--accent);border-color:transparent;background:var(--accent-soft)}
.tag.stretch{color:var(--warn);border-color:transparent;background:var(--warn-soft)}
.tag.poor,.tag.nospon{color:var(--bad);border-color:transparent;background:var(--bad-soft)}
.tag.plain{background:none}
.gap{color:var(--muted);font-size:12.5px;margin-top:10px;padding-left:11px;
  border-left:2px solid var(--line2);line-height:1.45}
.when{font-size:12.5px;text-align:right;white-space:nowrap;display:flex;flex-direction:column;
  gap:3px;align-items:flex-end;padding-top:2px;min-width:92px}
.when .st{display:flex;align-items:center;gap:6px;color:var(--fg);font-weight:560}
.when .st svg{width:13px;height:13px;fill:var(--faint)}
.when .ago{color:var(--faint);font-size:12px}
.acts{display:flex;flex-direction:column;gap:5px;min-width:128px;position:relative}
.acts button{display:flex;align-items:center;gap:8px;text-align:left;padding:7px 12px;
  border-radius:var(--pill);border:1px solid var(--line);background:var(--surface);cursor:pointer;
  font-size:12.5px;color:var(--muted);transition:all .12s;white-space:nowrap}
.acts button svg{width:13px;height:13px;fill:currentColor;flex:none}
.acts button:hover{border-color:var(--line2);color:var(--fg);background:var(--bg)}
.acts button[aria-pressed="true"]{border-color:transparent;background:var(--accent-soft);
  color:var(--accent);font-weight:640}
.acts button.no[aria-pressed="true"]{border-color:transparent;background:var(--bad-soft);color:var(--bad)}
.more{position:absolute;top:100%;right:0;margin-top:4px;background:var(--raised);
  border:1px solid var(--line2);border-radius:12px;box-shadow:var(--shadow-lg);
  padding:5px;z-index:20;min-width:186px;display:flex;flex-direction:column;gap:2px}
.more button{border:0;background:none;width:100%;border-radius:8px}
.more button:hover{background:var(--soft)}
@media(max-width:860px){
  .card{grid-template-columns:46px minmax(0,1fr)}
  .when{grid-column:2;align-items:flex-start;text-align:left}
  .acts{grid-column:1/-1;flex-direction:row;flex-wrap:wrap;min-width:0}
  .acts button{flex:1;min-width:98px;justify-content:center}
  .more{right:auto;left:0}
  .stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .stat .v{font-size:24px}
}

/* ---------- sidebar ---------- */
aside{display:flex;flex-direction:column;gap:14px;position:sticky;top:0}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);
  padding:16px 17px;box-shadow:none}
.panel h3{font-size:14px;font-weight:660;margin-bottom:13px}
.ins{padding:11px 0;border-top:1px solid var(--line)}
.ins:first-of-type{border-top:0;padding-top:0}
.ins .k{font-size:12.5px;color:var(--muted)}
.ins .r{display:flex;align-items:baseline;gap:9px;margin-top:2px}
.ins .v{font-size:23px;font-weight:700;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.ins .d{font-size:12px;color:var(--muted)}
.ins .d.up{color:var(--good);background:var(--good-soft);border-radius:var(--pill);padding:1px 8px}
.donut{display:flex;align-items:center;gap:15px}
.legend{flex:1;display:flex;flex-direction:column;gap:5px;font-size:12px}
.legend div{display:flex;align-items:center;gap:7px;color:var(--muted)}
.legend i{width:9px;height:9px;border-radius:3px;flex:none}
.legend .nm{flex:1}
.legend b{color:var(--fg);font-variant-numeric:tabular-nums;font-weight:600}
.legend .pc{color:var(--faint);min-width:36px;text-align:right}
.viewlink{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;
  padding:10px;border:1px solid var(--line);border-radius:var(--pill);background:var(--surface);
  color:var(--fg);text-decoration:none;font-size:13.5px;font-weight:560;transition:all .12s}
.viewlink:hover{border-color:var(--accent);color:var(--accent)}

/* ---------- misc ---------- */
.empty{text-align:center;color:var(--muted);padding:70px 20px;
  background:var(--surface);border:1px solid var(--line);border-radius:var(--r)}
.empty b{display:block;font-size:16.5px;color:var(--fg);margin-bottom:6px}
.empty .viewlink{max-width:210px;margin:14px auto 0}
.empty .big{margin-bottom:10px;opacity:.4}
.empty .big svg{width:30px;height:30px;fill:currentColor}
.skel{height:96px;border-radius:var(--r);background:var(--surface);
  border:1px solid var(--line);margin-bottom:10px;position:relative;overflow:hidden}
.skel::after{content:'';position:absolute;inset:0;
  background:linear-gradient(90deg,transparent,var(--soft),transparent);animation:sweep 1.3s infinite}
@keyframes sweep{to{transform:translateX(100%)}}
#toast{position:fixed;left:50%;transform:translateX(-50%) translateY(10px);bottom:26px;z-index:60;
  background:var(--ink);color:var(--ink-fg);border-radius:var(--pill);padding:11px 14px 11px 18px;
  box-shadow:var(--shadow-lg);display:flex;align-items:center;gap:14px;font-size:14px;
  opacity:0;pointer-events:none;transition:opacity .18s,transform .18s}
#toast.show{opacity:1;transform:translateX(-50%) translateY(0);pointer-events:auto}
#toast button{background:none;border:0;color:var(--ink-fg);font-weight:680;cursor:pointer;
  text-decoration:underline;padding:4px 6px;font-size:14px}
#help{position:fixed;inset:0;z-index:70;background:rgba(10,14,19,.5);
  display:flex;align-items:center;justify-content:center;padding:20px}
#help .box{background:var(--surface);border:1px solid var(--line2);border-radius:18px;
  padding:22px 24px;max-width:430px;width:100%;box-shadow:var(--shadow-lg)}
#help h3{margin:0 0 14px;font-size:15px;display:flex;align-items:center}
#help .x{margin-left:auto;background:none;border:0;cursor:pointer;color:var(--muted);
  font-size:21px;line-height:1;padding:0 2px}
#help .x:hover{color:var(--fg)}
#help table{width:100%;border-collapse:collapse;font-size:13.5px}
#help td{padding:5px 0;color:var(--muted)}
#help td:first-child{width:96px}
</style></head><body>

<div class="login" id="login" hidden>
  <h1>Job tracker</h1>
  <p>Paste your dashboard token to continue.</p>
  <input id="tok" type="password" placeholder="Token" autocomplete="current-password">
  <button id="go">Open</button>
  <div class="err" id="err" hidden></div>
</div>

<div id="app" hidden>
${appbar("tracker", { search: "Search company, title or location…" })}

  <div class="wrap">
    <section class="panel ov">
      <div class="ovhead">
        <h2 class="ttl">${ico("spark")}<span>Overview</span></h2>
        <span class="synced" id="synced"></span>
      </div>
      <div class="stats" id="stats"></div>
    </section>

    <div class="tabs" id="tabs" role="tablist"></div>

    <section class="filterbar" id="filterbar">
      <div class="filters">
      <span class="ctl grp" id="g_place">${ico("globe", "ic14")}<span class="sum"></span>
        ${ico("caret", "ic14")}<div class="pop" id="p_place" hidden></div></span>
      <span class="ctl grp" id="g_sector">${ico("bag", "ic14")}<span class="sum"></span>
        ${ico("caret", "ic14")}<div class="pop" id="p_sector" hidden></div></span>
      <span class="ctl">${ico("badge", "ic14")}<select id="verdict"></select></span>
      <span class="ctl fitf" id="fitf">${ico("badge", "ic14")}<select id="fit_op" aria-label="Fit score comparison">${
        FIT_OPS.map(([v, l]) => '<option value="' + v + '">' + l + '</option>').join('')}</select><input
        id="fit_a" type="number" min="0" max="100" step="1" inputmode="numeric" placeholder="0–100"
        aria-label="Fit score" hidden><span id="fit_and" hidden>and</span><input id="fit_b" type="number"
        min="0" max="100" step="1" inputmode="numeric" placeholder="100" aria-label="Upper fit score" hidden></span>
      <span class="ctl">${ico("cal", "ic14")}<select id="added"></select></span>
      <span class="ctl">${ico("cal", "ic14")}<select id="posted"></select></span>
      <span class="ctl">${ico("sort", "ic14")}<select id="sort"></select></span>
      <button class="ctl" id="spon" aria-pressed="false" title="Roles that offer visa sponsorship, or at employers on a government register of visa sponsors">${ico("shield", "ic14")}Sponsors</button>
        <button class="ctl" id="reset" hidden>Clear filters</button>
      </div>
      <p class="hint" id="hint"></p>
    </section>

    <div class="body">
      <div id="list"></div>
      <aside>
        <div class="panel"><h3 class="ttl">${ico("spark")}<span>Quick insights</span></h3><div id="insights"></div></div>
        <div class="panel"><h3 class="ttl">${ico("bars")}<span>Statuses</span></h3>
          <div class="donut"><div id="donut"></div><div class="legend" id="legend"></div></div>
        </div>
        <a class="viewlink" href="/analytics">View analytics
          <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M6 3 5 4l4 4-4 4 1 1 5-5z"/></svg></a>
      </aside>
    </div>
  </div>
</div>

<div id="toast"><span id="toast-text"></span><button id="undo">Undo</button></div>

<div id="help" hidden><div class="box">
  <h3>Keyboard shortcuts<button class="x" id="help-close" title="Close">&times;</button></h3>
  <table>
    <tr><td><kbd>j</kbd> <kbd>k</kbd></td><td>Next / previous role</td></tr>
    <tr><td><kbd>Enter</kbd></td><td>Open the posting</td></tr>
    <tr><td><kbd>a</kbd></td><td>Applied</td></tr>
    <tr><td><kbd>i</kbd></td><td>Interviewing</td></tr>
    <tr><td><kbd>o</kbd></td><td>Offer</td></tr>
    <tr><td><kbd>r</kbd></td><td>Rejected</td></tr>
    <tr><td><kbd>x</kbd></td><td>Not for me</td></tr>
    <tr><td><kbd>e</kbd></td><td>No longer available</td></tr>
    <tr><td><kbd>u</kbd></td><td>Undo the last change</td></tr>
    <tr><td><kbd>/</kbd></td><td>Search</td></tr>
    <tr><td><kbd>1</kbd>–<kbd>7</kbd></td><td>Switch tab</td></tr>
    <tr><td><kbd>?</kbd></td><td>This list</td></tr>
  </table>
</div></div>

<script>
${INDUSTRY_LABEL_JS}
${FIT_JS}
${ICONS_JS}
${THEME_JS}
${AVATAR_JS}
const KEY=TOKEN_KEY;
let token=localStorage.getItem(KEY)||'';
let all=[], tab='inbox', cursor=-1, lastChange=null;
/* The place and sector levels hold ARRAYS: ticking two cities means either
 * of them, which is what a filter is for. An empty array is no constraint.
 * verdict and added stay single -- one level each, nothing to group. */
const MULTI=['continent','region','country','city','industry','subind'];
const F={q:'',continent:[],region:[],country:[],city:[],
  industry:[],subind:[],verdict:'',added:'',posted:'',fitOp:'',fitA:'',fitB:'',sort:'fit',spon:false};

/* Seven controls in a row was a wall. Two pills, each opening a panel of
 * its levels, is the same power with one thing to look at. */
const GROUPS=[
  {key:'place',  el:'g_place',  pop:'p_place',  name:'Location',
   dims:['continent','region','country','city']},
  {key:'sector', el:'g_sector', pop:'p_sector', name:'Industry',
   dims:['industry','subind']},
];
const LVL_CAP={continent:'Continent',region:'World region',country:'Country',
  city:'City',industry:'Industry',subind:'Sub-sector'};

/* One row per filterable column: how to read it off a role, what to call it,
 * and which filter it hangs under. Everything else -- the predicate, the
 * option lists, the counts, the cascade and the reset -- is driven from
 * here, so adding a filter is one entry rather than six edits. */
/* "Found" is when this agent first saw a role; "Posted" is the date the job
   board gives, which some boards omit (those roles drop out of a Posted filter). */
const DAYS=[['1','today'],['3','last 3 days'],['7','last 7 days'],
  ['14','last 14 days'],['30','last 30 days']];
const dayLabel=(verb)=>v=>v==='1'?verb+' today':verb+': '+((DAYS.find(d=>d[0]===v)||[,v])[1]);
const within=(iso,days)=>iso?(Date.now()-new Date(iso))<=Number(days)*86400000:false;
const DIMS={
  continent:{get:r=>r.continent,      label:plabel, all:'All continents', place:true},
  region:  {get:r=>r.region||'other',  label:plabel, all:'All regions',    place:true},
  country: {get:r=>r.country,          label:plabel, all:'All countries',  place:true},
  city:    {get:r=>r.city,             label:plabel, all:'All cities',     place:true},
  industry:{get:r=>r.industry,         label:v=>INDUSTRY_LABEL[v]||v,all:'Any industry'},
  subind:  {get:r=>r.sub_industry,     label:v=>SUB_LABEL[v]||v,     all:'Any sub-sector',parent:v=>SUB_INDUSTRY[v]},
  verdict: {get:r=>r.llm_verdict||'unscored',
            label:v=>v.charAt(0).toUpperCase()+v.slice(1),           all:'Any verdict'},
  added:   {get:null, match:(r,v)=>within(r.first_seen_at,v), values:DAYS.map(d=>d[0]),
            label:dayLabel('Found'),                                  all:'Found: any time'},
  posted:  {get:null, match:(r,v)=>within(r.posted_at,v),     values:DAYS.map(d=>d[0]),
            label:dayLabel('Posted'),                                 all:'Posted: any time'},
};
const DIM_KEYS=Object.keys(DIMS);
const $=s=>document.querySelector(s);

/* Keep in step with src/lib/states.js. */
const IN_FLIGHT=['applied','interviewing','offer'];
const CLOSED=['rejected','dismissed','expired'];
const LABEL={applied:'Applied',interviewing:'Interviewing',offer:'Offer',
  rejected:'Rejected',dismissed:'Not for me',expired:'No longer available'};
/* Three primary actions; the rest behind the overflow. A six-button column
   makes the common case slower, not faster. */
const PRIMARY=[
  ['applied','Applied','ok','M6.2 10.8 3.4 8l-1 1 3.8 3.8 7.4-7.4-1-1z'],
  ['dismissed','Not for me','no','M12.7 4.3 11.3 2.9 8 6.2 4.7 2.9 3.3 4.3 6.6 7.6 3.3 10.9l1.4 1.4L8 9l3.3 3.3 1.4-1.4-3.3-3.3z'],
  ['expired','Gone','no','M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM3 8a5 5 0 0 1 7.8-4.1L3.9 10.8A5 5 0 0 1 3 8zm5 5a5 5 0 0 1-2.8-.9l6.9-6.9A5 5 0 0 1 8 13z'],
];
const OVERFLOW=['interviewing','offer','rejected'];
const KEYS={a:'applied',i:'interviewing',o:'offer',r:'rejected',x:'dismissed',e:'expired'};

const TABS=[
  ['inbox','Inbox',        r=>!r.state,                                   'inbox',''],
  ['applied','Applied',    r=>r.state==='applied',                        'plane','k1'],
  ['interviewing','Interviewing', r=>r.state==='interviewing',            'chat','k3'],
  ['offer','Offers',       r=>r.state==='offer',                          'badge','k4'],
  ['rejected','Rejected',  r=>r.state==='rejected',                       'ban','kbad'],
  ['closed','Closed',      r=>r.state==='dismissed'||r.state==='expired', 'clock','k2'],
  ['all','All',            ()=>true,                                      'list',''],
];

async function api(path,opts={}){
  const r=await fetch(path,{...opts,headers:{'content-type':'application/json',
    authorization:'Bearer '+token,...(opts.headers||{})}});
  if(r.status===401){localStorage.removeItem(KEY);token='';boot();throw new Error('401');}
  return r.json();
}
const n=(f)=>all.filter(f).length;
const pct=(a,b)=>b?Math.round(a/b*100):0;
function ago(iso){
  if(!iso)return '';
  const d=Math.floor((Date.now()-new Date(iso))/86400000);
  if(d<=0)return 'today';
  if(d===1)return 'yesterday';
  if(d<7)return d+' days ago';
  const w=Math.floor(d/7);
  return w===1?'1 week ago':w+' weeks ago';
}

/* The tab is a filter like any other, but it is the one every count has to
 * account for. Keeping it separate is what lets the dropdowns count inside
 * the current tab and the empty state count outside it. */
const tabFn=(k)=>(TABS.find(t=>t[0]===k)||TABS[0])[2];
const inTab=()=>all.filter(tabFn(tab));

/** Every filter EXCEPT the tab. */
const hits=(dim,r,v)=>DIMS[dim].match?DIMS[dim].match(r,v):DIMS[dim].get(r)===v;
const set=(dim)=>Array.isArray(F[dim])?F[dim]:(F[dim]?[F[dim]]:[]);

/** Every filter EXCEPT the tab, and optionally except one named dimension. */
function passes(r,skip){
  for(const d of DIM_KEYS){
    if(d===skip)continue;
    const want=set(d);
    if(want.length && !want.some(v=>hits(d,r,v))) return false;
  }
  /* Sponsors: the posting offers it, or the employer is on a government register and the posting does not refuse. */
  if(F.spon && !(r.sponsorship==='offered'||(r.licensed_sponsor&&r.sponsorship!=='denied')))return false;
  if(!fitMatches(r.llm_fit,F.fitOp,F.fitA,F.fitB))return false;
  const q=F.q.trim().toLowerCase();
  if(q && !((r.company+' '+r.title+' '+(r.location||'')).toLowerCase().includes(q)))return false;
  return true;
}

function visible(){
  const rows=all.filter(r=>tabFn(tab)(r)&&passes(r));
  const by={
    fit:(a,b)=>(b.llm_fit??-1)-(a.llm_fit??-1)||(b.score??0)-(a.score??0),
    score:(a,b)=>(b.score??0)-(a.score??0),
    company:(a,b)=>a.company.localeCompare(b.company)||a.title.localeCompare(b.title),
    newest:(a,b)=>String(b.first_seen_at||'').localeCompare(String(a.first_seen_at||'')),
    oldest:(a,b)=>String(a.first_seen_at||'').localeCompare(String(b.first_seen_at||'')),
    posted:(a,b)=>String(b.posted_at||'').localeCompare(String(a.posted_at||'')),
  }[F.sort];
  return rows.sort(by);
}

function stats(){
  const t=(v,k,ic,tone)=>'<div class="stat"><div><div class="v">'+v+'</div><div class="k">'+k+'</div></div>'
    +'<div class="chip '+(tone||'')+'">'+ico(ic)+'</div></div>';
  // Hues agree with the donut wherever the two show the same thing: Closed is
  // orange in both, and "To review" is the donut's "Not reviewed" slice, which
  // is deliberately uncoloured -- nothing has happened to those roles yet.
  // In flight and All roles are aggregates the donut never draws as one slice,
  // so they are free to take a hue of their own.
  $('#stats').innerHTML=
     t(n(r=>!r.state),'To review','doc','')
    +t(n(r=>IN_FLIGHT.includes(r.state)),'In flight','plane','t3')
    +t(n(r=>CLOSED.includes(r.state)),'Closed','check','t2')
    +t(all.length,'All roles','people','t1');
  // When the nightly last pushed. Real, and the one thing a dashboard header
  // should say that the numbers underneath it cannot.
  const last=all.map(r=>r.synced_at).filter(Boolean).sort().pop();
  $('#synced').textContent=last?'Synced '+ago(last):'';
}
function paintTabs(){
  // Counts respect the active filters, so the strip says where the matches
  // actually are. With a verdict selected it reads "Inbox 0 · Applied 4"
  // rather than showing the whole board and leaving you to guess.
  $('#tabs').innerHTML=TABS.map(([k,label,fn,ic,tone],i)=>
    '<button class="tab '+(tone||'')+'" role="tab" data-t="'+k+'" aria-selected="'+(k===tab)+'" '
    +'title="Press '+(i+1)+'">'+ico(ic,'ic14')+'<span>'+label+'</span>'
    +'<span class="n">'+all.filter(r=>fn(r)&&passes(r)).length+'</span></button>').join('');
  $('#tabs').querySelectorAll('.tab').forEach(b=>b.onclick=()=>{tab=b.dataset.t;cursor=-1;render();});
}
let openGroup=null;
/* Kept out of F: it changes what the panel SHOWS, never what the list
   holds, and it survives the repaint that every tick causes. */
const panelQ={place:'',sector:''};

/* Two questions, kept apart, because conflating them is what put
 * "Strong (4)" above an empty Inbox.
 *
 * WHICH values a level offers: every one the whole board has, narrowed to
 * the branches the coarser levels are on -- tick Europe and only European
 * countries are listed. A value stays discoverable from any tab.
 *
 * HOW MANY each has: rows in the CURRENT tab that pass every OTHER filter,
 * counted as if this value were the only one ticked at its level. That is
 * what you get when you tick it, including zero, which is information. */
function valuesFor(dim,rows){
  const d=DIMS[dim];
  let values=d.values ?? [...new Set(all.map(d.get).filter(Boolean))]
    .sort((a,b)=>d.label(a).localeCompare(d.label(b)));
  for(const a of ABOVE(dim)){
    const picked=set(a);
    if(!picked.length)continue;
    values=values.filter(v=>{
      const chain=d.place?ppath(v):[v,d.parent(v)];
      return picked.some(x=>chain.includes(x));
    });
  }
  return values;
}

function paintGroup(g,rows){
  // A tick at a coarser level can strand one below it; drop those rather
  // than filter by something the panel no longer shows.
  for(const dim of g.dims){
    const ok=valuesFor(dim,rows);
    if(set(dim).some(v=>!ok.includes(v))) F[dim]=set(dim).filter(v=>ok.includes(v));
  }
  let html='';
  for(const dim of g.dims){
    const d=DIMS[dim], values=valuesFor(dim,rows), picked=set(dim);
    // Named count, not n: n is the whole-board counter this function must
    // never reach for, and shadowing it here would hide exactly the bug the
    // test downstream exists to catch.
    const count=(v)=>rows.filter(r=>passes(r,dim)&&hits(dim,r,v)).length;
    html+='<div class="lvl"><div class="cap">'+esc(LVL_CAP[dim]||dim)+'</div>'
      +(values.length
        ? '<div class="checks">'+values.map(v=>
            '<label class="chk'+(picked.includes(v)?' on':'')+'" data-d="'+esc(dim)+'" data-v="'+esc(v)+'"'
            +' data-l="'+esc(d.label(v).toLowerCase())+'">'
            +'<input type="checkbox" '+(picked.includes(v)?'checked':'')+'>'
            +esc(d.label(v))+'<span class="n">'+count(v)+'</span></label>').join('')+'</div>'
        : '<div class="empty-lvl">Nothing at this level '
          +(g.dims.indexOf(dim)?'under what you picked above':'on the board')+'.</div>')
      +'</div>';
  }
  const total=g.dims.reduce((n,dim)=>n+set(dim).length,0);
  html+='<div class="nohits" hidden>Nothing matches that.</div>'
    +'<div class="popfoot"><span>'+(total?total+' picked':'Nothing picked — everything shows')
    +'</span><button type="button" data-clear="'+esc(g.key)+'">Clear</button></div>';
  // 85 places do not fit a glance, so the panel can be typed at. Filtering
  // happens in the DOM rather than through render(), which would rebuild the
  // box under the caret and lose the focus mid-word.
  html='<input class="psearch" type="search" placeholder="Search '+esc(g.name.toLowerCase())
    +'…" value="'+esc(panelQ[g.key])+'">'+html;
  $('#'+g.pop).innerHTML=html;
  filterPanel(g);
  $('#'+g.pop).hidden=openGroup!==g.key;

  // The pill says what it is holding, so a closed panel is not a secret.
  const chosen=g.dims.flatMap(dim=>set(dim).map(v=>DIMS[dim].label(v)));
  $('#'+g.el+' .sum').innerHTML=chosen.length
    ? '<b>'+esc(chosen[0])+'</b>'+(chosen.length>1?' +'+(chosen.length-1):'')
    : esc(g.name);
  $('#'+g.el).classList.toggle('on',chosen.length>0);
}

function fillSelects(){
  const rows=inTab();
  for(const g of GROUPS) paintGroup(g,rows);

  for(const dim of ['verdict','added','posted']){
    const d=DIMS[dim];
    const count=(v)=>rows.filter(r=>passes(r,dim)&&hits(dim,r,v)).length;
    $('#'+dim).innerHTML='<option value="">'+esc(d.all)+'</option>'
      +valuesFor(dim,rows).map(v=>'<option value="'+esc(v)+'">'+esc(d.label(v))
        +' ('+count(v)+')</option>').join('');
    $('#'+dim).value=F[dim];
  }

  $('#sort').innerHTML=[['fit','Sort: Best fit'],['score','Sort: Rank score'],
    ['newest','Found: newest first'],['oldest','Found: oldest first'],
    ['posted','Posted: newest first'],
    ['company','Sort: Company']]
    .map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('');
  $('#sort').value=F.sort;

  wireGroups();
}

/** Show only the values whose label matches what is typed in the panel. */
function filterPanel(g){
  const pop=$('#'+g.pop); if(!pop)return;
  const q=panelQ[g.key].trim().toLowerCase();
  let matches=0;
  pop.querySelectorAll('.lvl').forEach(lvl=>{
    let visible=0;
    lvl.querySelectorAll('.chk').forEach(el=>{
      const hit=!q||el.dataset.l.includes(q);
      // A ticked value stays visible whatever is typed: hiding it would be
      // the one thing a panel must never do, filter by what it does not
      // show. It does not count as a match, though, or a search that found
      // nothing would look like a search that found something.
      const keep=hit||el.classList.contains('on');
      el.hidden=!keep; if(hit)matches++; if(keep)visible++;
    });
    lvl.hidden=Boolean(q)&&!visible;
  });
  pop.querySelector('.nohits').hidden=!(q&&!matches);
}

function wireGroups(){
  for(const g of GROUPS){
    const pill=$('#'+g.el), pop=$('#'+g.pop);
    pill.onclick=(e)=>{
      if(pop.contains(e.target))return;          // a tick inside is not a toggle
      openGroup=openGroup===g.key?null:g.key;
      for(const o of GROUPS) $('#'+o.pop).hidden=openGroup!==o.key;
    };
    pop.querySelectorAll('.chk').forEach(el=>{
      el.querySelector('input').onchange=(ev)=>{
        const {d,v}=el.dataset;
        F[d]=ev.target.checked?[...set(d),v]:set(d).filter(x=>x!==v);
        // Untick a continent and the cities under it have to go with it.
        if(!ev.target.checked) for(const child of (BELOW[d]||[])) {
          const ok=valuesFor(child,inTab());
          F[child]=set(child).filter(x=>ok.includes(x));
        }
        cursor=-1; render();
      };
    });
    const box=pop.querySelector('.psearch');
    if(box) box.oninput=(e)=>{ panelQ[g.key]=e.target.value; filterPanel(g); };
    pop.querySelectorAll('[data-clear]').forEach(b=>b.onclick=()=>{
      panelQ[g.key]='';
      for(const dim of g.dims) F[dim]=[];
      cursor=-1; render();
    });
  }
}

// Clicking away closes the open panel. The containment test is the whole
// point: without it a mousedown on an item removes the panel before mouseup
// and the click never lands.
document.addEventListener('mousedown',(e)=>{
  if(!openGroup)return;
  if(GROUPS.some(g=>$('#'+g.el)?.contains(e.target)))return;
  openGroup=null;
  for(const g of GROUPS){ const p=$('#'+g.pop); if(p) p.hidden=true; }
});
function insights(){
  const fits=all.filter(r=>r.llm_fit!=null).map(r=>r.llm_fit);
  const avg=fits.length?Math.round(fits.reduce((a,b)=>a+b,0)/fits.length):null;
  const week=(from,to)=>all.filter(r=>{
    if(!r.tracked_at||!IN_FLIGHT.includes(r.state))return false;
    const d=(Date.now()-new Date(r.tracked_at))/86400000;
    return d>=from&&d<to;
  }).length;
  const thisWeek=week(0,7), lastWeek=week(7,14), diff=thisWeek-lastWeek;
  const row=(k,v,d)=>'<div class="ins"><div class="k">'+k+'</div><div class="r">'
    +'<span class="v">'+v+'</span>'+(d?'<span class="d'+(d.up?' up':'')+'">'+d.t+'</span>':'')+'</div></div>';
  $('#insights').innerHTML=
    // No invented deltas: only what the data can actually support.
     row('Best fit score (avg)', avg??'–', fits.length?{t:'across '+fits.length+' reviewed'}:null)
    +row('Applications this week', thisWeek,
         lastWeek?{t:(diff>0?'+'+diff:String(diff))+' vs last week',up:diff>0}
                 :(thisWeek?{t:'first week'}:null))
    +row('Interviewing', n(r=>r.state==='interviewing'), null);
}
function donut(){
  // Mutually exclusive buckets, so the ring sums to the whole list. Four
  // validated hues plus a neutral for "not reviewed"; every slice is also
  // named and counted in the legend, so colour is never the only signal.
  const parts=[
    ['Applied',      n(r=>r.state==='applied'),      'var(--s1)'],
    ['Interviewing', n(r=>r.state==='interviewing'), 'var(--s3)'],
    ['Offers',       n(r=>r.state==='offer'),        'var(--s4)'],
    ['Closed',       n(r=>CLOSED.includes(r.state)), 'var(--s2)'],
    ['Not reviewed', n(r=>!r.state),                 'var(--soft)'],
  ];
  const total=all.length||1, R=38, C=2*Math.PI*R;
  let off=0, segs='';
  for(const [,v,c] of parts){
    if(!v)continue;
    const len=v/total*C;
    segs+='<circle cx="46" cy="46" r="'+R+'" fill="none" stroke="'+c+'" stroke-width="13" '
      +'stroke-dasharray="'+len+' '+(C-len)+'" stroke-dashoffset="'+(-off)+'"/>';
    off+=len;
  }
  $('#donut').innerHTML='<svg width="92" height="92" viewBox="0 0 92 92" style="transform:rotate(-90deg)">'
    +'<circle cx="46" cy="46" r="'+R+'" fill="none" stroke="var(--soft)" stroke-width="13"/>'+segs+'</svg>';
  $('#legend').innerHTML=parts.map(([l,v,c])=>
    '<div><i style="background:'+c+'"></i><span class="nm">'+l+'</span>'
    +'<b>'+v+'</b><span class="pc">'+pct(v,total)+'%</span></div>').join('');
}

function ring(fit,verdict){
  const col={strong:'var(--good)','worth applying':'var(--accent)',
    stretch:'var(--warn)',poor:'var(--bad)'}[verdict]||'var(--muted)';
  const R=19.5, C=2*Math.PI*R, dash=fit==null?0:C*(fit/100);
  return '<div class="ring"><svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">'
    +'<circle cx="23" cy="23" r="15.5" fill="var(--bg)"/>'
    +'<circle cx="23" cy="23" r="'+R+'" fill="none" stroke="var(--soft)" stroke-width="4.5"/>'
    +(fit==null?'':'<circle cx="23" cy="23" r="'+R+'" fill="none" stroke="'+col+'" stroke-width="4.5" '
      +'stroke-linecap="round" stroke-dasharray="'+dash+' '+(C-dash)+'"/>')
    +'</svg><div class="n"'+(fit==null?' style="color:var(--faint)"':'')+'>'+(fit??'–')+'</div></div>';
}
function card(r,i){
  const sp=r.sponsorship;
  const vclass={strong:'strong','worth applying':'worth',stretch:'stretch',poor:'poor'}[r.llm_verdict]||'';
  const tags=[
    r.llm_verdict?'<span class="tag '+vclass+'">'+esc(r.llm_verdict.replace(/^./,c=>c.toUpperCase()))+'</span>':'',
    sp==='denied'?'<span class="tag nospon">No sponsorship</span>':
      sp==='offered'?'<span class="tag strong">Sponsors</span>':
      r.licensed_sponsor?'<span class="tag licensed" title="'+esc('On the '+plabel(r.licensed_sponsor)
        +' government register of employers allowed to sponsor work visas. The posting itself does not say.')
        +'">Licensed sponsor · '+esc(plabel(r.licensed_sponsor))+'</span>':'',
    r.industry?'<span class="tag plain">'+esc(r.sub_industry
      ?(SUB_LABEL[r.sub_industry]||r.sub_industry)
      :(INDUSTRY_LABEL[r.industry]||r.industry))+'</span>':'',
    r.llm_salary?'<span class="tag plain">'+esc(r.llm_salary)+'</span>':'',
    r.llm_level&&r.llm_level!=='right'?'<span class="tag plain">Level: '+esc(r.llm_level)+'</span>':'',
  ].filter(Boolean).join('');
  let gaps=[]; try{gaps=JSON.parse(r.llm_gaps||'[]')}catch(e){}
  /* Closed by the inbox expiry clock rather than by you: say so, so it is
     not mistaken for a decision. Moving it back to the inbox restarts it. */
  const auto=r.state==='dismissed'&&/^auto:/.test(r.note||'');
  const when=r.state
    ? '<div class="when"><span class="st"'+(auto?' title="'+esc(r.note)+'"':'')+'>'+ico(auto?'clock':'doc','ic14')
      +esc(auto?'Expired from inbox':(LABEL[r.state]||r.state))+'</span><span class="ago">'+ago(r.tracked_at)+'</span></div>'
    : '<div class="when"></div>';
  return '<article class="card'+(vclass?' v-'+vclass:'')+(CLOSED.includes(r.state)?' done':'')
    +(i===cursor?' sel':'')+'" data-i="'+i+'">'
    +ring(r.llm_fit,r.llm_verdict)
    +'<div>'
      +'<a class="role" href="'+esc(r.url)+'" target="_blank" rel="noopener">'
        +'<span class="co">'+esc(r.company)+'</span><span class="sep">•</span>'
        +'<span class="ti">'+esc(r.title)+'</span></a>'
      +'<div class="where">'+esc(r.location||'Location unstated')
        +'<span class="dot">•</span><code>'+esc(r.id)+'</code>'
        +(r.first_seen_at||r.posted_at?'<span class="dates" title="'
          +esc((r.posted_at?'Posted on the job board '+new Date(r.posted_at).toLocaleDateString()+'. ':'')
            +(r.first_seen_at?'Found by the agent '+new Date(r.first_seen_at).toLocaleString()+'.':''))+'"><span class="dot">•</span>'
          +(r.posted_at?'Posted '+ago(r.posted_at)+(r.first_seen_at?', found '+ago(r.first_seen_at):'')
            :'Found '+ago(r.first_seen_at))
          +'</span>':'')+'</div>'
      +(tags?'<div class="tags">'+tags+'</div>':'')
      +(gaps[0]?'<div class="gap">'+esc(gaps[0])+'</div>':'')
    +'</div>'
    +when
    +'<div class="acts">'
      +PRIMARY.map(([s,l,cls,d])=>'<button class="'+cls+'" data-id="'+esc(r.id)+'" data-s="'+s+'" '
        +'aria-pressed="'+(r.state===s)+'"><svg viewBox="0 0 16 16"><path d="'+d+'"/></svg>'+l+'</button>').join('')
      +'<button data-more="'+esc(r.id)+'">⋯ More</button>'
    +'</div></article>';
}

function render(){
  stats(); paintTabs(); fillSelects(); insights(); donut();
  const rows=visible();
  if(cursor>=rows.length) cursor=rows.length-1;
  const active=F.q||F.spon||(F.fitOp&&F.fitA!=='')||DIM_KEYS.some(d=>set(d).length);
  $('#reset').hidden=!active;
  $('#filterbar').classList.toggle('on',Boolean(active));
  $('#hint').innerHTML=rows.length+' role'+(rows.length===1?'':'s')+(active?' matching filters':'')
    +'<span style="color:var(--faint)">•</span><kbd>J</kbd><kbd>K</kbd> to move'
    +'<span style="color:var(--faint)">•</span><kbd>?</kbd> for keys';
  $('#list').innerHTML=rows.length?rows.map(card).join(''):emptyState(active);
  wire();
}
function emptyState(filtered){
  if(filtered){
    // The commonest dead end is a filter that matches, but only in another
    // tab -- every "strong" role had already been applied to. Say so, and
    // offer the one click that fixes it.
    const elsewhere=all.filter(passes).length;
    return '<div class="empty"><div class="big">'+ico('ban')+'</div>'
      +'<b>Nothing matches in '+esc(TABS.find(t=>t[0]===tab)[1])+'</b>'
      +(elsewhere
        ? elsewhere+' role'+(elsewhere===1?'':'s')+' match'+(elsewhere===1?'es':'')
          +' these filters in other tabs.'
          +'<button class="viewlink" id="see-all">Show them in All</button>'
        : 'Try clearing a filter.')
      +'</div>';
  }
  if(tab==='inbox') return '<div class="empty"><div class="big">'+ico('check')+'</div>'
    +'<b>Inbox clear</b>Every role has been dealt with. New ones arrive with the nightly run.</div>';
  return '<div class="empty"><div class="big">'+ico('inbox')+'</div>'
    +'<b>Nothing here yet</b>Roles you mark will show up in this tab.</div>';
}
function wire(){
  const seeAll=$('#see-all');
  if(seeAll) seeAll.onclick=()=>{ tab='all'; cursor=-1; render(); };
  $('#list').querySelectorAll('.acts button[data-s]').forEach(b=>b.onclick=()=>{
    const row=all.find(x=>x.id===b.dataset.id); if(!row)return;
    setState(row,row.state===b.dataset.s?null:b.dataset.s);
  });
  $('#list').querySelectorAll('[data-more]').forEach(b=>b.onclick=(e)=>{
    e.stopPropagation(); openMore(b,b.dataset.more);
  });
  $('#list').querySelectorAll('.card').forEach(c=>c.addEventListener('mousedown',()=>{
    cursor=Number(c.dataset.i);
    $('#list').querySelectorAll('.card').forEach(x=>x.classList.toggle('sel',x===c));
  }));
}
function openMore(btn,id){
  document.querySelectorAll('.more').forEach(m=>m.remove());
  const row=all.find(x=>x.id===id); if(!row)return;
  const menu=document.createElement('div');
  menu.className='more';
  menu.innerHTML=OVERFLOW.map(s=>'<button data-s="'+s+'" aria-pressed="'+(row.state===s)+'">'
    +LABEL[s]+'</button>').join('')+(row.state?'<button data-s="">Clear state</button>':'');
  btn.parentElement.appendChild(menu);
  menu.querySelectorAll('button').forEach(b=>b.onclick=()=>{ menu.remove(); setState(row,b.dataset.s||null); });
  // Same trap as the account menu: without the containment test, mousedown
  // removed the menu before mouseup, so Interviewing, Offer, Rejected and
  // Clear state were all unreachable.
  setTimeout(()=>document.addEventListener('mousedown',function off(e){
    if(menu.contains(e.target))return;
    menu.remove(); document.removeEventListener('mousedown',off);
  }),0);
}

async function setState(row,next){
  const prev=row.state??null;
  if(prev===next)return;
  const prevAt=row.tracked_at;
  row.state=next; lastChange={id:row.id,prev,prevAt};
  if(next) row.tracked_at=new Date().toISOString();
  render();
  toast(next?LABEL[next]+' · '+row.company:'Cleared · '+row.company);
  try{ await api('/api/track',{method:'POST',body:JSON.stringify({id:row.id,state:next})}); }
  catch(e){ row.state=prev; row.tracked_at=prevAt; lastChange=null; render(); toast('Could not save that change',false); }
}
async function undo(){
  if(!lastChange)return;
  const row=all.find(x=>x.id===lastChange.id), back=lastChange.prev, backAt=lastChange.prevAt;
  lastChange=null; if(!row)return;
  row.state=back; row.tracked_at=backAt; render(); hideToast();
  try{ await api('/api/track',{method:'POST',body:JSON.stringify({id:row.id,state:back})}); }
  catch(e){ toast('Could not undo',false); }
}
let toastTimer;
function toast(text,undoable=true){
  $('#toast-text').textContent=text;
  $('#undo').hidden=!undoable;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer); toastTimer=setTimeout(hideToast,5000);
}
function hideToast(){ $('#toast').classList.remove('show'); }
$('#undo').onclick=undo;

function move(d){
  const rows=visible(); if(!rows.length)return;
  cursor=Math.max(0,Math.min(rows.length-1,cursor<0?0:cursor+d));
  render();
  const el=$('#list').querySelector('.card.sel');
  if(el) el.scrollIntoView({block:'nearest',behavior:'smooth'});
}
document.addEventListener('keydown',e=>{
  if($('#app').hidden)return;
  const typing=/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  if(e.key==='Escape'){ if(!$('#help').hidden){$('#help').hidden=true;return;} e.target.blur?.(); return; }
  if(typing||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==='/'){ e.preventDefault(); $('#q').focus(); return; }
  if(e.key==='?'){ $('#help').hidden=!$('#help').hidden; return; }
  if(e.key==='j'){ e.preventDefault(); move(1); return; }
  if(e.key==='k'){ e.preventDefault(); move(-1); return; }
  if(e.key==='u'){ undo(); return; }
  if(e.key>='1'&&e.key<='7'){ const t=TABS[Number(e.key)-1]; if(t){tab=t[0];cursor=-1;render();} return; }
  const row=visible()[cursor]; if(!row)return;
  if(e.key==='Enter'){ window.open(row.url,'_blank','noopener'); return; }
  const want=KEYS[e.key];
  if(want){ e.preventDefault(); setState(row,row.state===want?null:want); }
});
$('#help-close').onclick=()=>{ $('#help').hidden=true; };
$('#help').onclick=e=>{ if(e.target.id==='help') $('#help').hidden=true; };


async function load(){
  $('#list').innerHTML='<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  const [roles,prof]=await Promise.all([api('/api/roles'),api('/api/profile').catch(()=>({}))]);
  all=roles.roles||[];
  setInitials(prof&&prof.values&&prof.values.name||'');
  render();
}
/**
 * The top bar's own controls: the one primary action, and shortcuts.
 *
 * "Review inbox" is not a new feature — it is the keyboard path (inbox tab,
 * first card selected) given a button, because that is the thing this page
 * is for and it was reachable only by knowing two keys.
 */
function mountBarExtra(){
  const slot=document.getElementById('bar-extra');
  if(!slot||slot.dataset.ready)return;
  slot.dataset.ready='1';
  slot.innerHTML='<button class="primary" id="review">'+ico('bolt','ic14')+'Review inbox</button>'
    +'<button class="iconbtn" id="help-btn" title="Keyboard shortcuts">'
    +'<svg viewBox="0 0 16 16"><path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm.9 12.2H7.1v-1.8h1.8v1.8zm1.6-5.1-.8.8c-.6.6-1 1.2-1 2.1H7.1v-.4c0-.9.4-1.7 1-2.3l1.1-1.1c.3-.3.5-.8.5-1.2 0-.9-.8-1.7-1.7-1.7s-1.7.8-1.7 1.7H4.6a3.4 3.4 0 1 1 6.8 0c0 .7-.3 1.4-.8 1.9z"/></svg></button>';
  document.getElementById('help-btn').onclick=()=>{ $('#help').hidden=!$('#help').hidden; };
  document.getElementById('review').onclick=()=>{
    tab='inbox'; cursor=-1; F.q=''; $('#q').value=''; render();
    if(!visible().length){ toast('Inbox clear — nothing to review',false); return; }
    move(1);
  };
}
function boot(){
  const ok=Boolean(token);
  $('#login').hidden=ok; $('#app').hidden=!ok;
  if(ok){
    wireTheme();
    wireAvatar(()=>{localStorage.removeItem(KEY);token='';boot();});
    mountBarExtra();
    load();
  }
}
$('#q').addEventListener('input',e=>{F.q=e.target.value;cursor=-1;render()});
for(const dim of ['verdict','added','posted']){
  $('#'+dim).addEventListener('change',e=>{ F[dim]=e.target.value; cursor=-1; render(); });
}
$('#sort').addEventListener('change',e=>{F.sort=e.target.value;render()});
$('#spon').onclick=e=>{F.spon=!F.spon;e.currentTarget.setAttribute('aria-pressed',F.spon);render()};
/* Fit score: pick a comparison, then type a number (two for "between"). */
function fitUi(){
  const op=F.fitOp;
  $('#fit_a').hidden=!op; $('#fit_and').hidden=$('#fit_b').hidden=op!=='between';
  $('#fitf').setAttribute('aria-pressed',Boolean(op&&F.fitA!==''));
}
$('#fit_op').addEventListener('change',e=>{
  F.fitOp=e.target.value; fitUi();
  if(F.fitOp&&F.fitA==='')$('#fit_a').focus();
  cursor=-1; render();
});
for(const [id,k] of [['fit_a','fitA'],['fit_b','fitB']]){
  $('#'+id).addEventListener('input',e=>{F[k]=e.target.value.trim(); fitUi(); cursor=-1; render();});
}
$('#reset').onclick=()=>{
  F.q=''; F.spon=false; openGroup=null;
  for(const dim of DIM_KEYS) F[dim]=MULTI.includes(dim)?[]:'';
  F.fitOp=F.fitA=F.fitB=''; $('#fit_op').value=$('#fit_a').value=$('#fit_b').value=''; fitUi();
  $('#q').value=''; $('#spon').setAttribute('aria-pressed',false);
  cursor=-1; render();
};
$('#go').onclick=async()=>{
  token=$('#tok').value.trim(); if(!token)return;
  try{ await api('/api/roles'); localStorage.setItem(KEY,token); $('#err').hidden=true; boot(); }
  catch(e){ $('#err').textContent='That token was rejected.'; $('#err').hidden=false; }
};
$('#tok').addEventListener('keydown',e=>{if(e.key==='Enter')$('#go').click()});
boot();
</script></body></html>`;
