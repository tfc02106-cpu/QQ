import { DURATION, INSERT, PICK, STAGES, stateAt } from "./model.js";

const DEG = Math.PI / 180;
const BASE_CAMERA = { yaw: 0.59, elevation: 0.51 };
export const makeCamera = () => ({ ...BASE_CAMERA });

export function canvasContext(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return null;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

function projector(camera, width, height) {
  const sin = Math.sin(camera.yaw);
  const cos = Math.cos(camera.yaw);
  const sinPitch = Math.sin(camera.elevation);
  const cosPitch = Math.cos(camera.elevation);
  function plane([x, y, z]) {
    return [x * cos - y * sin, -(x * sin + y * cos) * sinPitch - z * cosPitch];
  }
  const corners = [-32, 443].flatMap(x => [-31, 286].flatMap(y => [-11, 215].map(z => plane([x, y, z]))));
  const left = Math.min(...corners.map(p => p[0]));
  const right = Math.max(...corners.map(p => p[0]));
  const top = Math.min(...corners.map(p => p[1]));
  const bottom = Math.max(...corners.map(p => p[1]));
  const zoom = Math.min((width - 27) / (right - left), (height - 27) / (bottom - top));
  return point => {
    const [u, v] = plane(point);
    return [width / 2 + (u - (left + right) / 2) * zoom, height / 2 + 3 + (v - (top + bottom) / 2) * zoom];
  };
}

function path(ctx, points, { stroke, fill, width = 1, close = false } = {}) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  points.slice(1).forEach(point => ctx.lineTo(...point));
  if (close) ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function dot(ctx, [x, y], radius, fill, stroke) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}

function fixture(ctx, project, [x, y, z], color, silver) {
  const shell = (radius, height) => Array.from({ length: 32 }, (_, i) => {
    const a = i * 2 * Math.PI / 32;
    return project([x + Math.cos(a) * radius, y + Math.sin(a) * radius, height]);
  });
  const base = shell(36, 0);
  const top = shell(36, 14);
  const ring = shell(17, 14);
  const low = shell(silver ? 10 : 8, silver ? 14 : 20);
  path(ctx, base, { fill: "#0b172b", stroke: "#526c8a", close: true });
  path(ctx, top, { fill: "#243951", stroke: "#6c85a6", close: true });
  path(ctx, ring, { fill: "#16253c", stroke: color, width: 1.3, close: true });
  path(ctx, low, { fill: silver ? "#d1a25b" : "#6edec1", close: true });
  const a = project([x, y, 20]);
  const b = project([x, y, z]);
  ctx.setLineDash([2, 4]);
  path(ctx, [a, b], { stroke: color + "a0" });
  ctx.setLineDash([]);
  dot(ctx, b, 4, color, "#172139");
}

function drawCoordinates(ctx, project) {
  const at = [-12, -10, 4];
  const guides = [
    { name: "X", color: "#f69b9d", end: [48, -10, 4] },
    { name: "Y", color: "#83dec6", end: [-12, 50, 4] },
    { name: "Z", color: "#9ab7ff", end: [-12, -10, 64] },
  ];
  const origin = project(at);
  ctx.font = "bold 11px ui-monospace, monospace";
  for (const { name, color, end } of guides) {
    const p = project(end);
    path(ctx, [origin, p], { stroke: color, width: 1.5 });
    const angle = Math.atan2(p[1] - origin[1], p[0] - origin[0]);
    const tail = side => [p[0] - 5 * Math.cos(angle + side), p[1] - 5 * Math.sin(angle + side)];
    path(ctx, [tail(0.5), p, tail(-0.5)], { stroke: color });
    ctx.fillStyle = color;
    ctx.fillText(name, p[0] + 5 * Math.cos(angle) - 3, p[1] + 6 * Math.sin(angle) + 3);
  }
}

export function prepareScene(route) {
  return route.segments.map(({ start, end }) => {
    const length = Math.ceil((end - start) / 0.035);
    return Array.from({ length: length + 1 }, (_, i) => {
      const time = start + (end - start) * i / length;
      return { time, q: stateAt(route, time).q };
    });
  });
}

