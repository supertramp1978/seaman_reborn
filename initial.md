# 初回アクセス処理フロー調査メモ

## 問題

初回アクセス時のみ、メインゲーム画面で `#input-form` の Event Listener が機能しない。
2回目以降（`seaman_visited` が localStorage に存在する状態）は正常に動作する。

---

## コンソールエラーの解釈

`initial-console-error.log` に記録された各メッセージの意味：

| メッセージ | 種別 | 意味 |
|------------|------|------|
| `[whisper-err] whisper_init_*` (stt.js:51) | **正常な出力** | Whisper.cpp が C++ 内部で stderr に出力するログ。`printErr` ハンドラ経由で `console.warn` になるだけ。JavaScript エラーではない |
| `whisper_backend_init_gpu: no GPU found` | **正常な動作** | WASM 環境では GPU 不使用。CPU にフォールバックする仕様 |
| `[se] loadBuffer(narration) failed: Unable to decode audio data` | 音声ファイル欠損 | `narration_title.wav` が存在しないか壊れている（VOICEVOX 生成ファイルで gitignore 対象）。エラーは `se.js` 内部で catch 済みのため処理はブロックされない |
| `[scene] mouth_open MorphTarget not found` | 警告のみ | 3D モデルの MorphTarget 欠損。リップシンクが無効になるだけ |
| `transformers@3:1 dtype not specified` | 情報のみ | embedder（multilingual-e5-small）のロード開始時の警告 |

---

## 初回・2回目の処理フロー比較

### 共通フロー（どちらも同じ）

```
main() 起動
  ↓
formEl.addEventListener("submit", ...) ← イベントリスナー登録
inputEl.addEventListener("keydown", ...)
  ↓
showTitleScreen() [await]
  → ユーザーが「S T A R T」クリック
  → _showOpeningRoll()
      → narration_title.wav ロード試行 → 失敗（catch済み、処理継続）
      → テキストスクロール or クリックで終了
  → タイトル画面フェードアウト（650ms）→ hidden=true → resolve()
  ↓
showIntroScreen() [Promise開始、await しない]
_warmupOllama() [バックグラウンド fetch]
preloadPromise [IIFE、await しない] ←── 並行開始
  ├ initAudioBus() → loadVadLib()
  ├ loadSTT() → Whisper WASM + ggml-tiny.bin(77MB) ロード + Module.init()
  ├ loadSceneModel() → 3D モデルロード
  ├ loadEmbedder() → multilingual-e5-small ロード ← 初回はHugging Faceからダウンロード
  └ initMemoryBus() → IndexedDB 初期化
```

---

### 初回アクセス（`seaman_visited` なし）

```
... [共通フロー] ...
  ↓
ユーザーが「は じ め る」クリック（index.html:477）
  → se.loadBuffer('bubble', ...) [await]
  → screenEl.classList.add('fade-out')
  → setTimeout(600ms) → screenEl.hidden = true → introPromise.resolve()
  ↓
await introPromise ← 解決
  ↓
await preloadPromise ← ここで長時間ブロック（embedder DL など）
                        .app は opacity:0 のまま
  ↓ 完了後
isFirstVisit = true
initStatus()
【resume screen なし】
document.querySelector('.app').style.opacity = '1'  ← ゲーム画面表示
  ↓
se.loadBuffer('water_change', ...)
se.loadBuffer('feed', ...)
initStatusPanel()
renderStatus()
await initStaticVoice() ← VOICE_MANIFEST の全WAVをロード試行
triggerVoiceEvent('game_start', { force: true })
micBtn.addEventListener('click', ...)
  ↓
【ゲーム開始】← この時点で #input-form のEvent Listenerが機能しない（初回のみ）
```

---

### 2回目以降（`seaman_visited` あり）

