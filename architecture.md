# Seaman Modern のアーキテクチャ

2027-01-01 にコミット `9060a88` を静的に調査した記録です。第1・2節は現行コード、第3節はデモの構成案、第4節は別プロジェクトへの移植案です。サービスの稼働状況や実機での音質・遅延は未検証です。

## 1. 全体構成

```mermaid
flowchart TB
    user(["ユーザー"])
    subgraph browser["ブラウザ / ES Modules"]
        vad["MicVAD / Silero"]
        bus["audio-bus.js"]
        stt["Whisper.cpp WASM"]
        store["ChatStore"]
        prompt["buildMessages"]
        client["Ollama クライアント"]
        stream["StreamingHandler"]
        queue["TtsQueue"]
        play["Web Audio"]
        fallback["SpeechSynthesis"]
        ui["テキスト UI"]
        scene["Three.js / 口パク"]
        memory["Memory Bus / 埋め込み検索"]
        db[("IndexedDB")]
        state[("localStorage / ゲーム状態")]
    end
    ollama["Ollama :11434"]
    voicevox["VOICEVOX :50021"]
    user -->|音声| vad -->|発話終了| bus
    bus -->|16 kHz PCM| stt -->|認識結果| bus
    bus -->|sendMessage| store
    user -->|テキスト| ui --> store
    store -->|検索・保存| memory
    memory <--> db
    memory -->|関連記憶・プロフィール| prompt
    state --> prompt
    store -->|履歴・入力| prompt --> client
    client -->|POST /api/chat| ollama -->|NDJSON| client
    client -->|JSON 行| stream -->|部分回答・文・完了| store
    store -->|部分回答| ui
    store -->|assistantSentence| bus -->|enqueue| queue
    queue -->|合成| voicevox -->|WAV| queue
    queue --> play --> user
    queue -->|起動時の検出失敗| fallback --> user
    queue -->|start / end| bus
    queue -->|boundary / end| scene
    store -->|voiceState| scene
```

### 入力と認識

- [main.js](src/main.js) は起動時に VAD ライブラリと Whisper を準備します。マイクボタンは連続して発話を検出する音声モードの切替です。`?voice=on` では準備完了後に開始を試みます。発話ごとに録音開始・停止する PTT は未実装です。
- [vad.js](src/audio/vad.js) はマイク利用開始時に MicVAD を生成します。vad-web 0.0.22、onnxruntime-web 1.14.0、AudioWorklet、Silero ONNX を CDN から読み込みます。発話判定の閾値は開始 0.60、終了 0.45、最小 3 フレーム、終了猶予 10 フレームです。別の実装で比較するときはフレーム長も揃えます。
- [stt.js](src/audio/stt.js) の `loadModel()` は `assets/wasm/ggml-tiny.bin` を WASM の仮想ファイルシステムへ配置し、初期化済みの認識器を保持します。`transcribe()` は 16 kHz の Float32 PCM を日本語指定で認識します。ログの `total time` を最大30秒待ち、時刻付き行から本文を抽出します。ブラウザの分離状態や SharedArrayBuffer の有無でスレッド数を決めます。

### 履歴とプロンプト

[store.js](src/chat/store.js) は生成中の二重送信を防ぎ、直近最大2組の user / assistant を時系列順に取り出します。現在の入力と生成中の回答、エラー状態のメッセージを除外します。[prompt.js](src/chat/prompt.js) はゲーム状態・関連記憶・プロフィールを system に組み込み、履歴、今回の user の順に並べます。

[memory-bus.js](src/memory/memory-bus.js) は送信前に Transformers.js の `Xenova/multilingual-e5-small` で検索し、回答完了後に保存処理を開始します。[db.js](src/memory/db.js) は IndexedDB で会話と事実を管理します。会話の保存には入力の埋め込みが必要です。記憶が準備できていない場合は空の文脈で続行します。[game.js](src/state/game.js) はゲーム状態を別途 localStorage に保存します。

### 回答の受信から再生まで

1. [env.js](config/env.js) の既定モデルは ELYZA 8B です。ローカルの接続先は Ollama が 11434、VOICEVOX が 50021 です。デプロイ時は同一ホストの経路を使います。起動時のウォームアップは `stream: false`、`num_predict: 1` です。
2. [ollama.js](src/chat/ollama.js) は通常会話で `stream: true` を指定します。Fetch の受信断片を TextDecoderStream で復号し、改行まで未完成の JSON を保持します。AbortController の signal で中断できます。
3. [streaming.js](src/chat/streaming.js) は `message.content` を画面用に逐次通知します。句点・全角感嘆符・全角疑問符・改行で文を確定し、完了時に残りを送ります。ChatStore は `assistantChunk`、`assistantSentence`、`assistantDone` を発行します。
4. [tts.js](src/audio/tts.js) は VOICEVOX が使用可能なら、文の追加時に合成を始め、合成結果の Promise をキューに保持します。再生は追加順で、Web Audio の終了通知で次へ進みます。[voicevox.js](src/audio/voicevox.js) は `GET /speakers` で検出し、`POST /audio_query` と `POST /synthesis` で WAV を取得します。
5. 起動時の検出に失敗すると SpeechSynthesis を選びます。個々の VOICEVOX 合成失敗時はその文を飛ばす経路があります。[lip-sync.js](src/scene/lip-sync.js) が口を開く契機となる `boundary` は SpeechSynthesis 経路でのみ発行されます。VOICEVOX の音素同期はこの経路にはありません。

