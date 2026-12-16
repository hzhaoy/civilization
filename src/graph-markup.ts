import type { PositionedGraphNode } from "./graph-layout.ts";
import type { GraphView } from "./graph-query.ts";
import type { GraphNode, GraphNodeType } from "./types.ts";

export interface GraphMarkupOptions {
  readonly mode: "local" | "global";
  readonly positions?: readonly PositionedGraphNode[];
}

const TYPE_LABELS: Readonly<Record<GraphNodeType, string>> = {
  episode: "剧集",
  theme: "主题",
  person: "人物",
  place: "地点",
  institution: "制度",
  event: "事件",
};

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function positionStyle(node: GraphNode, positions: ReadonlyMap<string, PositionedGraphNode>): string {
  const position = positions.get(node.id);
  if (!position) return "";
  return ` style="left: ${position.x}%; top: ${position.y}%;"`;
}

function nodeRelationCopy(node: GraphNode, focus: GraphNode | null): string {
  if (node.id === focus?.id) return "当前焦点";
  const sharedYears = focus
    ? node.linkedEpisodeYears.filter((year) => focus.linkedEpisodeYears.includes(year))
    : [];
  const years = sharedYears.length > 0 ? sharedYears : node.linkedEpisodeYears;
  if (years.length > 0) return `共同出现于 ${years.join("、")}`;
  return node.subtitle;
}

interface LocalRadialPosition {
  readonly node: GraphNode;
  readonly x: number;
  readonly y: number;
}

function formatPercent(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, "");
}

function localRadialPositions(nodes: readonly GraphNode[]): LocalRadialPosition[] {
  if (nodes.length === 0) return [];

  const step = 360 / nodes.length;
  return nodes.map((node, index) => {
    const angle = (-96 + index * step) * (Math.PI / 180);
    const radiusX = nodes.length < 4 ? 31 : 39;
    const radiusY = nodes.length < 4 ? 29 : 37;

    return {
      node,
      x: 50 + Math.cos(angle) * radiusX,
      y: 50 + Math.sin(angle) * radiusY,
    };
  });
}

function localRadialStyle(x: number, y: number): string {
  return ` style="--node-x: ${formatPercent(x)}%; --node-y: ${formatPercent(y)}%;"`;
}

function renderLocalRadialNode(
  node: GraphNode,
  focus: GraphNode | null,
  position: { readonly x: number; readonly y: number },
  isFocus = false,
): string {
  const label = escapeHtml(node.label);
  const subtitle = escapeHtml(node.subtitle);
  const id = escapeHtml(node.id);
  const episodeCount = node.linkedEpisodeYears.length;
  const relationCopy = escapeHtml(nodeRelationCopy(node, focus));
  const activeClass = node.id === focus?.id ? " is-active" : "";
  const focusClass = isFocus ? " local-focus-node" : "";

  return `
    <button
      class="knowledge-node knowledge-node-${node.type}${activeClass} local-radial-node${focusClass}"
      type="button"
      data-graph-node="${id}"
      data-local-radial-node="${id}"
      aria-label="${label}，${subtitle}"
      ${node.id === focus?.id ? 'aria-current="true"' : ""}
      ${localRadialStyle(position.x, position.y)}
    >
      <span>${label}</span>
      <small>${TYPE_LABELS[node.type]} · ${episodeCount} 集</small>
      <em>${relationCopy}</em>
    </button>
  `;
}

function renderLocalRadialEdges(view: GraphView, positions: readonly LocalRadialPosition[]): string {
  const focus = view.focus ?? view.nodes[0] ?? null;
  if (!focus || positions.length === 0) return "";

  const lines = positions
    .map((position) => {
      const edge = view.edges.find(
        (candidate) =>
          (candidate.source === focus.id && candidate.target === position.node.id) ||
          (candidate.target === focus.id && candidate.source === position.node.id),
      );
      const edgeId = edge?.id ?? `${focus.id}|local|${position.node.id}`;

      return `
        <line
          data-graph-edge="${escapeHtml(edgeId)}"
          data-graph-edge-source="${escapeHtml(focus.id)}"
          data-graph-edge-target="${escapeHtml(position.node.id)}"
          x1="50"
          y1="50"
          x2="${formatPercent(position.x)}"
          y2="${formatPercent(position.y)}"
          marker-end="url(#local-radial-arrow)"
        />
      `;
    })
    .join("");

  return `
    <svg class="local-radial-edges" aria-hidden="true" focusable="false" viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs>
        <marker id="local-radial-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" />
        </marker>
      </defs>
      ${lines}
    </svg>
  `;
}

