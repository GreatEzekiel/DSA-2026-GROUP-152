import { performance } from "node:perf_hooks";
import { newReference } from "../src/domain/ids.js";

const BOOKINGS = Number(process.env.BOOKINGS ?? 100_000);
const LOOKUPS = Number(process.env.LOOKUPS ?? 500);

const records = [];
const map = new Map();

for (let i = 0; i < BOOKINGS; i++) {
  const reference = `${newReference("BK")}-${i}`;
  const record = { id: i + 1, reference, status: "CONFIRMED" };
  records.push(record);
  map.set(reference, record);
}

const targets = [];
for (let i = 0; i < LOOKUPS; i++) {
  const idx = Math.floor(((i + 0.5) * BOOKINGS) / LOOKUPS);
  targets.push(records[idx].reference);
}

for (let i = 0; i < Math.min(25, targets.length); i++) {
  records.find((r) => r.reference === targets[i]);
  map.get(targets[i]);
}

const t0Array = performance.now();
let arrayHits = 0;
for (const ref of targets) {
  if (records.find((r) => r.reference === ref)) arrayHits += 1;
}
const t1Array = performance.now();

const t0Map = performance.now();
let mapHits = 0;
for (const ref of targets) {
  if (map.get(ref)) mapHits += 1;
}
const t1Map = performance.now();

const arrayMs = t1Array - t0Array;
const mapMs = t1Map - t0Map;
const speedup = mapMs > 0 ? (arrayMs / mapMs).toFixed(1) : "N/A";

console.log(`BOOKINGS=${BOOKINGS.toLocaleString()} | LOOKUPS=${LOOKUPS.toLocaleString()}`);
console.log(`Array.find : ${arrayMs.toFixed(3)} ms (hits: ${arrayHits})`);
console.log(`Map.get    : ${mapMs.toFixed(3)} ms (hits: ${mapHits})`);
console.log(`Speedup    : ~${speedup}x faster with Map.get`);