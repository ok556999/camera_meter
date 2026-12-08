/**
 * Film Camera light meter — exposure engine.
 *
 * Reflective metering per ISO 2720:
 *   N² / t = L · S / K
 *   EV = log2(N² / t) = log2(L · S / K)
 *
 * N aperture f-number, t shutter seconds, L luminance cd/m²,
 * S ISO, K calibration constant (default 12.5).
 *
 * Stops are the confirmed lists only. A solved value that is not on
 * the list is kept as an exact reading and paired with the nearest stop.
 */

export const K = 12.5;
export const MID_GRAY = 0.18;
/** Phone aperture used only when the camera does not report one. */
export const ASSUMED_PHONE_APERTURE = 1.8;
/** Horizontal field of view assumed when the browser does not report one. */
export const ASSUMED_PHONE_HFOV_DEG = 65;
/**
 * A solved value within this many stops of a list entry is that stop.
 * 0.02 stop is float tolerance, not a creative rounding of the reading.
 */
export const ON_LIST_STOPS = 0.02;

export const ISO_STOPS = [80, 100, 160, 200, 250, 320, 400, 800, 1000];

export const SHUTTER_STOPS = [
  { seconds: 8, label: "8s" },
  { seconds: 4, label: "4s" },
  { seconds: 2, label: "2s" },
  { seconds: 1, label: "1s" },
  { seconds: 1 / 2, label: "1/2" },
  { seconds: 1 / 4, label: "1/4" },
  { seconds: 1 / 5, label: "1/5" },
  { seconds: 1 / 8, label: "1/8" },
  { seconds: 1 / 10, label: "1/10" },
  { seconds: 1 / 15, label: "1/15" },
  { seconds: 1 / 25, label: "1/25" },
  { seconds: 1 / 30, label: "1/30" },
  { seconds: 1 / 50, label: "1/50" },
  { seconds: 1 / 60, label: "1/60" },
  { seconds: 1 / 100, label: "1/100" },
  { seconds: 1 / 125, label: "1/125" },
  { seconds: 1 / 250, label: "1/250" },
  { seconds: 1 / 500, label: "1/500" },
  { seconds: 1 / 1000, label: "1/1000" },
];

export const APERTURE_STOPS = [0.9, 1, 1.2, 1.4, 1.5, 2, 2.5, 2.8, 4, 5.6, 8, 11, 16, 22];

/** Focal lengths in millimetres, short to long. One entry per stop. */
export const FOCAL_STOPS = [21, 25, 28, 35, 43, 50, 66, 75, 90, 135];

export const DEFAULTS = {
  iso: 100,
  shutter: 1 / 250,
  aperture: 2,
  focal135: 50,
  focal120: 75,
};

/** 135 stays at 50mm. 120 used to suggest 80mm; 75mm is the nearest listed stop. */
export function defaultFocal(film) {
  return film === "120" ? DEFAULTS.focal120 : DEFAULTS.focal135;
}

/**
 * Switching film keeps a chosen listed focal length.
 * An off-list value, or a length that is still the previous film's default,
 * moves to the new film's default.
 */
export function focalAfterFilmChange(nextFilm, currentFocal, previousFilm) {
  const listed = FOCAL_STOPS.includes(currentFocal);
  const stillDefault = currentFocal === defaultFocal(previousFilm);
  if (!listed || stillDefault) return defaultFocal(nextFilm);
  return currentFocal;
}

/** Nominal frame gates. Ratios follow the format name; millimetres feed the field-of-view crop. */
export const GATES = {
  "135": { id: "135", film: "135", name: "135", ratio: 3 / 2, ratioLabel: "3:2", w: 36, h: 24 },
  "6x4.5": { id: "6x4.5", film: "120", name: "6×4.5", ratio: 6 / 4.5, ratioLabel: "4:3", w: 56, h: 41.5 },
  "6x6": { id: "6x6", film: "120", name: "6×6", ratio: 1, ratioLabel: "1:1", w: 56, h: 56 },
  "6x7": { id: "6x7", film: "120", name: "6×7", ratio: 7 / 6, ratioLabel: "7:6", w: 67, h: 56 },
  "6x9": { id: "6x9", film: "120", name: "6×9", ratio: 3 / 2, ratioLabel: "3:2", w: 84, h: 56 },
};

