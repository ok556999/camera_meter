import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  APERTURE_STOPS,
  ISO_STOPS,
  K,
  SHUTTER_STOPS,
  approximateLuminanceFromY,
  centerWeightedY,
  evFromApertureShutter,
  evFromLuminance,
  formatAperture,
  FOCAL_STOPS,
  defaultFocal,
  focalAfterFilmChange,
  formatIso,
  formatShutter,
  luminanceFromCamera,
  luminanceFromExposure,
  meterReading,
  nearestStop,
  previewCaption,
  previewFrameRect,
  referenceCropRect,
  gateFor,
} from "../js/exposure.js";

const ISO_EXPECTED = [80, 100, 160, 200, 250, 320, 400, 800, 1000];
const SHUTTER_EXPECTED = [
  "8s", "4s", "2s", "1s", "1/2", "1/4", "1/5", "1/8", "1/10", "1/15",
  "1/25", "1/30", "1/50", "1/60", "1/100", "1/125", "1/250", "1/500", "1/1000",
];
const APERTURE_EXPECTED = [0.9, 1, 1.2, 1.4, 1.5, 2, 2.5, 2.8, 4, 5.6, 8, 11, 16, 22];

test("confirmed stop lists and no extras", () => {
  assert.deepEqual(ISO_STOPS, ISO_EXPECTED);
  assert.deepEqual(SHUTTER_STOPS.map((s) => s.label), SHUTTER_EXPECTED);
  assert.deepEqual(APERTURE_STOPS, APERTURE_EXPECTED);
  assert.equal(K, 12.5);
});

test("EV is log2 of N squared over t", () => {
  const ev = evFromApertureShutter(16, 1 / 125);
  assert.ok(Math.abs(ev - Math.log2(256 * 125)) < 1e-9);
  const sunny = evFromLuminance(luminanceFromExposure({ aperture: 16, shutterSeconds: 1 / 125, iso: 100 }), 100);
  assert.ok(Math.abs(sunny - ev) < 1e-9);
});

test("round-trip solves each role from the same luminance", () => {
  const iso = 100;
  const shutter = 1 / 250;
  const aperture = 2.8;
  const luminance = luminanceFromExposure({ aperture, shutterSeconds: shutter, iso });
  const byAperture = meterReading({ computed: "aperture", iso, shutterSeconds: shutter, aperture: 2, luminance });
  const byShutter = meterReading({ computed: "shutter", iso, shutterSeconds: 1 / 125, aperture, luminance });
  const byIso = meterReading({ computed: "iso", iso: 200, shutterSeconds: shutter, aperture, luminance });
  assert.ok(byAperture.ok && byShutter.ok && byIso.ok);
  assert.ok(Math.abs(byAperture.aperture - aperture) < 1e-9);
  assert.ok(Math.abs(byShutter.shutterSeconds - shutter) < 1e-9);
  assert.ok(Math.abs(byIso.iso - iso) < 1e-6);
  assert.ok(Math.abs(byAperture.ev - evFromApertureShutter(aperture, shutter)) < 1e-9);
});

test("doubling ISO opens down one stop", () => {
  const luminance = 200;
  const slow = meterReading({ computed: "aperture", iso: 100, shutterSeconds: 1 / 125, luminance });
  const fast = meterReading({ computed: "aperture", iso: 200, shutterSeconds: 1 / 125, luminance });
  assert.ok(Math.abs(fast.aperture / slow.aperture - Math.SQRT2) < 1e-9);
});

test("F2.7 at ISO 100 and 1/250 shows exact plus nearest F2.8", () => {
  const luminance = 227.8125;
  const reading = meterReading({
    computed: "aperture",
    iso: 100,
    shutterSeconds: 1 / 250,
    luminance,
  });
  assert.equal(reading.ok, true);
  assert.ok(Math.abs(reading.aperture - 2.7) < 1e-9);
  assert.equal(reading.exactLabel, "F2.7");
  assert.equal(reading.nearestLabel, "F2.8");
  assert.ok(Math.abs(reading.ev - Math.log2(2.7 * 2.7 * 250)) < 1e-9);
});

test("an on-list aperture has no nearest line", () => {
  const luminance = luminanceFromExposure({ aperture: 2.8, shutterSeconds: 1 / 250, iso: 100 });
  const reading = meterReading({ computed: "aperture", iso: 100, shutterSeconds: 1 / 250, luminance });
  assert.equal(reading.exactLabel, "F2.8");
  assert.equal(reading.nearestLabel, null);
  assert.equal(reading.nearest, null);
});

test("off-list shutter and ISO name the nearest confirmed stop", () => {
  const shutterL = luminanceFromExposure({ aperture: 2, shutterSeconds: 1 / 180, iso: 100 });
  const shutter = meterReading({ computed: "shutter", iso: 100, aperture: 2, luminance: shutterL });
  assert.equal(shutter.exactLabel, "1/180");
  assert.equal(shutter.nearestLabel, "1/250");

  const isoL = luminanceFromExposure({ aperture: 2, shutterSeconds: 1 / 250, iso: 125 });
  const iso = meterReading({ computed: "iso", shutterSeconds: 1 / 250, aperture: 2, luminance: isoL });
  assert.equal(iso.exactLabel, "125");
  assert.equal(iso.nearestLabel, "100");
});

