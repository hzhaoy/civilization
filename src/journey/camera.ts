export interface Camera {
  readonly tx: number;
  readonly ty: number;
  readonly scale: number;
}

interface Point { readonly x: number; readonly y: number }

// Map the last set of projected SVG coordinates to the current camera.
// The inverse maps a pointer to that same snapshot's node and edge hit areas.
export function cameraChange(from: Camera, to: Camera) {
  const k = to.scale / from.scale;
  const x = to.tx - from.tx * k;
  const y = to.ty - from.ty * k;
  return {
    transform: `translate3d(${x}px, ${y}px, 0) scale(${k})`,
    inverse: (point: Point) => ({ x: (point.x - x) / k, y: (point.y - y) / k }),
    covers(width: number, height: number, padding: number) {
      return k >= 0.64 && k <= 1.75 &&
        x <= k * padding && y <= k * padding &&
        x + k * (width + padding) >= width && y + k * (height + padding) >= height;
    },
  };
}
