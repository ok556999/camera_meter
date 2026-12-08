import {
  APERTURE_STOPS,
  DEFAULTS,
  FRAME_IDS,
  GATES,
  ISO_STOPS,
  SHUTTER_STOPS,
  approximateLuminanceFromY,
  centerWeightedY,
  formatValue,
  frameOnSource,
  gateFor,
  labelForShutter,
  listFor,
  luminanceFromCamera,
  meterReading,
  nearestStop,
  previewCaption,
  referenceCropRect,
  roleName,
} from "./exposure.js";

const state = {
  computed: "aperture",
  values: { iso: DEFAULTS.iso, shutter: DEFAULTS.shutter, aperture: DEFAULTS.aperture },
  lastExact: { iso: null, shutter: null, aperture: null },
  film: "135",
  frameId: "6x6",
  focal: 50,
  focalTouched: false,
  save: true,
  camera: "pending",
  reading: null,
  fixtureLuminance: null,
  approximate: false,
};

const els = {
  app: document.querySelector("#app"),
  save: document.querySelector("#save"),
  video: document.querySelector("#preview-video"),
  fallback: document.querySelector("#preview-fallback"),
  freeze: document.querySelector("#preview-freeze"),
  frame: document.querySelector("#frame"),
  ellipse: document.querySelector("#ellipse"),
  caption: document.querySelector("#caption"),
  enableCamera: document.querySelector("#enable-camera"),
  columns: document.querySelector("#columns"),
  film135: document.querySelector("#film-135"),
  film120: document.querySelector("#film-120"),
  chips: document.querySelector("#chips"),
  focal: document.querySelector("#focal"),
  liveTools: document.querySelector("#live-tools"),
  meter: document.querySelector("#meter"),
  lock: document.querySelector("#lock"),
  lockKicker: document.querySelector("#lock-kicker"),
  lockExact: document.querySelector("#lock-exact"),
  lockNearest: document.querySelector("#lock-nearest"),
  lockLine: document.querySelector("#lock-line"),
  lockEv: document.querySelector("#lock-ev"),
  download: document.querySelector("#download"),
  resume: document.querySelector("#resume"),
  sheet: document.querySelector("#sheet"),
  sheetTitle: document.querySelector("#sheet-title"),
  sheetList: document.querySelector("#sheet-list"),
  sheetDone: document.querySelector("#sheet-done"),
};

let videoTrack = null;
let sheetKey = null;