## 2. 音声会話の状態遷移

[Audio Bus](src/audio/audio-bus.js) が制御する音声モードの主な経路です。状態名は ChatStore の表示用の値です。実際の VAD の稼働状態や進行中の HTTP 要求とは別に管理されています。

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> listening: マイク ON
    listening --> transcribing: 発話終了
    transcribing --> listening: 空結果または認識失敗
    transcribing --> thinking: userMessage
    thinking --> speaking: 再生開始
    thinking --> listening: エラーまたは再生なしで完了
    speaking --> idle: キューが空
    idle --> listening: 300ms 後も音声モード ON
    listening --> idle: マイク OFF
```

- 認識中の重複発話を抑止し、文の受信時に VAD を一時停止します。キュー終了後は 300ms 待ってから VAD を再開します。マイク OFF では VAD を破棄し、キューを消去してチャット中断を要求し、状態を idle に戻します。
- 音声モード中のチャットエラーではキューを消し、表示を listening にします。この経路で VAD が必ず再開するか、文間でキューが一時的に空になった際に再生と入力が重ならないかは要検証です。
- 発話終了イベント、認識完了、初回回答チャンク、TTS 開始を計測します。認識完了から初回チャンクまでには記憶検索などが含まれます。VOICEVOX の開始通知は再生命令の直前で、実際に音が聞こえた時刻は未計測です。

## 3. デモ環境 (AWS EC2 / Phase 6)

```mermaid
flowchart LR
    judge(["審査員のブラウザ<br/>STT・RAG・3D はここで実行"])
    subgraph ec2["EC2 (g4dn.xlarge / g5.xlarge)"]
        nginx["Nginx<br/>HTTPS・Basic 認証<br/>COOP/COEP"]
        static["静的ファイル<br/>HTML / JS / WASM / GLB"]
        ollama["Ollama"]
        voicevox["VOICEVOX Engine"]
    end
    judge -- HTTPS 443 --> nginx
    nginx -- "/" --> static
    nginx -- "/api/" --> ollama
    nginx -- "/voicevox/" --> voicevox
```

## 4. Local Voice AI Engine への流用判定

比較時点の Python エンジンは Phase 1C まで実装済みです。以下の Phase は Python 側の工程です。「直接流用」は通信上のデータ形式、「Pythonへの移植」は処理手順の書き直し、「設計のみ流用」は責務や制御方針の継承、「新規実装」は別の実行基盤や要件への対応を指します。

| 機能・参照元 | 判定 | Python 側の方針と課題 |
|---|---|---|
| マイク入力・PTT / main.js、vad.js | 新規実装 | 1F。録音開始・停止、権限拒否、最大録音時間、機器解放を実装し、再生中は録音しない。 |
| VAD / vad.js、audio-bus.js | 設計のみ流用 | 2。開始・終了通知と再開猶予を参考にする。ローカルモデルを使い、短い相づちと自己音声で閾値を再評価する。 |
| STT / stt.js | 設計のみ流用 | 1C。認識器の境界と計測を参考にする。既存の HaasSTT はファイルを Swift CLI に渡し、stdout と stderr を分離する。WASM ログ解析は不要。 |
| メッセージ形式 / prompt.js | 直接流用 | 1D。role と content の組、system → 履歴 → 今回の user の順を共通化する。 |
| Ollama / ollama.js、env.js | Pythonへの移植 | 1D。初期は一括応答、Nemotron で think=false。ループバック限定、期限、空回答、出力打ち切りを検証する。起動時の自動ロードは引き継がない。 |
| LM Studio | 新規実装 | 1D。OpenAI 互換 API を別アダプターにし、認証情報と応答形式の差を内部に閉じ込める。 |
| NDJSON・文分割 / ollama.js、streaming.js | Pythonへの移植 | 2。不正 JSON、終了通知の欠落、最終行の本文、連続句読点、長い無句読点文をテストする。推論過程は読ませない。 |
| macOS 合成・再生 | 新規実装 | 1E。say と afplay を候補に日本語音声のオフライン利用、停止、一時ファイル解放を確認する。 |
| VOICEVOX・再生キュー / voicevox.js、tts.js | Pythonへの移植 | 2。先行合成と順次再生を維持し、合成並列数と待ち行列に上限を設ける。取消後の合成結果はターン ID で破棄する。 |
| 状態遷移 / audio-bus.js、store.js、tts.js | 設計のみ流用 | 1F。状態更新を会話制御に集約し、生成・合成・再生を区別する。停止後に遅れて届く認識結果を送信しない。 |
| 短期履歴・プロンプト / store.js、prompt.js | Pythonへの移植 | 1D。正常完了したペアだけを確定し、上限とリセットを設ける。人格は TOML から読み、ゲーム固有の文面と状態は移さない。 |
| 永続記憶 / memory-bus.js、db.js | 設計のみ流用 | 4。検索と保存を分離し、保存は利用者が選択する。Phase 1 はメモリ内の会話履歴に限定する。 |
