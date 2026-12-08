import { expect, test } from "@playwright/test";
import { APERTURE_STOPS, FOCAL_STOPS, ISO_STOPS, SHUTTER_STOPS } from "../js/exposure.js";

const SHUTTER_LABELS = SHUTTER_STOPS.map((stop) => stop.label);
const APERTURE_LABELS = APERTURE_STOPS.map((n) => (Number.isInteger(n) ? `F${n}` : `F${n}`));

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "菲林測光" })).toBeVisible();
});

test("live 135 layout matches the metering screen", async ({ page }) => {
  await expect(page.getByRole("switch", { name: "存照" })).toBeChecked();
  await expect(page.locator("[data-key=iso] .exp-value")).toHaveText("100");
  await expect(page.locator("[data-key=shutter] .exp-value")).toHaveText("1/250");
  await expect(page.locator("[data-key=aperture] .exp-value")).toHaveText("—");
  await expect(page.locator("[data-key=aperture]")).toHaveClass(/computed/);
  await expect(page.locator("[data-key=aperture] .role")).toHaveText("計算");
  await expect(page.locator("[data-key=iso] .role")).toHaveText("輸入");
  await expect(page.getByRole("button", { name: "135" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#chips")).toBeHidden();
  await expect(page.locator(".focal-value")).toHaveText("50");
  await expect(page.locator("#caption")).toContainText("135 · 3:2");
  await expect(page.locator("#frame")).toHaveAttribute("data-ratio", "3:2");
  const box = await page.locator("#meter").boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(64);
  expect(box.height).toBeGreaterThanOrEqual(64);
  const preview = await page.locator(".preview").boundingBox();
  const viewport = page.viewportSize();
  expect(preview.height / viewport.height).toBeGreaterThan(0.35);
  expect(preview.height / viewport.height).toBeLessThan(0.62);
});

test("tapping a column moves the computed role and opens only list stops", async ({ page }) => {
  await page.getByRole("button", { name: "把ISO設為計算項" }).click();
  await expect(page.locator("[data-key=iso]")).toHaveClass(/computed/);
  await expect(page.locator("[data-key=iso] .exp-value")).toHaveText("—");
  await expect(page.locator("[data-key=aperture] .exp-value")).toHaveText("F2");
  await expect(page.locator("[data-key=aperture]")).toHaveClass(/input/);

  await page.locator("[data-key=aperture] .exp-value").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "選擇光圈" })).toBeVisible();
  const options = dialog.getByRole("option");
  await expect(options).toHaveCount(APERTURE_LABELS.length);
  await expect(options).toHaveText(APERTURE_LABELS);
  await expect(dialog.locator("input")).toHaveCount(0);
  await dialog.getByRole("option", { name: "F2.8", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("[data-key=aperture] .exp-value")).toHaveText("F2.8");

  await page.locator("[data-key=shutter] .exp-value").click();
  await expect(page.getByRole("heading", { name: "選擇快門" })).toBeVisible();
  const shutterOptions = page.getByRole("option");
  await expect(shutterOptions).toHaveCount(SHUTTER_LABELS.length);
  await expect(shutterOptions).toHaveText(SHUTTER_LABELS);
  await page.getByRole("button", { name: "完成" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByRole("button", { name: "把快門設為計算項" }).click();
  await page.locator("[data-key=iso] .exp-value").click();
  await expect(page.getByRole("option")).toHaveText(ISO_STOPS.map(String));
  await page.getByRole("button", { name: "完成" }).click();
});

test("120 frame chips change the gate and the suggested focal length", async ({ page }) => {
  await page.getByRole("button", { name: "120", exact: true }).click();
  await expect(page.locator("#chips")).toBeVisible();
  await expect(page.getByRole("button", { name: "6×6" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#frame")).toHaveAttribute("data-ratio", "1:1");
  await expect(page.locator("#caption")).toContainText("120 · 6×6 · 1:1");
  await expect(page.locator(".focal-value")).toHaveText("75");

  await page.getByRole("button", { name: "6×7" }).click();
  await expect(page.locator("#frame")).toHaveAttribute("data-ratio", "7:6");
  await expect(page.locator("#caption")).toContainText("6×7 · 7:6");
  await page.getByRole("button", { name: "6×4.5" }).click();
  await expect(page.locator("#frame")).toHaveAttribute("data-ratio", "4:3");
  await page.getByRole("button", { name: "6×9" }).click();
  await expect(page.locator("#frame")).toHaveAttribute("data-ratio", "3:2");
  await expect(page.locator("#caption")).toContainText("120 · 6×9 · 3:2");

  await page.getByRole("button", { name: "135", exact: true }).click();
  await expect(page.locator("#chips")).toBeHidden();
  await expect(page.locator("#frame")).toHaveAttribute("data-ratio", "3:2");
  await expect(page.locator(".focal-value")).toHaveText("50");
});

test("focal length is chosen from the list and resizes the frame", async ({ page }) => {
  await page.getByRole("button", { name: "選擇焦距" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "選擇焦距" })).toBeVisible();
  await expect(dialog.locator("input")).toHaveCount(0);
  await expect(dialog.getByRole("option")).toHaveText(FOCAL_STOPS.map(String));
  await page.screenshot({ path: "/opt/cursor/artifacts/focal-picker.png" });
  await dialog.getByRole("option", { name: "21", exact: true }).click();
  await expect(page.locator(".focal-value")).toHaveText("21");
  await expect(page.locator("#frame")).toHaveAttribute("data-focal", "21");
  const wide = await page.locator("#frame").boundingBox();
  await page.screenshot({ path: "/opt/cursor/artifacts/focal-21mm.png" });

  await page.getByRole("button", { name: "選擇焦距" }).click();
  await page.getByRole("option", { name: "135", exact: true }).click();
  await expect(page.locator(".focal-value")).toHaveText("135");
  const tele = await page.locator("#frame").boundingBox();
  expect(tele.width).toBeLessThan(wide.width - 20);
  await expect(page.locator("#frame")).toHaveAttribute("data-ratio", "3:2");
  await page.screenshot({ path: "/opt/cursor/artifacts/focal-135mm.png" });

  await page.getByRole("button", { name: "120", exact: true }).click();
  await expect(page.locator(".focal-value")).toHaveText("135");
  await page.getByRole("button", { name: "選擇焦距" }).click();
  await page.getByRole("option", { name: "75", exact: true }).click();
  await page.getByRole("button", { name: "135", exact: true }).click();
  await expect(page.locator(".focal-value")).toHaveText("50");
  await expect(page.locator("#frame")).toHaveAttribute("data-focal", "50");
});

test("lock shows exact and nearest, and save toggles the download", async ({ page }) => {
  await page.evaluate(() => window.__filmMeter.setLuminance(227.8125));
  await page.getByRole("button", { name: "測光", exact: true }).click();
  await expect(page.locator("#lock-exact")).toHaveText("F2.7");
  await expect(page.locator("#lock-nearest")).toHaveText("最接近 F2.8");
  await expect(page.locator("#lock-kicker")).toHaveText("鎖定讀數 · 光圈");
  await expect(page.locator("#lock-ev")).toContainText("EV ≈");
  await expect(page.locator("#lock-ev")).toContainText("中央加權");
  await expect(page.locator("#caption")).toHaveText("已鎖定 · 參考幀");
  await expect(page.getByRole("button", { name: "下載參考照" })).toBeVisible();
  await expect(page.locator("[data-key=aperture] .exp-value")).toHaveText("F2.7");
  await expect(page.locator("[data-key=aperture] .exp-sub")).toHaveText("→ F2.8");
  await expect(page.locator("#meter")).toBeHidden();

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "下載參考照" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^film-meter-\d{8}-\d{6}\.jpg$/);

  await page.getByRole("button", { name: "繼續測光" }).click();
  await expect(page.locator("#lock")).toBeHidden();
  await expect(page.locator("[data-key=aperture] .exp-value")).toHaveText("—");
  await expect(page.locator("#meter")).toBeVisible();

  await page.getByRole("switch", { name: "存照" }).click();
  await expect(page.getByRole("switch", { name: "存照" })).not.toBeChecked();
  const exact = await page.evaluate(() => {
    const iso = 100;
    const t = 1 / 250;
    const n = 2.8;
    const k = 12.5;
    return ((n * n) / t) * (k / iso);
  });
  await page.evaluate((luminance) => window.__filmMeter.setLuminance(luminance), exact);
  await page.getByRole("button", { name: "測光", exact: true }).click();
  await expect(page.locator("#lock-exact")).toHaveText("F2.8");
  await expect(page.locator("#lock-nearest")).toBeHidden();
  await expect(page.getByRole("button", { name: "下載參考照" })).toBeHidden();
  await expect(page.locator("#caption")).toHaveText("已鎖定 · 不存照");
  await expect(page.getByRole("button", { name: "繼續測光" })).toBeVisible();
});

test("all three roles lock a reading", async ({ page }) => {
  await page.evaluate(() => window.__filmMeter.setLuminance(90));
  await page.getByRole("button", { name: "把快門設為計算項" }).click();
  await page.locator("[data-key=aperture] .exp-value").click();
  await page.getByRole("option", { name: "F2", exact: true }).click();
  await page.getByRole("button", { name: "測光", exact: true }).click();
  await expect(page.locator("#lock-kicker")).toHaveText("鎖定讀數 · 快門");
  await expect(page.locator("#lock-exact")).toHaveText("1/180");
  await expect(page.locator("#lock-nearest")).toHaveText("最接近 1/250");
  await page.getByRole("button", { name: "繼續測光" }).click();

  await page.getByRole("button", { name: "把ISO設為計算項" }).click();
  await page.evaluate(() => window.__filmMeter.setLuminance(100));
  await page.getByRole("button", { name: "測光", exact: true }).click();
  await expect(page.locator("#lock-kicker")).toHaveText("鎖定讀數 · ISO");
  await expect(page.locator("#lock-exact")).toHaveText("125");
  await expect(page.locator("#lock-nearest")).toHaveText("最接近 100");
});

test("a denied camera still meters", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const reject = () => Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
    if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = reject;
  });
  await page.goto("/");
  await expect(page.locator("#app")).toHaveAttribute("data-camera", "denied");
  await expect(page.getByRole("button", { name: "開啟相機" })).toBeVisible();
  await expect(page.locator("#caption")).toContainText("預覽示意");
  await page.screenshot({ path: "/opt/cursor/artifacts/06-camera-denied.png" });
  await page.evaluate(() => window.__filmMeter.setLuminance(227.8125));
  await page.getByRole("button", { name: "測光", exact: true }).click();
  await expect(page.locator("#lock-exact")).toHaveText("F2.7");
  await context.close();
});

test("screenshots of the five key states", async ({ page }) => {
  const dir = "/opt/cursor/artifacts";
  await page.screenshot({ path: `${dir}/01-metering-135.png` });
  await page.locator("[data-key=shutter] .exp-value").click();
  await expect(page.getByRole("option", { name: "1/250" })).toBeVisible();
  await page.screenshot({ path: `${dir}/04-shutter-picker.png` });
  await page.getByRole("button", { name: "完成" }).click();

  await page.getByRole("button", { name: "120", exact: true }).click();
  await page.screenshot({ path: `${dir}/03-metering-120-6x6.png` });
  await page.getByRole("button", { name: "135", exact: true }).click();

  await page.evaluate(() => window.__filmMeter.setLuminance(227.8125));
  await page.getByRole("button", { name: "測光", exact: true }).click();
  await expect(page.locator("#lock-exact")).toHaveText("F2.7");
  await page.screenshot({ path: `${dir}/02-locked-save-on.png` });
  await page.getByRole("button", { name: "繼續測光" }).click();

  await page.getByRole("switch", { name: "存照" }).click();
  const exact = await page.evaluate(() => ((2.8 * 2.8) / (1 / 250)) * (12.5 / 100));
  await page.evaluate((luminance) => window.__filmMeter.setLuminance(luminance), exact);
  await page.getByRole("button", { name: "測光", exact: true }).click();
  await expect(page.locator("#lock-exact")).toHaveText("F2.8");
  await page.screenshot({ path: `${dir}/05-locked-save-off.png` });
});