function drawFallback() {
  const canvas = els.fallback;
  const w = (canvas.width = 780);
  const h = (canvas.height = 1100);
  const ctx = canvas.getContext("2d");
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.55);
  sky.addColorStop(0, "#7E93B4");
  sky.addColorStop(0.45, "#E4B08A");
  sky.addColorStop(1, "#C46A58");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.62);
  ctx.fillStyle = "#445066";
  ctx.beginPath();
  ctx.moveTo(0, 430);
  ctx.lineTo(90, 300);
  ctx.lineTo(180, 370);
  ctx.lineTo(300, 210);
  ctx.lineTo(430, 340);
  ctx.lineTo(560, 230);
  ctx.lineTo(680, 360);
  ctx.lineTo(w, 280);
  ctx.lineTo(w, 640);
  ctx.lineTo(0, 640);
  ctx.fill();
  ctx.fillStyle = "#D9E0E4";
  ctx.beginPath();
  ctx.ellipse(400, 560, 460, 78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8FA0AE";
  ctx.beginPath();
  ctx.ellipse(360, 590, 420, 50, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1B2430";
  ctx.beginPath();
  ctx.moveTo(0, 760);
  ctx.lineTo(160, 690);
  ctx.lineTo(340, 800);
  ctx.lineTo(520, 710);
  ctx.lineTo(w, 790);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.fill();
}

function layoutFrame() {
  const preview = els.frame.parentElement;
  const rect = preview.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const gate = gateFor(state.film, state.frameId);
  const marginX = 16;
  const marginY = 18;
  const maxW = rect.width - marginX * 2;
  const maxH = rect.height - marginY * 2 - 16;
  let w = maxW;
  let h = w / gate.ratio;
  if (h > maxH) {
    h = maxH;
    w = h * gate.ratio;
  }
  const left = (rect.width - w) / 2;
  const top = (rect.height - h) / 2 - 4;
  els.frame.style.width = `${w}px`;
  els.frame.style.height = `${h}px`;
  els.frame.style.left = `${left}px`;
  els.frame.style.top = `${top}px`;
  const ellipseW = Math.min(w, h) * 0.5;
  const ellipseH = ellipseW * 0.9;
  els.ellipse.style.width = `${ellipseW}px`;
  els.ellipse.style.height = `${ellipseH}px`;
  els.ellipse.style.left = `${left + (w - ellipseW) / 2}px`;
  els.ellipse.style.top = `${top + (h - ellipseH) / 2}px`;
  els.frame.dataset.ratio = gate.ratioLabel;
  els.frame.dataset.film = state.film;
}

function renderColumns() {
  const locked = Boolean(state.reading);
  for (const col of els.columns.querySelectorAll(".exp-col")) {
    const key = col.dataset.key;
    const isComputed = key === state.computed;
    col.classList.toggle("computed", isComputed);
    col.classList.toggle("input", !isComputed);
    const role = col.querySelector(".role");
    const value = col.querySelector(".exp-value");
    const sub = col.querySelector(".exp-sub");
    role.textContent = isComputed ? "計算" : "輸入";
    role.setAttribute("aria-pressed", isComputed ? "true" : "false");
    role.setAttribute("aria-label", isComputed ? `${roleName(key)}為計算項` : `把${roleName(key)}設為計算項`);
    if (isComputed && locked) {
      value.textContent = state.reading.exactLabel;
      value.setAttribute("aria-disabled", "true");
      value.setAttribute("aria-label", `${roleName(key)} ${state.reading.exactLabel}`);
      if (state.reading.nearestLabel) {
        sub.textContent = `→ ${state.reading.nearestLabel}`;
        sub.classList.add("near");
      } else {
        sub.textContent = "";
        sub.classList.remove("near");
      }
    } else if (isComputed) {
      value.textContent = "—";
      value.setAttribute("aria-disabled", "true");
      value.setAttribute("aria-label", `${roleName(key)}待計算`);
      sub.textContent = "測光後求出";
      sub.classList.remove("near");
    } else {
      const label = key === "shutter" ? labelForShutter(state.values.shutter) : formatValue(key, state.values[key]);
      value.textContent = label;
      value.setAttribute("aria-disabled", "false");
      value.setAttribute("aria-label", `選擇${roleName(key)}`);
      sub.textContent = "";
      sub.classList.remove("near");
    }
  }
}

function renderLock() {
  const reading = state.reading;
  if (!reading) {
    els.lock.hidden = true;
    els.liveTools.hidden = false;
    return;
  }
  els.lock.hidden = false;
  els.liveTools.hidden = true;
  els.lockKicker.textContent = `鎖定讀數 · ${roleName(reading.computed)}`;
  els.lockExact.textContent = reading.exactLabel;
  if (reading.nearestLabel) {
    els.lockNearest.hidden = false;
    els.lockNearest.textContent = `最接近 ${reading.nearestLabel}`;
  } else {
    els.lockNearest.hidden = true;
    els.lockNearest.textContent = "";
  }
  const parts = [
    { key: "iso", label: formatValue("iso", reading.iso), prefix: "ISO " },
    { key: "shutter", label: formatValue("shutter", reading.shutterSeconds), prefix: "" },
    { key: "aperture", label: formatValue("aperture", reading.aperture), prefix: "" },
  ];
  els.lockLine.replaceChildren();
  parts.forEach((part, index) => {
    if (index > 0) {
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.textContent = " · ";
      els.lockLine.append(dot);
    }
    const span = document.createElement("span");
    span.className = part.key === reading.computed ? "term computed-term" : "term";
    span.textContent = `${part.prefix}${part.label}`;
    els.lockLine.append(span);
  });
  const evText = Number.isFinite(reading.ev) ? reading.ev.toFixed(1) : "—";
  els.lockEv.textContent = `EV ≈ ${evText}（中央加權）`;
  const showSave = state.save;
  els.download.hidden = !showSave;
  els.resume.classList.toggle("full", !showSave);
}

function render() {
  const locked = Boolean(state.reading);
  els.app.dataset.camera = state.camera;
  els.app.dataset.locked = locked ? "true" : "false";
  els.app.dataset.film = state.film;
  els.app.dataset.save = state.save ? "on" : "off";
  els.caption.textContent = previewCaption({
    locked,
    save: state.save,
    camera: state.camera,
    film: state.film,
    frameId: state.frameId,
  });
  document.querySelector(".preview").classList.toggle("locked", locked);
  els.video.hidden = state.camera !== "live" || locked;
  els.fallback.hidden = state.camera === "live" || locked;
  els.freeze.hidden = !locked;
  els.enableCamera.hidden = state.camera === "live" || state.camera === "pending";
  els.film135.setAttribute("aria-pressed", state.film === "135" ? "true" : "false");
  els.film120.setAttribute("aria-pressed", state.film === "120" ? "true" : "false");
  els.chips.hidden = state.film !== "120";
  for (const chip of els.chips.querySelectorAll("[data-frame]")) {
    chip.setAttribute("aria-pressed", chip.dataset.frame === state.frameId ? "true" : "false");
  }
  if (document.activeElement !== els.focal) {
    els.focal.value = String(state.focal);
  }
  renderColumns();
  renderLock();
  layoutFrame();
}

function setComputed(key) {
  if (state.reading) return;
  if (state.computed === key) return;
  const prev = state.computed;
  if (state.lastExact[prev] > 0) {
    const near = nearestStop(state.lastExact[prev], listFor(prev));
    if (near) state.values[prev] = near.stop;
  }
  state.computed = key;
  render();
}

function setFilm(film) {
  if (state.reading) return;
  state.film = film;
  if (!state.focalTouched) state.focal = film === "120" ? 80 : 50;
  render();
}

function openSheet(key) {
  if (state.reading || key === state.computed) return;
  sheetKey = key;
  const title = key === "iso" ? "選擇 ISO" : key === "shutter" ? "選擇快門" : "選擇光圈";
  els.sheetTitle.textContent = title;
  els.sheetList.replaceChildren();
  const current = state.values[key];
  const options = key === "shutter" ? SHUTTER_STOPS.map((s) => ({ value: s.seconds, label: s.label }))
    : key === "iso" ? ISO_STOPS.map((n) => ({ value: n, label: String(n) }))
    : APERTURE_STOPS.map((n) => ({ value: n, label: formatValue("aperture", n) }));
  let selectedEl = null;
  for (const option of options) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sheet-option";
    button.setAttribute("role", "option");
    const selected = option.value === current;
    button.setAttribute("aria-selected", selected ? "true" : "false");
    button.dataset.value = String(option.value);
    button.textContent = option.label;
    button.addEventListener("click", () => chooseSheet(option.value));
    els.sheetList.append(button);
    if (selected) selectedEl = button;
  }
  if (!els.sheet.open) els.sheet.showModal();
  requestAnimationFrame(() => selectedEl?.scrollIntoView({ block: "center" }));
}

