/**
 * The design system all three pages share: tokens, base styles, and the frame.
 *
 * Each page used to carry its own copy of the palette, so a token changed in
 * one place quietly diverged in the others. Chart colours come from a
 * validated set rather than taste — green/red for "sponsors / does not"
 * failed CVD separation at delta-E 4.1 (deuteranopia) and was replaced with
 * blue/orange, which clears every gate in both modes. The appearance panel
 * changes the UI accent only; the chart slots stay the validated set.
 *
 * The frame is a frosted-glass app shell floating over soft colour orbs: one
 * blurred pane (#app) with an icon rail on the left, a top bar, and one
 * scrolling content column. Cards inside are translucent layers on that pane,
 * so only the frame pays for the blur. On a phone the rail becomes a floating
 * dock at the bottom. Every page gets the frame from `appbar()`.
 */

export const TOKENS = String.raw`
:root{
  color-scheme:light;
  /* the UI accent: set by the appearance panel (palette or custom colour) */
  --pal-l:#2470cb; --pal-d:#5aa2ff;
  --orb-a:#2a78d6; --orb-b:#1baf7a; --orb-c:#c0479f; --orb-o:.5;
  /* surfaces and ink: glass layers, so most surfaces are translucent */
  --canvas:#e9eef5;              /* the page behind the glass */
  --glass:rgba(255,255,255,.5);  /* the frame pane */
  --glass-line:rgba(255,255,255,.78);
  --bg:rgba(236,241,247,.66);    /* the light neutral used INSIDE a card */
  --surface:rgba(255,255,255,.72); --raised:rgba(255,255,255,.95); --sidebar:transparent;
  --fg:#0d141b; --muted:#56626f; --faint:#7d8996;
  --line:rgba(13,20,27,.08); --line2:rgba(13,20,27,.15); --soft:rgba(13,20,27,.05);
  --accent:var(--pal-l); --accent-soft:color-mix(in srgb,var(--accent) 13%,transparent);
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
  --grid:rgba(13,20,27,.08); --axis:#7d8996;
  /* meaning, not decoration */
  --good:#0ca30c; --good-soft:#e8f6e8;
  --warn:#92650a; --warn-soft:#fdf4e3;
  --bad:#d03b3b; --bad-soft:#fdecee;
  --shadow:0 1px 2px rgba(13,20,27,.04),0 6px 20px rgba(13,20,27,.05);
  --shadow-tile:0 1px 2px rgba(13,20,27,.05),0 8px 24px rgba(13,20,27,.08);
  --shadow-shell:0 1px 2px rgba(13,20,27,.05),0 24px 64px rgba(13,20,27,.12);
  --shadow-lg:0 14px 40px rgba(13,20,27,.18);
  /* Roundness is one dial: every radius scales with it. */
  --round:1;
  --r-lg:calc(26px*var(--round)); --r:calc(18px*var(--round)); --r-sm:calc(12px*var(--round)); --pill:999px;
  --sidew:84px; --blur:30px;
}
/* Dark is selected, not flipped: its own steps from the same hues, validated
   against the dark surface. Declared under both scopes so the toggle wins in
   either direction. */
@media(prefers-color-scheme:dark){:root:not([data-theme="light"]){
  color-scheme:dark;
  --orb-o:.4;
  --canvas:#06090e; --glass:rgba(12,17,24,.56); --glass-line:rgba(255,255,255,.09);
  --bg:rgba(255,255,255,.035);
  --surface:rgba(26,34,45,.6); --raised:rgba(22,30,40,.97); --sidebar:transparent;
  --fg:#e9eff6; --muted:#9aa7b5; --faint:#6e7c8b;
  --line:rgba(255,255,255,.08); --line2:rgba(255,255,255,.15); --soft:rgba(255,255,255,.06);
  --accent:var(--pal-d); --accent-soft:color-mix(in srgb,var(--accent) 22%,transparent);
  --ink:#e9eff6; --ink-fg:#0a0e13;
  --s1:#3987e5; --s2:#d95926; --s3:#199e70; --s4:#c0479f;
  --s1-soft:#122440; --s1-ink:#3987e5;
  --s2-soft:#2a1711; --s2-ink:#d95926;
  --s3-soft:#0f2620; --s3-ink:#199e70;
  --s4-soft:#281426; --s4-ink:#c0479f;
  --grid:rgba(255,255,255,.08); --axis:#6e7c8b;
  --good:#0ca30c; --good-soft:#102619;
  --warn:#e2ad48; --warn-soft:#2a2112;
  --bad:#e66767; --bad-soft:#2d1418;
  --shadow:none; --shadow-tile:0 8px 22px rgba(0,0,0,.4);
  --shadow-shell:0 24px 64px rgba(0,0,0,.6); --shadow-lg:0 14px 40px rgba(0,0,0,.6);
}}
:root[data-theme="dark"]{
  color-scheme:dark;
  --orb-o:.4;
  --canvas:#06090e; --glass:rgba(12,17,24,.56); --glass-line:rgba(255,255,255,.09);
  --bg:rgba(255,255,255,.035);
  --surface:rgba(26,34,45,.6); --raised:rgba(22,30,40,.97); --sidebar:transparent;
  --fg:#e9eff6; --muted:#9aa7b5; --faint:#6e7c8b;
  --line:rgba(255,255,255,.08); --line2:rgba(255,255,255,.15); --soft:rgba(255,255,255,.06);
  --accent:var(--pal-d); --accent-soft:color-mix(in srgb,var(--accent) 22%,transparent);
  --ink:#e9eff6; --ink-fg:#0a0e13;
  --s1:#3987e5; --s2:#d95926; --s3:#199e70; --s4:#c0479f;
  --s1-soft:#122440; --s1-ink:#3987e5;
  --s2-soft:#2a1711; --s2-ink:#d95926;
  --s3-soft:#0f2620; --s3-ink:#199e70;
  --s4-soft:#281426; --s4-ink:#c0479f;
  --grid:rgba(255,255,255,.08); --axis:#6e7c8b;
  --good:#0ca30c; --good-soft:#102619;
  --warn:#e2ad48; --warn-soft:#2a2112;
  --bad:#e66767; --bad-soft:#2d1418;
  --shadow:none; --shadow-tile:0 8px 22px rgba(0,0,0,.4);
  --shadow-shell:0 24px 64px rgba(0,0,0,.6); --shadow-lg:0 14px 40px rgba(0,0,0,.6);
}
/* Palettes for the UI accent and the background orbs. Each accent was
   measured: the light step clears 4.5:1 on white, the dark step on the dark
   surface. A custom colour is set inline by the appearance panel. */
html[data-accent="teal"]{--pal-l:#0b7f74;--pal-d:#3cc7b6;--orb-a:#0f9a8c;--orb-b:#2a78d6;--orb-c:#7bc96f}
html[data-accent="violet"]{--pal-l:#6a4ad6;--pal-d:#a08cff;--orb-a:#7c5cff;--orb-b:#c0479f;--orb-c:#2a78d6}
html[data-accent="rose"]{--pal-l:#c0396a;--pal-d:#f27aa3;--orb-a:#e0507f;--orb-b:#eb6834;--orb-c:#7c5cff}
html[data-accent="amber"]{--pal-l:#9c5a00;--pal-d:#f0a63c;--orb-a:#f0a63c;--orb-b:#eb6834;--orb-c:#1baf7a}
html[data-round="sharp"]{--round:.4}
html[data-round="round"]{--round:1.45}
`;

