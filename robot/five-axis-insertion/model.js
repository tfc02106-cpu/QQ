export const AXES = [
  { name: "X", unit: "N", inertia: 11, damping: 35, reference: 19, threshold: 1 },
  { name: "Y", unit: "N", inertia: 9, damping: 28, reference: 15, threshold: 1 },
  { name: "Z", unit: "N", inertia: 6, damping: 20, reference: 160, threshold: 1 },
  { name: "A", unit: "N·m", inertia: 0.14, damping: 0.28, reference: 1.2, threshold: 0.2 },
  { name: "B", unit: "N·m", inertia: 0.10, damping: 0.23, reference: 0.9, threshold: 0.2 },
];

export const STAGES = [
  { key: "pick", name: "取件", start: 0, end: 1.3, detail: "夾爪下降至取件座，夾住工件。" },
  { key: "align", name: "對準孔口", start: 1.3, end: 4.7, detail: "搬運工件，於孔口上方對齊 X、Y，並將 A、B 回正。" },
  { key: "insert", name: "插入 20 mm", start: 4.7, end: 5.6, detail: "保持 X、Y、A、B 固定，沿 Z 軸向下插入。" },
  { key: "release", name: "放件", start: 5.6, end: 6, detail: "到達 20 mm 深度後，夾爪張開，工件留在孔座。" },
  { key: "return", name: "返回", start: 6, end: 9.6, detail: "空夾爪先沿 Z 軸退出，再返回取件座上方。" },
];
const [PICK_STAGE, ALIGN_STAGE, INSERT_STAGE, RELEASE_STAGE, RETURN_STAGE] = STAGES;
export const DURATION = STAGES.at(-1).end;
export const PEAK_STEP = 0.005;
export const APPROACH_WINDOW = 0.7;
export const STIFFNESS = [40000, 35000, 20000, 60, 55];
export const LEVER = 0.075;
export const HOME = [52, 70, 151, 0, 0];
export const PICK = [52, 70, 38, 0, 0];
export const HOLE = [365, 221, 78, 0, 0];
export const INSERT_DEPTH = 20;
export const INSERT = [HOLE[0], HOLE[1], HOLE[2] - INSERT_DEPTH, 0, 0];

export function stageAt(time) {
  return STAGES.findIndex(({ end }, index) => time < end || index === STAGES.length - 1);
}

const lerp = (a, b, u) => a + (b - a) * u;
const node = (t, q, velocity) => ({ t, q, velocity });
const rad = Math.PI / 180;
const scale = [0.001, 0.001, 0.001, rad, rad];

function routeNodes(g) {
  const entryVelocity = [0, 0, -29, 0, 0];
  const aboveTime = 4.43;
  const above = [HOLE[0], HOLE[1], HOLE[2] - entryVelocity[2] * (INSERT_STAGE.start - aboveTime), 0, 0];
  const mouth = node(INSERT_STAGE.start, HOLE, entryVelocity);
  const seated = node(RELEASE_STAGE.start, INSERT);
  const releaseEnd = node(RETURN_STAGE.start, INSERT);
  return [
    [node(PICK_STAGE.start, HOME), node(ALIGN_STAGE.start, PICK)],
    [
      node(ALIGN_STAGE.start, PICK),
      node(2.17, [lerp(108, 155, g[0]), lerp(90, 143, g[1]), lerp(78, 132, g[2]), 9 + 12 * g[3], -13 + 10 * g[4]]),
      node(3.25, [lerp(226, 280, g[5]), lerp(135, 185, g[6]), lerp(92, 141, g[7]), 6 + 15 * g[3], -12 + 12 * g[4]]),
      node(4.02, [lerp(329, 365, g[8]), lerp(194, 221, g[9]), lerp(96, 128, g[10]), 10 * g[11], -8 * g[12]]),
      node(aboveTime, above, entryVelocity),
      mouth,
    ],
    [mouth, seated],
    [seated, releaseEnd],
    [
      releaseEnd,
      node(6.72, [HOLE[0], HOLE[1], 114, 0, 0], [0, 0, 45, 0, 0]),
      node(7.3, [lerp(308, 351, g[13]), lerp(172, 209, g[14]), lerp(120, 155, g[15]), -13 + 13 * g[16], 9 * g[17]]),
      node(8.32, [lerp(161, 218, g[18]), lerp(102, 160, g[19]), lerp(121, 173, g[20]), -17 + 17 * g[16], 10 * g[17]]),
      node(RETURN_STAGE.end, HOME),
    ],
  ];
}

export const GENE_COUNT = 21;

function derivatives(nodes, index, axis) {
  const current = nodes[index];
  if (current.velocity) return [current.velocity[axis], 0];
  if (index === 0 || index === nodes.length - 1) return [0, 0];
  const previous = nodes[index - 1];
  const next = nodes[index + 1];
  const before = current.t - previous.t;
  const after = next.t - current.t;
  const leftSlope = (current.q[axis] - previous.q[axis]) / before;
  const rightSlope = (next.q[axis] - current.q[axis]) / after;
  return [
    (after * leftSlope + before * rightSlope) / (before + after),
    2 * (rightSlope - leftSlope) / (before + after),
  ];
}