export const FRAME_IDS = ["6x4.5", "6x6", "6x7", "6x9"];

const APERTURE_LABELS = new Map(APERTURE_STOPS.map((n) => [n, formatApertureNumber(n)]));

export function shutterSeconds() {
  return SHUTTER_STOPS.map((s) => s.seconds);
}

export function labelForShutter(seconds) {
  const found = SHUTTER_STOPS.find((s) => s.seconds === seconds);
  return found ? found.label : formatShutter(seconds);
}

function formatApertureNumber(n) {
  if (Number.isInteger(n)) return `F${n}`;
  const text = Number.isInteger(n * 10) ? n.toFixed(1).replace(/\.0$/, "") : String(n);
  return `F${text}`;
}

export function evFromApertureShutter(aperture, shutter) {
  return Math.log2((aperture * aperture) / shutter);
}

export function evFromLuminance(luminance, iso, k = K) {
  return Math.log2((luminance * iso) / k);
}

export function luminanceFromExposure({ aperture, shutterSeconds: t, iso, k = K }) {
  return ((aperture * aperture) / t) * (k / iso);
}

/**
 * Scene luminance from the phone frame.
 * The camera's own exposure is what made the sample land near middle gray.
 * sampleY is linear relative luminance (0–1). Brighter than mid-gray means
 * the weighted region is brighter than what the camera exposed for.
 */
export function luminanceFromCamera({
  sampleY,
  cameraIso,
  cameraShutter,
  cameraAperture = ASSUMED_PHONE_APERTURE,
  exposureCompensation = 0,
  k = K,
}) {
  const y = Math.max(sampleY, 1e-4);
  const lMid = ((cameraAperture * cameraAperture) / cameraShutter) * (k / cameraIso);
  return lMid * (y / MID_GRAY) * 2 ** -exposureCompensation;
}

/**
 * Without camera exposure metadata, auto-exposure pins the frame near
 * middle gray and absolute luminance is not recoverable. This maps
 * mid-gray to EV 11 at ISO 100 so the solver still returns a reading.
 * Callers must treat the result as approximate.
 */
export function approximateLuminanceFromY(sampleY, k = K) {
  const ev100 = 11 + Math.log2(Math.max(sampleY, 1e-4) / MID_GRAY);
  return 2 ** ev100 * (k / 100);
}

export function nearestStop(value, stops) {
  if (!(value > 0) || !stops.length) return null;
  let best = stops[0];
  let bestDelta = Infinity;
  const logV = Math.log2(value);
  for (const stop of stops) {
    const delta = Math.abs(logV - Math.log2(stop));
    if (delta < bestDelta) {
      best = stop;
      bestDelta = delta;
    }
  }
  return { stop: best, delta: bestDelta, onList: bestDelta <= ON_LIST_STOPS };
}

export function formatAperture(n) {
  if (!(n > 0)) return "—";
  const near = nearestStop(n, APERTURE_STOPS);
  if (near?.onList) return `F${APERTURE_LABELS.get(near.stop).slice(1)}`;
  const rounded = Math.round(n * 10) / 10;
  const body = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `F${body}`;
}

export function formatShutter(seconds) {
  if (!(seconds > 0)) return "—";
  const near = nearestStop(seconds, shutterSeconds());
  if (near?.onList) return labelForShutter(near.stop);
  if (seconds >= 1) {
    const rounded = Math.round(seconds * 10) / 10;
    return Number.isInteger(rounded) ? `${rounded}s` : `${rounded.toFixed(1)}s`;
  }
  const denom = Math.max(1, Math.round(1 / seconds));
  return `1/${denom}`;
}

