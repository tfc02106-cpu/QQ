export const AXES = [
  { name: "X", unit: "N", inertia: 11, damping: 35, reference: 19, threshold: 1 },
  { name: "Y", unit: "N", inertia: 9, damping: 28, reference: 15, threshold: 1 },
  { name: "Z", unit: "N", inertia: 6, damping: 20, reference: 143, threshold: 1 },
  { name: "A", unit: "N·m", inertia: 0.14, damping: 0.28, reference: 1.2, threshold: 0.2 },
  { name: "B", unit: "N·m", inertia: 0.10, damping: 0.23, reference: 0.9, threshold: 0.2 },
];

export const STAGES = [
  { name: "取件", start: 0, end: 1.3 },
  { name: "插件", start: 1.3, end: 5.6 },
  { name: "返回", start: 5.6, end: 9.6 },
];
export const DURATION = STAGES.at(-1).end;
export const PEAK_STEP = 0.005;
export const APPROACH_WINDOW = 0.55;
export const STIFFNESS = [40000, 35000, 20000, 60, 55];
export const LEVER = 0.075;
export const HOME = [52, 70, 151, 0, 0];
export const PICK = [52, 70, 67, 0, 0];
export const INSERT = [365, 221, 58, 0, 0];

export function stageAt(time) {
  return STAGES.findIndex(({ end }, index) => time < end || index === STAGES.length - 1);
}

const lerp = (a, b, u) => a + (b - a) * u;
const node = (t, q) => ({ t, q });
const rad = Math.PI / 180;
const scale = [0.001, 0.001, 0.001, rad, rad];

function routeNodes(g) {
  return [
    [node(0, HOME), node(1.3, PICK)],
    [
      node(1.3, PICK),
      node(2.22, [lerp(108, 155, g[0]), lerp(90, 143, g[1]), lerp(78, 140, g[2]), 9 + 12 * g[3], -13 + 10 * g[4]]),
      node(3.45, [lerp(196, 263, g[5]), lerp(133, 182, g[6]), lerp(83, 147, g[7]), 6 + 15 * g[3], -12 + 12 * g[4]]),
      node(4.71, [lerp(330, 365, g[8]), lerp(198, 221, g[9]), lerp(78, 116, g[10]), 10 * g[11], -8 * g[12]]),
      node(5.6, INSERT),
    ],
    [
      node(5.6, INSERT),
      node(6.48, [lerp(320, 356, g[13]), lerp(179, 213, g[14]), lerp(85, 139, g[15]), -13 + 13 * g[16], 9 * g[17]]),
      node(7.82, [lerp(169, 230, g[18]), lerp(108, 168, g[19]), lerp(113, 173, g[20]), -17 + 17 * g[16], 10 * g[17]]),
      node(9.6, HOME),
    ],
  ];
}

export const GENE_COUNT = 21;

function derivatives(nodes, index, axis) {
  if (index === 0 || index === nodes.length - 1) return [0, 0];
  const previous = nodes[index - 1];
  const current = nodes[index];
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
  const approachStart = STAGES[1].end - APPROACH_WINDOW;
  const sample = time => {
    const state = stateAt(route, time);
    state.load.forEach((value, axis) => {
      const magnitude = Math.abs(value);
      if (magnitude > peaks[axis].magnitude) peaks[axis] = { magnitude, time, value };
    });
    if (previous) length += Math.hypot(...state.q.slice(0, 3).map((q, axis) => q - previous[axis]));
    previous = state.q;
    if (time >= approachStart && time <= STAGES[1].end) {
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
