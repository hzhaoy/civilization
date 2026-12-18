interface SimulationNode {
  readonly id: string;
  readonly element: HTMLElement;
  readonly radiusX: number;
  readonly radiusY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fixed: boolean;
}

interface SimulationLink {
  readonly source: SimulationNode;
  readonly target: SimulationNode;
  readonly line: SVGLineElement;
  readonly distance: number;
}

interface DragState {
  readonly node: SimulationNode;
  readonly pointerId: number;
  moved: boolean;
}

const simulations = new WeakMap<HTMLElement, ForceGraphSimulation>();
const DRAG_THRESHOLD_PERCENT = 0.8;
const DAMPING = 0.72;
const MINIMUM_ALPHA = 0.012;
const FRAME_LIMIT = 180;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function formatPercent(value: number): string {
  return value.toFixed(2).replace(/\.?0+$/, "");
}

function parsePercent(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value.trim().replace(/%$/, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function readNodePosition(node: HTMLElement, graph: HTMLElement): { x: number; y: number } {
  const cssX = parsePercent(node.style.getPropertyValue("--node-x"));
  const cssY = parsePercent(node.style.getPropertyValue("--node-y"));
  const left = parsePercent(node.style.left);
  const top = parsePercent(node.style.top);
  if (cssX !== null && cssY !== null) return { x: cssX, y: cssY };
  if (left !== null && top !== null) return { x: left, y: top };

  const graphRect = graph.getBoundingClientRect();
  const nodeRect = node.getBoundingClientRect();
  return {
    x: (nodeRect.left + nodeRect.width / 2 - graphRect.left) / graphRect.width * 100,
    y: (nodeRect.top + nodeRect.height / 2 - graphRect.top) / graphRect.height * 100,
  };
}

function writeNodePosition(node: SimulationNode): void {
  const positionX = `${formatPercent(node.x)}%`;
  const positionY = `${formatPercent(node.y)}%`;
  node.element.style.left = positionX;
  node.element.style.top = positionY;
  node.element.style.setProperty("--node-x", positionX);
  node.element.style.setProperty("--node-y", positionY);
}

function nodeRadius(element: HTMLElement, graph: HTMLElement): { readonly x: number; readonly y: number } {
  const graphRect = graph.getBoundingClientRect();
  const nodeRect = element.getBoundingClientRect();
  const widthPercent = graphRect.width > 0 ? nodeRect.width / graphRect.width * 100 : 7;
  const heightPercent = graphRect.height > 0 ? nodeRect.height / graphRect.height * 100 : 10;
  return {
    x: widthPercent / 2 + 1.6,
    y: heightPercent / 2 + 1.6,
  };
}

function modeLinkDistance(graph: HTMLElement, source: SimulationNode, target: SimulationNode): number {
  const mode = graph.dataset.draggableGraph;
  const hasFocus = source.element.matches(".is-active") || target.element.matches(".is-active");
  if (mode === "local") return hasFocus ? 29 : 22;
  return hasFocus ? 26 : 18;
}

function pointerPosition(event: PointerEvent, graph: HTMLElement): { x: number; y: number } {
  const rect = graph.getBoundingClientRect();
  return {
    x: clamp((event.clientX - rect.left) / rect.width * 100, 4, 96),
    y: clamp((event.clientY - rect.top) / rect.height * 100, 6, 94),
  };
}

class ForceGraphSimulation {
  private readonly graph: HTMLElement;
  private readonly nodes = new Map<string, SimulationNode>();
  private readonly links: SimulationLink[];
  private alpha = 0;
  private frame = 0;
  private frameId = 0;
  private dragState: DragState | null = null;

  constructor(graph: HTMLElement) {
    this.graph = graph;
    this.links = this.collectLinks();
    this.bindEvents();
    this.updateEdges();
  }

  dispose(): void {
    if (this.frameId !== 0) window.cancelAnimationFrame(this.frameId);
  }

  private collectNodes(): void {
    this.nodes.clear();
    this.graph.querySelectorAll<HTMLElement>("[data-graph-node]").forEach((element) => {
      const id = element.dataset.graphNode;
      if (!id) return;
      const position = readNodePosition(element, this.graph);
      const radius = nodeRadius(element, this.graph);
      this.nodes.set(id, {
        id,
        element,
        radiusX: radius.x,
        radiusY: radius.y,
        x: position.x,
        y: position.y,
        vx: 0,
        vy: 0,
        fixed: false,
      });
    });
  }

  private collectLinks(): SimulationLink[] {
    this.collectNodes();
    return [...this.graph.querySelectorAll<SVGLineElement>("[data-graph-edge-source][data-graph-edge-target]")]
      .map((line) => {
        const source = this.nodes.get(line.dataset.graphEdgeSource ?? "");
        const target = this.nodes.get(line.dataset.graphEdgeTarget ?? "");
        if (!source || !target) return null;
        return {
          source,
          target,
          line,
          distance: modeLinkDistance(this.graph, source, target),
        };
      })
      .filter((link): link is SimulationLink => link !== null);
  }

  private schedule(): void {
    if (this.frameId !== 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.graph.classList.add('is-settling');
    this.frameId = window.requestAnimationFrame(() => {
      this.frameId = 0;
      if (!this.graph.isConnected) return;
      this.tick();
      if (this.alpha > MINIMUM_ALPHA && this.frame < FRAME_LIMIT) this.schedule();
      else this.graph.classList.remove("is-settling");
    });
  }

  private tick(): void {
    this.frame += 1;
    this.applyLinkForce();
    this.applyChargeForce();
    this.applyCollisionForce();
    this.applyCenterForce();
    this.integrate();
    this.updateEdges();
    this.alpha *= 0.965;
  }

  private applyLinkForce(): void {
    for (const link of this.links) {
      const dx = link.target.x - link.source.x;
      const dy = link.target.y - link.source.y;
      const distance = Math.max(0.01, Math.hypot(dx, dy));
      const pull = (distance - link.distance) / distance * 0.055 * this.alpha;
      const moveX = dx * pull;
      const moveY = dy * pull;
      if (!link.source.fixed) {
        link.source.vx += moveX;
        link.source.vy += moveY;
      }
      if (!link.target.fixed) {
        link.target.vx -= moveX;
        link.target.vy -= moveY;
      }
    }
  }

  private applyChargeForce(): void {
    const nodes = [...this.nodes.values()];
    for (let leftIndex = 0; leftIndex < nodes.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < nodes.length; rightIndex += 1) {
        const left = nodes[leftIndex];
        const right = nodes[rightIndex];
        if (!left || !right) continue;
        const dx = right.x - left.x || 0.01;
        const dy = right.y - left.y || 0.01;
        const distanceSquared = Math.max(18, dx * dx + dy * dy);
        const distance = Math.sqrt(distanceSquared);
        const strength = (left.element.matches(".is-active") || right.element.matches(".is-active") ? 34 : 22);
        const push = strength * this.alpha / distanceSquared;
        const moveX = dx / distance * push;
        const moveY = dy / distance * push;
        if (!left.fixed) {
          left.vx -= moveX;
          left.vy -= moveY;
        }
        if (!right.fixed) {
          right.vx += moveX;
          right.vy += moveY;
        }
      }
    }
  }

  private applyCollisionForce(): void {
    const nodes = [...this.nodes.values()];
    for (let leftIndex = 0; leftIndex < nodes.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < nodes.length; rightIndex += 1) {
        const left = nodes[leftIndex];
        const right = nodes[rightIndex];
        if (!left || !right) continue;
        const dx = right.x - left.x || 0.01;
        const dy = right.y - left.y || 0.01;
        const overlapX = left.radiusX + right.radiusX - Math.abs(dx);
        const overlapY = left.radiusY + right.radiusY - Math.abs(dy);
        if (overlapX <= 0 || overlapY <= 0) continue;

        const pushX = Math.sign(dx) * overlapX * 0.58 * this.alpha;
        const pushY = Math.sign(dy) * overlapY * 0.58 * this.alpha;
        const moveX = overlapX < overlapY ? pushX : pushX * 0.25;
        const moveY = overlapY <= overlapX ? pushY : pushY * 0.25;
        if (!left.fixed) {
          left.vx -= moveX;
          left.vy -= moveY;
        }
        if (!right.fixed) {
          right.vx += moveX;
          right.vy += moveY;
        }
      }
    }
  }

  private applyCenterForce(): void {
    const mode = this.graph.dataset.draggableGraph;
    const nodes = [...this.nodes.values()];
    const active = nodes.find((node) => node.element.matches(".is-active"));
    for (const node of nodes) {
      if (node.fixed) continue;
      const targetX = active?.id === node.id || mode === "local" && node.element.matches(".local-focus-node")
        ? 50
        : 50 + (node.x - 50) * 0.92;
      const targetY = active?.id === node.id || mode === "local" && node.element.matches(".local-focus-node")
        ? 50
        : 50 + (node.y - 50) * 0.92;
      const strength = active?.id === node.id || node.element.matches(".local-focus-node") ? 0.08 : 0.012;
      node.vx += (targetX - node.x) * strength * this.alpha;
      node.vy += (targetY - node.y) * strength * this.alpha;
    }
  }

  private integrate(): void {
    for (const node of this.nodes.values()) {
      if (!node.fixed) {
        node.vx *= DAMPING;
        node.vy *= DAMPING;
        this.moveNode(node, node.x + node.vx, node.y + node.vy);
      } else {
        node.vx = 0;
        node.vy = 0;
      }
      writeNodePosition(node);
    }
  }

  private updateEdges(): void {
    for (const link of this.links) {
      link.line.setAttribute("x1", formatPercent(link.source.x));
      link.line.setAttribute("y1", formatPercent(link.source.y));
      link.line.setAttribute("x2", formatPercent(link.target.x));
      link.line.setAttribute("y2", formatPercent(link.target.y));
    }
  }

  private bindEvents(): void {
    this.graph.addEventListener(
      "click",
      (event) => {
        if (this.graph.dataset.graphSuppressClick !== "true") return;
        event.preventDefault();
        event.stopImmediatePropagation();
        delete this.graph.dataset.graphSuppressClick;
      },
      { capture: true },
    );

    this.graph.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || event.button !== 0 || this.dragState) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const element = target.closest<HTMLElement>("[data-graph-node]");
      if (!element || !this.graph.contains(element)) return;
      const id = element.dataset.graphNode;
      const node = id ? this.nodes.get(id) : undefined;
      if (!node) return;
      event.preventDefault();
      this.beginDrag(event, node);
    });
  }

  private beginDrag(event: PointerEvent, node: SimulationNode): void {
    node.element.setPointerCapture(event.pointerId);
    node.element.classList.add("is-dragging");
    this.graph.classList.add("is-node-dragging");
    node.element.focus({ preventScroll: true });
    node.fixed = true;
    this.dragState = { node, pointerId: event.pointerId, moved: false };
    this.frame = 0;

    const start = pointerPosition(event, this.graph);
    const startNode = { x: node.x, y: node.y };
    const onPointerMove = (moveEvent: PointerEvent) => {
      if (this.dragState?.pointerId !== moveEvent.pointerId) return;
      const current = pointerPosition(moveEvent, this.graph);
      const dx = current.x - start.x;
      const dy = current.y - start.y;
      if (!this.dragState.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PERCENT) return;
      this.dragState.moved = true;
      this.moveNode(node, startNode.x + dx, startNode.y + dy);
      writeNodePosition(node);
      this.updateEdges();
      this.alpha = Math.max(this.alpha, 0.18);
      this.schedule();
    };

    const onPointerEnd = (endEvent: PointerEvent) => {
      if (this.dragState?.pointerId !== endEvent.pointerId) return;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      this.finishDrag(node, endEvent.pointerId, this.dragState.moved);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
  }

  private finishDrag(node: SimulationNode, pointerId: number, moved: boolean): void {
    node.element.classList.remove("is-dragging");
    if (moved) node.element.classList.add("is-user-pinned");
    this.graph.classList.remove("is-node-dragging");
    if (node.element.hasPointerCapture(pointerId)) node.element.releasePointerCapture(pointerId);
    this.dragState = null;
    if (!moved) return;

    this.graph.dataset.graphSuppressClick = "true";
    window.setTimeout(() => {
      delete this.graph.dataset.graphSuppressClick;
    }, 0);
    this.alpha = Math.max(this.alpha, 0.2);
    this.schedule();
  }

  private moveNode(node: SimulationNode, x: number, y: number): void {
    const marginX = clamp(node.radiusX + 0.8, 5, 24);
    const marginY = clamp(node.radiusY + 0.8, 6, 24);
    node.x = clamp(x, marginX, 100 - marginX);
    node.y = clamp(y, marginY, 100 - marginY);
  }
}

function initializeGraph(graph: HTMLElement): void {
  simulations.get(graph)?.dispose();
  simulations.set(graph, new ForceGraphSimulation(graph));
}

export function enableDraggableGraphs(container: HTMLElement): void {
  const graphs = [
    ...(container.matches("[data-draggable-graph]") ? [container] : []),
    ...container.querySelectorAll<HTMLElement>("[data-draggable-graph]"),
  ];
  graphs.forEach(initializeGraph);
}
