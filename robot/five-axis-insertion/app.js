import {
  AXES, STAGES, DURATION, PEAK_STEP, APPROACH_WINDOW, STIFFNESS, LEVER, INSERT_DEPTH,
  makeRoute, stageAt, stateAt, summarize, workpieceAt,
} from "./model.js?v=20261210-insert20";
import { SELECTION } from "./candidates.js?v=20261210-insert20";
import { makeCamera, prepareScene, drawScene, chartBounds, drawLoadChart } from "./graphics.js?v=20261210-insert20";

const byId = id => document.getElementById(id);
const one = (root, selector) => root.querySelector(selector);
const selectGroup = (group, attr, current) => group.querySelectorAll(`[data-${attr}]`).forEach(control => {
  const pressed = String(control.dataset[attr] === String(current));
  if (control.getAttribute("aria-pressed") !== pressed) control.setAttribute("aria-pressed", pressed);
});

const routeGrid = byId("route-cards");
const routeSwitch = byId("route-switch");
const stageGroup = byId("stages");
const axisSwitch = byId("axis-switch");
const seek = byId("seek");
const clock = byId("clock");
const play = byId("play");
const speed = byId("speed");
const chart = byId("chart");
const legend = byId("chart-legend");
const modelDialog = byId("model-dialog");
const stageDetail = byId("stage-detail");

const routeInfo = [
  { id: "P1", title: "短路徑", note: "縮短 XYZ 行程", metric: "路徑長度", color: "#bc473d", tint: "#ffede8", beam: "#ff907c" },
  { id: "P2", title: "低預估負載", note: "降低最吃重軸的負載比", metric: "最大負載比", color: "#08796e", tint: "#def6ef", beam: "#49dfbc" },
  { id: "P3", title: "高精度候選", note: "降低孔口對準偏差估計", metric: "對準側向 RMS", color: "#6b4ab5", tint: "#f0e9ff", beam: "#bda3ff" },
];

function bindColors(element, item) {
  element.style.setProperty("--route", item.color);
  element.style.setProperty("--tint", item.tint);
  element.style.setProperty("--beam", item.beam);
}

function button(label, attr, value) {
  const control = document.createElement("button");
  control.type = "button";
  control.textContent = label;
  control.dataset[attr] = value;
  control.setAttribute("aria-pressed", "false");
  return control;
}

function addCard(item) {
  const card = byId("route-template").content.firstElementChild.cloneNode(true);
  bindColors(card, item);
  card.dataset.route = item.id;
  one(card, ".route-badge").textContent = item.id;
  one(card, "h3").textContent = item.title;
  one(card, ".route-heading p").textContent = item.note;
  one(card, ".objective span").textContent = item.metric;
  const canvas = one(card, "canvas");
  canvas.setAttribute("aria-label", `${item.id} ${item.title}的三維路徑、夾爪與工件`);
  const lamps = AXES.map(axis => {
    const lamp = document.createElement("span");
    lamp.className = "axis-lamp";
    lamp.textContent = axis.name;
    one(card, ".axis-lamps").append(lamp);
    return lamp;
  });
  const depthMeter = one(card, ".depth-meter");
  depthMeter.max = INSERT_DEPTH;
  depthMeter.value = 0;
  routeGrid.append(card);
  return {
    card, canvas, lamps, depthMeter,
    objective: one(card, ".objective strong"),
    stageLabel: one(card, ".scene-tag span"),
    partLabel: one(card, ".part-label"),
    depthValue: one(card, ".depth-value"),
    section: one(card, ".scene-section"),
  };
}

const items = routeInfo.map((info, index) => {
  const route = makeRoute(SELECTION.genes[index]);
  const series = Array.from({ length: 481 }, (_, i) => {
    const t = DURATION * i / 480;
    return { t, load: stateAt(route, t).load };
  });
  return { ...info, route, series, scene: prepareScene(route), ...addCard(info) };
});

let axis = 0;
let view = "all";
let time = 0;
let running = false;
let previous = null;
let frameId;
let camera = makeCamera();
let chartLayout;
let bounds;
let activeStage = -1;
let shownItems = items;
let calcCount = 0;