```
... [共通フロー] ...
  ↓
ユーザーが「は じ め る」クリック（index.html:477）
  → （初回と同じフロー）
  → introPromise.resolve()
  ↓
await introPromise ← 解決
  ↓
await preloadPromise ← embedder はキャッシュ済みのため高速
  ↓ 完了後
isFirstVisit = false
initStatus()
【showResumeScreen()】[await]  ← 再開画面表示（index.html:482）
  → 各ステータス値を DOM に反映
  → screenEl.hidden = false → tick(50ms) → classList.add('visible')
  → ユーザーが「つ づ き か ら」クリック（index.html:512）
  → classList.add('fade-out') → setTimeout(500ms) → hidden=true → resolve()
  ↓
document.querySelector('.app').style.opacity = '1'  ← ゲーム画面表示
  ↓
（以下初回と同じ）
  ↓
【ゲーム開始】← #input-form のEvent Listenerは正常動作
```

---

## 両フローの差異一覧

| 項目 | 初回 | 2回目以降 |
|------|------|-----------|
| `isFirstVisit` | `true` | `false` |
| resume screen | なし | あり（ユーザークリック待ち） |
| embedder ロード | HuggingFace からDL（低速） | ブラウザキャッシュ（高速） |
| `triggerVoiceEvent` | `game_start` | `game_resume` |
| `.app` opacity:1 設定のタイミング | preload完了直後 | resume screen の「つづきから」クリック後 |
| ユーザーの最後のインタラクション | イントロ「はじめる」（introPromise前） | 再開画面「つづきから」（opacity:1直前） |

---

## 重要な非同期処理

### TtsQueue.#detectBackend()（tts.js モジュールロード時に即時起動）

```javascript
// TtsQueue コンストラクタで呼ばれる（await なし）
async #detectBackend() {
    const ok = await checkVoicevox();  // /voicevox/speakers に fetch
    if (!ok) {
        chatStore.emit("error", { id: null, error: { kind: "voicevox_unavailable" } });
        // → setUiBusy(false) が呼ばれるが inputEl はもともと enabled なので実害なし
    }
    this.#ready = true;
}
```

- main() 実行前にバックグラウンドで走る
- VOICEVOX が 403 を返す場合、`chatStore.emit("error")` が発火
- `setUiBusy(false)` → `inputEl.disabled = false`（もともと false なので副作用なし）

### chatStore.sendMessage() の isStreaming チェック

```javascript
async sendMessage(userText) {
    if (!text || this.#isStreaming) return;  // ← isStreaming=true なら即 return

    this.#isStreaming = true;
    const { memories, ... } = await memoryBus.prepareContext(text);
    // ↑ この await 中に #isStreaming = true のまま
    this.emit('userMessage', ...);  // ← ここで setUiBusy(true) が発火
    ...
    // finally で #isStreaming = false, emit('thinking')
}
```

- `isStreaming` が `true` のまま固着すると、フォーム submit は silent に無効化される
- `userMessage` イベントが emit されない場合、`setUiBusy(true)` は発火しない
- 初回アクセス時に `prepareContext()` がハングした場合、`#isStreaming = true` のまま固着する可能性

---

## 未確定の疑問点

1. **`formEl.addEventListener("submit", ...)` は実際に DevTools で確認できるか？**
   → Elements パネル → `#input-form` → Event Listeners タブで "submit" の有無を確認

2. **`chatStore.isStreaming()` は true か？**
   → Console で `window.chatStore.isStreaming()` を実行

3. **`inputEl.disabled` は true か？**
   → Console で `document.getElementById('input').disabled` を実行

4. **`#detectBackend()` の完了タイミングが初回と2回目で異なるか？**
   → VOICEVOX 403 の状況により変わる

---

## DevTools 確認手順（初回アクセス再現時）

ゲーム画面が表示されたらコンソールで以下を実行：

```javascript
// 1. input の disabled 状態
document.getElementById('input').disabled

// 2. chatStore の streaming 状態
window.chatStore.isStreaming()

// 3. フォーム submit を手動発火して動作確認
document.getElementById('input').value = 'テスト';
document.getElementById('input-form').dispatchEvent(
  new Event('submit', { bubbles: true, cancelable: true })
);
```