/** The swatches the appearance panel offers: key, name, the colour it shows. */
const PALETTES = [
  ['ocean', 'Ocean', '#2a78d6'],
  ['teal', 'Teal', '#0f9a8c'],
  ['violet', 'Violet', '#7c5cff'],
  ['rose', 'Rose', '#e0507f'],
  ['amber', 'Amber', '#f0a63c'],
];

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
body{background:var(--canvas);color:var(--fg);min-height:100vh;
  font:15px/1.5 ui-sans-serif,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  -webkit-font-smoothing:antialiased}
/* The colour behind the glass: three soft orbs, blurred, drifting slowly.
   Pure CSS, no image, and still under "calmer motion". */
body::before{content:"";position:fixed;inset:-12%;z-index:-1;pointer-events:none;opacity:var(--orb-o);
  background:
    radial-gradient(36% 42% at 16% 20%,var(--orb-a),transparent 70%),
    radial-gradient(32% 38% at 84% 16%,var(--orb-b),transparent 70%),
    radial-gradient(40% 44% at 72% 90%,var(--orb-c),transparent 70%);
  filter:blur(36px);animation:orbs 40s ease-in-out infinite alternate}
@keyframes orbs{to{transform:translate3d(3%,-2.5%,0) scale(1.07)}}
button,input,select,textarea{font:inherit;color:inherit}
::selection{background:var(--accent-soft)}
h1,h2,h3{letter-spacing:-.015em;margin:0}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Icons are never the only signal: each one sits beside its own text label,
   and is hidden from assistive tech so nothing is announced twice. */
