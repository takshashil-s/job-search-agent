/**
 * The design system all three pages share: tokens, base styles, and the frame.
 *
 * Each page used to carry its own copy of the palette, so a token changed in
 * one place quietly diverged in the others. Chart colours come from a
 * validated set rather than taste — green/red for "sponsors / does not"
 * failed CVD separation at delta-E 4.1 (deuteranopia) and was replaced with
 * blue/orange, which clears every gate in both modes.
 *
 * The frame is an app shell: a rounded white panel floating on a warm grey
 * canvas, with a fixed sidebar and top bar and one scrolling content column.
 * Every page gets it from `appbar()`, so none of them owns a header.
 */

export const TOKENS = String.raw`
:root{
  color-scheme:light;
  /* surfaces and ink */
  --canvas:#ececeb;              /* the page behind the shell */
  --bg:#f7f8fa;                  /* the light neutral used INSIDE a card */
  --surface:#fff; --raised:#fff; --sidebar:#f8f8f7;
  --fg:#0d141b; --muted:#5a6673; --faint:#8b97a4;
  --line:#e5e9ef; --line2:#d3dae2; --soft:#eef1f5;
  --accent:#2a78d6; --accent-soft:#eaf2fe;
  --ink:#15191d; --ink-fg:#fff;  /* the one near-black control per screen */
  /* chart slots — the validated reference palette, light steps */
  --s1:#2a78d6; --s2:#eb6834; --s3:#1baf7a; --s4:#c0479f;
  /* Chip pairs: a tinted background and a glyph dark enough to sit on it.
     The series hues themselves fail contrast on their own tints in light
     mode (#1baf7a on #e6f7f0 is 2.5:1), so the glyph gets its own darker
     step. Measured, then run through the palette validator as a set:
     all five checks pass except a deutan delta-E of 7.1 between the pink
     and green inks, which is legal because every chip carries its label. */
  --s1-soft:#eaf2fe; --s1-ink:#2470cb;
  --s2-soft:#fdeee7; --s2-ink:#c04a19;
  --s3-soft:#e6f7f0; --s3-ink:#0f7d56;
  --s4-soft:#fbeaf5; --s4-ink:#9c327e;
  --grid:#e5e9ef; --axis:#8b97a4;
  /* meaning, not decoration */
  --good:#0ca30c; --good-soft:#e8f6e8;
  --warn:#92650a; --warn-soft:#fdf4e3;
  --bad:#d03b3b; --bad-soft:#fdecee;
  --shadow:0 1px 2px rgba(13,20,27,.06),0 1px 3px rgba(13,20,27,.04);
  --shadow-tile:0 1px 2px rgba(13,20,27,.05),0 6px 18px rgba(13,20,27,.07);
  --shadow-shell:0 1px 2px rgba(13,20,27,.05),0 18px 50px rgba(13,20,27,.10);
  --shadow-lg:0 10px 32px rgba(13,20,27,.15);
  --r-lg:22px; --r:16px; --r-sm:10px; --pill:999px;
  --sidew:216px;
}
/* Dark is selected, not flipped: its own steps from the same hues, validated
   against the dark surface. Declared under both scopes so the toggle wins in
   either direction. */
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){
  color-scheme:dark;
  --canvas:#05080b; --bg:#0f151c;
  --surface:#121921; --raised:#19222c; --sidebar:#0e141b;
  --fg:#e9eff6; --muted:#9aa7b5; --faint:#6e7c8b;
  --line:#1e2832; --line2:#2c3744; --soft:#1a2029;
  --accent:#5aa2ff; --accent-soft:#122440;
  --ink:#e9eff6; --ink-fg:#0a0e13;
  --s1:#3987e5; --s2:#d95926; --s3:#199e70; --s4:#c0479f;
  --s1-soft:#122440; --s1-ink:#3987e5;
  --s2-soft:#2a1711; --s2-ink:#d95926;
  --s3-soft:#0f2620; --s3-ink:#199e70;
  --s4-soft:#281426; --s4-ink:#c0479f;
  --grid:#1e2832; --axis:#6e7c8b;
  --good:#0ca30c; --good-soft:#102619;
  --warn:#e2ad48; --warn-soft:#2a2112;
  --bad:#e66767; --bad-soft:#2d1418;
  --shadow:none; --shadow-tile:0 6px 18px rgba(0,0,0,.45);
  --shadow-shell:0 18px 50px rgba(0,0,0,.6); --shadow-lg:0 10px 32px rgba(0,0,0,.55);
}}
:root[data-theme="dark"]{
  color-scheme:dark;
  --canvas:#05080b; --bg:#0f151c;
  --surface:#121921; --raised:#19222c; --sidebar:#0e141b;
  --fg:#e9eff6; --muted:#9aa7b5; --faint:#6e7c8b;
  --line:#1e2832; --line2:#2c3744; --soft:#1a2029;
  --accent:#5aa2ff; --accent-soft:#122440;
  --ink:#e9eff6; --ink-fg:#0a0e13;
  --s1:#3987e5; --s2:#d95926; --s3:#199e70; --s4:#c0479f;
  --s1-soft:#122440; --s1-ink:#3987e5;
  --s2-soft:#2a1711; --s2-ink:#d95926;
  --s3-soft:#0f2620; --s3-ink:#199e70;
  --s4-soft:#281426; --s4-ink:#c0479f;
  --grid:#1e2832; --axis:#6e7c8b;
  --good:#0ca30c; --good-soft:#102619;
  --warn:#e2ad48; --warn-soft:#2a2112;
  --bad:#e66767; --bad-soft:#2d1418;
  --shadow:none; --shadow-tile:0 6px 18px rgba(0,0,0,.45);
  --shadow-shell:0 18px 50px rgba(0,0,0,.6); --shadow-lg:0 10px 32px rgba(0,0,0,.55);
}
`;

