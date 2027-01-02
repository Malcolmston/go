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


/* Code-focused workspace, with native controls and the shared GoPorted palette. */
.repository-content{min-width:0}
.project-owner{color:var(--link);font-weight:550}
.project-slash{color:var(--fg-dim);font-weight:450}
.project-title h1{font-size:25px!important;letter-spacing:-.55px;font-weight:700;overflow-wrap:anywhere}
.project-title .symbol{width:34px;height:34px;border:1px solid var(--edge);background:var(--glass-2);font-size:13px}
.repo-description{font-size:13px;font-weight:400;line-height:1.4;margin:4px 0 0;color:var(--muted);overflow-wrap:anywhere}
.repo-row{min-height:74px}
.tabs{gap:4px;margin-top:18px;margin-bottom:18px}
.tabs a{padding-inline:12px}
.code-toolbar{gap:10px;position:relative;z-index:2;align-items:center}
.code-toolbar form{flex-wrap:nowrap;gap:6px}
.code-toolbar select{width:auto;max-width:180px;min-width:75px;font-family:var(--mono);font-size:12px;padding-block:8px;font-weight:650}
.code-toolbar form button{font-size:12px;padding:8px 10px}
.code-toolbar .ref-links{margin-left:0;gap:11px;flex:1;min-width:0;flex-wrap:wrap}
.code-menu{margin-left:auto;position:relative;flex:none}
.code-summary{list-style:none;cursor:pointer;gap:10px;min-width:94px}
.code-summary::-webkit-details-marker{display:none}
.code-summary span{font-size:15px}
.clone-popover{position:absolute;right:0;top:calc(100% + 7px);width:min(340px,78vw);z-index:5;background:var(--panel);border:1px solid var(--edge-2);border-radius:9px;padding:16px;box-shadow:var(--shadow)}
.clone-popover h2{margin-bottom:12px;font-size:15px}
.clone-popover .clone{font-size:12px;margin-bottom:8px}
.clone-command{background:var(--code-bg)}
.commit-strip{background:var(--glass-2);padding:10px 14px}
.commit-strip .repo-name strong{font-size:13px}
.commit-controls{display:flex;gap:11px;flex-wrap:wrap;justify-content:flex-end;flex:none;align-items:center;font-size:12px}
.commit-controls a:last-child{font-weight:650;color:var(--fg)}
.file-row{padding:9px 14px;min-height:39px;gap:11px}
.file-row a{color:var(--fg);font-size:13px;font-weight:550;min-width:0}
.file-row a:hover{color:var(--link)}
.file-icon{display:inline-block;flex:none;position:relative;width:15px;height:17px;color:var(--fg-dim)}
.file-icon.folder{width:17px;height:12px;background:var(--link);border-radius:2px;opacity:.85;margin-top:2px}
.file-icon.folder:before{content:"";position:absolute;left:0;top:-3px;width:8px;height:5px;border-radius:2px 3px 0 0;background:currentColor;color:var(--link)}
.file-icon.document,.file-icon.submodule{width:13px;height:16px;border:1.5px solid currentColor;border-radius:2px}
.file-icon.document:after{content:"";position:absolute;right:-1px;top:-1px;width:5px;height:5px;border-left:1px solid currentColor;border-bottom:1px solid currentColor;background:var(--panel)}
.file-icon.submodule:after{content:"↪";position:absolute;inset:0;font-size:10px;text-align:center;line-height:14px}
.file-heading,.tree-heading{background:var(--glass-2)}
.file-formats{display:flex;gap:2px;padding:3px;border:1px solid var(--edge);border-radius:6px;background:var(--panel)}
.file-formats a{padding:4px 8px;color:var(--muted);border-radius:4px}
.file-formats a[aria-current]{color:var(--link);background:var(--tint);font-weight:700}
.repo-sidebar{gap:0;min-width:0;padding:4px 0}
.about-section{padding:15px 3px;border-bottom:1px solid var(--edge)}
.about-section:first-child{padding-top:3px}
.about-section:last-child{border:0}
.about-section h2{font-size:16px!important;margin:0 0 12px}
.about-summary{font-weight:550;font-size:14px;line-height:1.5;color:var(--fg);margin-bottom:9px}
.about-module{color:var(--link);font-weight:550;margin:0 0 7px;overflow-wrap:anywhere}
.about-section .caption{font-size:12px;line-height:1.5}
.topics{display:flex;flex-wrap:wrap;gap:5px;margin:12px 0 14px}
.topic{color:var(--link);background:var(--tint);border-radius:30px;font-size:11px;font-weight:570;padding:4px 9px;max-width:100%;overflow-wrap:anywhere}
.about-links{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:7px}
.about-links a{font-size:13px;color:var(--fg-muted);font-weight:550}
.about-links a:hover{color:var(--link)}
.about-facts{display:flex;gap:10px;align-items:center;margin-bottom:10px}
.readme-panel{margin-top:18px}
.readme-heading{background:var(--glass-2)}
.readme-heading h2{font-size:14px!important;letter-spacing:0!important;margin:0}
.readme-heading>div{display:flex;gap:15px}
.readme-body{padding:clamp(16px,3vw,30px);max-width:100%;font-size:14px;line-height:1.72;overflow-wrap:anywhere;color:var(--fg)}
.readme-body :is(h2,h3,h4,h5,h6){font-weight:680!important;color:var(--fg);line-height:1.3;margin:1.2em 0 .6em}
.readme-body h2{font-size:25px!important;border-bottom:1px solid var(--edge);padding-bottom:10px}
.readme-body h3{font-size:19px!important;border-bottom:1px solid var(--edge);padding-bottom:7px}
.readme-body h4{font-size:16px!important}
.readme-body>:first-child{margin-top:0}
.readme-body p{color:var(--fg);margin:0 0 14px}
.readme-body a{color:var(--link);overflow-wrap:anywhere}
.readme-body code{border-radius:4px;color:var(--fg);background:var(--glass-2);padding:2px 5px;font-size:12px}
.readme-body pre{overflow:auto;background:var(--code-bg);border:1px solid var(--edge);border-radius:7px;padding:13px 15px;margin:14px 0;white-space:pre;line-height:1.6;max-width:100%}
.readme-body pre code{padding:0;background:transparent;overflow-wrap:normal;word-break:normal;font:12px/1.65 var(--mono)}
.readme-body ul,.readme-body ol{padding-left:22px;margin:0 0 14px}
.readme-body li{margin:5px 0}
.readme-body blockquote{margin:12px 0;padding:0 12px;border-left:3px solid var(--edge-2);color:var(--muted)}
.readme-body blockquote p{color:var(--muted)}
.readme-body hr{border:0;border-top:1px solid var(--edge);margin:20px 0}
.readme-table{overflow-x:auto;margin:12px 0}
.readme-table table{border-collapse:collapse;min-width:100%;font-size:13px}
.readme-table th,.readme-table td{padding:7px 11px;border:1px solid var(--edge);text-align:left}
.readme-table th{background:var(--glass-2)}
.readme-badge{display:inline-block;background:var(--glass-2);border:1px solid var(--edge);border-radius:4px;color:var(--muted)!important;padding:2px 7px;margin:2px 3px 2px 0;font-size:11px;font-weight:550;line-height:1.4;text-decoration:none}
.readme-image-alt{display:inline-block;color:var(--muted);font-size:12px}
.source .num{color:var(--fg-dim);text-decoration:none}
.source .num:hover{color:var(--link)}
.source .line:has(.num:target){background:var(--portal-selected)}
.source .syn-keyword{color:var(--portal-purple);font-weight:600}
.source .syn-type{color:var(--link)}
.source .syn-comment{color:var(--fg-dim);font-style:italic}
.source .syn-string{color:var(--portal-positive)}
.source .syn-number{color:var(--portal-info)}
.source-limit{margin:0;padding:12px;color:var(--muted);border-top:1px solid var(--edge);font-size:12px}
@media(max-width:1200px){.project-title h1{font-size:22px!important}.code-toolbar .ref-links{flex:1 1 100%;order:3}.about-section .topics{gap:4px}}
@media(max-width:1100px) and (min-width:900px){.repo-sidebar{grid-template-columns:minmax(0,1fr);padding:0}.about-section{padding:15px 0}.about-section:first-child{padding-top:15px}}
@media(max-width:750px){.project-title h1{font-size:20px!important}.code-toolbar{gap:8px}.code-toolbar select{max-width:165px}.code-toolbar .ref-links{margin-left:0}.code-menu{margin-left:auto}.commit-controls{gap:8px}.file-row{min-height:40px;padding:8px 12px}.readme-body{padding:16px}.readme-body h2{font-size:21px!important}.clone-popover{width:min(310px,82vw)}}