.ic16{width:16px;height:16px;fill:currentColor;flex:none}
.ic14{width:14px;height:14px;fill:currentColor;flex:none}
.ttl{display:flex;align-items:center;gap:8px}
.ttl .ic16{color:var(--accent)}

/* ---------- the app shell ----------
   #app is the grid and the one frosted pane; .appbar is display:contents so
   the rail and top bar it renders become grid items of #app rather than a box
   inside it. The content column is the only thing that scrolls. */
#app{display:grid;grid-template-columns:var(--sidew) minmax(0,1fr);
  grid-template-rows:auto minmax(0,1fr);position:relative;isolation:isolate;
  width:min(1560px,calc(100% - 28px));height:calc(100vh - 28px);margin:14px auto;
  border:1px solid var(--glass-line);border-radius:var(--r-lg);box-shadow:var(--shadow-shell);overflow:hidden}
/* The blur lives on a layer behind the frame, not on #app itself: an element
   with backdrop-filter becomes the containing block for position:fixed
   children, which pinned the phone dock to the bottom of the PAGE. */
#app::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:var(--glass);
  -webkit-backdrop-filter:blur(var(--blur)) saturate(170%);backdrop-filter:blur(var(--blur)) saturate(170%)}
.appbar{display:contents}

/* The icon rail. Every icon keeps its label under it, so the icon is never
   the only signal. The highlight behind the current page is one element
   (.navpill) that slides to the link you pick before the page changes. */
.side{grid-column:1;grid-row:1/3;position:relative;background:var(--sidebar);
  border-right:1px solid var(--line);padding:14px 10px 12px;
  display:flex;flex-direction:column;gap:4px;overflow-y:auto;overflow-x:hidden}
.logo{display:grid;place-items:center;padding:2px 0 14px}
.logo .mark{width:38px;height:38px;border-radius:calc(12px*var(--round));
  background:linear-gradient(135deg,var(--accent) 0%,var(--orb-b) 100%);
  display:grid;place-items:center;color:#fff;font-size:12px;font-weight:700;flex:none;
  box-shadow:0 6px 18px color-mix(in srgb,var(--accent) 35%,transparent)}
.navpill{position:absolute;left:10px;right:10px;top:0;height:0;z-index:0;pointer-events:none;
  border-radius:var(--r-sm);background:var(--surface);border:1px solid var(--glass-line);
  box-shadow:var(--shadow-tile);opacity:0;
  transition:transform .34s cubic-bezier(.3,.9,.3,1),height .34s cubic-bezier(.3,.9,.3,1),width .34s cubic-bezier(.3,.9,.3,1)}
.navlink{position:relative;z-index:1;display:flex;flex-direction:column;align-items:center;gap:5px;
  padding:10px 4px 8px;border-radius:var(--r-sm);text-decoration:none;color:var(--muted);
  font-size:11px;font-weight:560;letter-spacing:.01em;text-align:center;line-height:1.2;
  border:0;background:none;transition:color .15s,background .15s}
.navlink .ic16{width:19px;height:19px;color:var(--nav);opacity:.8}
.navlink:hover{color:var(--fg)}
.navlink:not(.on):hover{background:var(--soft)}
.navlink:hover .ic16{opacity:1}
.navlink.on{color:var(--fg);font-weight:680}
.navlink.on .ic16{opacity:1}
.navlink:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
/* Navigation, not data: the hue is an aid to recognition, and the label
   beside it carries the meaning on its own. */
.navlink[data-k="tracker"]{--nav:var(--s1-ink)}
.navlink[data-k="analytics"]{--nav:var(--s3-ink)}
.navlink[data-k="config"]{--nav:var(--s4-ink)}
.navlink[data-k="about"]{--nav:var(--s2-ink)}
.sidefoot .navlink{--nav:var(--muted)}
.sidefoot{margin-top:auto;padding-top:10px;display:flex;flex-direction:column;gap:2px}
.sidefoot .navlink{cursor:pointer;width:100%;font:inherit;font-size:11px;font-weight:560;color:var(--muted)}
.sidefoot .navlink svg{width:18px;height:18px;fill:currentColor;flex:none}
.credit{font-size:11.5px;line-height:1.4;color:var(--faint);text-decoration:none}
.credit:hover{color:var(--muted)}

/* min-width:0 on both grid items: a grid child defaults to min-width:auto,
   so one wide descendant (the stats row, the tab strip) silently stretches
   the whole column past the viewport and clips instead of wrapping. */
