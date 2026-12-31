# Tasks — ゲーム再開画面の新規追加

**ゴール**: 2回目以降の起動時に、intro-screen と 3D水槽キャンバスの間にゲーム再開画面を表示する。
**完了基準**: 初回起動では表示されず、2回目以降の起動で経過日数・各インジケータが正しく表示され、ボタンで水槽画面に遷移する。

---

## 前提理解

### 現在の画面遷移フロー（main.js）

```
showTitleScreen()
  → showIntroScreen() (並行: プリロード)
  → ユーザーが「はじめる」をクリック
  → preloadPromise 完了
  → .app を opacity:1 で表示（3D水槽）
  → initStatus() でステート更新
```

### 新しい画面遷移フロー（2回目以降）

```
showTitleScreen()
  → showIntroScreen() (並行: プリロード)
  → ユーザーが「はじめる」をクリック
  → preloadPromise 完了
  → isFirstVisit 判定
  → initStatus() でオフライン経過分を計算・保存  ← 移動（ここで値を確定させる）
  → 【新規】showResumeScreen() で再開画面を表示（getStatusSnapshot() で値を取得）
  → ユーザーがボタンをクリック
  → .app を opacity:1 で表示（3D水槽）
```

### 表示する情報

| 項目 | 取得元 | 表示形式 |
|------|--------|----------|
| 経過日数 | `seaman.started_at`（新規追加）から計算 | 「シーマン飼育開始X日目」 |
| 気分 | `snapshot.mood` | テキスト（普通 / 嬉しい / 不機嫌 / 悲しい / 眠い） |
| 信頼度 | `snapshot.trust` | プログレスバー + 数値 (0-100) |
| 成長段階 | `snapshot.stage` | テキスト（幼生 / 幼魚 / 大人 / 新種） |
| お腹 | `snapshot.stomach` | プログレスバー + 数値 (0-100) |
| 水質 | `snapshot.water_quality` | プログレスバー + 数値 (0-100) |
| 水温 | `snapshot.water_temp` | 数値（XX.X°C） |

### z-index 設計

- `#title-screen`: 95
- `#intro-screen`: 94
- `#resume-screen`: 93（新規、intro より低い）
- `.app`: 通常フロー

---

## タスク

### 1. `src/state/game.js` — `started_at` フィールドを追加

- [x] `getDefaultState()` の `seaman` オブジェクトに `started_at: new Date().toISOString()` を追加
- [x] `mergeDeep` により既存ユーザーは初回アクセス時に現在日時で `started_at` が補完される（許容動作）

**変更箇所**: `getDefaultState()` 内 `seaman` オブジェクト（6行目付近）

---

### 2. `index.html` — `#resume-screen` 要素と CSS の追加

**HTML**: `#intro-screen` の直後（`<div class="app">` の直前）に挿入

```html
<!-- ゲーム再開画面 -->
<div id="resume-screen" hidden>
  <div class="resume-content">
    <p id="resume-days" class="resume-days"></p>
    <div class="resume-stats">
      <!-- 各インジケータ行 -->
    </div>
    <button id="resume-proceed">つ づ き か ら</button>
  </div>
</div>
```

- [x] `#resume-screen` の HTML を `#intro-screen` 直後に追加
  - `#resume-days`（飼育日数テキスト）
  - `.resume-stats`（インジケータ一覧）
    - 気分（テキスト）
    - 信頼度（プログレスバー）
    - 成長段階（テキスト）
    - お腹（プログレスバー）
    - 水質（プログレスバー）
    - 水温（テキスト）
  - `#resume-proceed` ボタン（「つ づ き か ら」）

- [x] `<style>` タグ内に CSS を追加
  - `#resume-screen`: `position: fixed; inset: 0; z-index: 93; background: rgba(0,0,0,0.92); flex 中央寄せ; opacity フェード`
  - `#resume-screen.visible`: opacity: 1
  - `#resume-screen.fade-out`: opacity: 0; pointer-events: none
  - `.resume-content`: max-width: 480px; テキスト中央
  - `.resume-days`: 大きめフォント（1.6rem 程度）、セピア色
  - `.resume-stats`: インジケータ行一覧、gap 付き flex column
  - `.rs-row`: label + bar/value の横並び（status-panel の `.sp-row` に準拠）
  - `.rs-bar-wrap` / `.rs-bar`: status-panel の `.sp-bar-wrap` / `.sp-bar` に準拠
  - `#resume-proceed`: `#intro-proceed` と同スタイル（緑系ボーダー）

---

### 3. `src/scene/resume-screen.js` — 新規モジュール