export const BASE = String.raw`
*{box-sizing:border-box}
/* Thin, quiet scrollbars in the theme's own colours: the content column
   scrolls inside the frame, and Windows' default grey bar shouted. Still a
   real scrollbar, so it can be dragged. Firefox and Chrome 121+ read the
   first rule; older WebKit and Safari the ::-webkit ones. */
*{scrollbar-width:thin;scrollbar-color:var(--line2) transparent}
*::-webkit-scrollbar{width:10px;height:10px}
*::-webkit-scrollbar-track{background:transparent}
*::-webkit-scrollbar-thumb{background:var(--line2);border-radius:10px;border:3px solid transparent;background-clip:padding-box}
*::-webkit-scrollbar-thumb:hover{background-color:var(--faint)}
/* An author display rule beats the UA stylesheet's [hidden]{display:none},
   which once left a modal open with every close handler doing nothing. */
[hidden]{display:none!important}
html,body{margin:0;padding:0}
body{background:var(--canvas);color:var(--fg);
  font:15px/1.5 ui-sans-serif,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  -webkit-font-smoothing:antialiased}
button,input,select,textarea{font:inherit;color:inherit}
::selection{background:var(--accent-soft)}
h1,h2,h3{letter-spacing:-.015em;margin:0}

/* Icons are never the only signal: each one sits beside its own text label,
   and is hidden from assistive tech so nothing is announced twice. */
.ic16{width:16px;height:16px;fill:currentColor;flex:none}
.ic14{width:14px;height:14px;fill:currentColor;flex:none}
.ttl{display:flex;align-items:center;gap:8px}
.ttl .ic16{color:var(--accent)}

/* ---------- the app shell ----------
   #app is the grid; .appbar is display:contents so the sidebar and top bar
   it renders become grid items of #app rather than a box inside it. The
   content column is the only thing that scrolls, which is what keeps the
   sidebar and the page title in place the way the reference frame does. */
#app{display:grid;grid-template-columns:var(--sidew) minmax(0,1fr);
  grid-template-rows:auto minmax(0,1fr);
  max-width:1560px;height:calc(100vh - 28px);margin:14px auto;
  background:var(--surface);border:1px solid var(--line);
  border-radius:var(--r-lg);box-shadow:var(--shadow-shell);overflow:hidden}
.appbar{display:contents}

.side{grid-column:1;grid-row:1/3;background:var(--sidebar);
  border-right:1px solid var(--line);padding:15px 11px 13px;
  display:flex;flex-direction:column;gap:3px;overflow-y:auto}
.logo{display:flex;align-items:center;gap:9px;font-weight:660;font-size:14.5px;
  white-space:nowrap;padding:5px 7px 16px}
.logo .mark{width:30px;height:30px;border-radius:9px;
  background:linear-gradient(135deg,var(--s1) 0%,var(--s3) 100%);
  display:grid;place-items:center;color:#fff;font-size:11px;font-weight:700;flex:none}
.navlink{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:var(--r-sm);
  text-decoration:none;color:var(--muted);font-size:13.5px;font-weight:520;
  border:1px solid transparent;transition:background .12s,color .12s}
.navlink:hover{background:var(--surface);color:var(--fg)}
.navlink .ic16{color:var(--nav);opacity:.75}
.navlink:hover .ic16{opacity:1}
.navlink.on{background:var(--surface);border-color:var(--line);color:var(--fg);
  font-weight:640;box-shadow:var(--shadow)}
.navlink.on .ic16{opacity:1}
/* Navigation, not data: the hue is an aid to recognition, and the label
   beside it carries the meaning on its own. */
.navlink[data-k="tracker"]{--nav:var(--s1-ink)}
.navlink[data-k="analytics"]{--nav:var(--s3-ink)}
.navlink[data-k="config"]{--nav:var(--s4-ink)}
.navlink[data-k="about"]{--nav:var(--s2-ink)}
.sidefoot .navlink{--nav:var(--muted)}
.sidefoot{margin-top:auto;padding-top:12px;display:flex;flex-direction:column;gap:3px}
.credit{font-size:11.5px;line-height:1.4;color:var(--faint);padding:6px 10px 0;text-decoration:none}
.credit:hover{color:var(--muted)}
.sidefoot .navlink{cursor:pointer;background:none;border:1px solid transparent;
  width:100%;text-align:left;font:inherit;font-size:13.5px;color:var(--muted)}
.sidefoot .navlink svg{width:16px;height:16px;fill:currentColor;flex:none}

/* min-width:0 on both grid items: a grid child defaults to min-width:auto,
   so one wide descendant (the stats row, the tab strip) silently stretches
   the whole column past the viewport and clips instead of wrapping. */
.topbar{grid-column:2;grid-row:1;min-width:0;display:flex;align-items:center;gap:10px;
  padding:15px 22px 13px;background:var(--surface);position:relative}
.topbar h1{font-size:25px;font-weight:700;letter-spacing:-.03em;margin-right:4px;white-space:nowrap}
.barsearch{flex:1;max-width:330px;margin-left:auto;position:relative;display:flex}
.barsearch input{width:100%;padding:9px 14px 9px 36px;border:1px solid var(--line);
  border-radius:var(--pill);background:var(--bg);font-size:13.5px}
.barsearch input:focus{outline:2px solid var(--accent-soft);border-color:var(--accent);background:var(--surface)}
.barsearch .mag{position:absolute;left:13px;top:50%;transform:translateY(-50%);
  width:14px;height:14px;fill:var(--faint);pointer-events:none}
.topbar .spacer{flex:1}
.primary{display:inline-flex;align-items:center;gap:7px;background:var(--ink);color:var(--ink-fg);
  border:0;border-radius:var(--pill);padding:9px 17px;font-size:13.5px;font-weight:600;
  cursor:pointer;white-space:nowrap;transition:opacity .12s}
.primary:hover{opacity:.86}
.primary svg{width:14px;height:14px;fill:currentColor}
.iconbtn{background:var(--surface);border:1px solid var(--line);border-radius:50%;
  width:36px;height:36px;display:grid;place-items:center;color:var(--muted);cursor:pointer;
  flex:none;transition:background .12s,color .12s,border-color .12s}
.iconbtn:hover{background:var(--bg);color:var(--fg)}
.iconbtn svg{width:16px;height:16px;fill:currentColor}
.avatar{display:flex;align-items:center;gap:4px;background:none;border:0;cursor:pointer;
  color:var(--muted);padding:0;border-radius:var(--pill)}
.avatar .ini{width:36px;height:36px;border-radius:50%;background:var(--accent-soft);
  color:var(--accent);display:grid;place-items:center;font-size:12.5px;font-weight:700}
.avatar:hover .ini{filter:brightness(.96)}
.menu{position:absolute;top:100%;right:22px;margin-top:-4px;background:var(--raised);
  border:1px solid var(--line2);border-radius:12px;box-shadow:var(--shadow-lg);
  padding:5px;min-width:170px;z-index:50}
.menu button,.menu a{display:block;width:100%;text-align:left;border:0;background:none;
  padding:8px 12px;border-radius:7px;cursor:pointer;font-size:13.5px;color:var(--fg);text-decoration:none}
.menu button:hover,.menu a:hover{background:var(--soft)}

/* The one scrolling column. Both wrappers are the same slot: the tracker
   calls it .wrap, the other two use <main>. */
main,.wrap{grid-column:2;grid-row:2;min-width:0;overflow-y:auto;overscroll-behavior:contain;
  padding:4px 22px 26px}
main{max-width:none}
/* Flat by default: the border carries the card, and the only lift on a page
   belongs to the headline tiles. */
.card,section.panel{background:var(--surface);border:1px solid var(--line);
  border-radius:var(--r);box-shadow:none}

/* A tinted icon chip. Set --tone and --tone-bg, or use one of the slot
   classes. Always beside a text label, never carrying meaning alone. */
.chip{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;
  background:var(--tone-bg,var(--bg));color:var(--tone,var(--muted));flex:none}
.chip svg{width:16px;height:16px;fill:currentColor}
.t1{--tone:var(--s1-ink);--tone-bg:var(--s1-soft)}
.t2{--tone:var(--s2-ink);--tone-bg:var(--s2-soft)}
.t3{--tone:var(--s3-ink);--tone-bg:var(--s3-soft)}
.t4{--tone:var(--s4-ink);--tone-bg:var(--s4-soft)}

.login{max-width:360px;margin:16vh auto;padding:0 22px}
.login h1{font-size:19px;margin:0 0 6px}
.login p{color:var(--muted);font-size:14px;margin:0 0 18px}
.login input{width:100%;padding:10px 12px;border:1px solid var(--line2);
  border-radius:var(--r-sm);background:var(--surface);margin-bottom:10px}
.login button{width:100%;padding:10px;border-radius:var(--r-sm);border:0;
  background:var(--ink);color:var(--ink-fg);font-weight:620;cursor:pointer}
.err{color:var(--bad);font-size:13.5px;margin-top:10px}

/* Below the breakpoint the frame stops being a frame: the shell fills the
   screen, the sidebar becomes a scrolling strip, and the page scrolls. */
@media(max-width:900px){
  #app{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto minmax(0,1fr);
    height:auto;min-height:100vh;margin:0;border:0;border-radius:0;box-shadow:none}
  .side{grid-column:1;grid-row:1;flex-direction:row;align-items:center;gap:6px;
    border-right:0;border-bottom:1px solid var(--line);padding:9px 12px;overflow-x:auto}
  .logo{padding:0 10px 0 2px}
  .sidefoot{margin:0 0 0 auto;padding:0;flex-direction:row}
  .credit{display:none}
  .navlink{white-space:nowrap}
  .topbar{grid-column:1;grid-row:2;flex-wrap:wrap;padding:12px 14px}
  .topbar h1{font-size:21px}
  .barsearch{max-width:none;order:3;flex-basis:100%;margin-left:0}
  main,.wrap{grid-column:1;grid-row:3;overflow:visible;padding:4px 14px 80px}
}
`;