export function formatIso(n) {
  if (!(n > 0)) return "—";
  const near = nearestStop(n, ISO_STOPS);
  if (near?.onList) return String(near.stop);
  return String(Math.round(n));
}

export function listFor(key) {
  if (key === "iso") return ISO_STOPS;
  if (key === "shutter") return shutterSeconds();
  return APERTURE_STOPS;
}

export function formatValue(key, value) {
  if (key === "iso") return formatIso(value);
  if (key === "shutter") return formatShutter(value);
  return formatAperture(value);
}

/**
 * Solve the missing exposure term from scene luminance and the other two.
 * computed is "iso" | "shutter" | "aperture".
 */
export function meterReading({
  computed,
  iso,
  shutterSeconds: shutter,
  aperture,
  luminance,
  k = K,
}) {
  if (!(luminance > 0) || !Number.isFinite(luminance)) {
    return { ok: false, reason: "no-light" };
  }
  if (computed !== "iso" && !(iso > 0)) return { ok: false, reason: "bad-input" };
  if (computed !== "shutter" && !(shutter > 0)) return { ok: false, reason: "bad-input" };
  if (computed !== "aperture" && !(aperture > 0)) return { ok: false, reason: "bad-input" };

  let exact;
  if (computed === "aperture") {
    exact = Math.sqrt((shutter * luminance * iso) / k);
  } else if (computed === "shutter") {
    exact = (aperture * aperture * k) / (luminance * iso);
  } else if (computed === "iso") {
    exact = (aperture * aperture * k) / (shutter * luminance);
  } else {
    return { ok: false, reason: "bad-role" };
  }
  if (!Number.isFinite(exact) || !(exact > 0)) return { ok: false, reason: "no-light" };

  const solvedIso = computed === "iso" ? exact : iso;
  const solvedShutter = computed === "shutter" ? exact : shutter;
  const solvedAperture = computed === "aperture" ? exact : aperture;
  const near = nearestStop(exact, listFor(computed));
  const exactLabel = formatValue(computed, exact);
  const nearestLabel = near && !near.onList ? formatValue(computed, near.stop) : null;
  const ev = evFromApertureShutter(solvedAperture, solvedShutter);

  return {
    ok: true,
    computed,
    exact,
    exactLabel,
    nearest: near && !near.onList ? near.stop : null,
    nearestLabel: nearestLabel && nearestLabel !== exactLabel ? nearestLabel : null,
    ev,
    iso: solvedIso,
    shutterSeconds: solvedShutter,
    aperture: solvedAperture,
    luminance,
  };
}

export function gateFor(film, frameId) {
  if (film === "135") return GATES["135"];
  return GATES[frameId] || GATES["6x6"];
}

export function previewCaption({ locked, save, camera, film, frameId }) {
  if (locked) return save ? "已鎖定 · 參考幀" : "已鎖定 · 不存照";
  const gate = gateFor(film, frameId);
  const prefix = camera === "live" ? "即時預覽" : "預覽示意";
  if (film === "135") return `${prefix} · 135 · 3:2`;
  return `${prefix} · 120 · ${gate.name} · ${gate.ratioLabel}`;
}

/** Source rect of an object-fit:cover image, in source pixels. */
export function coverSourceRect(srcW, srcH, dstW, dstH) {
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  if (srcAspect > dstAspect) {
    const h = srcH;
    const w = srcH * dstAspect;
    return { x: (srcW - w) / 2, y: 0, w, h };
  }
  const w = srcW;
  const h = srcW / dstAspect;
  return { x: 0, y: (srcH - h) / 2, w, h };
}

/**
 * Map a frame rectangle in preview pixels onto the source image.
 * preview and frame use the same coordinate space (the preview element).
 */