function chooseSheet(value) {
  if (!sheetKey) return;
  state.values[sheetKey] = value;
  closeSheet();
  render();
}

function closeSheet() {
  sheetKey = null;
  if (els.sheet.open) els.sheet.close();
}

function currentSourceCanvas() {
  if (state.reading && els.freeze.width > 0) return els.freeze;
  if (state.camera === "live" && els.video.videoWidth > 0) {
    const c = document.createElement("canvas");
    c.width = els.video.videoWidth;
    c.height = els.video.videoHeight;
    c.getContext("2d").drawImage(els.video, 0, 0);
    return c;
  }
  return els.fallback;
}

function sampleLuminance(source) {
  const preview = document.querySelector(".preview").getBoundingClientRect();
  const frameRect = els.frame.getBoundingClientRect();
  const frame = {
    x: frameRect.left - preview.left,
    y: frameRect.top - preview.top,
    w: frameRect.width,
    h: frameRect.height,
  };
  const maxW = 360;
  const scale = Math.min(1, maxW / source.width);
  const w = Math.max(2, Math.round(source.width * scale));
  const h = Math.max(2, Math.round(source.height * scale));
  const sample = document.createElement("canvas");
  sample.width = w;
  sample.height = h;
  const ctx = sample.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const region = frame.w > 8
    ? frameOnSource(w, h, preview.width, preview.height, frame)
    : { x: w * 0.2, y: h * 0.2, w: w * 0.6, h: h * 0.6 };
  const pixels = ctx.getImageData(0, 0, w, h).data;
  return centerWeightedY(pixels, w, h, region);
}

function readCameraExposure() {
  if (!videoTrack?.getSettings) return null;
  const settings = videoTrack.getSettings();
  const iso = Number(settings.iso);
  const shutter = Number(settings.exposureTime);
  if (!(iso > 0) || !(shutter > 0)) return null;
  const aperture = Number(settings.aperture);
  return {
    cameraIso: iso,
    cameraShutter: shutter,
    cameraAperture: aperture > 0 ? aperture : undefined,
    exposureCompensation: Number(settings.exposureCompensation) || 0,
  };
}

function freezeFrame(source) {
  const canvas = els.freeze;
  canvas.width = source.width;
  canvas.height = source.height;
  canvas.getContext("2d").drawImage(source, 0, 0);
}