export const THEME_JS = String.raw`
const THEME_KEY='jobagent_theme';
const THEMES=['system','light','dark'];
const TICON={
  system:'<svg viewBox="0 0 16 16"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm0 1.5v11a5.5 5.5 0 0 1 0-11z"/></svg>',
  light:'<svg viewBox="0 0 16 16"><path d="M8 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM8 0v2m0 12v2M0 8h2m12 0h2M2.3 2.3l1.4 1.4m8.6 8.6 1.4 1.4m0-11.4-1.4 1.4m-8.6 8.6-1.4 1.4" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>',
  dark:'<svg viewBox="0 0 16 16"><path d="M13.5 10.3A6 6 0 0 1 5.7 2.5a6 6 0 1 0 7.8 7.8z"/></svg>',
};
let theme=localStorage.getItem(THEME_KEY)||'system';
if(!THEMES.includes(theme)) theme='system';
function applyTheme(t){
  const root=document.documentElement;
  if(t==='system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme',t);
  const el=document.getElementById('theme');
  if(el) el.innerHTML=TICON[t]+'<span>'+t[0].toUpperCase()+t.slice(1)+'</span>';
}
applyTheme(theme);
function wireTheme(){
  const el=document.getElementById('theme'); if(!el) return;
  el.onclick=()=>{ theme=THEMES[(THEMES.indexOf(theme)+1)%THEMES.length];
    localStorage.setItem(THEME_KEY,theme); applyTheme(theme); window.onThemeChange?.(); };
}
const TOKEN_KEY='jobagent_token';
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
`;