.topbar{grid-column:2;grid-row:1;min-width:0;display:flex;align-items:center;gap:10px;
  padding:16px 24px 13px;background:transparent;position:relative}
.topbar h1{font-size:25px;font-weight:720;letter-spacing:-.03em;margin-right:4px;white-space:nowrap}
.barsearch{flex:1;max-width:340px;margin-left:auto;position:relative;display:flex}
.barsearch input{width:100%;padding:9px 14px 9px 36px;border:1px solid var(--glass-line);
  border-radius:var(--pill);background:var(--surface);font-size:13.5px;box-shadow:var(--shadow)}
.barsearch input:focus{outline:2px solid var(--accent-soft);border-color:var(--accent)}
.barsearch .mag{position:absolute;left:13px;top:50%;transform:translateY(-50%);
  width:14px;height:14px;fill:var(--faint);pointer-events:none}
.topbar .spacer{flex:1}
.primary{display:inline-flex;align-items:center;gap:7px;background:var(--ink);color:var(--ink-fg);
  border:0;border-radius:var(--pill);padding:9px 17px;font-size:13.5px;font-weight:600;
  cursor:pointer;white-space:nowrap;transition:opacity .12s,transform .12s}
.primary:hover{opacity:.88}
.primary svg{width:14px;height:14px;fill:currentColor}
.iconbtn{background:var(--surface);border:1px solid var(--glass-line);border-radius:50%;
  width:36px;height:36px;display:grid;place-items:center;color:var(--muted);cursor:pointer;
  flex:none;transition:background .12s,color .12s,border-color .12s}
.iconbtn:hover{background:var(--raised);color:var(--fg)}
.iconbtn svg{width:16px;height:16px;fill:currentColor}
.avatar{display:flex;align-items:center;gap:4px;background:none;border:0;cursor:pointer;
  color:var(--muted);padding:0;border-radius:var(--pill)}
.avatar .ini{width:36px;height:36px;border-radius:50%;background:var(--accent-soft);
  color:var(--accent);display:grid;place-items:center;font-size:12.5px;font-weight:700;
  border:1px solid var(--glass-line)}
.avatar:hover .ini{filter:brightness(.96)}
.menu{position:absolute;top:100%;right:22px;margin-top:-4px;background:var(--raised);
  -webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);
  border:1px solid var(--glass-line);border-radius:calc(12px*var(--round));box-shadow:var(--shadow-lg);
  padding:5px;min-width:170px;z-index:50}
.menu button,.menu a{display:block;width:100%;text-align:left;border:0;background:none;
  padding:8px 12px;border-radius:7px;cursor:pointer;font-size:13.5px;color:var(--fg);text-decoration:none}
.menu button:hover,.menu a:hover{background:var(--soft)}

/* The one scrolling column. Both wrappers are the same slot: the tracker
   calls it .wrap, the other two use <main>. */
main,.wrap{grid-column:2;grid-row:2;min-width:0;overflow-y:auto;overscroll-behavior:contain;
  padding:4px 24px 28px}
main{max-width:none}
/* Cards are translucent layers on the frame's glass: a bright edge and a
   soft shadow carry the shape. */
.card,section.panel{background:var(--surface);border:1px solid var(--glass-line);
  border-radius:var(--r);box-shadow:var(--shadow)}

/* A tinted icon chip. Set --tone and --tone-bg, or use one of the slot
   classes. Always beside a text label, never carrying meaning alone. */
.chip{width:32px;height:32px;border-radius:calc(10px*var(--round));display:grid;place-items:center;
  background:var(--tone-bg,var(--bg));color:var(--tone,var(--muted));flex:none}
.chip svg{width:16px;height:16px;fill:currentColor}
.t1{--tone:var(--s1-ink);--tone-bg:var(--s1-soft)}
.t2{--tone:var(--s2-ink);--tone-bg:var(--s2-soft)}
.t3{--tone:var(--s3-ink);--tone-bg:var(--s3-soft)}
.t4{--tone:var(--s4-ink);--tone-bg:var(--s4-soft)}

.login{max-width:380px;margin:16vh auto;padding:26px 26px 22px;background:var(--glass);
  -webkit-backdrop-filter:blur(var(--blur)) saturate(170%);backdrop-filter:blur(var(--blur)) saturate(170%);
  border:1px solid var(--glass-line);border-radius:var(--r-lg);box-shadow:var(--shadow-shell)}