.social-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.social-actions [aria-pressed=true]{color:var(--accent);background:var(--tint);border-color:var(--accent)}
.social-actions [data-social-status]:not(:empty){width:100%;color:var(--muted);font-size:12px;max-width:320px}
.social-dialog{color:var(--ink);background:var(--panel);border:1px solid var(--edge);border-radius:12px;padding:24px;width:min(490px,calc(100% - 28px));max-height:88vh;overflow:auto;box-shadow:0 18px 80px rgba(0,0,0,.32)}
.social-dialog::backdrop{background:rgba(10,21,33,.55)}
.social-dialog h2{font-size:20px;margin:0 30px 14px 0;overflow-wrap:anywhere}
.social-dialog form,.social-dialog [data-social-body]{display:grid;gap:10px;min-width:0}
.social-dialog input{width:100%;min-width:0}
.social-dialog p{margin:0;overflow-wrap:anywhere}
.social-dialog button{justify-self:start;white-space:normal;text-align:left}
.social-dialog .dialog-close{float:right;padding:2px 10px;font-size:19px}
.social-dialog .social-error{border-left:3px solid var(--accent);padding:9px;color:var(--ink);background:var(--tint)}
.fork-credential{padding:12px;border:1px solid var(--edge);border-radius:6px;display:grid;gap:8px}
.activity-panel{min-width:0}
.activity-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:24px}
.activity-stats>div{padding:12px;background:var(--hover);border:1px solid var(--edge);border-radius:7px;display:grid;gap:5px}
.activity-stats strong{color:var(--ink);font-size:24px;line-height:1}
.activity-stats span{font-size:12px;color:var(--muted)}
.activity-scroll{position:relative;max-width:100%;overflow-x:auto;padding:3px 0 10px}
.activity-calendar{display:grid;grid-template-rows:repeat(7,12px);grid-auto-columns:12px;grid-auto-flow:column;gap:3px;width:max-content}
.activity-cell,.activity-empty{display:inline-block;width:12px;height:12px;border-radius:2px;vertical-align:middle}
.activity-cell{position:relative;border:1px solid color-mix(in srgb,var(--edge),transparent 30%)}
.activity-cell .visually-hidden{inset:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.activity-cell.level-0{background:var(--hover)}
.activity-cell.level-1{background:color-mix(in srgb,var(--portal-positive) 22%,var(--panel))}
.activity-cell.level-2{background:color-mix(in srgb,var(--portal-positive) 46%,var(--panel))}
.activity-cell.level-3{background:color-mix(in srgb,var(--portal-positive) 72%,var(--panel))}
.activity-cell.level-4{background:var(--portal-positive)}
.activity-caption{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:var(--muted);font-size:11px;margin:4px 0 18px}
.release-intro{border-bottom:1px solid var(--edge)}
.release-intro p{margin-bottom:7px}
.release-row{display:flex;align-items:flex-start;gap:18px;padding:20px 18px;border-bottom:1px solid var(--edge);min-width:0}
.release-info{flex:1;min-width:0}
.release-title{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:19px;font-weight:700;overflow-wrap:anywhere;margin-bottom:5px}
.release-row p{margin-bottom:5px}
.release-install{display:block;margin-top:10px;padding:8px 10px;background:var(--hover);border-radius:5px}
.release-assets{flex:none;max-width:150px;min-width:0}
.release-assets summary{cursor:pointer;color:var(--accent);font-size:12px;font-weight:600}
.release-assets div{display:grid;gap:6px;font-size:12px;margin-top:10px}
@media(max-width:520px){.activity-stats{gap:6px}.activity-stats>div{padding:9px}.activity-stats strong{font-size:19px}.activity-stats span{font-size:11px}.release-row{flex-direction:column;gap:8px}.release-info{width:100%}.social-actions{max-width:100%}}
`