test("canonical labels for confirmed stops", () => {
  assert.equal(formatAperture(2), "F2");
  assert.equal(formatAperture(2.8), "F2.8");
  assert.equal(formatAperture(5.6), "F5.6");
  assert.equal(formatAperture(0.9), "F0.9");
  assert.equal(formatShutter(8), "8s");
  assert.equal(formatShutter(1 / 250), "1/250");
  assert.equal(formatShutter(1 / 10), "1/10");
  assert.equal(formatIso(100), "100");
  assert.equal(formatIso(80), "80");
});

test("no light and bad roles do not invent a reading", () => {
  assert.equal(meterReading({ computed: "aperture", iso: 100, shutterSeconds: 1 / 250, luminance: 0 }).ok, false);
  assert.equal(meterReading({ computed: "aperture", iso: 100, shutterSeconds: 1 / 250, luminance: -3 }).ok, false);
  assert.equal(meterReading({ computed: "both", iso: 100, shutterSeconds: 1 / 250, luminance: 10 }).ok, false);
  assert.equal(nearestStop(0, APERTURE_STOPS), null);
});

test("camera exposure and the approximate fallback both yield finite luminance", () => {
  const fromCamera = luminanceFromCamera({
    sampleY: 0.18,
    cameraIso: 100,
    cameraShutter: 1 / 100,
    cameraAperture: 1.8,
  });
  const expected = luminanceFromExposure({ aperture: 1.8, shutterSeconds: 1 / 100, iso: 100 });
  assert.ok(Math.abs(fromCamera - expected) < 1e-9);
  const approx = approximateLuminanceFromY(0.18);
  const ev = evFromLuminance(approx, 100);
  assert.ok(Math.abs(ev - 11) < 1e-9);
});

test("center weight prefers the middle of the gate", () => {
  const width = 40;
  const height = 40;
  const region = { x: 0, y: 0, w: width, h: height };
  function paint(brightAt) {
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const v = brightAt(x, y) ? 220 : 20;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = v;
        pixels[i + 3] = 255;
      }
    }
    return centerWeightedY(pixels, width, height, region);
  }
  const center = paint((x, y) => x > 14 && x < 26 && y > 14 && y < 26);
  const corner = paint((x, y) => x < 10 && y < 10);
  const uniform = paint(() => false);
  assert.ok(center > corner);
  assert.ok(corner > uniform);
});

test("focal length is a fixed list, with 50mm on 135 and 75mm on 120", () => {
  assert.deepEqual(FOCAL_STOPS, [21, 25, 28, 35, 43, 50, 66, 75, 90, 135]);
  assert.equal(new Set(FOCAL_STOPS).size, FOCAL_STOPS.length);
  assert.equal(defaultFocal("135"), 50);
  assert.equal(defaultFocal("120"), 75);
  assert.equal(nearestStop(80, FOCAL_STOPS).stop, 75);
  assert.equal(focalAfterFilmChange("120", 50, "135"), 75);
  assert.equal(focalAfterFilmChange("135", 75, "120"), 50);
  assert.equal(focalAfterFilmChange("120", 35, "135"), 35);
  assert.equal(focalAfterFilmChange("135", 80, "120"), 50);
});

test("preview frame shrinks as the selected focal length grows", () => {
  const gate = gateFor("135");
  const wide = previewFrameRect(390, 420, gate, 21);
  const normal = previewFrameRect(390, 420, gate, 50);
  const tele = previewFrameRect(390, 420, gate, 135);
  assert.ok(wide.w > normal.w);
  assert.ok(normal.w > tele.w);
  assert.ok(Math.abs(wide.w / wide.h - gate.ratio) < 0.02);
  assert.ok(Math.abs(tele.w / tele.h - gate.ratio) < 0.02);
});

test("reference crop tightens as focal length grows", () => {
  const gate = gateFor("135", "6x6");
  const wide = referenceCropRect(1000, 800, gate, 28);
  const normal = referenceCropRect(1000, 800, gate, 50);
  const long = referenceCropRect(1000, 800, gate, 200);
  assert.ok(wide.w > normal.w);
  assert.ok(normal.w > long.w);
  assert.ok(Math.abs(normal.w / normal.h - gate.w / gate.h) < 0.02);
  const square = gateFor("120", "6x6");
  assert.equal(square.ratioLabel, "1:1");
  assert.equal(gateFor("120", "6x7").ratioLabel, "7:6");
  assert.equal(gateFor("120", "6x9").ratioLabel, "3:2");
  assert.equal(gateFor("120", "6x4.5").ratioLabel, "4:3");
});

test("preview captions follow lock, save, and film", () => {
  assert.equal(previewCaption({ locked: false, save: true, camera: "denied", film: "135" }), "預覽示意 · 135 · 3:2");
  assert.equal(previewCaption({ locked: false, save: true, camera: "live", film: "135" }), "即時預覽 · 135 · 3:2");
  assert.equal(
    previewCaption({ locked: false, save: true, camera: "denied", film: "120", frameId: "6x6" }),
    "預覽示意 · 120 · 6×6 · 1:1",
  );
  assert.equal(previewCaption({ locked: true, save: true, camera: "live", film: "135" }), "已鎖定 · 參考幀");
  assert.equal(previewCaption({ locked: true, save: false, camera: "live", film: "135" }), "已鎖定 · 不存照");
});

test("page assets stay relative for project Pages", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(urls.includes("css/styles.css"));
  assert.ok(urls.includes("js/app.js"));
  for (const url of urls) {
    if (url.startsWith("http")) continue;
    assert.equal(url.startsWith("/"), false, url);
  }
});