.login h1{font-size:19px;margin:0 0 6px}
.login p{color:var(--muted);font-size:14px;margin:0 0 18px}
.login input{width:100%;padding:10px 12px;border:1px solid var(--line2);
  border-radius:var(--r-sm);background:var(--surface);margin-bottom:10px}
.login button{width:100%;padding:10px;border-radius:var(--r-sm);border:0;
  background:var(--ink);color:var(--ink-fg);font-weight:620;cursor:pointer}
.err{color:var(--bad);font-size:13.5px;margin-top:10px}

/* ---------- the appearance panel ---------- */
.look{position:fixed;left:calc((100vw - min(1560px,100vw - 28px))/2 + var(--sidew) + 12px);bottom:26px;z-index:60;
  width:330px;max-height:calc(100vh - 52px);overflow:auto;background:var(--raised);
  -webkit-backdrop-filter:blur(24px) saturate(170%);backdrop-filter:blur(24px) saturate(170%);
  border:1px solid var(--glass-line);border-radius:var(--r);box-shadow:var(--shadow-lg);padding:16px 18px 14px}
.lookhead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.lookhead h2{font-size:15.5px;font-weight:700}
.look .row{margin-top:15px}
.look .lbl{font-size:11px;font-weight:660;color:var(--faint);text-transform:uppercase;letter-spacing:.07em;margin-bottom:7px}
.seg2{display:flex;gap:3px;background:var(--soft);border-radius:var(--pill);padding:3px}
.seg2 button{flex:1;border:0;background:none;border-radius:var(--pill);padding:6px 8px;
  font-size:12.5px;color:var(--muted);cursor:pointer;white-space:nowrap}
.seg2 button:hover{color:var(--fg)}
.seg2 button[aria-pressed="true"]{background:var(--surface);color:var(--fg);font-weight:640;
  box-shadow:var(--shadow-tile)}
.sw{display:flex;gap:9px;align-items:center;flex-wrap:wrap}
.sw button{width:30px;height:30px;border-radius:50%;cursor:pointer;background:var(--c);
  border:3px solid var(--raised);box-shadow:0 0 0 1px var(--line2)}
.sw button[aria-pressed="true"]{box-shadow:0 0 0 2px var(--fg)}
.sw .cust{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;color:var(--muted);cursor:pointer;
  padding:3px 10px 3px 3px;border-radius:var(--pill);border:1px solid var(--line2)}
.sw .cust input{width:24px;height:24px;border:0;padding:0;background:none;cursor:pointer;border-radius:50%}
.sw .cust input::-webkit-color-swatch-wrapper{padding:0}
.sw .cust input::-webkit-color-swatch{border:0;border-radius:50%}
.sw .cust[aria-pressed="true"]{border-color:var(--fg);color:var(--fg)}
.tg{display:flex;align-items:center;gap:9px;font-size:13.5px;cursor:pointer}
.tg input{width:16px;height:16px;accent-color:var(--accent)}
.tg small{display:block;color:var(--faint);font-size:12px}
.lookfoot{display:flex;align-items:center;justify-content:space-between;gap:10px;
  margin-top:16px;padding-top:12px;border-top:1px solid var(--line)}
.linkbtn{border:0;background:none;padding:0;color:var(--accent);font-size:13px;cursor:pointer}
.lookfoot .credit{text-align:right}

/* ---------- density, motion ---------- */
html[data-density="compact"] body{font-size:14px}
html[data-density="compact"] .topbar{padding:11px 18px 9px}
html[data-density="compact"] .topbar h1{font-size:22px}
html[data-density="compact"] main,html[data-density="compact"] .wrap{padding:2px 18px 20px}
html[data-density="compact"] .card{padding:11px 14px;margin-bottom:7px}
html[data-density="compact"] .panel,html[data-density="compact"] .ov{padding:13px 15px;margin-bottom:10px}
html[data-density="compact"] .stat{padding:10px 12px}
html[data-density="compact"] .stat .v{font-size:23px}
html[data-density="compact"] .tile{padding:11px 13px}
html[data-density="compact"] .tile .v{font-size:24px}
html[data-density="compact"] .navlink{padding:8px 4px 6px}
html[data-motion="calm"] *,html[data-motion="calm"] *::before,html[data-motion="calm"] *::after{
  animation:none!important;transition:none!important}
@media(prefers-reduced-motion:reduce){body::before{animation:none}.navpill{transition:none}}

/* Below the breakpoint the frame fills the screen, the page scrolls, and the
   rail becomes a floating dock at the bottom, the highlight sliding sideways. */
