import { DURATION, HOLE, PICK, STAGES, stateAt } from "./model.js?v=20261210-insert20";

const DEG = Math.PI / 180;
const PIN_LENGTH = 34;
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
  const corners = [-32, 443].flatMap(x => [-31, 286].flatMap(y => [-11, 246].map(z => plane([x, y, z]))));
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

function fixture(ctx, project, camera, [x, y, z], hasHole) {
  const arc = (radius, height, start = 0, range = 2 * Math.PI) => Array.from({ length: 33 }, (_, i) => {
    const angle = start + i * range / 32;
    return project([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, height]);
  });
  const front = Math.PI - camera.yaw;
  const edge = "#7291b3";
  const cylinder = (radius, base, top, sideInk, topInk) => {
    const upper = arc(radius, top, front, Math.PI);
    const lower = arc(radius, base, front, Math.PI).reverse();
    path(ctx, [...upper, ...lower], { fill: sideInk, stroke: "#4d6686", close: true });
    path(ctx, arc(radius, top), { fill: topInk, stroke: edge, close: true });
  };
  cylinder(38, 0, 9, "#14243d", "#314963");
  cylinder(hasHole ? 29 : 22, 9, z, "#243956", "#405d7d");
  if (hasHole) {
    path(ctx, arc(10, z), { fill: "#091428", stroke: "#f8d39b", width: 1.5, close: true });
  } else {
    path(ctx, arc(13, z), { fill: "#183d3e", stroke: "#77dabc", close: true });
  }
}

function toolFrame([x, y, z, a, b]) {
  const sinA = Math.sin(a * DEG);
  const cosA = Math.cos(a * DEG);
  const sinB = Math.sin(b * DEG);
  const cosB = Math.cos(b * DEG);
  return (height, width = 0) => [
    x + sinB * cosA * height + cosB * width,
    y - sinA * height,
    z + cosB * cosA * height - sinB * width,
  ];
}

function drawPart(ctx, project, workpiece) {
  const part = toolFrame(workpiece.q);
  const belowMouth = Math.min(PIN_LENGTH, workpiece.depth);
  const bottom = project(part(belowMouth));
  const top = project(part(PIN_LENGTH));
  path(ctx, [bottom, top], { stroke: "#6c4529", width: 10 });
  path(ctx, [bottom, top], { stroke: "#ffc36f", width: 6 });
  dot(ctx, top, 3.1, "#ffdf96");
}

function drawGripper(ctx, project, q, opening) {
  const tool = toolFrame(q);
  const segment = (from, to, stroke, width) => path(ctx, [project(from), project(to)], { stroke, width });
  segment(tool(53), tool(69), "#17263d", 14);
  segment(tool(53), tool(69), "#c8d8ed", 8);
  segment(tool(47, -10), tool(47, 10), "#c8d8ed", 6);
  for (const side of [-1, 1]) {
    const jaw = (5 + 12 * opening) * side;
    segment(tool(47, side * 10), tool(37, jaw), "#9db5cf", 3.5);
    segment(tool(37, jaw), tool(31, jaw), "#e6f0fa", 3);
  }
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

export function drawScene(canvas, item, camera, time, state, workpiece) {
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
    line([x, 278, 0], [x, 278, 228], "#496383");
    line([x, 278, 228], [x, 278, 236], "#6a80a0", 2);
  }
  line([-28, 278, 232], [436, 278, 232], "#496383", 2);
  drawCoordinates(ctx, project);
  fixture(ctx, project, camera, PICK, false);
  fixture(ctx, project, camera, HOLE, true);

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

  const [x, y] = state.q;
  const tip = project(state.q);
  const [sx, sy] = project([x, y, 0]);
  ctx.fillStyle = "#080f207e";
  ctx.beginPath();
  ctx.ellipse(sx, sy, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.setLineDash([2, 4]);
  path(ctx, [[sx, sy], tip], { stroke: "#bbd1ee70" });
  ctx.setLineDash([]);
  dot(ctx, tip, 7, item.beam + "35");
  dot(ctx, tip, 3, item.beam, "#eef5ff");
  drawPart(ctx, project, workpiece);
  drawGripper(ctx, project, state.q, workpiece.opening);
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
    ctx.fillStyle = ["#f2f5fa", "#eef2fc", "#e9f2fc", "#fff4e3", "#f2f7f7"][index];
    ctx.fillRect(X(stage.start), top, X(stage.end) - X(stage.start), bottom - top);
    ctx.fillStyle = "#536383";
    ctx.textAlign = "center";
    const available = X(stage.end) - X(stage.start) - 4;
    const label = ctx.measureText(stage.name).width <= available ? stage.name : stage.name.split(" ")[0];
    if (ctx.measureText(label).width <= available) ctx.fillText(label, (X(stage.start) + X(stage.end)) / 2, top - 9);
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
  STAGES.slice(1).forEach(({ start }) => path(ctx, [[X(start), top], [X(start), bottom]], { stroke: "#98a8c6" }));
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