const getValue = (item, index) => item.metrics.objectives[index] * (index === 1 ? 100 : 1);
const objectiveUnits = ["mm", "%", "mm"];
const objectiveDigits = [1, 2, 3];
const magnitudeFormat = (value, index) => value.toFixed(index >= 3 ? 3 : 2);

function recalculate() {
  calcCount += 1;
  items.forEach(item => { item.metrics = summarize(item.route, PEAK_STEP); });
  items.forEach((item, index) => {
    item.objective.textContent = `${getValue(item, index).toFixed(objectiveDigits[index])}${index === 1 ? "" : " "}${objectiveUnits[index]}`;
  });

  byId("peak-table").replaceChildren(...items.map(item => {
    const tr = document.createElement("tr");
    bindColors(tr, item);
    const th = document.createElement("th");
    th.scope = "row";
    th.innerHTML = `<span class="row-id">${item.id}</span> ${item.title}`;
    tr.append(th);
    item.metrics.objectives.forEach((_, index) => {
      const td = document.createElement("td");
      td.textContent = getValue(item, index).toFixed(objectiveDigits[index]);
      if (items.every(other => getValue(item, index) <= getValue(other, index))) td.className = "best";
      tr.append(td);
    });
    item.metrics.peaks.forEach((peak, index) => {
      const td = document.createElement("td");
      const control = button(magnitudeFormat(peak.magnitude, index), "peakTime", peak.time);
      control.removeAttribute("aria-pressed");
      const label = `${item.id} ${AXES[index].name} 軸峰值 ${control.textContent} ${AXES[index].unit}，於 ${peak.time.toFixed(3)} 秒（${STAGES[stageAt(peak.time)].name}）`;
      control.title = label;
      control.setAttribute("aria-label", label);
      control.addEventListener("click", () => {
        setRunning(false);
        if (view !== "all" && view !== item.id) setView(item.id);
        setAxis(index);
        setTime(peak.time);
      });
      td.append(control);
      tr.append(td);
    });
    return tr;
  }));
  byId("calc-status").textContent = calcCount === 1 ? "初始計算完成" : `重新計算完成（第 ${calcCount - 1} 次）`;
}

function makeLegend() {
  legend.replaceChildren(...shownItems.map(item => {
    const element = document.createElement("span");
    element.className = "legend-item";
    const swatch = document.createElement("i");
    swatch.style.background = item.color;
    const id = document.createElement("span");
    id.textContent = item.id;
    const current = document.createElement("strong");
    item.legendValue = current;
    element.append(swatch, id, current);
    return element;
  }));
}

function draw() {
  const nowStage = stageAt(time);
  const stage = STAGES[nowStage];
  if (activeStage !== nowStage) {
    activeStage = nowStage;
    selectGroup(stageGroup, "stage", nowStage);
    stageDetail.textContent = stage.detail;
    items.forEach(item => {
      item.stageLabel.textContent = stage.name;
      item.section.hidden = stage.key !== "insert" && stage.key !== "release";
    });
  }
  shownItems.forEach(item => {
    item.state = stateAt(item.route, time);
    const workpiece = workpieceAt(time, item.state.q);
    drawScene(item.canvas, item, camera, time, item.state, workpiece);
    const depth = `${workpiece.depth.toFixed(1)} / ${INSERT_DEPTH} mm`;
    if (item.partLabel.textContent !== workpiece.status) item.partLabel.textContent = workpiece.status;
    if (item.depthValue.value !== depth) {
      item.depthValue.value = depth;
      item.depthMeter.setAttribute("aria-valuetext", depth);
    }
    if (item.depthMeter.value !== workpiece.depth) {
      item.depthMeter.value = workpiece.depth;
      item.section.style.setProperty("--section-depth", `${workpiece.depth * 21 / INSERT_DEPTH}px`);
    }
    item.lamps.forEach((lamp, index) => {
      const value = item.state.velocity[index];
      const isMoving = Math.abs(value) >= AXES[index].threshold;
      lamp.classList.toggle("active", isMoving);
      const units = index < 3 ? "mm/s" : "°/s";
      const description = `${AXES[index].name} 軸 ${value.toFixed(1)} ${units}${isMoving ? "，移動中" : ""}`;
      lamp.title = description;
      lamp.setAttribute("aria-label", description);
    });
    item.legendValue.textContent = `${magnitudeFormat(item.state.load[axis], axis)} ${AXES[axis].unit}`;
  });
  chartLayout = drawLoadChart(chart, shownItems, axis, AXES[axis].unit, time, bounds);
  const displayed = time.toFixed(2);
  if (clock.value !== displayed) {
    clock.value = displayed;
    seek.setAttribute("aria-valuetext", `${displayed} 秒，${stage.name}`);
  }
  seek.value = time;
}

