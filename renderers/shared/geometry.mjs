export function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function isFinitePoint(...coords) {
  return coords.every((c) => Number.isFinite(c));
}

export function rectsOverlap(a, b, gap = 0) {
  return !(
    a.x + a.width + gap <= b.x ||
    b.x + b.width + gap <= a.x ||
    a.y + a.height + gap <= b.y ||
    b.y + b.height + gap <= a.y
  );
}

function pointInBox(point, box) {
  return point[0] >= box.x1 && point[0] <= box.x2 && point[1] >= box.y1 && point[1] <= box.y2;
}

function orientation(a, b, c) {
  const value = (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1]);
  if (Math.abs(value) < 0.0001) return 0;
  return value > 0 ? 1 : 2;
}

function onSegment(a, b, c) {
  return (
    b[0] <= Math.max(a[0], c[0]) + 1e-6 &&
    b[0] >= Math.min(a[0], c[0]) - 1e-6 &&
    b[1] <= Math.max(a[1], c[1]) + 1e-6 &&
    b[1] >= Math.min(a[1], c[1]) - 1e-6
  );
}

function segmentsIntersect(a, b, c, d) {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);

  if (o1 === 0 && onSegment(a, c, b)) return true;
  if (o2 === 0 && onSegment(a, d, b)) return true;
  if (o3 === 0 && onSegment(c, a, d)) return true;
  if (o4 === 0 && onSegment(c, b, d)) return true;

  return o1 !== o2 && o3 !== o4;
}

export function segmentIntersectsRect(segment, rect, gap = 0) {
  const box = {
    x1: rect.x - gap,
    y1: rect.y - gap,
    x2: rect.x + rect.width + gap,
    y2: rect.y + rect.height + gap,
  };
  const [a, b] = [segment.start, segment.end];
  if (pointInBox(a, box) || pointInBox(b, box)) return true;
  return (
    segmentsIntersect(a, b, [box.x1, box.y1], [box.x2, box.y1]) ||
    segmentsIntersect(a, b, [box.x2, box.y1], [box.x2, box.y2]) ||
    segmentsIntersect(a, b, [box.x2, box.y2], [box.x1, box.y2]) ||
    segmentsIntersect(a, b, [box.x1, box.y2], [box.x1, box.y1])
  );
}

// 检测线段是否穿入源/目标节点的内部（将节点内缩 inset px，正常锚点向外延展不会触及内缩区）
export function segmentEntersRectInterior(segment, rect, inset = 2) {
  if (rect.width <= inset * 2 || rect.height <= inset * 2) return false;
  return segmentIntersectsRect(segment, {
    x: rect.x + inset,
    y: rect.y + inset,
    width: rect.width - inset * 2,
    height: rect.height - inset * 2,
  }, 0);
}

export function samePoint(p1, p2, tol = 1.5) {
  return Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) <= tol;
}

// 比较两条独立路径（由点集或线段组成）是否发生非法交叉。
// 仅当交点恰好同时是两条整条路径的起止端点时允许相接（分叉/汇合），
// 中间拐点相交、T 型穿刺或共线重叠均判为交叉。
export function segmentsProperlyCross(segA, segB, pathAEndpoints = null, pathBEndpoints = null) {
  const [a1, a2] = [segA.start, segA.end];
  const [b1, b2] = [segB.start, segB.end];
  if (samePoint(a1, a2, 0.5) || samePoint(b1, b2, 0.5)) return false;

  const isAllowedSharedEndpoint = (p) => {
    if (!pathAEndpoints || !pathBEndpoints) {
      return (samePoint(p, a1) || samePoint(p, a2)) && (samePoint(p, b1) || samePoint(p, b2));
    }
    const inA = pathAEndpoints.some((ep) => samePoint(p, ep));
    const inB = pathBEndpoints.some((ep) => samePoint(p, ep));
    return inA && inB;
  };

  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);

  // 非共线严格十字交叉
  if (o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0) {
    return true;
  }

  // 共线重叠
  if (o1 === 0 && o2 === 0 && o3 === 0 && o4 === 0) {
    const horiz = Math.abs(a1[1] - a2[1]) < 1;
    const idx = horiz ? 0 : 1;
    const minA = Math.min(a1[idx], a2[idx]);
    const maxA = Math.max(a1[idx], a2[idx]);
    const minB = Math.min(b1[idx], b2[idx]);
    const maxB = Math.max(b1[idx], b2[idx]);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    return overlap > 2;
  }

  // 端点接触或 T 型穿刺：仅当交点是两条整条路径共享的起止端点时才放行
  if (o1 === 0 && onSegment(a1, b1, a2)) return !isAllowedSharedEndpoint(b1);
  if (o2 === 0 && onSegment(a1, b2, a2)) return !isAllowedSharedEndpoint(b2);
  if (o3 === 0 && onSegment(b1, a1, b2)) return !isAllowedSharedEndpoint(a1);
  if (o4 === 0 && onSegment(b1, a2, b2)) return !isAllowedSharedEndpoint(a2);

  return false;
}

