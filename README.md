# Film Camera light meter

菲林測光。給菲林相機用的網頁測光表：中央加權、兩項求第三項。正式名稱 **Film Camera light meter**。介面為繁體中文。

靜態網站，無建置步驟。線上：<https://ok556999.github.io/camera_meter/>

## 使用

用手機瀏覽器開啟上面的網址（相機需要 HTTPS）。桌面可開本機檔案伺服器：

```bash
python3 -m http.server 4173
```

然後開 <http://127.0.0.1:4173/>。

- 預設 ISO 與快門是輸入，光圈是計算。點欄位右上角的「輸入」可把那一欄改成計算項，永遠維持兩項輸入、一項計算。
- ISO、快門、光圈只從已確認擋位選，不能自由輸入。
- 菲林只有 135 與 120。120 再選 6×4.5、6×6、6×7、6×9，畫幅線跟著變。焦距可輸入，135 建議 50mm、120 建議 80mm。
- 「測光」鎖定讀數。算出的值若不在清單上，同時顯示精確值與最接近擋。
- 「存照」預設開。鎖定後可下載或透過 Web Share 分享參考照，不寫入系統相簿。關掉則只留讀數。拒絕相機時仍可測光。

曝光公式（ISO 2720，K = 12.5）：

```text
N² / t = L · S / K
EV = log₂(N² / t)
```

## 測試

```bash
node --test tests/exposure.test.js
npm install
npx playwright install chromium
npm run test:ui
```

瀏覽器測試用 Chromium 的假相機（`--use-fake-device-for-media-stream`）。CI 沒有真實鏡頭；見 `tests/ui.spec.js`。單元測試不碰相機，只驗證求解、擋位與畫幅。

## 已知限制

- **iOS Safari**：相機要 HTTPS，常常還要使用者點一下才會授權。沒有可靠的 ISO／快門中繼資料，讀數會走估計路徑。下載未必進「照片」；分享走 Web Share。本頁不宣稱寫入系統相簿。
- **HTTPS**：`getUserMedia` 只在安全來源可用（GitHub Pages 與 localhost 可以）。
- **桌面**：用網頁鏡頭。沒有鏡頭、或拒絕權限時，預覽改為示意圖，測光與計算仍然可用。
- **準確度**：這是反射式中央加權，不是入射式、閃光或色溫表。瀏覽器若沒提供相機曝光（ISO、快門、光圈），像素會被自動曝光拉近中灰，絕對亮度無法還原；此時把中灰對到 ISO 100 的 EV 11，只作估計。相機沒報光圈時假設 f/1.8。參考照的視角在瀏覽器沒報水平視角時假設 65°。不同手機的偏差要自己用測光表對過。
- 第一版沒有廣告、內購、點測光、曝光補償或已存讀數清單。

## 部署

GitHub Pages 由 `main` 分支根目錄發布（legacy branch source，`/`）。資源路徑都是相對的，所以專案站 `/camera_meter/` 可以載入。
