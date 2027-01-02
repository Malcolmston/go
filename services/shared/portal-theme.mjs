// Standalone services derive their palette from the existing primary app.
import { darkTokens, lightTokens } from './portal-tokens.mjs';
const darkSemantic = `
  --portal-danger:#ffa6a2; --portal-danger-bg:#40282d; --portal-positive-bg:#213d36;
  --portal-warning:#ffd38c; --portal-info:#9fcbff; --portal-purple:#d4b8ff; --portal-purple-bg:#352e49;
`;
const lightSemantic = `
  --portal-danger:#a33332; --portal-danger-bg:#fff0ee; --portal-positive-bg:#e4f3eb;
  --portal-warning:#855002; --portal-info:#2059a2; --portal-purple:#6c46a5; --portal-purple-bg:#f0eafb;
`;
export const portalTokens = `:root {${darkTokens}${darkSemantic}}
:root[data-theme="light"] {${lightTokens}${lightSemantic}}
`;
const aliases = `
  --panel:var(--glass);--card:var(--glass);--surface:var(--glass);
  --ink:var(--fg);--muted:var(--fg-muted);--rule:var(--edge);
  --green:var(--link);--primary:var(--accent);--tint:var(--portal-selected);--hover:var(--glass-hi);
  --bad:var(--portal-danger);--red:var(--portal-danger-bg);--review:var(--portal-warning);
  --active:var(--portal-info);--purple:var(--portal-purple);--lavender:var(--portal-purple-bg);
  --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
`;

export const portalServiceCss = portalTokens + `
:root {color-scheme:dark;${aliases}}
:root[data-theme="light"] {color-scheme:light}
@media(prefers-color-scheme:light) {:root:not([data-theme]) {color-scheme:light;${lightTokens}${lightSemantic}}}
body.portal-service {
  margin:0; background:var(--bg); color:var(--fg);
  font:15px/1.6 -apple-system,BlinkMacSystemFont,"SF Pro Display","SF Pro Text","Inter","Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  letter-spacing:-.005em; -webkit-font-smoothing:antialiased; overflow-wrap:anywhere;
}
.portal-service h1,.portal-service h2,.portal-service h3 {letter-spacing:-.036em;line-height:1.2}
.portal-service h1 {font-size:clamp(1.75rem,3vw,2.25rem);font-weight:700}
.portal-service :is(a,button,input,textarea,select,summary):focus-visible {outline:2px solid var(--portal-focus);outline-offset:3px}
.portal-service :is(input,textarea,select){border-color:var(--edge-2)}
.portal-service :is(button,.button).primary {background:var(--accent);border-color:var(--accent);color:var(--portal-primary-text)}
.portal-service :is(button,.button).primary:hover {background:color-mix(in srgb,var(--accent) 88%,var(--fg))}
.portal-service .portal-service-header {
  display:flex;flex-direction:column;gap:10px;padding:17px 12px 12px;
  background:var(--bg-2);border:0;border-right:1px solid var(--edge);min-width:0;
}
.portal-service .portal-service-header .portal-service-brand {
  display:flex;align-items:center;gap:10px;margin:0 0 6px;padding:5px 8px 16px;
  border-bottom:1px solid var(--edge);color:var(--fg);text-decoration:none;
  font-size:14px;font-weight:700;letter-spacing:-.005em;
}
.portal-service .portal-service-logo {
  display:grid;place-items:center;background:#08798f;color:white;width:38px;height:38px;
  border-radius:9px;font-size:16px;font-weight:800;letter-spacing:-.07em;flex:none;
}
.portal-service .portal-service-brand span:last-child {display:grid;line-height:1.3;min-width:0}
.portal-service .portal-service-brand small {font-size:12px;color:var(--fg-muted);font-weight:600}
.portal-service .portal-service-nav {
  display:flex;flex-direction:column;align-items:stretch;gap:2px;margin:0;padding:0;
  width:100%;max-width:none;
}
.portal-service .portal-service-nav a {
  display:flex;align-items:center;gap:9px;min-height:33px;padding:5px 9px;
  color:var(--fg-muted);font-size:13px;font-weight:600;text-decoration:none;
  border:1px solid transparent;border-radius:7px;white-space:nowrap;
}
.portal-service .portal-service-nav a:hover {background:var(--glass-hi);color:var(--fg)}
.portal-service .portal-service-nav a[aria-current=page] {
  color:var(--link);background:var(--portal-selected);
  border-color:color-mix(in srgb,var(--link) 20%,transparent);font-weight:700;
}
.portal-service .portal-service-nav a:focus-visible {outline-offset:1px}
.portal-service .portal-service-account {margin-top:auto;padding:10px 8px;border-top:1px solid var(--edge);display:grid;gap:8px;min-width:0}
.portal-service .portal-service-account form {margin:0}
.portal-service .portal-service-account button {width:100%}
.portal-service .portal-service-account a {font-size:13px}
.portal-service .portal-service-crumb {
  display:flex;align-items:center;flex-wrap:wrap;gap:10px;min-height:66px;
  margin:0 0 28px;border-bottom:1px solid var(--edge);color:var(--fg-muted);
  font-size:13px;line-height:1.4;
}
.portal-service .portal-service-crumb a {color:var(--fg-muted);text-decoration:none}
.portal-service .portal-service-crumb a:hover {color:var(--link)}
.portal-service .portal-service-crumb strong {color:var(--fg);font-weight:700}
.portal-service .portal-service-main {width:100%;min-width:0;max-width:var(--maxw);padding:0 clamp(22px,3.7vw,54px) 54px;margin:0 auto}
.portal-service .portal-skip {position:absolute;left:0;top:0;transform:translateY(-110%);padding:8px;background:var(--glass);color:var(--link);z-index:100}
.portal-service .portal-skip:focus {transform:none}
.portal-service.embedded {background:transparent}
.portal-service.embedded .portal-service-crumb {display:none}
.portal-service.embedded .portal-service-main {padding:2px 3px 6px}
@media(min-width:900px) {
  body.portal-service:not(.embedded) {display:grid;grid-template-columns:var(--sidebar-w) minmax(0,1fr);min-height:100dvh;align-items:start}
  .portal-service .portal-service-header {position:sticky;top:0;height:100dvh;overflow:auto}
}
@media(max-width:899px) {
  .portal-service .portal-service-header {border-right:0;border-bottom:1px solid var(--edge);padding:11px 14px;gap:6px}
  .portal-service .portal-service-header .portal-service-brand {padding:0 0 6px;margin:0;border:0}
  .portal-service .portal-service-nav {flex-direction:row;overflow-x:auto;gap:4px;padding-bottom:3px}
  .portal-service .portal-service-nav a {flex:none}
  .portal-service .portal-service-account {margin:0;padding:4px 0 0;display:flex;align-items:center;flex-wrap:wrap;gap:9px}
  .portal-service .portal-service-main {padding:0 16px 36px}
  .portal-service .portal-service-crumb {min-height:50px;margin-bottom:20px}
}
`;

