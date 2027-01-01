import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from 'react';
import type { GraphEdge, GraphPackage } from '../api/graph';
import { libraryIcon, originColors } from '../libraryOrigins';
import { EcosystemIcon } from './EcosystemIcon';
import { groupPackages, libraryName, neighborhood, origin, overview, slug } from './ExploreLayout';
import type { Grouping, Point } from './ExploreLayout';
import './ExploreNetwork.css';

type Neighbor = { pkg: GraphPackage; hops: number };
type Props = {
  nodes: GraphPackage[];
  edges: GraphEdge[];
  selected: GraphPackage | null;
  near: Neighbor[];
  matched: Set<string>;
  dependenciesOnly: boolean;
  pick: (id: string) => void;
  clear: () => void;
  reset: () => void;
  focusPanel: () => void;
  children: ReactNode;
};
type View = { x: number; y: number; k: number };
const identity: View = { x: 0, y: 0, k: 1 };
const styles = (name: string) => ({ '--origin': originColors[name] ?? 'var(--link)' }) as CSSProperties;
const color = { 'same-library': 'var(--fg-muted)', import: '#3197dc', reference: '#af7deb', 'shared-upstream': '#17ae86' };
const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y);
const mid = (a: Point, b: Point = a) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const displayName = (p: GraphPackage) => p.name && p.name !== 'main' ? p.name : p.importPath.split('/').pop() || p.importPath;

const groupOptions: Grouping[] = ['Origin', 'Library', 'Connections'];
function connectionCaption(name: string, width: number) {
  if (width >= 24 + name.length * 6) return name;
  if (name === 'Isolated') return width >= 48 ? 'None' : '0';
  return name.split(' ')[0];
}
const keyLabels = { 'same-library': 'Same library', import: 'Import', reference: 'Reference', 'shared-upstream': 'Shared upstream' };