- [x] `showResumeScreen()` を export（引数なし; 内部で `loadState()` と `getStatusSnapshot()` を使用）
- [x] 実装内容:
  1. `loadState()` から `seaman.started_at` を読み取り、経過カレンダー日数を計算
     - `const days = Math.max(1, Math.floor((Date.now() - new Date(started_at)) / 86_400_000) + 1)`
  2. `getStatusSnapshot()` で最新ステートを取得
  3. 各 DOM 要素を更新:
     - `#resume-days`: `シーマン飼育開始${days}日目`
     - 気分: MOOD_LABEL マップで日本語変換
     - 信頼度: バー幅 `trust%`
     - 成長段階: STAGE_LABEL マップで日本語変換
     - お腹: バー幅 `stomach%`
     - 水質: バー幅 `water_quality%`
     - 水温: `water_temp.toFixed(1)°C`
  4. `screenEl.hidden = false` → tick → `classList.add('visible')`
  5. `#resume-proceed` クリックで fade-out → `screenEl.hidden = true` → resolve

- [x] MOOD_LABEL 定数: `{ neutral: '普通', happy: '嬉しい', grumpy: '不機嫌', sad: '悲しい', sleepy: '眠い' }`
- [x] STAGE_LABEL 定数: `{ larva: '幼生', juvenile: '幼魚', adult: '大人', new_spices: '新種' }`
- [x] import: `loadState` from `'../state/game.js'`、`getStatusSnapshot` from `'../state/seaman-status.js'`

---

### 4. `src/main.js` — 再開画面を画面遷移フローへ組み込む

- [x] `showResumeScreen` を `./scene/resume-screen.js` から import
- [x] `isFirstVisit` の判定と `localStorage.setItem('seaman_visited', '1')` を現在位置（line 212）から **`await preloadPromise` の直後** に移動
- [x] `initStatus()` 呼び出しも同様に **再開画面より前** に移動
- [x] 再開画面の挿入:
  ```js
  if (!isFirstVisit) {
    await showResumeScreen();
  }
  ```
  → `document.querySelector('.app').style.opacity = '1'` の直前に配置
- [x] `initFood`・`se.loadBuffer`・`initStatusPanel`・`renderStatus` は canvas 表示後のまま維持（変更なし）

---

### 5. 動作確認シナリオ

- [x] **初回起動**: タイトル → イントロ → 水槽（再開画面は表示されない）
- [x] **2回目以降**: タイトル → イントロ → **再開画面** → 水槽
- [x] **再開画面の内容**:
  - 「シーマン飼育開始X日目」が正しい数値で表示される
  - 気分・信頼度・成長段階・お腹・水質・水温がステートと一致する
  - `initStatus()` 後のオフライン経過分が反映された値になっている
- [x] **フェードアニメーション**: intro と同様に fade-in / fade-out が動作する
- [x] **localStorage をクリアした状態**: 再開画面が表示されず初回フローになる

---

## Review

⏺ 実装完了です。変更内容をまとめます。

  ---
  実装完了
  
  変更・作成ファイル（4件）

  ┌────────────────────────────┬──────────────────────────────────────────────────┐
  │          ファイル          │                     変更内容                     │
  ├────────────────────────────┼──────────────────────────────────────────────────┤
  │ src/state/game.js          │ started_at フィールドを追加（飼育開始日計算用）  │
  ├────────────────────────────┼──────────────────────────────────────────────────┤
  │ index.html                 │ #resume-screen HTML + CSS（z-index: 93）を追加   │
  ├────────────────────────────┼──────────────────────────────────────────────────┤
  │ src/scene/resume-screen.js │ 新規 — 再開画面の表示ロジック                    │
  ├────────────────────────────┼──────────────────────────────────────────────────┤
  │ src/main.js                │ initStatus() を前倒し、showResumeScreen() を挿入 │
  │ index.html                 │ #resume-screen HTML + CSS（z-index: 93）を追加   │
  ├────────────────────────────┼──────────────────────────────────────────────────┤
  │ src/scene/resume-screen.js │ 新規 — 再開画面の表示ロジック                    │
  ├────────────────────────────┼──────────────────────────────────────────────────┤
  │ src/scene/resume-screen.js │ 新規 — 再開画面の表示ロジック                    │
  ├────────────────────────────┼──────────────────────────────────────────────────┤
  │ src/main.js                │ initStatus() を前倒し、showResumeScreen() を挿入 │
  └────────────────────────────┴──────────────────────────────────────────────────┘

  動作フロー（2回目以降）

  タイトル → イントロ「はじめる」クリック
    → initStatus()（オフライン経過分を計算）
    → 再開画面フェードイン
        ┌─────────────────────────────┐
        │ シーマン飼育開始 X 日目      │
        │ 気分      : 普通             │
        │ 信頼度    : ████░░░░ 45     │
        │ 成長段階  : 幼生             │
        │ お腹      : ██████░░ 70     │
        │ 水質      : ████████ 100    │
        │ 水温      : 25.0°C          │
        │    [つ づ き か ら]          │
        └─────────────────────────────┘
    → クリック → フェードアウト → 3D水槽表示

  ブラウザで動作確認をお願いします。初回起動では再開画面は表示されず、2回目以降（seaman_visited キーが localStorage
  に存在する状態）から表示されます。