function renderNodeButton(
  node: GraphNode,
  focus: GraphNode | null,
  positions: ReadonlyMap<string, PositionedGraphNode>,
  inList = false,
): string {
  const label = escapeHtml(node.label);
  const subtitle = escapeHtml(node.subtitle);
  const id = escapeHtml(node.id);
  const episodeCount = node.linkedEpisodeYears.length;
  const relationCopy = escapeHtml(nodeRelationCopy(node, focus));
  const activeClass = node.id === focus?.id ? " is-active" : "";
  const listClass = inList ? " graph-list-node" : "";

  return `
    <button
      class="knowledge-node knowledge-node-${node.type}${activeClass}${listClass}"
      type="button"
      data-graph-node="${id}"
      aria-label="${label}，${subtitle}"
      ${node.id === focus?.id ? 'aria-current="true"' : ""}
      ${inList ? "" : positionStyle(node, positions)}
    >
      <span>${label}</span>
      <small>${subtitle} · ${episodeCount} 集</small>
      ${inList ? `<em>${relationCopy}</em>` : ""}
    </button>
  `;
}

function renderEdges(
  view: GraphView,
  positions: ReadonlyMap<string, PositionedGraphNode>,
): string {
  const lines = view.edges
    .map((edge) => {
      const source = positions.get(edge.source);
      const target = positions.get(edge.target);
      if (!source || !target) return "";
      return `
        <line
          data-graph-edge="${escapeHtml(edge.id)}"
          data-graph-edge-source="${escapeHtml(edge.source)}"
          data-graph-edge-target="${escapeHtml(edge.target)}"
          x1="${source.x}"
          y1="${source.y}"
          x2="${target.x}"
          y2="${target.y}"
        />
      `;
    })
    .join("");

  return `<svg aria-hidden="true" focusable="false" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>`;
}

function renderHiddenCounts(hiddenCounts: GraphView["hiddenCounts"]): string {
  const buttons = Object.entries(hiddenCounts)
    .filter((entry): entry is [GraphNodeType, number] => entry[1] !== undefined && entry[1] > 0)
    .map(
      ([type, count]) => `
        <button type="button" data-graph-expand-type="${type}">
          ${TYPE_LABELS[type]}另有 ${count} 个
        </button>
      `,
    )
    .join("");

  return buttons ? `<div class="graph-hidden-counts">${buttons}</div>` : "";
}

function renderLocalGraphMarkup(view: GraphView): string {
  const focus = view.focus ?? view.nodes[0] ?? null;
  const relationNodes = view.nodes.filter((node) => node.id !== focus?.id);
  const positions = localRadialPositions(relationNodes);

  return `
    <div class="local-radial-map" aria-label="本集关系概览">
      <div class="local-radial-field" data-draggable-graph="local">
        ${renderLocalRadialEdges(view, positions)}
        ${
          focus
            ? renderLocalRadialNode(focus, focus, { x: 50, y: 50 }, true)
            : ""
        }
        ${positions.map((position) => renderLocalRadialNode(position.node, focus, position)).join("")}
        ${positions.length === 0 ? "<p>当前节点暂无可见关系。</p>" : ""}
      </div>
    </div>
    ${renderHiddenCounts(view.hiddenCounts)}
  `;
}

export function renderGraphMarkup(view: GraphView, options: GraphMarkupOptions): string {
  if (view.nodes.length === 0) {
    return `
      <div class="empty-state graph-empty-state">
        <strong>暂无可展示关系</strong>
        <span>当前节点没有可见的一层关系。</span>
        <button type="button" data-graph-reset>返回本集</button>
      </div>
    `;
  }

  if (options.mode === "local") return renderLocalGraphMarkup(view);

  const positions = new Map((options.positions ?? []).map((node) => [node.id, node]));
  const canvasNodes = view.nodes
    .map((node) => renderNodeButton(node, view.focus, positions))
    .join("");
  const listNodes = view.nodes
    .map((node) => renderNodeButton(node, view.focus, positions, true))
    .join("");

  return `
    <div class="relation-canvas graph-canvas graph-canvas-${options.mode}" data-draggable-graph="${options.mode}">
      ${renderEdges(view, positions)}
      ${canvasNodes}
    </div>
    ${renderHiddenCounts(view.hiddenCounts)}
    <div class="graph-equivalent-list" aria-label="图谱节点列表">
      ${listNodes}
    </div>
  `;
}