@media(max-width:900px){
  #app{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);
    width:100%;height:auto;min-height:100vh;margin:0;border:0;border-radius:0;box-shadow:none}
  .side{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:40;
    flex-direction:row;align-items:center;gap:2px;padding:6px;max-width:calc(100vw - 20px);
    background:var(--glass);-webkit-backdrop-filter:blur(24px) saturate(170%);backdrop-filter:blur(24px) saturate(170%);
    border:1px solid var(--glass-line);border-radius:var(--pill);box-shadow:var(--shadow-lg);overflow:visible}
  .logo{display:none}
  .navpill{left:0;right:auto;top:6px;bottom:6px;height:auto;width:0;border-radius:var(--pill)}
  .navlink{padding:7px 8px 5px;min-width:52px;border-radius:var(--pill)}
  .sidefoot{margin:0;padding:0 0 0 4px;flex-direction:row;gap:2px;border-left:1px solid var(--line)}
  .sidefoot .navlink{width:auto}
  .topbar{grid-column:1;grid-row:1;flex-wrap:wrap;padding:14px 14px 10px}
  .topbar h1{font-size:21px}
  .barsearch{max-width:none;order:3;flex-basis:100%;margin-left:0}
  main,.wrap{grid-column:1;grid-row:2;overflow:visible;padding:4px 14px 112px}
  .look{left:12px;right:12px;bottom:92px;width:auto}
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
  syncLook();
}
function setTheme(t){ theme=t; localStorage.setItem(THEME_KEY,theme); applyTheme(theme); window.onThemeChange?.(); }