/** Sidebar entries: label, href, icon, and the key each page passes as `here`. */
const SECTIONS = [
  ['tracker', '/', 'Tracker', 'list'],
  ['analytics', '/analytics', 'Analytics', 'bars'],
  ['config', '/config', 'Profile', 'user'],
  ['about', '/about', 'About', 'info'],
];

/** The title the top bar wears, so no page carries a second copy of its name. */
const TITLES = { tracker: 'Job applications', analytics: 'Analytics', config: 'Profile', about: 'About' };

/**
 * The frame every page wears: the sidebar, and the top bar with the page
 * title, an optional search box, the page's own action, the theme toggle and
 * the account menu. It lived inside the tracker, which meant the other two
 * pages had a different header and drifted from it.
 *
 * Pages that need an extra control (the tracker's shortcut button, the
 * profile's Save) insert it at #bar-extra rather than forking the bar.
 *
 * `search` is the placeholder for the top-bar search input, for pages that
 * have something to search; omit it and the slot is not rendered at all.
 */
export const appbar = (here, { search = '' } = {}) => String.raw`
  <div class="appbar">
    <nav class="side">
      <span class="logo"><span class="mark">JA</span>Job agent</span>
      ${SECTIONS.map(([key, href, label, icon]) => `<a href="${href}" data-k="${key}"
        class="navlink ${here === key ? 'on' : ''}">${ico(icon)}<span>${label}</span></a>`).join('')}
      <div class="sidefoot">
        <button class="navlink theme" id="theme" title="Switch theme"></button>
        <a class="credit" href="https://github.com/takshashil-s/job-search-agent" target="_blank" rel="noopener">job-search-agent<br>by Takshashil Shambharkar</a>
      </div>
    </nav>
    <header class="topbar">
      <h1>${TITLES[here] ?? 'Job agent'}</h1>
      ${search ? `<label class="barsearch">
        <svg class="mag" viewBox="0 0 16 16"><path d="M11.7 10.3a6 6 0 1 0-1.4 1.4l3.3 3.3 1.4-1.4zM7 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z"/></svg>
        <input id="q" type="search" placeholder="${search}"></label>` : '<span class="spacer"></span>'}
      <span id="bar-extra"></span>
      <button class="avatar" id="avatar"><span class="ini" id="initials">··</span></button>
    </header>
  </div>`;