export function pathsProperlyCross(subpathsA, subpathsB) {
  const segsA = [];
  const epsA = [];
  for (const pts of subpathsA) {
    if (pts.length < 2) continue;
    epsA.push(pts[0], pts[pts.length - 1]);
    for (let i = 1; i < pts.length; i += 1) segsA.push({ start: pts[i - 1], end: pts[i] });
  }
  const segsB = [];
  const epsB = [];
  for (const pts of subpathsB) {
    if (pts.length < 2) continue;
    epsB.push(pts[0], pts[pts.length - 1]);
    for (let i = 1; i < pts.length; i += 1) segsB.push({ start: pts[i - 1], end: pts[i] });
  }
  for (const sA of segsA) {
    for (const sB of segsB) {
      if (segmentsProperlyCross(sA, sB, epsA, epsB)) return true;
    }
  }
  return false;
}

export function pointsToSegments(points) {
  const segs = [];
  for (let i = 1; i < points.length; i += 1) {
    segs.push({ start: points[i - 1], end: points[i] });
  }
  return segs;
}

export function anchor(rect, side) {
  switch (side) {
    case 'left': return [rect.x, rect.cy];
    case 'right': return [rect.x + rect.width, rect.cy];
    case 'top': return [rect.cx, rect.y];
    case 'bottom': return [rect.cx, rect.y + rect.height];
    default: return [rect.x + rect.width, rect.cy];
  }
}

export function defaultFromSide(from, to) {
  if (to.cx < from.cx) return 'left';
  if (to.cx > from.cx) return 'right';
  if (to.cy > from.cy) return 'bottom';
  return 'top';
}

export function defaultToSide(from, to) {
  if (to.cx < from.cx) return 'right';
  if (to.cx > from.cx) return 'left';
  if (to.cy > from.cy) return 'top';
  return 'bottom';
}

export function chosenSide(side, fallback) {
  return side && side !== 'auto' ? side : fallback;
}

export function polylinePath(points) {
  return points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
}

export function roundedPath(points, radius) {
  if (points.length < 3 || radius <= 0) {
    return polylinePath(points);
  }
  const commands = [`M ${points[0][0]} ${points[0][1]}`];
  for (let i = 1; i < points.length - 1; i += 1) {
    const [px, py] = points[i - 1];
    const [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    const prevLen = Math.hypot(cx - px, cy - py);
    const nextLen = Math.hypot(nx - cx, ny - cy);
    const r = Math.min(radius, prevLen / 2, nextLen / 2);
    if (r < 1) {
      commands.push(`L ${cx} ${cy}`);
      continue;
    }
    const before = [cx - ((cx - px) / prevLen) * r, cy - ((cy - py) / prevLen) * r];
    const after = [cx + ((nx - cx) / nextLen) * r, cy + ((ny - cy) / nextLen) * r];
    commands.push(`L ${before[0]} ${before[1]}`);
    commands.push(`Q ${cx} ${cy} ${after[0]} ${after[1]}`);
  }
  const [endX, endY] = points[points.length - 1];
  commands.push(`L ${endX} ${endY}`);
  return commands.join(' ');
}

export function labelPoint(item, points) {
  if (item.labelAt) return item.labelAt;
  if (points.length === 2) {
    return [
      (points[0][0] + points[1][0]) / 2 + (item.labelDx || 0),
      (points[0][1] + points[1][1]) / 2 - 10 + (item.labelDy || 0),
    ];
  }
  const segmentIndex = Math.min(points.length - 2, Math.max(0, item.labelSegment ?? 1));
  const a = points[segmentIndex];
  const b = points[segmentIndex + 1];
  return [
    (a[0] + b[0]) / 2 + (item.labelDx || 0),
    (a[1] + b[1]) / 2 - 10 + (item.labelDy || 0),
  ];
}

export const componentFill = {
  frontend: 'c-frontend',
  backend: 'c-backend',
  database: 'c-database',
  cloud: 'c-cloud',
  security: 'c-security',
  messagebus: 'c-messagebus',
  external: 'c-external',
  success: 'c-success',
};

export const componentText = {
  frontend: 't-frontend',
  backend: 't-backend',
  database: 't-database',
  cloud: 't-cloud',
  security: 't-security',
  messagebus: 't-messagebus',
  external: 't-external',
  success: 't-success',
};

export const DEFAULT_BADGE = {
  frontend: 'UI',
  backend: 'SVC',
  database: 'DB',
  cloud: 'CLD',
  security: 'SEC',
  messagebus: 'BUS',
  external: 'EXT',
  success: 'OK',
};

export const arrowClassMap = {
  default: ['a-default', 'arrowhead'],
  emphasis: ['a-emphasis', 'arrowhead-emphasis'],
  security: ['a-security', 'arrowhead-security'],
  dashed: ['a-dashed', 'arrowhead-dashed'],
};

export function variantAccent(variant, { dashed = 't-database' } = {}) {
  return variant === 'security'
    ? 't-security'
    : variant === 'emphasis'
      ? 't-focal'
      : variant === 'dashed'
        ? dashed
        : 't-muted';
}