function setTime(value) {
  time = Math.max(0, Math.min(DURATION, value));
  draw();
}

function tick(timestamp) {
  if (!running) return;
  if (previous !== null) time = Math.min(DURATION, time + (timestamp - previous) * Number(speed.value) / 1000);
  previous = timestamp;
  draw();
  if (time >= DURATION) setRunning(false);
  else frameId = requestAnimationFrame(tick);
}

function setRunning(next) {
  running = next;
  previous = null;
  cancelAnimationFrame(frameId);
  play.classList.toggle("playing", running);
  byId("play-label").textContent = running ? "暫停" : "播放";
  if (running) {
    if (time >= DURATION) setTime(0);
    frameId = requestAnimationFrame(tick);
  }
}

function setView(target) {
  view = target;
  routeGrid.classList.toggle("single", target !== "all");
  selectGroup(routeSwitch, "view", view);
  shownItems = items.filter(item => target === "all" || item.id === target);
  items.forEach(item => { item.card.hidden = !shownItems.includes(item); });
  makeLegend();
  draw();
}

function setAxis(next) {
  axis = next;
  selectGroup(axisSwitch, "axis", axis);
  const { name, unit } = AXES[axis];
  byId("chart-title").textContent = `${name} 軸負載`;
  byId("chart-unit").textContent = `${axis < 3 ? "推力" : "扭矩"}（${unit}）`;
  chart.setAttribute("aria-label", `各路徑 ${name} 軸預估負載曲線（${unit}）。即時數值列於圖下。`);
  bounds = chartBounds(axis, items);
  draw();
}

function modelDescription() {
  const rows = AXES.map((a, index) => `<tr><th scope="row">${a.name}</th><td>${a.inertia} ${index < 3 ? "kg" : "kg·m²"}</td><td>${a.damping} ${index < 3 ? "N·s/m" : "N·m·s/rad"}</td><td>${a.reference} ${a.unit}</td><td>${STIFFNESS[index].toLocaleString("en-US")} ${index < 3 ? "N/m" : "N·m/rad"}</td></tr>`).join("");
  byId("model-info").innerHTML = `
    <p><strong>資料狀態</strong> 三條路徑及所有指標均採示範參數模擬，尚無設備實測數據。</p>
    <h3>運動模型</h3>
    <p>三路各在 9.60 s 完成取件、對準孔口、插入、放件與返回。以五次 Hermite 多項式對 X／Y／Z（mm）及繞 X／Y 的 A／B（°）插值。各中繼點與孔口交界的位置、速度及加速度連續，通過時保有非零速度。取件到位後立即搬運，插入到位後以 0.40 s 張開夾爪。</p>
    <p>示範孔口位於 Z = 78 mm，工件尖端沿 Z 軸到達 58 mm，插入深度為 20 mm。進入孔口前，X、Y 已對準，A、B 已回正。放件後工件保持在同一深度，空夾爪沿 Z 軸退出後返回。</p>
    <p>動軸亮起門檻為平移 1 mm/s、旋轉 0.2°/s。播放速度只改變時間軸的推進速度。</p>
    <h3>負載模型與參數</h3>
    <p>以 SI 單位計算 F<sub>i</sub> = m<sub>i</sub>a<sub>i</sub> + c<sub>i</sub>v<sub>i</sub>，Z 軸另加入 +m<sub>Z</sub>g（g = 9.81 m/s²）。旋轉軸以 τ = Jα + cω 計算。採等效質量、慣量及黏滯阻尼模型，省略跨軸耦合、重力矩與接觸力。</p>
    <div class="table-scroll" tabindex="0" aria-label="示範參數表，可水平捲動">
      <table><thead><tr><th scope="col">軸</th><th scope="col">質量／慣量</th><th scope="col">阻尼</th><th scope="col">負載參考值</th><th scope="col">等效剛性</th></tr></thead><tbody>${rows}</tbody></table>
    </div>
    <h3>NSGA-II 候選選擇</h3>
    <p>用 21 個中繼點與姿態參數作為設計變數，種子 ${SELECTION.seed}，族群 ${SELECTION.populationSize}，演化 ${SELECTION.generations} 代。搜尋取樣間距約 ${SELECTION.optimizationStep * 1000} ms，以 5 ms 重新評估末代族群，非支配解共 ${SELECTION.frontSize} 組。以下三條各取對應目標中的最小值。</p>
    <ul>
      <li><strong>P1 路徑長度</strong> 為 XYZ 軌跡的累積空間弧長。</li>
      <li><strong>P2 最大負載比</strong> 為各軸全行程絕對峰值除以各自的負載參考值後所取的最大值。</li>
      <li><strong>P3 對準側向 RMS</strong> 為進入孔口前 ${APPROACH_WINDOW.toFixed(2)} s 的側向偏差均方根估計。將相對孔中心的 XY 指令偏差、推力除以等效剛性所得的彈性位移，以及含扭矩彈性變形的 A／B 傾斜量合成。轉角以 ${LEVER * 1000} mm 等效力臂換算。</li>
    </ul>
    <p>重新計算時以 5 ms 或更密間距納入段界及中繼點，更新各軸峰值、發生時間與三個目標。</p>`;
}