async function meter() {
  if (state.reading) return;
  const source = currentSourceCanvas();
  let luminance = state.fixtureLuminance;
  let approximate = false;
  if (!(luminance > 0)) {
    const sampleY = sampleLuminance(source);
    const camera = readCameraExposure();
    if (camera) {
      luminance = luminanceFromCamera({ sampleY, ...camera });
    } else {
      luminance = approximateLuminanceFromY(sampleY);
      approximate = true;
    }
  }
  const reading = meterReading({
    computed: state.computed,
    iso: state.values.iso,
    shutterSeconds: state.values.shutter,
    aperture: state.values.aperture,
    luminance,
  });
  if (!reading.ok) {
    const sub = els.columns.querySelector(`[data-key="${state.computed}"] .exp-sub`);
    if (sub) sub.textContent = "光線不足";
    return;
  }
  state.lastExact[state.computed] = reading.exact;
  state.approximate = approximate;
  state.reading = reading;
  freezeFrame(source);
  render();
}

function unlock() {
  state.reading = null;
  render();
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function saveReference() {
  const reading = state.reading;
  if (!reading || !state.save) return;
  const source = els.freeze.width ? els.freeze : currentSourceCanvas();
  const gate = gateFor(state.film, state.frameId);
  const crop = referenceCropRect(source.width, source.height, gate, state.focal);
  const outW = 1200;
  const outH = Math.max(1, Math.round(outW / (crop.w / crop.h)));
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, outW, outH);
  const bar = Math.round(outH * 0.09);
  ctx.fillStyle = "rgba(18, 20, 26, 0.78)";
  ctx.fillRect(0, outH - bar, outW, bar);
  ctx.fillStyle = "#F2F0EA";
  ctx.font = `500 ${Math.round(bar * 0.28)}px "Noto Sans TC", sans-serif`;
  const filmLine = state.film === "135"
    ? `135 · ${state.focal}mm`
    : `120 ${gate.name} · ${state.focal}mm`;
  ctx.fillText(filmLine, 28, outH - bar * 0.58);
  ctx.fillStyle = "#E8A838";
  ctx.font = `700 ${Math.round(bar * 0.32)}px "IBM Plex Mono", monospace`;
  const exposure = `ISO ${formatValue("iso", reading.iso)} · ${formatValue("shutter", reading.shutterSeconds)} · ${formatValue("aperture", reading.aperture)}`;
  ctx.fillText(exposure, 28, outH - bar * 0.22);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) return;
  const file = new File([blob], `film-meter-${stamp()}.jpg`, { type: "image/jpeg" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "菲林測光參考照" });
      return;
    } catch (error) {
      if (error && error.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    state.camera = "denied";
    render();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    });
    videoTrack = stream.getVideoTracks()[0] || null;
    els.video.srcObject = stream;
    els.video.muted = true;
    await els.video.play();
    state.camera = "live";
  } catch {
    state.camera = "denied";
    videoTrack = null;
  }
  render();
}

function bind() {
  els.save.addEventListener("change", () => {
    state.save = els.save.checked;
    render();
  });
  els.columns.addEventListener("click", (event) => {
    const role = event.target.closest(".role");
    const value = event.target.closest(".exp-value");
    const col = event.target.closest(".exp-col");
    if (!col) return;
    if (role) {
      setComputed(col.dataset.key);
      return;
    }
    if (value && value.getAttribute("aria-disabled") !== "true") {
      openSheet(col.dataset.key);
    }
  });
  els.film135.addEventListener("click", () => setFilm("135"));
  els.film120.addEventListener("click", () => setFilm("120"));
  els.chips.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-frame]");
    if (!chip || state.reading) return;
    state.frameId = chip.dataset.frame;
    render();
  });
  els.focal.addEventListener("change", () => {
    const next = Number(els.focal.value);
    if (next >= 1 && next <= 2000) {
      state.focal = Math.round(next);
      state.focalTouched = true;
    }
    els.focal.value = String(state.focal);
    render();
  });
  els.meter.addEventListener("click", () => {
    meter();
  });
  els.resume.addEventListener("click", unlock);
  els.download.addEventListener("click", () => {
    saveReference();
  });
  els.sheetDone.addEventListener("click", closeSheet);
  els.sheet.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeSheet();
  });
  els.enableCamera.addEventListener("click", () => {
    state.camera = "pending";
    render();
    startCamera();
  });
  window.addEventListener("resize", layoutFrame);
}

drawFallback();
bind();
render();
startCamera();

window.__filmMeter = {
  setLuminance(value) {
    state.fixtureLuminance = Number(value);
  },
  clearLuminance() {
    state.fixtureLuminance = null;
  },
  getState() {
    return {
      computed: state.computed,
      film: state.film,
      frameId: state.frameId,
      focal: state.focal,
      save: state.save,
      camera: state.camera,
      values: { ...state.values },
      reading: state.reading ? { ...state.reading } : null,
      gates: FRAME_IDS.map((id) => GATES[id].ratioLabel),
    };
  },
};