export function frameOnSource(srcW, srcH, previewW, previewH, frame) {
  const cover = coverSourceRect(srcW, srcH, previewW, previewH);
  return {
    x: cover.x + (frame.x / previewW) * cover.w,
    y: cover.y + (frame.y / previewH) * cover.h,
    w: (frame.w / previewW) * cover.w,
    h: (frame.h / previewH) * cover.h,
  };
}

export function srgbChannelToLinear(c) {
  const u = c / 255;
  return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4;
}

/**
 * Center-weighted linear luminance of an RGBA buffer.
 * region is the film gate in buffer pixels. Weights are a gaussian
 * over the whole gate: the center counts more, the edges still count.
 */
export function centerWeightedY(pixels, width, height, region) {
  const x0 = Math.max(0, Math.floor(region.x));
  const y0 = Math.max(0, Math.floor(region.y));
  const x1 = Math.min(width, Math.ceil(region.x + region.w));
  const y1 = Math.min(height, Math.ceil(region.y + region.h));
  const cx = region.x + region.w / 2;
  const cy = region.y + region.h / 2;
  const sx = Math.max(region.w * 0.28, 1);
  const sy = Math.max(region.h * 0.28, 1);
  let wSum = 0;
  let ySum = 0;
  const step = Math.max(1, Math.floor(Math.min(region.w, region.h) / 80));
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * width + x) * 4;
      const lin =
        0.2126 * srgbChannelToLinear(pixels[i]) +
        0.7152 * srgbChannelToLinear(pixels[i + 1]) +
        0.0722 * srgbChannelToLinear(pixels[i + 2]);
      const dx = (x - cx) / sx;
      const dy = (y - cy) / sy;
      const w = Math.exp(-0.5 * (dx * dx + dy * dy));
      wSum += w;
      ySum += lin * w;
    }
  }
  return wSum > 0 ? ySum / wSum : 0;
}

/**
 * Rectangle of the film camera's angle of view inside a phone preview.
 * Longer focal lengths shrink the frame. Wider than the phone fills the
 * available width, then the gate aspect ratio.
 */
export function previewFrameRect(previewW, previewH, gate, focalMm, phoneHfovDeg = ASSUMED_PHONE_HFOV_DEG) {
  const marginX = 16;
  const marginY = 18;
  const innerW = Math.max(previewW - marginX * 2, 1);
  const innerH = Math.max(previewH - marginY * 2, 1);
  const crop = referenceCropRect(innerW, innerH, gate, focalMm, phoneHfovDeg);
  return {
    x: (previewW - innerW) / 2 + crop.x,
    y: (previewH - innerH) / 2 + crop.y - 4,
    w: crop.w,
    h: crop.h,
  };
}

/**
 * Crop the phone frame toward the film camera's angle of view.
 * Wider than the phone: use the full width and only the aspect crop.
 */
export function referenceCropRect(srcW, srcH, gate, focalMm, phoneHfovDeg = ASSUMED_PHONE_HFOV_DEG) {
  const focal = Math.max(focalMm, 1);
  const filmHfov = 2 * Math.atan(gate.w / 2 / focal);
  const phoneHfov = (phoneHfovDeg * Math.PI) / 180;
  let fracW = Math.tan(filmHfov / 2) / Math.tan(phoneHfov / 2);
  fracW = Math.min(1, Math.max(0.08, fracW));
  const aspect = gate.w / gate.h;
  let cropW = srcW * fracW;
  let cropH = cropW / aspect;
  if (cropH > srcH) {
    cropH = srcH;
    cropW = cropH * aspect;
    if (cropW > srcW) {
      cropW = srcW;
      cropH = cropW / aspect;
    }
  }
  return {
    x: (srcW - cropW) / 2,
    y: (srcH - cropH) / 2,
    w: cropW,
    h: cropH,
  };
}

export function roleName(key) {
  if (key === "iso") return "ISO";
  if (key === "shutter") return "快門";
  return "光圈";
}
