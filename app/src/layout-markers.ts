/**
 * Deterministic screen-space marker clustering adapted from the review kit layout helper.
 * Supports fixed 44x44 CSS px badges (or custom minimum box sizes per marker) while
 * reserving safe viewport rectangles for toolbars, compass, zoom controls, and the You arrow.
 * Original IDs and unprojected world anchors are always preserved.
 */
export type MarkerInput = { id: string; x: number; y: number; width?: number; height?: number };
export type Rect = { left: number; right: number; top: number; bottom: number };
export type MarkerGroup = {
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  ids: string[];
};
export type MarkerLayoutResult = { groups: MarkerGroup[]; listOnly: string[] };

export function layoutMarkers(
  input: readonly MarkerInput[],
  bounds: Rect,
  reserved: readonly Rect[] = [],
  size = 44,
  gap = 6
): MarkerLayoutResult {
  const ordered = [...input].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const ids = ordered.map((p) => p.id);
  const fallback: MarkerLayoutResult = { groups: [], listOnly: ids };

  const validRect = (r: Rect) =>
    [r.left, r.top, r.right, r.bottom].every(Number.isFinite) &&
    r.right >= r.left &&
    r.bottom >= r.top;

  if (
    !validRect(bounds) ||
    !reserved.every(validRect) ||
    !Number.isFinite(size) ||
    size < 44 ||
    !Number.isFinite(gap) ||
    gap < 0 ||
    new Set(ids).size !== ids.length ||
    ordered.some((p) => !p.id || !Number.isFinite(p.x) || !Number.isFinite(p.y))
  ) {
    throw new Error('Invalid marker layout input');
  }

  if (ordered.length === 0) return { groups: [], listOnly: [] };

  function pack(pts: MarkerInput[]): MarkerGroup | undefined {
    const isCluster = pts.length > 1;
    const w = isCluster ? size : Math.max(size, pts[0].width ?? size);
    const h = isCluster ? size : Math.max(size, pts[0].height ?? size);
    const halfW = w / 2;
    const halfH = h / 2;
    const padW = halfW + gap;
    const padH = halfH + gap;

    const l = bounds.left + halfW;
    const r = bounds.right - halfW;
    const t = bounds.top + halfH;
    const b = bounds.bottom - halfH;
    if (l > r || t > b) return undefined;

    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;

    const xs = [
      Math.max(l, Math.min(r, mx)),
      l,
      r,
      ...reserved.flatMap((q) => [q.left - padW, q.right + padW]),
    ];
    const ys = [
      Math.max(t, Math.min(b, my)),
      t,
      b,
      ...reserved.flatMap((q) => [q.top - padH, q.bottom + padH]),
    ];

    let best = Infinity;
    let answer: MarkerGroup | undefined;
    for (const x of xs) {
      for (const y of ys) {
        if (
          x < l ||
          x > r ||
          y < t ||
          y > b ||
          reserved.some(
            (q) =>
              x > q.left - padW &&
              x < q.right + padW &&
              y > q.top - padH &&
              y < q.bottom + padH
          )
        ) {
          continue;
        }
        const score = (x - mx) ** 2 + (y - my) ** 2;
        if (score < best) {
          answer = {
            x,
            y,
            anchorX: mx,
            anchorY: my,
            width: w,
            height: h,
            ids: pts.map((p) => p.id).sort(),
          };
          best = score;
        }
      }
    }
    return answer;
  }

  const buckets = ordered.map((p) => [p]);
  while (buckets.length > 0) {
    const groups: MarkerGroup[] = [];
    for (const bucket of buckets) {
      const group = pack(bucket);
      if (!group) return fallback;
      groups.push(group);
    }

    let first = -1;
    let second = -1;
    let nearest = Infinity;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const a = groups[i];
        const b = groups[j];
        const reqX = (a.width + b.width) / 2 + gap;
        const reqY = (a.height + b.height) / 2 + gap;
        const dx = Math.abs(a.x - b.x);
        const dy = Math.abs(a.y - b.y);
        if (dx < reqX && dy < reqY) {
          const dist = dx * dx + dy * dy;
          if (dist < nearest) {
            first = i;
            second = j;
            nearest = dist;
          }
        }
      }
    }

    if (first < 0) return { groups, listOnly: [] };
    buckets[first].push(...buckets[second]);
    buckets.splice(second, 1);
  }

  return { groups: [], listOnly: [] };
}
