# Lumo 網頁簡報（Apple 發表會風格，three.js + GSAP）

## 怎麼開
解壓縮後直接雙擊 `index.html`，用 Chrome 或 Edge 開啟。不需要網路，也不用架伺服器。按 F 進全螢幕。
檔案約 25 MB，第一次載入要等幾秒，畫面中央會顯示「Lumo 載入中…」。

## 這一版
- 18 頁，頁序照「內容.pdf」，細節參考「技術分析報告.pdf」。
- 風格參考 Apple 官網與發表會：
  - 產品頁用黑底、大字、漸層標題，檯燈單獨打光。
  - 資訊頁用淺灰底與白色圓角卡片（便當格）。
  - 情境頁用書房場景。
- 3D 檯燈每頁換姿勢與運鏡，黑底、淺色、書房三種場景之間會淡入淡出切換。
- 最後一頁可以用滑鼠拖曳自由旋轉視角，滾輪縮放。

## 操作
- 下一頁：→、↓、空白鍵、Enter、PageDown，或右下角 ›
- 上一頁：←、↑、PageUp，或右下角 ‹
- 第一頁／最後一頁：Home／End
- 網址後面加 `#7` 會直接跳到第 7 頁
- 第 1 頁：按「觀看影片」或按 V，會全螢幕播放 `video/lumo_ad.mp4`，按 Esc 關閉
- 第 7 頁：點底座旋轉、肩、肘、燈頭俯仰、燈頭左右，示範五個關節
- 第 7_1 頁（硬體演示）：樹莓派（專案內 STEP 模型轉檔）以一條整合線接到檯燈底座，線上有資料脈衝流向檯燈；「全軸巡檢」依序驅動五個關節，也可單獨點各關節、360° 自動旋轉、拖曳環景
- 第 1、4、7 頁：檯燈旁也放樹莓派並以整合線連接（各頁位置在 `src/rig.js` 的 `LAYOUTS`）
- 第 9、10 頁：樹莓派放在桌面後緣、檯燈後方，以同一條整合線接檯燈；發光的資料線從樹莓派連到放在桌子右後方地上的 Home Lab NAS（Home Assistant + Mosquitto Broker），NAS 模型在 `src/nas.js`
- 第 12 頁：點「示範：光跟著滑鼠走」，檯燈會跟著游標轉頭
- 第 14、15 頁：點撒嬌、頑皮、傲嬌、媽媽、得力助手，檯燈會演出對應個性

## 要自己補的
- 第 1 頁的組別（「第 ＿ 組」）
- 第 18 頁的分工表
- 影片：命名為 `lumo_ad.mp4`，放進 `video/` 資料夾

## 改內容
- 文字都在 `index.html`，每一頁是一個 `<section class="slide">`。
- `data-env`：場景，可填 dark（黑底）、light（淺色）、room（書房）。
- `data-three="off"`：這頁不顯示 3D。
- `data-shot`：運鏡，定義在 `src/main.js` 的 `SHOTS`。
- `data-lamp`：檯燈姿勢與燈光，例如 `pose:work light:0.8 eyes:1` 或 `act:wake`
  - pose：sleep、look_up、work、near、face_cam、hero、curious
  - act：wake、focus、modes、nuzzle、playful、tsundere、mom、helper、nod、sleep、follow

## 檔案
- `assets/deck.js`：3D 場景與動畫（原始碼在 `src/`，用 esbuild 打包）
- `assets/lumo_glb.js`、`assets/lumo_set.js`：檯燈與書房場景模型，轉成 JS 內嵌，才能直接雙擊開啟
- `assets/lumo.glb`、`assets/set.glb`：同樣的模型，GLB 格式
- `assets/rpi4.glb`、`assets/rpi_glb.js`：樹莓派模型（由 `raspberry-pi-4-model-b-1.snapshot.3/` 的 STEP 轉檔並減面），場景與連線在 `src/rig.js`
- `src/build_set_blender.py`：把書房、電腦桌、筆記本、筆四個 USDZ 組成場景的 Blender 腳本
- 重新打包：先 `npm i three gsap esbuild`，再執行 `npx esbuild src/main.js --bundle --format=iife --minify --outfile=assets/deck.js`