/** The account menu, identical on every page. */
export const AVATAR_JS = String.raw`
function wireAvatar(signOut){
  const el=document.getElementById('avatar'); if(!el)return;
  el.onclick=(e)=>{
    e.stopPropagation();
    document.querySelectorAll('.menu').forEach(m=>m.remove());
    const m=document.createElement('div');
    m.className='menu';
    m.innerHTML='<a href="/config">Profile settings</a><button id="signout">Sign out</button>';
    // The top bar, not .appbar: .appbar is display:contents and generates no
    // box, so an absolutely-positioned child of it would resolve against the
    // viewport and land off-screen.
    document.querySelector('.topbar').appendChild(m);
    m.querySelector('#signout').onclick=signOut;
    // Dismiss on a click OUTSIDE the menu. The containment test is the whole
    // point: this listened on mousedown and removed the menu unconditionally,
    // so pressing an item detached it before mouseup and no click event ever
    // fired. Both entries -- Profile settings and Sign out -- did nothing.
    setTimeout(()=>document.addEventListener('mousedown',function off(e){
      if(m.contains(e.target))return;
      m.remove(); document.removeEventListener('mousedown',off);
    }),0);
  };
}
function setInitials(name){
  const el=document.getElementById('initials'); if(!el)return;
  el.textContent=name
    ? name.split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join('')
    : '··';
}
`;