const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pages = [
  ['home','Home','https://goported.com/'],
  ['explore','Explore','https://goported.com/explore'],
  ['git','Git','https://git.goported.com/'],
  ['repository','Go Repository','https://repository.goported.com/'],
  ['ci','PortCI','https://git.goported.com/ci'],
  ['api','API','https://api.goported.com/'],
  ['admin','Contributions','https://api.goported.com/dashboard'],
  ['developers','Developers','https://goported.com/developers']
];

// extra is trusted, server-generated markup only; data inside it must be escaped.
// This shell does not require script, cookies, or cross-origin resources.
export function portalHeader(active,extra='',hidden=false) {
  const nav = pages.map(([key,label,url])=>`<a href="${url}"${key===active?' aria-current="page"':''}>${label}</a>`).join('');
  return `<header class="portal-service-header"${hidden?' hidden':''}>
    <a class="portal-skip" href="#service-main">Skip to main content</a>
    <a class="portal-service-brand" href="https://goported.com/"><span class="portal-service-logo">go</span><span>GoPorted<small>malcolmston / go</small></span></a>
    <nav class="portal-service-nav" aria-label="Primary">${nav}</nav>
    ${extra?'<div class="portal-service-account">'+extra+'</div>':''}
  </header>`;
}
export function portalCrumb(active,title='') {
  const page=pages.find(p=>p[0]===active);
  return `<div class="portal-service-crumb"><a href="https://goported.com/">Home</a><span aria-hidden="true">/</span>${title&&page?`<a href="${page[2]}">${page[1]}</a><span aria-hidden="true">/</span><strong>${escape(title)}</strong>`:`<strong>${escape(page?.[1]||title)}</strong>`}</div>`;
}

// Only explicit, acceptable HTML requests receive a browser landing page.
export function wantsHTML(request) {
  return (request.headers.get('accept')||'').split(',').some(value=>{
    const [type,...params]=value.trim().toLowerCase().split(';');
    return type.trim()==='text/html' && !params.some(p=>/^\s*q\s*=\s*0(?:\.0*)?\s*$/.test(p));
  });
}