export function drawScene(canvas, item, camera, time, state) {
  const view = canvasContext(canvas);
  if (!view) return;
  const { ctx, width, height } = view;
  const project = projector(camera, width, height);
  const polygon = (points, styles) => path(ctx, points.map(project), { ...styles, close: true });
  const line = (a, b, stroke, width) => path(ctx, [project(a), project(b)], { stroke, width });
  const floor = z => [[-28, -25, z], [436, -25, z], [436, 278, z], [-28, 278, z]];

  polygon(floor(-12), { fill: "#0d192b", stroke: "#39516d" });
  for (const [x, y] of floor(0)) line([x, y, 0], [x, y, -12], "#39516d");
  polygon(floor(0), { fill: "#172944", stroke: "#57708e" });
  for (let x = 0; x <= 400; x += 40) line([x, -25, 0], [x, 278, 0], x % 80 ? "#253958" : "#344b6a");
  for (let y = 0; y <= 240; y += 40) line([-28, y, 0], [436, y, 0], y % 80 ? "#253958" : "#344b6a");
  for (const x of [-28, 436]) {
    line([x, 278, 0], [x, 278, 183], "#496383");
    line([x, 278, 183], [x, 278, 191], "#6a80a0", 2);
  }
  line([-28, 278, 188], [436, 278, 188], "#496383", 2);
  drawCoordinates(ctx, project);
  fixture(ctx, project, PICK, "#71e1c3", false);
  fixture(ctx, project, INSERT, "#ffd090", true);

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const piece of item.scene) {
    const full = piece.map(({ q }) => project(q));
    path(ctx, full, { stroke: item.beam + "2c", width: 7 });
    path(ctx, full, { stroke: item.beam + "a5", width: 1.6 });
    if (piece[0].time >= time) continue;
    const passed = piece.filter(point => point.time < time).map(({ q }) => project(q));
    if (time < piece.at(-1).time) passed.push(project(state.q));
    path(ctx, passed, { stroke: item.beam + "82", width: 4.5 });
    path(ctx, passed, { stroke: item.beam, width: 2.4 });
  }
  item.route.nodes.forEach(nodes => nodes.slice(1, -1).forEach(({ q }) => {
    const [x, y] = project(q);
    path(ctx, [[x - 3.6, y], [x, y - 3.6], [x + 3.6, y], [x, y + 3.6]],
      { fill: "#192a48", stroke: item.beam, close: true });
  }));

  const [x, y, z, a, b] = state.q;
  const sinA = Math.sin(a * DEG);
  const cosA = Math.cos(a * DEG);
  const sinB = Math.sin(b * DEG);
  const cosB = Math.cos(b * DEG);
  const tool = distance => [x + sinB * cosA * distance, y - sinA * distance, z + cosB * cosA * distance];
  const tip = project(state.q);
  const head = project(tool(43));
  const above = project(tool(62));
  const [sx, sy] = project([x, y, 0]);
  ctx.fillStyle = "#080f207e";
  ctx.beginPath();
  ctx.ellipse(sx, sy, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.setLineDash([2, 4]);
  path(ctx, [[sx, sy], tip], { stroke: "#bbd1ee70" });
  ctx.setLineDash([]);
  path(ctx, [tip, head], { stroke: "#101b2c", width: 9 });
  path(ctx, [tip, head], { stroke: "#8eaacb", width: 4 });
  path(ctx, [head, above], { stroke: "#15213a", width: 15 });
  path(ctx, [head, above], { stroke: "#c6d5e9", width: 9 });
  path(ctx, [head, above], { stroke: "#eef5ff", width: 3 });
  dot(ctx, tip, 9, item.beam + "35");
  dot(ctx, tip, 5, item.beam, "#eef5ff");
}

function niceStep(span) {
  const suggested = span / 4;
  const magnitude = 10 ** Math.floor(Math.log10(suggested));
  return [1, 2, 2.5, 5, 10].find(value => value * magnitude >= suggested) * magnitude;
}

export function chartBounds(axis, routes) {
  const values = routes.flatMap(item => item.series.map(sample => sample.load[axis]));
  const low = Math.min(...values);
  const high = Math.max(...values);
  const margin = Math.max((high - low) * 0.055, axis >= 3 ? 0.005 : 0.04);
  const step = niceStep(high - low + 2 * margin);
  return { min: Math.floor((low - margin) / step) * step, max: Math.ceil((high + margin) / step) * step, step };
}

export function drawLoadChart(canvas, items, axis, unit, time, bounds) {
  const view = canvasContext(canvas);
  if (!view) return null;
  const { ctx, width, height } = view;
  const left = 48;
  const right = width - 17;
  const top = 25;
  const bottom = height - 26;
  const X = time => left + time / DURATION * (right - left);
  const Y = value => bottom - (value - bounds.min) / (bounds.max - bounds.min) * (bottom - top);
  const font = '12px system-ui, "Noto Sans TC", sans-serif';
  ctx.font = font;
  for (const [index, stage] of STAGES.entries()) {
    ctx.fillStyle = ["#f2f5fa", "#eef2fc", "#f2f7f7"][index];
    ctx.fillRect(X(stage.start), top, X(stage.end) - X(stage.start), bottom - top);
    ctx.fillStyle = "#536383";
    ctx.textAlign = "center";
    ctx.fillText(stage.name, (X(stage.start) + X(stage.end)) / 2, top - 9);
  }
  ctx.fillStyle = "#4a5772";
  ctx.textAlign = "left";
  ctx.fillText(unit, 4, top - 9);
  ctx.textAlign = "right";
  const digits = bounds.step < 1 ? Math.min(3, Math.ceil(-Math.log10(bounds.step)) + 1) : Number.isInteger(bounds.step) ? 0 : 1;
  for (let value = bounds.min; value <= bounds.max + bounds.step * 0.001; value += bounds.step) {
    const y = Y(value);
    const isZero = Math.abs(value) < bounds.step * 0.0001;
    path(ctx, [[left, y], [right, y]], { stroke: isZero ? "#8c9db9" : "#d9e2ee" });
    ctx.fillStyle = "#4b5d78";
    ctx.fillText((isZero ? 0 : value).toFixed(digits), left - 6, y + 4);
  }
  ctx.setLineDash([3, 4]);
  [STAGES[1].start, STAGES[2].start].forEach(t => path(ctx, [[X(t), top], [X(t), bottom]], { stroke: "#98a8c6" }));
  ctx.setLineDash([]);
  ctx.textAlign = "center";
  [0, 2, 4, 6, 8, DURATION].forEach(t => {
    ctx.fillStyle = "#4b5d78";
    ctx.fillText(t === DURATION ? `${t} s` : String(t), X(t), height - 7);
  });
  for (const item of items) {
    const points = item.series.map(sample => [X(sample.t), Y(sample.load[axis])]);
    const dash = item.id === "P2" ? [7, 3] : item.id === "P3" ? [2, 3] : [];
    ctx.setLineDash(dash);
    path(ctx, points, { stroke: item.color, width: 2.1 });
  }
  ctx.setLineDash([]);
  const cursor = X(time);
  path(ctx, [[cursor, top], [cursor, bottom]], { stroke: "#32466e", width: 1.4 });
  for (const item of items) dot(ctx, [cursor, Y(item.state.load[axis])], 3.9, item.color, "#fff");
  return { left, right };
}
