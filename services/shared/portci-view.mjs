// This browser module also ships verbatim as a text binding on the PortCI Worker.
// Keep it self-contained. Run data is inserted as text, never as markup or script.
const namespace = 'http://www.w3.org/2000/svg'
const categories = { input: 'Inputs', runner: 'Checks', compare: 'Review', publish: 'Publish' }
const icons = {
  pipeline: 'M8 6h12M8 18h12M4 9v6M1 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M1 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
  play: 'M6 4l13 8-13 8z', pause: 'M8 5v14M16 5v14', next: 'M5 5l10 7-10 7zM19 5v14',
  reset: 'M3 11a9 9 0 1 1 2 7M3 4v7h7', plus: 'M5 12h14M12 5v14', minus: 'M5 12h14',
  fit: 'M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6'
}
const cardWidth = 204, cardHeight = 80
const clamp = (number, min, max) => Math.min(max, Math.max(number, min))
const short = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s

function html(parent, tag, name, content) {
  const el = document.createElement(tag)
  if (name) el.className = 'pci-' + name
  if (content !== undefined) el.textContent = content
  parent.append(el)
  return el
}
function attrs(el, props) {
  for (const [key, value] of Object.entries(props)) el.setAttribute(key, String(value))
  return el
}
function svg(parent, tag, props, text) {
  const el = attrs(document.createElementNS(namespace, tag), props)
  if (text !== undefined) el.textContent = text
  parent.append(el)
  return el
}
function icon(parent, key) {
  const image = svg(parent, 'svg', {viewBox:'0 0 24 24', 'aria-hidden':true, fill:'none', stroke:'currentColor',
    'stroke-width':2, 'stroke-linecap':'round', 'stroke-linejoin':'round'})
  return svg(image, 'path', {d:icons[key]})
}
function button(parent, label, key, action) {
  const el = attrs(html(parent, 'button', 'btn'), {type:'button', title:label, 'aria-label':label})
  icon(el, key)
  el.addEventListener('click', action)
  return el
}
function jsonView(root, model) {
  const details = html(root, 'details', 'json')
  html(details, 'summary', '', 'View pipeline JSON')
  const pre = attrs(html(details, 'pre'), {tabindex:0, 'aria-label':'Pipeline JSON'})
  const source = JSON.stringify(model, null, 2)
  let index = 0
  for (const match of source.matchAll(/"(?:[^"\\]|\\.)*"/g)) {
    pre.append(source.slice(index, match.index))
    index = match.index + match[0].length
    html(pre, 'span', source[index] === ':' ? 'field' : 'value', match[0])
  }
  pre.append(source.slice(index))
}