export function ExploreNetwork({ nodes, edges, selected, near, matched, dependenciesOnly, pick, clear, reset, focusPanel, children }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [grouping, setGrouping] = useState<Grouping>('Origin');
  const [hovered, setHovered] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(8);
  const [size, setSize] = useState({ width: 920, height: 600 });
  const [view, setView] = useState(identity);
  const pane = useRef<HTMLDivElement>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const groups = useMemo(() => groupPackages(nodes), [nodes]);
  const visible = useMemo(() => filter ? groups.filter(([name]) => name === filter) : groups, [groups, filter]);
  const roots = useMemo(() => new Map(groups.flatMap(([, clusters]) =>
    clusters.map(c => [c.root.id, c.packages.length] as const))), [groups]);
  const connections = useMemo(() => near.slice(0, limit), [near, limit]);
  const plotted = useMemo(() => selected ? [selected, ...connections.map(n => n.pkg)]
    : visible.flatMap(([, clusters]) => clusters.flatMap(c => c.packages)), [selected, connections, visible]);
  const { positions, regions } = useMemo(() => selected
    ? { positions: neighborhood(selected.id, connections.map(n => n.pkg.id), size), regions: [] }
    : overview(visible, size, grouping, edges), [selected, connections, size, visible, grouping, edges]);
  const byId = useMemo(() => new Map(nodes.map(p => [p.id, p])), [nodes]);
  const hops = useMemo(() => new Map(connections.map(n => [n.pkg.id, n.hops])), [connections]);
  const paths = useMemo(() => edges.flatMap((edge, i) => {
    const a = positions.get(edge.source);
    const b = positions.get(edge.target);
    if (!a || !b || (selected && dependenciesOnly && edge.kind === 'same-library')) return [];
    const traced = selected?.id ?? hovered;
    const relevant = traced === edge.source || traced === edge.target;
    const highlighted = matched.has(edge.source) || matched.has(edge.target);
    const structural = edge.kind === 'same-library';
    // In the overview, show links between libraries. Local links appear on
    // hover or selection so dense modules don't obscure their own packages.
    if (!selected && !relevant && !highlighted &&
      (hovered || byId.get(edge.source)?.library === byId.get(edge.target)?.library)) return [];
    const width = relevant && !structural ? 2.25 : highlighted || !structural ? 1.5 : 1;
    const opacity = !selected && matched.size && !highlighted ? .08
      : relevant ? .82 : selected ? .26 : structural ? .23 : .55;
    const bend = (b.x-a.x) * .3;
    return [<path key={i} d={'M' + a.x + ' ' + a.y + ' C' + (a.x+bend) + ' ' + a.y + ' ' + (b.x-bend) + ' ' + b.y + ' ' + b.x + ' ' + b.y}
      fill="none" stroke={color[edge.kind]} strokeOpacity={opacity} strokeWidth={width}
      strokeDasharray={structural ? '3 4' : undefined} vectorEffect="non-scaling-stroke" />];
  }), [edges, positions, matched, selected, dependenciesOnly, hovered, byId]);

  useEffect(() => {
    if (!expanded) return;
    const dialog = modal.current;
    dialog?.showModal?.();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      dialog?.close?.();
      document.body.style.overflow = previous;
    };
  }, [expanded]);

  useEffect(() => {
    setHovered(null);
    setLimit(8);
  }, [selected, dependenciesOnly]);
  useEffect(() => {
    if (matched.size) setFilter('');
  }, [matched]);
  useEffect(() => {
    const el = pane.current;
    if (!el) return;
    const resize = () => {
      if (el.clientWidth && el.clientHeight) setSize({ width: el.clientWidth, height: el.clientHeight });
    };
    resize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded, selected]);

  useEffect(() => {
    const first = !selected && matched.size ? plotted.find(n => matched.has(n.id)) : null;
    const position = first && positions.get(first.id);
    if (position) {
      const k = 2.3;
      setView({ k, x: size.width/2-position.x*k, y: size.height/2-position.y*k });
    } else if (selected && connections.length > 8) {
      const spread = Math.max(1, ...[...positions.values()].map(p => Math.abs(p.y - size.height/2)));
      const k = Math.min(1, (size.height/2 - 35) / spread);
      setView({ k, x: size.width*(1-k)/2, y: size.height*(1-k)/2 });
    } else setView(identity);
  }, [selected, matched, plotted, positions, size, connections]);

  const zoom = useCallback((factor: number, point?: Point) => {
    const at = point ?? { x: size.width/2, y: size.height/2 };
    setView(v => {
      const k = Math.max(.25, Math.min(10, v.k * factor));
      return { k, x: at.x - (at.x-v.x)*k/v.k, y: at.y - (at.y-v.y)*k/v.k };
    });
  }, [size]);
  useEffect(() => {
    const host = pane.current;
    if (!host) return;
    const wheel = (e: WheelEvent) => {
      if ((!expanded && !host.contains(document.activeElement)) || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const rect = host.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1.15 : 1/1.15, { x:e.clientX-rect.left, y:e.clientY-rect.top });
    };
    host.addEventListener('wheel', wheel, { passive: false });
    return () => host.removeEventListener('wheel', wheel);
  }, [expanded, zoom]);
  const fit = () => { reset(); setView(identity); setFilter(''); };
  const focus = (id:string) => {
    pick(id);
    requestAnimationFrame(() => pane.current?.focus({ preventScroll: true }));
  };
  function move(e: PointerEvent<HTMLDivElement>) {
    const active = pointers.current;
    if (!active.has(e.pointerId)) return;
    const [a, b] = [...active.values()];
    active.set(e.pointerId, { x:e.clientX, y:e.clientY });
    const [c, d] = [...active.values()];
    const before = mid(a,b);
    const after = mid(c,d);
    if (b && d) {
      const rect = e.currentTarget.getBoundingClientRect();
      zoom(distance(c,d)/Math.max(1, distance(a,b)), { x: before.x-rect.left, y: before.y-rect.top });
    }
    setView(v => ({ ...v, x: v.x + after.x - before.x, y: v.y + after.y - before.y }));
  }
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    const step = ['ArrowRight','ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft','ArrowUp'].includes(e.key) ? -1 : 0;
    if (step && plotted.length) {
      const order = filter ? visible.flatMap(([, clusters]) => clusters.flatMap(c => c.packages)) : nodes;
      const index = selected ? order.indexOf(selected) : step > 0 ? -1 : 0;
      focus(order[(index+step+order.length)%order.length].id);
    } else if (e.key === 'Enter' && selected) focusPanel();
    else if (e.key === 'Escape' && selected) clear();
    else if (e.key === '+' || e.key === '=') zoom(1.3);
    else if (e.key === '-') zoom(1/1.3);
    else if (e.key === '0' || e.key === 'Home') fit();
    else return;
    e.preventDefault();
  }
  const closeModal = () => {
    setExpanded(false);
    requestAnimationFrame(() => expandButton.current?.focus());
  };
  const heading = selected ? libraryName(selected.library) + ' / ' + displayName(selected)
    : filter || 'All ecosystems';
  const preview = hovered && !selected ? positions.get(hovered) : null;
  const previewHalfWidth = Math.min(150, size.width/2 - 4);
  const content = (
    <div className="network-wrap">
      <div className="network-top">
        {!selected && <div className="network-grouping" role="group" aria-label="Group packages by">
          <span>Group by</span>
          <div className="network-mode">
            {groupOptions.map(option => (
              <button type="button" key={option} aria-pressed={option === grouping}
                onClick={() => setGrouping(option)}>{option}</button>
            ))}
          </div>
        </div>}
        <div className="network-heading">
          {selected && <button type="button" onClick={clear} aria-label="Back to overview"><i className="fa-solid fa-arrow-left" aria-hidden="true" /></button>}
          <strong>{heading}</strong>
          <span>{selected ? connections.length + ' of ' + near.length + ' neighbors' : plotted.length + ' packages'}</span>
        </div>
        <div className="network-actions">
          <div className="network-mode">
            <button type="button" onClick={() => zoom(1 / 1.3)} aria-label="Zoom out"><i className="fa-solid fa-minus" aria-hidden="true" /></button>
            <button type="button" onClick={fit} aria-label="Fit all packages" title="Fit all packages">
              <i className="fa-solid fa-crosshairs" aria-hidden="true" /> {Math.round(view.k * 100)}%
            </button>
            <button type="button" onClick={() => zoom(1.3)} aria-label="Zoom in"><i className="fa-solid fa-plus" aria-hidden="true" /></button>
          </div>
          <button type="button" className="network-expand" title={expanded ? 'Exit full screen' : 'Expand graph'}
            aria-label={expanded ? 'Exit full screen' : 'Expand graph'} ref={expandButton}
            onClick={expanded ? closeModal : () => setExpanded(true)}>
            <i aria-hidden="true" className={'fa-solid fa-' + (expanded ? 'compress' : 'expand')} />
          </button>
        </div>
      </div>

      {!selected && <div className="network-origins" role="group" aria-label="Filter by original ecosystem">
        <button type="button" aria-pressed={!filter} onClick={() => setFilter('')}>All</button>
        {groups.map(([name, clusters]) => (
          <button type="button" key={name} aria-pressed={filter === name} style={styles(name)}
            onClick={() => setFilter(filter === name ? '' : name)}>
            <EcosystemIcon name={name} />{name} <small>{clusters.length}</small>
          </button>
        ))}
      </div>}

        <div className={'xpl-stage' + (selected ? ' has-panel' : '')}>
          <div className="network-canvas">
            <div ref={pane} className="xpl-pane" role="group" tabIndex={0}
              aria-label="Package graph — arrow keys move the selection" aria-describedby="network-help"
              onKeyDown={keys}
              onPointerDown={event => {
                if (event.button !== 0 || (event.target as Element).closest('button')) return;
                event.currentTarget.focus({ preventScroll: true });
                pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
                event.currentTarget.setPointerCapture?.(event.pointerId);
              }} onPointerMove={move}
              onLostPointerCapture={event => { pointers.current.delete(event.pointerId); }}
              onPointerUp={event => { pointers.current.delete(event.pointerId); }}
              onPointerCancel={event => { pointers.current.delete(event.pointerId); }}
            >
              <div className="xpl-bg" />
              <div className="xpl-world" style={{
                transform: 'translate(' + view.x + 'px,' + view.y + 'px) scale(' + view.k + ')',
                '--counter-scale': 1 / view.k,
              } as CSSProperties}>
                {regions.map(({ x, y, width, height, name, count, caption, color }) => (
                  <div className="network-region" key={name} aria-hidden="true"
                    style={{ left: x, top: y, width, height, ...styles(color ?? '') }}>
                    {caption && <span>
                      {color && grouping === 'Origin' && <EcosystemIcon name={color} />}
                      <strong>{grouping === 'Connections' ? connectionCaption(name, width) : name}</strong>
                      {width > 55 + name.length * 7 && <small>{count}</small>}
                    </span>}
                  </div>
                ))}
                <svg className="xpl-edges" aria-hidden="true" width="1" height="1">{paths}</svg>
                {plotted.map(pkg => {
                  const pos = positions.get(pkg.id);
                  if (!pos) return null;
                  const active = selected?.id === pkg.id;
                  const hit = !selected && matched.has(pkg.id);
                  const root = roots.has(pkg.id);
                  const label = root ? libraryName(pkg.library) : displayName(pkg);
                  const spacing = pos.spacing ?? 0;
                  const show = !!selected || (spacing * view.k >= 36 && pos.room * view.k >= 32 + label.length * 8);
                  const role = active ? 'active' : hit ? 'hit' : !selected && matched.size ? 'dim' : 'base';
                  return (
                    <button type="button" tabIndex={-1} key={pkg.id} title={pkg.importPath}
                      aria-label={pkg.importPath} aria-current={active ? 'true' : undefined}
                      className={'xpl-node is-' + role + (root ? ' is-root' : '') + (show ? ' has-label' : '')}
                      style={{ left: pos.x, top: pos.y, ...styles(origin(pkg.library)),
                        ...(show ? { maxWidth: selected ? pos.room : pos.room * view.k }
                          : { '--node-size': Math.min(root ? 13 : 6, spacing * (root ? .82 : .57)) + 'px' }),
                      } as CSSProperties}
                      onPointerEnter={e => { if (!selected && e.pointerType === 'mouse') setHovered(pkg.id); }}
                      onPointerLeave={() => setHovered(null)}
                      onClick={() => focus(pkg.id)}>
                      {show && (root && (selected || pos.room * view.k > label.length * 8 + 49)
                        ? <i aria-hidden="true" className={libraryIcon(slug(pkg.library))} />
                        : <span className="network-dot" />)}
                      {show && <span className="network-label">{label}</span>}
                      {show && selected && !active && <small>{hops.get(pkg.id)}</small>}
                      {show && !selected && root && pos.room * view.k > Math.max(145, 79 + label.length * 8) && <small>{roots.get(pkg.id)}</small>}
                    </button>
                  );
                })}
              </div>
              {preview && <span className="network-preview" aria-hidden="true" style={{
                left: Math.min(size.width - previewHalfWidth, Math.max(previewHalfWidth, preview.x * view.k + view.x)),
                top: preview.y * view.k + view.y + (preview.y * view.k + view.y < 45 ? 16 : -44),
                maxWidth: previewHalfWidth * 2,
              }}>{hovered && byId.get(hovered)?.importPath}</span>}
            </div>
            {selected && <div className="network-neighbors">
              {near.length > connections.length && <button type="button" onClick={() => setLimit(limit + 8)}>
                <i aria-hidden="true" className="fa-solid fa-plus" /> Show {Math.min(8,near.length-connections.length)} more neighbors
              </button>}
              {limit > 8 && <button type="button" onClick={() => setLimit(8)}>Show fewer</button>}
              {!near.length && <span>No connected packages in this mode.</span>}
            </div>}
          </div>
          {children}
        </div>
      <div className="network-key" role="group" aria-label="Graph key">
        <div className="xpl-legend">
          <strong>Key</strong>
          {!selected && <>
            <span className="xpl-leg"><i aria-hidden="true" className="network-key-root" />Library root</span>
            <span className="xpl-leg"><i aria-hidden="true" className="network-key-dot" />Package</span>
            <span>Color by origin</span>
          </>}
          {(Object.entries(color)).map(([kind, line]) => (
            (!selected || !dependenciesOnly || kind !== 'same-library') &&
            <span className="xpl-leg" key={kind}>
              <span style={{ borderTop: '2px ' + (kind === 'same-library' ? 'dashed ' : 'solid ') + line }} />
              {keyLabels[kind as keyof typeof keyLabels]}
            </span>
          ))}
        </div>
        <span id="network-help">
          {selected ? 'Numbers show hops from the center.' : 'Hover or select a package to trace its connections.'}
          {' '}Drag to pan. Use + or − to zoom.
          <span className="sr-only"> Arrow keys move the selection. Enter opens details. Escape returns to the overview.</span>
        </span>
      </div>
    </div>
  );
  if (expanded) return (
    <dialog className="network-dialog" ref={modal} aria-label="Expanded package graph" onCancel={closeModal}>
      {content}
    </dialog>
  );
  return content;
}