// One icon set for every page. The tracker had its own four-path copy; a
// second copy is the same drift the palette refactor removed. Paths are all
// 16x16 and fill-based so `fill:currentColor` is the only styling needed.
export const ICON_PATHS = {
  doc:    'M9 1H4a1.5 1.5 0 0 0-1.5 1.5v11A1.5 1.5 0 0 0 4 15h8a1.5 1.5 0 0 0 1.5-1.5V5.5L9 1zm2.5 12.5h-7v-11h4V6h3v7.5z',
  plane:  'M15 1 1 6.5l4.6 1.9L13 3.3 7.6 9.7l5 4.3L15 1z',
  check:  'M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm-1 11.4L3.6 8l1.1-1.1L7 9.2l4.3-4.3 1.1 1.1L7 11.4z',
  people: 'M5.5 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm6 .5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5.5 8.5c-2.3 0-4.5 1.2-4.5 2.8V14h9v-2.7c0-1.6-2.2-2.8-4.5-2.8zm6 .5c-.4 0-.8 0-1.2.1.7.7 1.2 1.5 1.2 2.7V14H15v-2.3c0-1.3-1.8-2.2-3.5-2.2z',
  funnel: 'M1 2h14l-5.2 6.1V14L6.2 12V8.1L1 2z',
  pin:    'M8 0C5.2 0 3 2.2 3 5c0 3.6 5 11 5 11s5-7.4 5-11c0-2.8-2.2-5-5-5zm0 7a2 2 0 1 1 0-4 2 2 0 0 1 0 4z',
  spark:  'M8 0l1.7 4.6L14.4 6l-4.7 1.4L8 12l-1.7-4.6L1.6 6l4.7-1.4L8 0zm5 9l.8 2.2 2.2.8-2.2.8L13 15l-.8-2.2-2.2-.8 2.2-.8L13 9z',
  badge:  'M8 0 1 3v5c0 3.6 3 6.6 7 8 4-1.4 7-4.4 7-8V3L8 0zm3.6 5.9-4.3 4.3-2.9-2.9 1.1-1.1 1.8 1.8 3.2-3.2 1.1 1.1z',
  cal:    'M5 0v1.5H3.5A1.5 1.5 0 0 0 2 3v11a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 14 14V3a1.5 1.5 0 0 0-1.5-1.5H11V0H9.5v1.5h-3V0H5zM3.5 6h9v8h-9V6z',
  bars:   'M1 14h2V8H1v6zm4 0h2V2H5v12zm4 0h2V5H9v9zm4 0h2v-4h-2v4z',
  list:   'M1 3h3v2H1V3zm5 0h9v2H6V3zM1 7h3v2H1V7zm5 0h9v2H6V7zm-5 4h3v2H1v-2zm5 0h9v2H6v-2z',
  user:   'M8 1a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm0 8.5c-3.3 0-6 1.8-6 4V15h12v-1.5c0-2.2-2.7-4-6-4z',
  bag:    'M6 0a2 2 0 0 0-2 2v1H1.5A1.5 1.5 0 0 0 0 4.5V13a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 16 13V4.5A1.5 1.5 0 0 0 14.5 3H12V2a2 2 0 0 0-2-2H6zm0 2h4v1H6V2z',
  globe:  'M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm0 1.6c1 0 2 1.6 2.4 4H5.6C6 3.2 7 1.6 8 1.6zM5.3 7.2h5.4a14 14 0 0 1 0 1.6H5.3a14 14 0 0 1 0-1.6zm.3 4h4.8C10 13.2 9 14.4 8 14.4s-2-1.2-2.4-3.2z',
  ban:    'M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zM2.4 8a5.6 5.6 0 0 1 8.8-4.6L3.4 11.2A5.5 5.5 0 0 1 2.4 8zm5.6 5.6a5.5 5.5 0 0 1-3.2-1l7.8-7.8A5.6 5.6 0 0 1 8 13.6z',
  chat:   'M2 1.5A1.5 1.5 0 0 0 .5 3v7A1.5 1.5 0 0 0 2 11.5h2V15l3.5-3.5H14A1.5 1.5 0 0 0 15.5 10V3A1.5 1.5 0 0 0 14 1.5H2z',
  id:     'M1.5 2A1.5 1.5 0 0 0 0 3.5v9A1.5 1.5 0 0 0 1.5 14h13A1.5 1.5 0 0 0 16 12.5v-9A1.5 1.5 0 0 0 14.5 2h-13zm3.8 2.2a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zM9.5 5H14v1.4H9.5V5zm0 2.8H14v1.4H9.5V7.8zM5.3 8.8c1.8 0 3.2.9 3.2 2v1H2.1v-1c0-1.1 1.4-2 3.2-2z',
  inbox:  'M2.6 2 .8 7.5V13A1.5 1.5 0 0 0 2.3 14.5h11.4A1.5 1.5 0 0 0 15.2 13V7.5L13.4 2H2.6zm1.1 1.5h8.6l1.2 3.7H10a2 2 0 0 1-4 0H2.5l1.2-3.7z',
  ext:    'M9 1v1.5h3.4L6.7 8.2l1.1 1.1 5.7-5.7V7H15V1H9zM2.5 2.5A1.5 1.5 0 0 0 1 4v9.5A1.5 1.5 0 0 0 2.5 15H12a1.5 1.5 0 0 0 1.5-1.5V9.5H12v4H2.5V4h4V2.5h-4z',
  clock:  'M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm.8 3.6v4.1l3.3 2-.8 1.3-4.1-2.5V3.6h1.6z',
  bolt:   'M9.5 0 2 9h4.5L6 16l7.5-9H9l.5-7z',
  flag:   'M3 1v14H1.6V1H3zm9.9 1H4.4v6.4h8.5l-2-3.2 2-3.2z',
  city:   'M1 15V6l4-2v2l4-2v3h2V2h2v5h2v8H1zm2-2h2v-2H3v2zm4 0h2v-2H7v2zm4 0h2v-2h-2v2z',
  map:    'M6 1 1 3v12l5-2 4 2 5-2V1l-5 2-4-2zm0 1.8 4 2v8.4l-4-2V2.8z',
  caret:  'M4 6l4 4 4-4z',
  info:   'M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm.9 12.2H7.1V6.8h1.8v5.4zM8 5.6a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2z',
  refresh:'M13.7 2.3A7.9 7.9 0 0 0 8 0a8 8 0 1 0 7.7 10h-2.1A6 6 0 1 1 8 2c1.7 0 3.1.7 4.2 1.8L9 7h7V0l-2.3 2.3z',
  sort:   'M4 2v9.1L1.9 9 1 10l3.5 3.5L8 10l-.9-1-2.1 2.1V2H4zm6 1.9L12.1 6 13 5 9.5 1.5 6 5l.9 1L9 3.9V13h1V3.9z',
  shield: 'M8 0 6 2.6 2.8 2l-.3 3.2L0 6.8l1.7 2.7L.6 12.5l3.1.8L4.9 16 8 14.5 11.1 16l1.2-2.7 3.1-.8-1.1-3 1.7-2.7-2.5-1.6L13.2 2 10 2.6 8 0zm-.8 10.8L4.4 8l1.1-1.1 1.7 1.7 3.3-3.3L11.6 6l-4.4 4.8z',
};