export function mountPortCI(host, model) {
  const root = html(host, 'div')
  root.className = 'pci'
  html(root, 'style', '', styles)
  const frame = html(root, 'div', 'frame')
  const toolbar = html(frame, 'div', 'toolbar')
  const name = html(toolbar, 'div', 'name')
  icon(name, 'pipeline')
  html(name, 'span', '', model.title)
  html(toolbar, 'div', 'meta', model.summary)
  const actions = html(toolbar, 'div', 'actions')
  const replayLabel = model.mode === 'plan' ? 'Preview plan' : 'Replay'
  const play = button(actions, replayLabel, 'play', togglePlay)
  play.classList.add('pci-play')
  const playLabel = html(play, 'span', '', replayLabel)
  button(actions, 'Next stage', 'next', () => select((current + 1) % items.length))
  button(actions, 'Reset view and stages', 'reset', reset)
  const legend = html(toolbar, 'div', 'key')
  for (const [kind, label] of Object.entries(categories)) {
    if (!model.nodes.some(n => n.kind === kind)) continue
    const entry = attrs(html(legend, 'span'), {'data-kind':kind})
    html(entry, 'i')
    entry.append(label)
  }

  const board = svg(frame, 'svg', {class:'pci-board', tabindex:0, role:'group',
    'aria-label':'PortCI pipeline for ' + model.title + '. Drag to pan or move stages. Use arrow keys to pan, plus and minus to zoom, and 0 to fit.'})
  const world = svg(board, 'g', {})
  const wires = svg(world, 'g', {})
  const zoomBar = html(frame, 'div', 'zoom')
  button(zoomBar, 'Zoom in', 'plus', () => zoom(1.24))
  button(zoomBar, 'Zoom out', 'minus', () => zoom(1 / 1.24))
  button(zoomBar, 'Fit pipeline', 'fit', () => fit(false))
  const map = svg(frame, 'svg', {class:'pci-map', 'aria-hidden':true})
  svg(map, 'title', {}, 'Pipeline minimap · drag to navigate')
  const miniWires = svg(map, 'g', {'stroke-width':8, stroke:'var(--edge-2)',fill:'none'})
  const lens = svg(map, 'rect', {stroke:'var(--accent)', 'stroke-width':1.4, 'vector-effect':'non-scaling-stroke',
    fill:'var(--accent)', 'fill-opacity':.12, rx:14})
  html(frame, 'div', 'hint', 'Drag to pan · Scroll to zoom · Select a stage for details')
  const live = attrs(html(frame, 'div', 'live'), {role:'status','aria-atomic':true})
  const steps = html(root, 'div', 'steps')
  const items = model.nodes.map((node, index) => {
    const props = {'data-kind':node.kind, 'data-status':node.status, 'aria-pressed':false}
    const group = svg(world, 'g', {...props, class:'pci-node', 'data-index':index, role:'button', tabindex:0,
      'aria-label':node.label + ', ' + node.sub + ', ' + node.status})
    svg(group, 'title', {}, node.label + ' · ' + node.sub + '\n' + node.detail)
    svg(group, 'rect', {class:'pci-card', width:cardWidth,height:cardHeight,rx:12})
    svg(group, 'rect', {x:11,y:13,width:32,height:32,rx:8,fill:'var(--tone)'})
    svg(group, 'text', {x:27,y:33,class:'pci-code'}, node.code)
    svg(group, 'text', {x:52,y:24}, short(node.label, 16))
    svg(group, 'text', {x:52,y:42,class:'pci-sub'}, short(node.sub, 18))
    svg(group, 'circle', {cx:186,cy:21,r:5,fill:'var(--state)'})
    svg(group, 'text', {x:12,y:65,class:'pci-state'}, categories[node.kind].toUpperCase() + ' · ' + node.status)
    if (model.edges.some(e => e.to === node.id)) svg(group, 'circle', {cx:0,cy:40,r:4,class:'pci-port'})
    if (model.edges.some(e => e.from === node.id)) svg(group, 'circle', {cx:cardWidth,cy:40,r:4,class:'pci-port'})
    const mini = svg(map, 'rect', {'data-kind':node.kind,'data-status':node.status, width:cardWidth,height:cardHeight,
      fill:node.status === 'done' ? 'var(--tone)' : 'var(--state)', rx:14})
    const row = attrs(html(steps, 'button', 'row'), {...props,type:'button','aria-expanded':false})
    html(row, 'b', '', index + 1)
    const body = html(row, 'span')
    html(body, 'strong', '', node.label)
    html(body, 'small', '', node.sub)
    const detail = html(body, 'span', 'detail', node.detail)
    detail.hidden = true
    html(row, 'span', 'badge', node.status)
    row.addEventListener('click', () => select(index === current ? -1 : index))
    group.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      select(index)
    })
    group.addEventListener('click', event => { if (event.detail === 0) select(index) })
    group.addEventListener('focus', () => { if (!drag) reveal(items[index]) })
    return {node, group, mini, row, detail, index}
  })
  map.append(lens)
  const lookup = new Map(items.map(item => [item.node.id, item]))
  const edges = model.edges.map(({from, to}) => ({
    a:lookup.get(from), b:lookup.get(to), path:svg(wires, 'path', {class:'pci-edge', 'data-kind':lookup.get(from).node.kind}),
    mini:svg(miniWires, 'path', {})
  }))
  jsonView(root, model)
  let x = 0, y = 0, scale = 1, width, height, top, bottom, bounds, drag
  let current = -1, timer


  function layout() {
    for (const item of items) {
      item.x = item.node.column * 252
      item.y = item.node.row * 107
    }
    connect()
  }
  function connect() {
    for (const item of items) {
      const transform = 'translate(' + item.x + ' ' + item.y + ')'
      attrs(item.group, {transform})
      attrs(item.mini, {transform})
    }
    for (const {a,b,path,mini} of edges) {
      const start = a.x + cardWidth, end = b.x, curve = Math.max(22, Math.abs(end - start) / 2)
      const d = 'M' + [start,a.y + 40] + 'C' + [start + curve,a.y + 40,end - curve,b.y + 40,end,b.y + 40]
      attrs(path, {d})
      attrs(mini, {d})
    }
    bounds = {
      left:Math.min(...items.map(i => i.x)), top:Math.min(...items.map(i => i.y)),
      right:Math.max(...items.map(i => i.x)) + cardWidth, bottom:Math.max(...items.map(i => i.y)) + cardHeight
    }
  }
  function draw() {
    const {left,top:minY,right,bottom:maxY} = bounds
    // Keep a portion of the graph reachable even after a long swipe.
    x = clamp(x, 55 - right * scale, width - 55 - left * scale)
    y = clamp(y, top + 45 - maxY * scale, bottom - 45 - minY * scale)
    attrs(world, {transform:'translate(' + x + ' ' + y + ') scale(' + scale + ')'})
    board.style.backgroundSize = (24 * scale) + 'px ' + (24 * scale) + 'px'
    board.style.backgroundPosition = x + 'px ' + y + 'px'
    attrs(map, {viewBox:[left - 42,minY - 70,right-left + 84,maxY-minY + 140].join(' ')})
    attrs(lens, {x:-x/scale,y:-y/scale,width:width/scale,height:height/scale})
  }
  function fit(readable) {
    width = board.clientWidth || 1024
    height = board.clientHeight || 486
    top = width > 790 ? toolbar.offsetHeight + 26 : 16
    bottom = height - (width > 790 ? 52 : 92)
    const {left,top:minY,right,bottom:maxY} = bounds
    const inset = width > 790 ? 64 : 20
    const overview = Math.min((width - inset - 20) / (right - left), (bottom - top) / (maxY - minY), 1.13)
    scale = Math.max(readable ? .82 : .05, overview)
    x = Math.max(inset, (width - (right - left) * scale) / 2) - left * scale
    y = (top + bottom - (minY + maxY) * scale) / 2
    draw()
  }
  function zoom(factor, cx = width / 2, cy = (top + bottom) / 2) {
    const next = clamp(scale * factor, Math.min(.3, (width-48)/(bounds.right-bounds.left)), 3)
    x = cx - (cx - x) * next / scale
    y = cy - (cy - y) * next / scale
    scale = next
    draw()
  }
  function reveal(item) {
    const left = x + item.x * scale, upper = y + item.y * scale
    if (left < (width > 790 ? 58 : 8) || left + cardWidth * scale > width - 8 || upper < top - 8 || upper + cardHeight * scale > bottom + 8) {
      x = width/2 - (item.x + cardWidth/2) * scale
      y = (top + bottom)/2 - (item.y + cardHeight/2) * scale
      draw()
    }
  }

  function highlight(index) {
    current = index
    for (const item of items) {
      const active = item.index === index
      attrs(item.group, {'aria-pressed':active})
      attrs(item.row, {'aria-pressed':active, 'aria-expanded':active})
      item.detail.hidden = !active
      item.group.classList.toggle('pci-soon', !!timer && item.index > index)
    }
    for (const {path,b} of edges) {
      path.classList.toggle('pci-soon', !!timer && b.index > index)
      path.classList.toggle('pci-active', !!timer && b.index === index)
    }
    const focus = items[index]
    live.replaceChildren()
    if (focus) {
      reveal(focus)
      attrs(live, {'data-kind':focus.node.kind, 'data-status':focus.node.status})
      html(live, 'span', 'badge', (index + 1) + ' / ' + items.length + ' · ' + focus.node.status)
      html(live, 'strong', '', focus.node.label)
      html(live, 'span', 'note', focus.node.detail)
    }
  }
  function select(index) {
    clearInterval(timer)
    timer = undefined
    const label = index < 0 || index === items.length - 1 ? replayLabel : 'Resume'
    playLabel.textContent = label
    attrs(play, {'aria-label':label, title:label})
    attrs(play.querySelector('path'), {d:icons.play})
    highlight(index)
  }
  function togglePlay() {
    if (timer) return select(current)
    playLabel.textContent = 'Pause'
    attrs(play, {'aria-label':'Pause', title:'Pause'})
    attrs(play.querySelector('path'), {d:icons.pause})
    timer = setInterval(() => {
      if (current >= items.length - 2) select(items.length - 1)
      else highlight(current + 1)
    }, 1150)
    highlight(current === items.length - 1 ? 0 : current + 1)
  }
  function reset() {
    layout()
    fit(true)
    select(-1)
  }

  board.addEventListener('wheel', event => {
    event.preventDefault()
    const rect = board.getBoundingClientRect()
    const amount = event.deltaY * (event.deltaMode === 1 ? 16 : 1)
    zoom(Math.exp(-clamp(amount, -180, 180) * .0025), event.clientX - rect.left, event.clientY - rect.top)
  }, {passive:false})
  board.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    switch (event.key) {
      case 'ArrowLeft': x += 48; break
      case 'ArrowRight': x -= 48; break
      case 'ArrowDown': y -= 48; break
      case 'ArrowUp': y += 48; break
      case '+': case '=': zoom(1.24); break
      case '-': zoom(1/1.24); break
      case '0': fit(false); break
      case 'Escape': select(-1); break
      default: return
    }
    event.preventDefault()
    draw()
  })
  board.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return
    const group = event.target.closest('.pci-node')
    const item = group && items[Number(group.dataset.index)]
    drag = {id:event.pointerId, item, cx:event.clientX, cy:event.clientY, x:item?.x ?? x, y:item?.y ?? y}
    board.setPointerCapture?.(event.pointerId)
    if (timer) select(current)
  })
  board.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return
    const dx = event.clientX - drag.cx, dy = event.clientY - drag.cy
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    drag.moved = true
    if (drag.item) {
      drag.item.x = drag.x + dx / scale
      drag.item.y = drag.y + dy / scale
      connect()
    } else {
      x = drag.x + dx
      y = drag.y + dy
    }
    draw()
  })
  function endDrag(event) {
    if (drag?.id !== event.pointerId) return
    if (!drag.moved && drag.item && event.type === 'pointerup') select(drag.item.index)
    drag = undefined
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) board.addEventListener(type, endDrag)
  // getScreenCTM accounts for the letterboxing of a wide graph in the minimap.
  function navigate(event) {
    const matrix = map.getScreenCTM()
    if (!matrix) return
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    x = width/2 - point.x * scale
    y = (top + bottom)/2 - point.y * scale
    draw()
  }
  map.addEventListener('pointerdown', event => {
    if (event.button !== 0) return
    map.setPointerCapture(event.pointerId)
    navigate(event)
  })
  map.addEventListener('pointermove', event => {
    if (map.hasPointerCapture(event.pointerId)) navigate(event)
  })
  reset()
  const observer = typeof ResizeObserver === 'function' && new ResizeObserver(() => {
    if (board.clientWidth !== width || board.clientHeight !== height) {
      fit(true)
      if (current >= 0) reveal(items[current])
    }
  })
  if (observer) observer.observe(board)
  return () => {
    clearInterval(timer)
    if (observer) observer.disconnect()
    root.remove()
  }
}

