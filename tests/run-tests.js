#!/usr/bin/env node
/* ADIN Circuit Lab — automated tests.
   Extracts the pure logic core (<script id="lab-core">) from ../index.html
   so the exact code that ships in the page is what gets tested.
   Run: node tests/run-tests.js   (exit code 0 = all pass) */
"use strict";
const fs = require("fs");
const path = require("path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const match = html.match(/<script id="lab-core">([\s\S]*?)<\/script>/);
if (!match) { console.error("FAIL: lab-core script not found in index.html"); process.exit(1); }
const C = new Function(match[1] + "\nreturn LabCore;")();

let pass = 0, fail = 0;
function t(name, cond) {
  if (cond) { pass++; console.log("PASS " + name); }
  else { fail++; console.log("FAIL " + name); }
}
function eq(name, got, want) {
  t(name + " (got " + JSON.stringify(got) + ", want " + JSON.stringify(want) + ")", got === want);
}
function near(name, got, want, tol) {
  t(name + " (got " + Number(got).toFixed(4) + ", want ~" + want + ")",
    Math.abs(got - want) <= (tol === undefined ? 0.01 : tol));
}
function throws(name, fn) {
  try { fn(); t(name + " (did not throw)", false); }
  catch (e) { t(name + " — error: " + e.message, e.message.length > 10); }
}

/* --- parsing resistor values --- */
eq("parse 220", C.parseOhms("220"), 220);
eq("parse 4.7k", C.parseOhms("4.7k"), 4700);
eq("parse 1M", C.parseOhms("1M"), 1000000);
eq("parse 2.2K uppercase", C.parseOhms("2.2K"), 2200);
eq("parse with ohm sign", C.parseOhms("470 Ω"), 470);
eq("list with commas and k", C.parseResistorList("100, 220, 4.7k").join(","), "100,220,4700");
eq("list with spaces", C.parseResistorList("10 20 30").join(","), "10,20,30");
throws("parse garbage", () => C.parseOhms("banana"));
throws("parse empty list", () => C.parseResistorList("  "));
throws("parse zero resistor", () => C.parseOhms("0"));
throws("list over 20", () => C.parseResistorList(Array(21).fill("100").join(",")));

/* --- Ohm's law, all six known-pairs --- */
let r = C.solveOhm({ v: 12, r: 100 });
near("V+R -> I = 0.12 A", r.i, 0.12);
near("V+R -> P = 1.44 W", r.p, 1.44);
r = C.solveOhm({ v: 5, i: 0.02 });
near("V+I -> R = 250 ohm", r.r, 250);
near("V+I -> P = 0.1 W", r.p, 0.1);
r = C.solveOhm({ i: 2, r: 47 });
near("I+R -> V = 94 V", r.v, 94);
near("I+R -> P = 188 W", r.p, 188);
r = C.solveOhm({ v: 230, p: 2300 });
near("V+P -> I = 10 A (kettle)", r.i, 10);
near("V+P -> R = 23 ohm", r.r, 23);
r = C.solveOhm({ i: 0.5, p: 6 });
near("I+P -> V = 12 V", r.v, 12);
near("I+P -> R = 24 ohm", r.r, 24);
r = C.solveOhm({ r: 100, p: 1.44 });
near("R+P -> I = 0.12 A", r.i, 0.12);
near("R+P -> V = 12 V", r.v, 12);
t("every solve explains its steps", C.solveOhm({ v: 12, r: 100 }).steps.length >= 2);
t("steps mention the formula", C.solveOhm({ v: 12, r: 100 }).steps[0].includes("I = V ÷ R"));
throws("one value is not enough", () => C.solveOhm({ v: 12 }));
throws("three values rejected", () => C.solveOhm({ v: 12, i: 1, r: 100 }));
throws("zero voltage rejected", () => C.solveOhm({ v: 0, r: 100 }));
throws("negative rejected", () => C.solveOhm({ v: -12, r: 100 }));

/* --- series --- */
let s = C.series([100, 220, 470], 12);
eq("series total adds", s.total, 790);
near("series current same everywhere", s.current, 12 / 790, 0.0001);
near("series voltages sum to supply", s.rows.reduce((a, x) => a + x.v, 0), 12);
near("series powers sum to total", s.rows.reduce((a, x) => a + x.p, 0), s.power);
t("series biggest resistor drops most voltage", s.rows[2].v > s.rows[0].v);
eq("series single resistor", C.series([330]).total, 330);
throws("series empty", () => C.series([]));
throws("series zero resistor", () => C.series([100, 0]));

/* --- parallel --- */
let p = C.parallel([100, 100], 12);
eq("two equal parallel halves", p.total, 50);
near("parallel currents sum", p.rows.reduce((a, x) => a + x.i, 0), p.current);
t("parallel total below smallest", C.parallel([100, 220, 470]).total < 100);
near("parallel 10+10+10 = 3.33", C.parallel([10, 10, 10]).total, 10 / 3, 0.001);
near("parallel formula 1/(1/6+1/3)=2", C.parallel([6, 3]).total, 2);
t("parallel each sees full voltage", p.rows.every((x) => x.v === 12));
throws("parallel empty", () => C.parallel([]));

/* --- colour code --- */
let cc = C.colorCode(["yellow", "violet", "brown", "gold"]);
eq("yellow-violet-brown-gold = 470 ohm", cc.ohms, 470);
eq("gold tolerance 5%", cc.tolerance, 5);
near("470 -5% = 446.5", cc.min, 446.5);
near("470 +5% = 493.5", cc.max, 493.5);
eq("brown-black-red-gold = 1k", C.colorCode(["brown", "black", "red", "gold"]).ohms, 1000);
eq("red-red-brown-silver = 220, 10%", C.colorCode(["red", "red", "brown", "silver"]).ohms, 220);
eq("silver tolerance 10%", C.colorCode(["red", "red", "brown", "silver"]).tolerance, 10);
eq("5-band brown-black-black-red-brown = 10k 1%",
   C.colorCode(["brown", "black", "black", "red", "brown"]).ohms, 10000);
eq("5-band tolerance 1%", C.colorCode(["brown", "black", "black", "red", "brown"]).tolerance, 1);
near("gold multiplier = 0.1 (4.7 ohm)", C.colorCode(["yellow", "violet", "gold", "gold"]).ohms, 4.7);
throws("first band black rejected with backwards hint", () => C.colorCode(["black", "red", "brown", "gold"]));
throws("gold digit band rejected", () => C.colorCode(["gold", "red", "brown", "gold"]));
throws("orange tolerance rejected", () => C.colorCode(["red", "red", "brown", "orange"]));
throws("unknown colour rejected", () => C.colorCode(["pink", "red", "brown", "gold"]));
throws("3 bands rejected", () => C.colorCode(["red", "red", "brown"]));

/* --- E12 standard values --- */
eq("nearest E12 to 150 is 150", C.nearestE12(150), 150);
eq("nearest E12 to 160 is 150", C.nearestE12(160), 150);
eq("E12 up from 151 is 180", C.nearestE12(151, "up"), 180);
eq("E12 up from 4700 is 4700", C.nearestE12(4700, "up"), 4700);
eq("E12 up across decade 830 -> 1000", C.nearestE12(830, "up"), 1000);
near("E12 down-decade 0.47", C.nearestE12(0.47), 0.47);

/* --- LED resistor --- */
let led = C.ledResistor(5, 2, 20);
eq("5V red LED exact 150 ohm", led.exact, 150);
eq("5V red LED buy 150 ohm", led.buy, 150);
near("real current 20 mA", led.realMa, 20);
eq("rating at least double heat (60mW heat -> 1/8W part)", led.rating, 0.125);
led = C.ledResistor(12, 3.2, 20);
near("12V white LED exact 440", led.exact, 440);
eq("12V white LED buy next up 470", led.buy, 470);
t("buying up keeps current at or below target", led.realMa <= 20);
throws("LED voltage above supply", () => C.ledResistor(3, 3.2, 20));
throws("LED zero current", () => C.ledResistor(5, 2, 0));

/* --- voltage divider --- */
let d = C.voltageDivider(12, "10k", "10k");
near("equal divider halves", d.vout, 6);
d = C.voltageDivider(5, 1000, 2000);
near("5V 1k/2k = 3.33V", d.vout, 10 / 3, 0.001);
near("divider current", d.current, 5 / 3000, 0.00001);
t("divider warns about loads", d.steps.some((x) => x.includes("load")));
throws("divider zero R2", () => C.voltageDivider(5, 1000, 0));

/* --- wire resistance: R = rho L / A, round trip --- */
let w = C.wire("copper", 10, 1.5, 10, 230);
near("copper 10m 1.5mm2 round-trip R", w.resistance, 1.68e-8 * 20 / 1.5e-6, 0.001);
near("voltage drop at 10A", w.drop, 2.24, 0.01);
near("drop percent of 230V", w.dropPercent, 0.97, 0.02);
eq("under 3% verdict good", w.verdict, "good");
w = C.wire("copper", 50, 0.75, 16, 230);
eq("long thin wire verdict too much", w.verdict, "too much");
t("aluminium resists more than copper, same size",
  C.wire("aluminium", 10, 1.5).resistance > C.wire("copper", 10, 1.5).resistance);
t("nichrome resists far more than copper",
  C.wire("nichrome", 1, 1).resistance > 50 * C.wire("copper", 1, 1).resistance);
t("thicker wire, less resistance",
  C.wire("copper", 10, 2.5).resistance < C.wire("copper", 10, 1.5).resistance);
near("delivered voltage = supply - drop", w.deliveredV, 230 - w.drop);
throws("unknown metal", () => C.wire("unobtainium", 10, 1.5));
throws("zero length", () => C.wire("copper", 0, 1.5));

/* --- AWG --- */
near("AWG 12 area ~3.31 mm2", C.awgAreaMm2(12), 3.31, 0.02);
near("AWG 24 area ~0.205 mm2", C.awgAreaMm2(24), 0.205, 0.005);
t("smaller AWG number = thicker", C.awgAreaMm2(10) > C.awgAreaMm2(20));
throws("AWG out of range", () => C.awgAreaMm2(99));

/* --- energy cost --- */
let e = C.energyCost(100, 5, 0.15, 30);
near("100W 5h = 0.5 kWh/day", e.kwhPerDay, 0.5);
near("30 days = 15 kWh", e.kwh, 15);
near("cost at 0.15 = 2.25", e.cost, 2.25);
near("1000W 1h 1 day = 1 kWh", C.energyCost(1000, 1, 1, 1).kwh, 1);
throws("more than 24h/day", () => C.energyCost(100, 25, 0.15));
throws("negative price", () => C.energyCost(100, 5, -1));

/* --- battery life --- */
let b = C.batteryLife(5000, 250, 3.7);
eq("5000mAh at 250mA = 20h ideal", b.hours, 20);
near("honest low estimate 80%", b.hoursLow, 16);
near("5000mAh 3.7V = 18.5 Wh", b.wh, 18.5);
throws("zero load", () => C.batteryLife(5000, 0));

/* --- formatting --- */
eq("fmtOhms 470", C.fmtOhms(470), "470 Ω");
eq("fmtOhms 4700", C.fmtOhms(4700), "4.7 kΩ");
eq("fmtOhms 1e6", C.fmtOhms(1000000), "1 MΩ");
eq("fmtAmps 0.02", C.fmtAmps(0.02), "20 mA");
eq("fmtAmps 10", C.fmtAmps(10), "10 A");
eq("fmtWatts 0.06", C.fmtWatts(0.06), "60 mW");
eq("fmtWatts 2300", C.fmtWatts(2300), "2.3 kW");

/* --- materials data --- */
t("copper resistivity textbook", C.MATERIALS.copper.rho === 1.68e-8);
t("silver is best conductor in table",
  Object.values(C.MATERIALS).every((m) => m.rho >= C.MATERIALS.silver.rho));
t("every material has a plain note",
  Object.values(C.MATERIALS).every((m) => m.note.length > 15));

/* --- quiz: 300 seeded questions, structure + reproducibility --- */
let quizOk = true, kinds = new Set();
for (let seed = 1; seed <= 300; seed++) {
  const q = C.makeQuestion(seed * 7919);
  kinds.add(q.kind);
  if (q.choices.length !== 4) quizOk = false;
  if (new Set(q.choices).size !== 4) quizOk = false;
  if (!q.choices.some((c) => Math.abs(c - q.answer) < 1e-9)) quizOk = false;
  if (!(q.answer > 0) || q.why.length < 20 || q.question.length < 20) quizOk = false;
}
t("300 seeded quiz questions: 4 distinct choices, exactly one correct", quizOk);
t("quiz covers all 6 kinds (saw " + kinds.size + ")", kinds.size === 6);
eq("same seed, same question",
   C.makeQuestion(424242).question, C.makeQuestion(424242).question);

console.log("\n" + pass + "/" + (pass + fail) + " tests passed");
process.exit(fail ? 1 : 0);