STAGES.forEach((stage, index) => {
  const control = button(stage.name, "stage", index);
  const range = document.createElement("small");
  range.textContent = `${stage.start.toFixed(1)}–${stage.end.toFixed(1)} s`;
  control.append(range);
  control.addEventListener("click", () => { setTime(stage.start); previous = null; });
  stageGroup.append(control);
});
AXES.forEach(({ name }, index) => {
  const control = button(name, "axis", index);
  control.setAttribute("aria-label", `${name} 軸負載`);
  control.addEventListener("click", () => setAxis(index));
  axisSwitch.append(control);
});
routeSwitch.querySelectorAll("button").forEach(control => {
  control.addEventListener("click", () => setView(control.dataset.view));
});
play.addEventListener("click", () => setRunning(!running));
byId("rewind").addEventListener("click", () => { setRunning(false); setTime(0); });
seek.addEventListener("input", () => { setTime(Number(seek.value)); previous = null; });
chart.addEventListener("click", event => {
  if (!chartLayout) return;
  const { left, right } = chartLayout;
  const x = event.clientX - chart.getBoundingClientRect().left;
  setRunning(false);
  setTime((x - left) / (right - left) * DURATION);
});
byId("recalculate").addEventListener("click", () => { recalculate(); draw(); });
byId("camera-reset").addEventListener("click", () => { camera = makeCamera(); draw(); });
byId("model-open").addEventListener("click", () => modelDialog.showModal());
document.addEventListener("visibilitychange", () => { if (document.hidden && running) setRunning(false); });
document.addEventListener("keydown", event => {
  if (modelDialog.open || event.code !== "Space" || event.target.closest("button, a, input, select, [tabindex]")) return;
  event.preventDefault();
  setRunning(!running);
});

for (const item of items) {
  let drag;
  item.canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, ...camera };
    item.canvas.setPointerCapture(event.pointerId);
  });
  item.canvas.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    camera = {
      yaw: drag.yaw + (event.clientX - drag.x) * 0.009,
      elevation: Math.max(0.12, Math.min(1.42, drag.elevation + (event.clientY - drag.y) * 0.008)),
    };
    draw();
  });
  item.canvas.addEventListener("lostpointercapture", () => { drag = null; });
}

modelDescription();
recalculate();
bounds = chartBounds(axis, items);
makeLegend();
setAxis(0);
seek.setAttribute("aria-valuetext", "0.00 秒，取件");
const observer = new ResizeObserver(() => draw());
observer.observe(routeGrid);
observer.observe(chart);