// Server-rendered icon, for the static parts of a page.
export const ico = (name, cls = 'ic16') =>
  `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="${ICON_PATHS[name]}"/></svg>`;

// The same paths handed to the page's own inline script, so client-rendered
// rows use the identical set instead of a hand-copied subset.
export const ICONS_JS = `
const ICON_PATHS=${JSON.stringify(ICON_PATHS)};
const ico=(n,c)=>'<svg class="'+(c||'ic16')+'" viewBox="0 0 16 16" aria-hidden="true"><path d="'+(ICON_PATHS[n]||'')+'"/></svg>';
`;

// Inlined so there is no /favicon.ico request to 404.
export const FAVICON = '<link rel="icon" href="data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 16 16\'><rect width=\'16\' height=\'16\' rx=\'3.5\' fill=\'%232a78d6\'/><path fill=\'%23fff\' d=\'M6 0a2 2 0 0 0-2 2v1H2.6A1.4 1.4 0 0 0 1.2 4.4V12a1.4 1.4 0 0 0 1.4 1.4h10.8A1.4 1.4 0 0 0 14.8 12V4.4A1.4 1.4 0 0 0 13.4 3H12V2a2 2 0 0 0-2-2H6zm0 2h4v1H6V2z\' transform=\'translate(0 1.2) scale(.88)\'/></svg>">';