const styles = `
.pci {
  --grid:color-mix(in srgb,var(--edge-2) 64%,transparent);
  --mono:ui-monospace,SFMono-Regular,Consolas,monospace;
  color:var(--fg); font-size:14px; line-height:1.45; min-width:0;
  container-type:inline-size; isolation:isolate;
}
.pci * { box-sizing:border-box }
.pci [data-kind=input] { --tone:#9072eb }
.pci [data-kind=runner] { --tone:#5089ed }
.pci [data-kind=compare] { --tone:#e8a33d }
.pci [data-kind=publish] { --tone:#4db992 }
.pci [data-status] { --state:var(--fg-dim) }
.pci [data-status=done] { --state:#45b88b }
.pci [data-status=failed] { --state:#ed6969 }
.pci [data-status=running] { --state:var(--accent) }
.pci [data-status=waiting] { --state:#e8a33d }
.pci [data-status=planned] { --state:var(--tone) }
.pci .pci-frame {
  position:relative; border-radius:16px; border:1px solid var(--edge-2); background:var(--code-bg);
  overflow:hidden; user-select:none; -webkit-user-select:none;
}
.pci .pci-board {
  display:block; width:100%; height:486px; max-width:none; overflow:hidden;
  background:radial-gradient(circle,var(--grid) 1px, transparent 1.2px);
  touch-action:none; cursor:grab; outline-offset:-3px;
}
.pci .pci-board:active {cursor:grabbing}
.pci .pci-toolbar, .pci .pci-zoom, .pci .pci-map {
  position:absolute; border:1px solid var(--edge-2); background:var(--glass);
  box-shadow:var(--shadow-sm); color:var(--fg); border-radius:12px; overflow:hidden;
}
.pci .pci-toolbar {
  top:12px; left:12px; width:278px; padding:11px 13px; display:grid; gap:8px;
}
.pci .pci-name {display:flex;align-items:center;gap:8px; font-weight:650; overflow-wrap:anywhere; line-height:1.3}
.pci .pci-name svg {width:20px; height:20px; flex:none; color:var(--accent)}
.pci .pci-meta,.pci .pci-hint {color:var(--fg-muted); font:11px/1.45 var(--mono)}
.pci .pci-meta {overflow-wrap:anywhere; margin-top:-3px}
.pci .pci-actions,.pci .pci-key {display:flex;gap:6px}
.pci .pci-key {justify-content:space-between; font-size:11px; color:var(--fg-muted);flex-wrap:wrap}
.pci .pci-key span {display:flex;align-items:center;gap:4px}
.pci .pci-key i {width:8px;height:8px;border-radius:2px;background:var(--tone)}
.pci button.pci-btn {
  display:flex; align-items:center; justify-content:center; gap:6px; background:var(--glass-2);
  border:1px solid var(--edge); border-radius:7px; color:var(--fg); line-height:1.2;
  font-family:inherit; font-size:13px; font-weight:600; padding:0; min-width:34px; height:34px; cursor:pointer;
}
.pci .pci-btn svg {height:16px; width:16px}
.pci button.pci-play {flex:1;background:#a3d56d;color:#162619;border:0}
.pci button.pci-btn:hover {background:var(--glass-hi)}
.pci button.pci-play:hover {background:#b3e780}
.pci .pci-zoom {display:grid; bottom:12px; left:12px; border-radius:9px}
.pci .pci-zoom .pci-btn {border:0; border-radius:0; background:var(--glass)}
.pci .pci-zoom .pci-btn + .pci-btn {border-top:1px solid var(--edge)}
.pci .pci-map {width:150px;height:88px;bottom:12px;right:12px;touch-action:none;cursor:crosshair}
.pci .pci-hint {position:absolute;bottom:14px;left:50%; transform:translateX(-50%);border:1px solid var(--edge); background:var(--glass); padding:5px 12px;border-radius:22px;pointer-events:none; white-space:nowrap}
.pci .pci-edge {fill:none;stroke:var(--tone);stroke-width:2.3}
.pci .pci-node {outline:none;cursor:move}
.pci .pci-card {fill:var(--glass-2);stroke:var(--edge-2);stroke-width:1.2}
.pci .pci-node:hover .pci-card,.pci .pci-node:focus-visible .pci-card,.pci .pci-node[aria-pressed=true] .pci-card {stroke:var(--accent);stroke-width:2.5}
.pci .pci-node[aria-pressed=true] .pci-card {fill:var(--glass-hi)}
.pci .pci-node text {pointer-events:none;fill:var(--fg);font-size:14px;font-weight:600}
.pci .pci-node .pci-code {font:700 12px var(--mono);fill:#101820;text-anchor:middle}
.pci .pci-node .pci-sub,.pci .pci-node .pci-state {font:12px var(--mono);fill:var(--fg-muted)}
.pci .pci-node .pci-state {font-size:11.5px;letter-spacing:.3px}
.pci .pci-port {fill:var(--glass);stroke:var(--tone);stroke-width:2}
.pci .pci-soon {opacity:.42}
.pci .pci-active {stroke-dasharray:6 4;animation:pci-flow .5s linear infinite}
@keyframes pci-flow {to{stroke-dashoffset:-20}}
@media (prefers-reduced-motion:reduce){.pci .pci-active{animation:none}}
.pci .pci-steps {display:grid;margin:12px 0 6px;padding:0}
.pci .pci-row {
  width:100%; display:grid; grid-template-columns:24px minmax(0,1fr) auto;
  align-items:center; gap:10px; border:1px solid transparent; border-bottom-color:var(--edge);
  text-align:left; padding:10px 11px; font:inherit; cursor:pointer; color:var(--fg); background:transparent; border-radius:0;
}
.pci .pci-row:hover {background:var(--glass)}
.pci .pci-row[aria-pressed=true] {border-radius:10px;background:var(--glass-2);border-color:var(--edge-2)}
.pci .pci-row b {display:grid;place-items:center;width:24px;height:24px;background:var(--tone);border-radius:50%;color:#101820;font:700 12px var(--mono)}
.pci .pci-row strong {line-height:1.35;font-weight:600;overflow-wrap:anywhere;color:var(--fg)}
.pci .pci-row small {display:block;color:var(--fg-muted);overflow-wrap:anywhere;font:12px/1.6 var(--mono)}
.pci .pci-row .pci-detail {display:block;overflow-wrap:anywhere;margin-top:5px;color:var(--fg-muted);font-size:13px}
.pci .pci-row .pci-detail[hidden] {display:none}
.pci .pci-badge {font:11px var(--mono);color:var(--fg-muted);display:flex;align-items:center;gap:6px}
.pci .pci-badge:before {content:"";width:7px;height:7px;border-radius:50%;background:var(--state)}
.pci :is(button,summary,svg):focus-visible {outline:2px solid var(--accent);outline-offset:-2px}
.pci .pci-json {margin:8px 0 0; min-width:0; padding:0; background:none; border:0}
.pci .pci-json summary {cursor:pointer; padding:8px 0;color:var(--link);font:600 12px var(--mono)}
.pci .pci-json pre {max-height:390px;overflow:auto;white-space:pre;font:12px/1.6 var(--mono);padding:14px;border-radius:10px;background:var(--code-bg);color:var(--fg);margin:4px 0}
.pci .pci-json .pci-field {color:var(--link)}
.pci .pci-json .pci-value {color:var(--portal-positive)}
.pci .pci-live {position:absolute;right:18px;top:18px;max-width:min(49%,475px);display:grid;gap:4px;
  pointer-events:none;overflow-wrap:anywhere;background:var(--code-bg);border-left:3px solid var(--tone);padding:5px 14px}
.pci .pci-live:empty {display:none}
.pci .pci-live .pci-note {color:var(--fg-muted);font-size:13px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
@container (max-width:790px) {
  .pci .pci-hint {display:none}
  .pci .pci-toolbar {position:relative;inset:auto; width:100%; border:0; border-radius:0; border-bottom:1px solid var(--edge);box-shadow:none}
  .pci .pci-board {height:386px}
  .pci .pci-live {position:static;max-width:none;display:flex;flex-wrap:wrap;gap:5px 12px;padding:8px;align-items:center}
  .pci .pci-live .pci-note {display:none}
  .pci .pci-map {width:116px;height:70px}
  .pci .pci-zoom {display:flex}
  .pci .pci-zoom .pci-btn + .pci-btn {border-top:0;border-left:1px solid var(--edge)}
  .pci button.pci-btn {min-width:40px; height:40px}
  .pci .pci-key {justify-content:flex-start;gap:6px 14px}
  .pci .pci-row {padding:9px 5px;gap:7px}
}
@container (max-width:320px) {
  .pci .pci-map {width:88px;height:60px}
  .pci .pci-key {font-size:10px;gap:6px}
  .pci .pci-row .pci-badge {grid-column:2;grid-row:2}
}
`
