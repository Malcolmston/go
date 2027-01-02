export default `

*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,sans-serif}
[hidden]{display:none!important}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.wrap{max-width:1480px;margin:auto;padding:30px 32px 52px;min-width:0}
.heading{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;flex-wrap:wrap;margin-bottom:22px}
h1,h2,h3,p{margin:0}
h1{font-size:28px;line-height:1.2;font-weight:740;letter-spacing:-1.05px;margin-bottom:6px}
h2{font-size:15px;letter-spacing:-.2px;margin-bottom:12px}
h3{font-size:14px}
p{margin-bottom:12px;color:var(--muted)}
.badge{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:650;line-height:1.4;color:var(--accent);border:1px solid var(--edge);border-radius:20px;background:var(--tint);padding:4px 9px;white-space:nowrap}
.public-dot{width:6px;height:6px;background:var(--portal-positive);border-radius:50%}
.panel{background:var(--panel);border:1px solid var(--edge);border-radius:8px;min-width:0;overflow:hidden}
.pad{padding:18px}
.layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,270px);gap:24px;align-items:start}
.side{display:grid;gap:14px;min-width:0}
.dashboard-body{min-width:0}
.search{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:15px}
input,select,button,.button{font:inherit;font-size:13px;font-weight:550;border:1px solid var(--edge);border-radius:6px;padding:8px 12px;background:var(--panel);color:var(--ink)}
input{min-width:0;max-width:100%;font-weight:400}
.search input{flex:1}
.button,button{cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.button:hover,button:hover{background:var(--hover);text-decoration:none;border-color:var(--muted)}
.primary{background:var(--accent);color:var(--portal-primary-text);border-color:var(--accent)}
.primary:hover{background:color-mix(in srgb,var(--accent) 88%,var(--fg));color:var(--portal-primary-text);border-color:var(--accent)}
.list{margin:0;padding:0;list-style:none}
.row{display:flex;align-items:center;gap:12px;padding:12px 17px;border-bottom:1px solid var(--edge);min-width:0}
.row:last-child{border-bottom:0}
.row:hover{background:var(--hover)}
.row a{font-weight:620;overflow-wrap:anywhere}
.row .meta{margin-left:auto;color:var(--muted);font-size:12px;text-align:right;flex:none}
.symbol{width:28px;height:28px;flex:none;display:grid;place-items:center;background:var(--tint);color:var(--accent);border-radius:6px;font:650 12px var(--mono)}
.repo-name{flex:1;min-width:0}
.repo-name>a{font-size:15px;letter-spacing:-.18px}
.repo-name .caption{margin-top:2px}
.repo-row{padding:15px 17px;gap:14px}
.repo-row .symbol{width:36px;height:36px;font-size:15px}
.repo-links{display:flex;gap:13px;align-items:center;white-space:nowrap}
.repo-links a{color:var(--muted);font-size:12px;font-weight:550}
.repo-links a:hover{color:var(--accent)}
.language{display:inline-flex;gap:5px;align-items:center;color:var(--muted);white-space:nowrap;font-size:12px}
.language-dot{height:8px;width:8px;border-radius:50%;background:var(--go)}
.caption,.muted{color:var(--muted)}
.caption{font-size:12px}
.mono,code{font-family:var(--mono);font-size:12px;overflow-wrap:anywhere}
.count{font-size:12px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;color:var(--muted);padding:12px 17px;border-bottom:1px solid var(--edge);background:var(--hover);font-weight:630}
.crumb{display:flex;flex-wrap:wrap;gap:7px;align-items:center;color:var(--muted);font-size:13px;margin:16px 0 12px}
.crumb a{overflow-wrap:anywhere}
.project-heading{margin-bottom:0}
.project-title{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:8px 0}
.project-title h1{margin:0;line-height:1.3}
.project-title .symbol{width:38px;height:38px;font-size:16px}
.project-links{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.project-path{font-size:12px;color:var(--muted)}
.tabs{display:flex;overflow-x:auto;gap:4px;border-bottom:1px solid var(--edge);margin:20px 0 22px;scrollbar-width:thin}
.tabs a{padding:11px 13px 12px;margin-bottom:-1px;white-space:nowrap;color:var(--muted);font-size:13px;font-weight:590;border-bottom:3px solid transparent}
.tabs a:hover{color:var(--accent);background:var(--hover);text-decoration:none}
.tabs a.active{border-bottom-color:var(--accent);color:var(--accent);font-weight:720}
.toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px}
.toolbar form{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
.toolbar select{max-width:235px}
.toolbar .ref-label{display:flex;align-items:center;gap:8px}
.toolbar .ref-links{display:flex;gap:12px;margin-left:auto;font-size:12px}
.toolbar .ref-links a{font-weight:600}
.commit-strip{display:flex;align-items:center;gap:12px;min-width:0;padding:11px 17px;border-bottom:1px solid var(--edge);background:var(--tint)}
.commit-strip strong{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.commit-strip .meta{font-size:12px}
.commit-strip .symbol{border:1px solid var(--edge);background:var(--panel)}
.commit-strip>a{margin-left:auto;flex:none}
.file-row{min-height:44px}
.file-row .symbol{background:transparent;color:var(--muted);font-size:11px;border:1px solid var(--edge)}
.file-row .folder{background:var(--tint);color:var(--accent);border-color:transparent}
.file-row .meta{font-family:var(--mono);font-size:11px}
.clone{display:block;width:100%;font-family:var(--mono);font-size:11px;margin:9px 0 12px}
.clone-command{display:block;white-space:normal;word-break:break-all;padding:10px;border-radius:5px;background:var(--hover);font:11px/1.6 var(--mono);color:var(--ink)}
.line{display:block;padding-right:16px;min-height:20px}
.source{overflow:auto;max-height:72vh;margin:0;font:12px/1.65 var(--mono);tab-size:4;background:var(--code-bg);white-space:pre}
.num{display:inline-block;width:50px;padding-right:12px;text-align:right;color:var(--muted);user-select:none;border-right:1px solid var(--edge);margin-right:12px}
.source .line:hover{background:var(--hover)}
.commit{display:block;min-width:0}
.commit strong{display:block;overflow-wrap:anywhere}
.commit .caption{margin-top:3px}
.pagination{padding:12px 17px;display:flex;justify-content:flex-end;gap:12px;font-size:13px}
.steps{padding-left:20px;margin:0;color:var(--muted)}
.steps li{margin:9px 0}
.note{background:var(--tint);color:var(--accent);border-radius:6px;padding:12px;margin:12px 0}
.error{padding:26px}
.visually-hidden{position:absolute;clip:rect(0,0,0,0);width:1px;height:1px;overflow:hidden}
footer{color:var(--muted);border-top:1px solid var(--edge);margin-top:36px;padding-top:14px;font-size:12px}
@media(max-width:1200px){.repo-links{gap:8px}.repo-links a{font-size:11px}.repo-row{flex-wrap:wrap}.repo-row .repo-links{order:4;flex:1 1 100%;padding-left:50px}.repo-name{flex:1}.layout{grid-template-columns:minmax(0,1fr) 230px;gap:16px}}
@media(max-width:1100px) and (min-width:900px){.layout{grid-template-columns:minmax(0,1fr)}.side{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:750px){.layout{display:block}.side{margin-top:16px}.heading{gap:10px}.tabs{margin:16px 0}.tabs a{padding:9px 11px}.repo-row{padding:13px 11px;flex-wrap:wrap;gap:10px}.repo-name{flex:1 1 48%}.repo-row .repo-links{order:4;flex:1 1 100%;padding-left:46px}.row .meta{font-size:11px}.row{padding:11px}.toolbar .ref-links{margin-left:0}.commit-strip{padding:10px 12px}.commit-strip .symbol{display:none}.project-title h1,h1{font-size:23px}input,select{font-size:16px}}

`
