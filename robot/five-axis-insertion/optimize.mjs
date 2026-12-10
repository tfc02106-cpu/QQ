import { writeFileSync } from "node:fs";
import { GENE_COUNT, makeRoute, summarize } from "./model.js";

const seed = 52713;
const populationSize = 64;
const generations = 52;
const optimizationStep = 0.04;
let randomState = seed;

function random() {
  randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0;
  return randomState / 4294967296;
}

const clamp = value => Math.max(0, Math.min(1, value));
const individual = (genes, step = optimizationStep) => ({
  genes,
  objectives: summarize(makeRoute(genes), step).objectives,
});
const dominates = (a, b) => a.objectives.every((value, i) => value <= b.objectives[i])
  && a.objectives.some((value, i) => value < b.objectives[i]);

function rank(population) {
  const dominated = population.map(() => []);
  const counts = population.map(() => 0);
  const first = [];
  population.forEach((a, i) => {
    for (let j = i + 1; j < population.length; j += 1) {
      const b = population[j];
      if (dominates(a, b)) {
        dominated[i].push(j);
        counts[j] += 1;
      } else if (dominates(b, a)) {
        dominated[j].push(i);
        counts[i] += 1;
      }
    }
    if (counts[i] === 0) first.push(i);
  });

  const fronts = [];
  let active = first;
  while (active.length) {
    const next = [];
    const front = active.map(index => {
      const item = population[index];
      item.rank = fronts.length;
      item.crowding = 0;
      for (const other of dominated[index]) {
        counts[other] -= 1;
        if (counts[other] === 0) next.push(other);
      }
      return item;
    });
    for (let axis = 0; axis < 3; axis += 1) {
      const sorted = [...front].sort((a, b) => a.objectives[axis] - b.objectives[axis]);
      sorted[0].crowding = Infinity;
      sorted.at(-1).crowding = Infinity;
      const span = sorted.at(-1).objectives[axis] - sorted[0].objectives[axis];
      if (span <= 0) continue;
      for (let i = 1; i < sorted.length - 1; i += 1) {
        sorted[i].crowding += (sorted[i + 1].objectives[axis] - sorted[i - 1].objectives[axis]) / span;
      }
    }
    fronts.push(front);
    active = next;
  }
  return fronts;
}

const crowdedOrder = (a, b) => a.rank - b.rank || b.crowding - a.crowding;
let population = Array.from({ length: populationSize }, () => individual(Array.from({ length: GENE_COUNT }, random)));

function tournament() {
  const a = population[Math.floor(random() * population.length)];
  const b = population[Math.floor(random() * population.length)];
  return crowdedOrder(a, b) < 0 ? a : b;
}

for (let generation = 0; generation < generations; generation += 1) {
  rank(population);
  const children = [];
  for (let index = 0; index < populationSize / 2; index += 1) {
    const first = tournament().genes;
    const second = tournament().genes;
    const offspring = [[], []];
    const cross = random() < 0.9;
    first.forEach((value, axis) => {
      const r = random();
      const spread = (r < 0.5 ? 2 * r : 1 / (2 * (1 - r))) ** (1 / 9);
      [0, 1].forEach(child => {
        const sign = child === 0 ? 1 : -1;
        const parent = child === 0 ? value : second[axis];
        const recombined = cross ? (value + second[axis] + sign * spread * (value - second[axis])) / 2 : parent;
        const mutation = random() < 1 / GENE_COUNT ? (random() - 0.5) * 0.36 : 0;
        offspring[child].push(clamp(recombined + mutation));
      });
    });
    children.push(...offspring.map(genes => individual(genes)));
  }
  population = rank([...population, ...children]).flatMap(front => front.sort(crowdedOrder)).slice(0, populationSize);
}

const final = rank(population.map(({ genes }) => individual(genes, 0.005)))[0];
const selected = [0, 1, 2].map(axis => [...final].sort((a, b) => a.objectives[axis] - b.objectives[axis])[0]);
if (new Set(selected).size !== 3) throw new Error("The three demonstration choices must be distinct.");
const record = {
  seed, populationSize, generations, optimizationStep, frontSize: final.length,
  genes: selected.map(item => item.genes),
};
writeFileSync(new URL("./candidates.js", import.meta.url), `export const SELECTION = ${JSON.stringify(record, null, 2)};\n`);
console.table(selected.map(({ objectives }) => objectives));