// Quintic Hermite coefficients in normalized local time. Derivatives are shared at each knot.
export function makeRoute(genes) {
  const nodes = routeNodes(genes);
  const segments = nodes.flatMap(stage => stage.slice(1).map((end, index) => {
    const start = stage[index];
    const h = end.t - start.t;
    const coefficients = AXES.map((_, axis) => {
      const [v0, a0] = derivatives(stage, index, axis);
      const [v1, a1] = derivatives(stage, index + 1, axis);
      const c0 = start.q[axis];
      const c1 = v0 * h;
      const c2 = a0 * h ** 2 / 2;
      const p = end.q[axis] - c0 - c1 - c2;
      const v = v1 * h - c1 - 2 * c2;
      const a = a1 * h ** 2 - 2 * c2;
      return [c0, c1, c2, 10 * p - 4 * v + a / 2, -15 * p + 7 * v - a, 6 * p - 3 * v + a / 2];
    });
    return { start: start.t, end: end.t, h, coefficients };
  }));
  return { nodes, segments };
}

export function signedLoad(axis, velocity, acceleration) {
  const { inertia, damping } = AXES[axis];
  const gravity = axis === 2 ? inertia * 9.81 : 0;
  return (inertia * acceleration + damping * velocity) * scale[axis] + gravity;
}

export function evaluateSegment(segment, time) {
  const { start, h, coefficients } = segment;
  const u = (time - start) / h;
  const q = [];
  const velocity = [];
  const acceleration = [];
  const load = [];
  coefficients.forEach(([a, b, c, d, e, f], axis) => {
    q.push(a + u * (b + u * (c + u * (d + u * (e + u * f)))));
    velocity.push((b + u * (2 * c + u * (3 * d + u * (4 * e + u * 5 * f)))) / h);
    acceleration.push((2 * c + u * (6 * d + u * (12 * e + u * 20 * f))) / h ** 2);
    load.push(signedLoad(axis, velocity[axis], acceleration[axis]));
  });
  return { q, velocity, acceleration, load };
}

export function stateAt(route, time) {
  const t = Math.max(0, Math.min(DURATION, time));
  const segment = route.segments.find(({ end }) => t <= end) ?? route.segments.at(-1);
  return evaluateSegment(segment, t);
}

export function workpieceAt(time, q) {
  const held = time >= PICK_STAGE.end && time < RELEASE_STAGE.start;
  const deposited = time >= RELEASE_STAGE.start;
  const gripStart = PICK_STAGE.end - 0.18;
  const clamp = value => Math.max(0, Math.min(1, value));
  const opening = deposited
    ? clamp((time - RELEASE_STAGE.start) / (RELEASE_STAGE.end - RELEASE_STAGE.start))
    : 1 - clamp((time - gripStart) / (PICK_STAGE.end - gripStart));
  const depth = deposited ? INSERT_DEPTH : time >= INSERT_STAGE.start
    ? Math.max(0, Math.min(INSERT_DEPTH, HOLE[2] - q[2])) : 0;
  return {
    q: held ? q : deposited ? INSERT : PICK,
    depth,
    opening: opening ** 2 * (3 - 2 * opening),
    status: time >= RETURN_STAGE.start ? "已放件，空夾返回" : deposited ? "夾爪張開中" : held ? "夾持工件" : "工件在取件座",
  };
}

function lateralDeviation({ q, load }) {
  const x = (q[0] - INSERT[0]) / 1000 - load[0] / STIFFNESS[0]
    - LEVER * Math.sin(q[4] * rad - load[4] / STIFFNESS[4]);
  const y = (q[1] - INSERT[1]) / 1000 - load[1] / STIFFNESS[1]
    + LEVER * Math.sin(q[3] * rad - load[3] / STIFFNESS[3]);
  return Math.hypot(x, y) * 1000;
}

export function summarize(route, step = PEAK_STEP) {
  const peaks = AXES.map(() => ({ magnitude: -1, time: 0, value: 0 }));
  let length = 0;
  let previous;
  let approachIntegral = 0;
  let previousApproach;
  const approachStart = ALIGN_STAGE.end - APPROACH_WINDOW;
  const sample = time => {
    const state = stateAt(route, time);
    state.load.forEach((value, axis) => {
      const magnitude = Math.abs(value);
      if (magnitude > peaks[axis].magnitude) peaks[axis] = { magnitude, time, value };
    });
    if (previous) length += Math.hypot(...state.q.slice(0, 3).map((q, axis) => q - previous[axis]));
    previous = state.q;
    if (time >= approachStart && time <= ALIGN_STAGE.end) {
      const squared = lateralDeviation(state) ** 2;
      if (previousApproach) {
        approachIntegral += (time - previousApproach.time) * (squared + previousApproach.squared) / 2;
      }
      previousApproach = { time, squared };
    }
  };
  const times = new Set([0, DURATION, approachStart, ...route.segments.map(segment => segment.end)]);
  for (let index = 1; index * step < DURATION; index += 1) times.add(index * step);
  [...times].sort((a, b) => a - b).forEach(sample);

  const utilization = Math.max(...peaks.map((peak, axis) => peak.magnitude / AXES[axis].reference));
  const approachRms = Math.sqrt(approachIntegral / APPROACH_WINDOW);
  return { length, utilization, approachRms, peaks, objectives: [length, utilization, approachRms] };
}