/* Appearance: palette, roundness, density and motion, kept per browser. */
const LOOK_KEY='jobagent_look';
const LOOK_DEF={accent:'ocean',custom:'',round:'default',density:'comfortable',calm:false};
let look={...LOOK_DEF};
try{ look={...LOOK_DEF,...JSON.parse(localStorage.getItem(LOOK_KEY)||'{}')}; }catch(e){}
const HEX=/^#[0-9a-f]{6}$/i;
// A lighter step of a custom colour for dark mode: mixed toward white.
function lighten(hex,p){
  const n=parseInt(hex.slice(1),16);
  const ch=[n>>16&255,n>>8&255,n&255].map(c=>Math.round(c+(255-c)*p));
  return '#'+ch.map(c=>c.toString(16).padStart(2,'0')).join('');
}
function applyLook(){
  const r=document.documentElement;
  r.setAttribute('data-accent',look.accent);
  if(look.accent==='custom'&&HEX.test(look.custom)){
    r.style.setProperty('--pal-l',look.custom); r.style.setProperty('--pal-d',lighten(look.custom,.35));
    r.style.setProperty('--orb-a',look.custom);
  } else ['--pal-l','--pal-d','--orb-a'].forEach(p=>r.style.removeProperty(p));
  r.setAttribute('data-round',look.round);
  r.setAttribute('data-density',look.density);
  const calm=look.calm||matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(calm) r.setAttribute('data-motion','calm'); else r.removeAttribute('data-motion');
  syncLook();
  requestAnimationFrame(()=>placePill(false));
}
function saveLook(){ try{localStorage.setItem(LOOK_KEY,JSON.stringify(look));}catch(e){} applyLook(); }
function syncLook(){
  const p=document.getElementById('look'); if(!p) return;
  p.querySelectorAll('[data-set] button').forEach(b=>{
    const set=b.parentElement.dataset.set;
    const cur=set==='theme'?theme:look[set];
    b.setAttribute('aria-pressed',String(b.dataset.v===cur));
  });
  p.querySelectorAll('.sw button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pal===look.accent)));
  const cust=p.querySelector('.cust'); if(cust) cust.setAttribute('aria-pressed',String(look.accent==='custom'));
  const ci=document.getElementById('lk-custom'); if(ci&&HEX.test(look.custom)) ci.value=look.custom;
  const calm=document.getElementById('lk-calm'); if(calm) calm.checked=Boolean(look.calm);
}
// Slide the highlight behind the current page: down the rail on a wide
// screen, sideways along the dock on a phone.
function placePill(animate){
  const side=document.querySelector('.side'), pill=side&&side.querySelector('.navpill');
  const on=side&&side.querySelector('a.navlink.on');
  if(!pill||!on||!on.offsetWidth) return;
  if(!animate){ pill.style.transition='none'; }
  if(matchMedia('(max-width: 900px)').matches){
    pill.style.height=''; pill.style.width=on.offsetWidth+'px';
    pill.style.transform='translateX('+on.offsetLeft+'px)';
  } else {
    pill.style.width=''; pill.style.height=on.offsetHeight+'px';
    pill.style.transform='translateY('+on.offsetTop+'px)';
  }
  pill.style.opacity='1';
  if(!animate){ pill.offsetHeight; pill.style.transition=''; }
}
function wireNav(){
  const side=document.querySelector('.side'); if(!side||side.dataset.wired) return;
  side.dataset.wired='1';
  side.querySelectorAll('a.navlink').forEach(a=>a.addEventListener('click',e=>{
    if(a.classList.contains('on')||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey) return;
    if(document.documentElement.getAttribute('data-motion')==='calm') return;
    e.preventDefault();
    side.querySelectorAll('a.navlink').forEach(x=>x.classList.toggle('on',x===a));
    placePill(true);
    setTimeout(()=>{ location.href=a.href; },200);
  }));
  addEventListener('resize',()=>placePill(false));
  placePill(false);
}
function wireLook(){
  const p=document.getElementById('look'), btn=document.getElementById('look-btn');
  if(!p||!btn||p.dataset.wired) return;
  p.dataset.wired='1';
  const close=()=>{ p.hidden=true; btn.setAttribute('aria-expanded','false'); };
  btn.onclick=(e)=>{ e.stopPropagation(); p.hidden=!p.hidden; btn.setAttribute('aria-expanded',String(!p.hidden)); syncLook(); };
  document.getElementById('look-close').onclick=close;
  p.querySelectorAll('[data-set] button').forEach(b=>b.onclick=()=>{
    const set=b.parentElement.dataset.set;
    if(set==='theme') setTheme(b.dataset.v); else { look[set]=b.dataset.v; saveLook(); }
  });
  p.querySelectorAll('.sw button').forEach(b=>b.onclick=()=>{ look.accent=b.dataset.pal; saveLook(); });
  document.getElementById('lk-custom').oninput=(e)=>{ look.accent='custom'; look.custom=e.target.value; saveLook(); };
  document.getElementById('lk-calm').onchange=(e)=>{ look.calm=e.target.checked; saveLook(); };
  document.getElementById('look-reset').onclick=()=>{ look={...LOOK_DEF}; saveLook(); setTheme('system'); };
  // Close on Escape, or on a press outside the panel (and its button).
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&!p.hidden) close(); });
  document.addEventListener('mousedown',e=>{ if(!p.hidden&&!p.contains(e.target)&&!btn.contains(e.target)) close(); });
  syncLook();
}
applyTheme(theme);
applyLook();
function wireTheme(){
  const el=document.getElementById('theme');
  if(el&&!el.dataset.wired){ el.dataset.wired='1';
    el.onclick=()=>setTheme(THEMES[(THEMES.indexOf(theme)+1)%THEMES.length]); }
  wireLook(); wireNav();
}
const TOKEN_KEY='jobagent_token';
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
`;

/** Rail entries: label, href, icon, and the key each page passes as `here`. */
const SECTIONS = [
  ['tracker', '/', 'Tracker', 'list'],
  ['analytics', '/analytics', 'Analytics', 'bars'],
  ['config', '/config', 'Profile', 'user'],
  ['about', '/about', 'About', 'info'],
];

/** The title the top bar wears, so no page carries a second copy of its name. */
const TITLES = { tracker: 'Job applications', analytics: 'Analytics', config: 'Profile', about: 'About' };

/** The appearance panel, rendered once into every page's frame. */
const lookPanel = () => String.raw`
    <div class="look" id="look" role="dialog" aria-label="Appearance" hidden>
      <div class="lookhead"><h2>Appearance</h2>
        <button class="iconbtn" id="look-close" aria-label="Close appearance"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.4 2.3 8 6.9l4.6-4.6 1.1 1.1L9.1 8l4.6 4.6-1.1 1.1L8 9.1l-4.6 4.6-1.1-1.1L6.9 8 2.3 3.4z"/></svg></button></div>
      <div class="row"><div class="lbl">Theme</div>
        <div class="seg2" data-set="theme"><button data-v="system">System</button><button data-v="light">Light</button><button data-v="dark">Dark</button></div></div>
      <div class="row"><div class="lbl">Colour</div>
        <div class="sw">${PALETTES.map(([k, name, c]) => `<button data-pal="${k}" style="--c:${c}" aria-label="${name}" title="${name}"></button>`).join('')}
          <label class="cust" title="Pick any colour"><input type="color" id="lk-custom" value="#2a78d6" aria-label="Custom colour"><span>Custom</span></label></div></div>
      <div class="row"><div class="lbl">Roundness</div>
        <div class="seg2" data-set="round"><button data-v="sharp">Sharp</button><button data-v="default">Default</button><button data-v="round">Round</button></div></div>
      <div class="row"><div class="lbl">Density</div>
        <div class="seg2" data-set="density"><button data-v="comfortable">Comfortable</button><button data-v="compact">Compact</button></div></div>
      <div class="row"><label class="tg"><input type="checkbox" id="lk-calm"><span>Calmer motion<small>No sliding, fading or drifting background</small></span></label></div>
      <div class="lookfoot"><button class="linkbtn" id="look-reset">Reset to default</button>
        <a class="credit" href="https://github.com/takshashil-s/job-search-agent" target="_blank" rel="noopener">job-search-agent<br>by Takshashil Shambharkar</a></div>
    </div>`;

/**
 * The frame every page wears: the icon rail, and the top bar with the page
 * title, an optional search box, the page's own action and the account menu.
 * The rail's foot holds the appearance panel and the theme toggle.
 *
 * Pages that need an extra control (the tracker's shortcut button, the
 * profile's Save) insert it at #bar-extra rather than forking the bar.
 *
 * `search` is the placeholder for the top-bar search input, for pages that
 * have something to search; omit it and the slot is not rendered at all.
 */
export const appbar = (here, { search = '' } = {}) => String.raw`
  <div class="appbar">
    <nav class="side" aria-label="Main">
      <span class="navpill" aria-hidden="true"></span>
      <span class="logo" title="Job agent"><span class="mark">JA</span><span class="sr">Job agent</span></span>
      ${SECTIONS.map(([key, href, label, icon]) => `<a href="${href}" data-k="${key}"
        class="navlink ${here === key ? 'on' : ''}"${here === key ? ' aria-current="page"' : ''}>${ico(icon)}<span>${label}</span></a>`).join('')}
      <div class="sidefoot">
        <button class="navlink" id="look-btn" aria-haspopup="dialog" aria-controls="look" aria-expanded="false" title="Appearance">${ico('sliders')}<span>Look</span></button>
        <button class="navlink theme" id="theme" title="Switch theme"></button>
      </div>
    </nav>
    <header class="topbar">
      <h1>${TITLES[here] ?? 'Job agent'}</h1>
      ${search ? `<label class="barsearch">
        <svg class="mag" viewBox="0 0 16 16"><path d="M11.7 10.3a6 6 0 1 0-1.4 1.4l3.3 3.3 1.4-1.4zM7 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z"/></svg>
        <input id="q" type="search" placeholder="${search}"></label>` : '<span class="spacer"></span>'}
      <span id="bar-extra"></span>
      <button class="avatar" id="avatar"><span class="ini" id="initials">··</span></button>
    </header>${lookPanel()}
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
  sort:   'M4 2v9.1L1.9 9 1 10l3.5 3.5L8 10l-.9-1-2.1 2.1V2H4zm6 1.9L12.1 6 13 5 9.5 1.5 6 5l.9 1L9 3.9V13h1V3.9z',
  shield: 'M8 0 6 2.6 2.8 2l-.3 3.2L0 6.8l1.7 2.7L.6 12.5l3.1.8L4.9 16 8 14.5 11.1 16l1.2-2.7 3.1-.8-1.1-3 1.7-2.7-2.5-1.6L13.2 2 10 2.6 8 0zm-.8 10.8L4.4 8l1.1-1.1 1.7 1.7 3.3-3.3L11.6 6l-4.4 4.8z',
  info:   'M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm.9 12.2H7.1V6.8h1.8v5.4zM8 5.6a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2z',
  refresh:'M13.7 2.3A7.9 7.9 0 0 0 8 0a8 8 0 1 0 7.7 10h-2.1A6 6 0 1 1 8 2c1.7 0 3.1.7 4.2 1.8L9 7h7V0l-2.3 2.3z',
  sliders:'M3 1h1.6v4.1a2 2 0 0 1 0 3.8V15H3V8.9a2 2 0 0 1 0-3.8V1zm4.2 0h1.6v8.1a2 2 0 0 1 0 3.8V15H7.2v-2.1a2 2 0 0 1 0-3.8V1zm4.2 0H13v2.1a2 2 0 0 1 0 3.8V15h-1.6V6.9a2 2 0 0 1 0-3.8V1z',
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
