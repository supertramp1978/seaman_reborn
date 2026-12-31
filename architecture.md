# アーキテクチャ図

凡例: 実線 = 実装済み・移行中の経路、点線 = 今後のフェーズ(Phase 3 以降)

## 1. 全体構成

```mermaid
flowchart TB
    user(["ユーザー"])

    subgraph browser["ブラウザ (Vanilla JS / ES Modules)"]
        direction TB
        vad["VAD<br/>発話区間の検出"]
        stt["STT<br/>Whisper.cpp WASM"]
        store["ChatStore<br/>(Observer)"]
        prompt["プロンプト構築"]
        stream["文単位ストリーミング"]
        tts["TTS ラッパー<br/>speak(text, emotion)"]
        ui["テキスト UI"]
        scene["3D 水槽 (Three.js)<br/>遊泳・口パク・タッチ反応"]
        rag["RAG<br/>multilingual-e5-small<br/>+ コサイン類似度"]
        state[("localStorage<br/>ゲーム状態")]
    end

    ollama["Ollama :11434<br/>ELYZA-JP 8B"]
    voicevox["VOICEVOX Engine :50021<br/>(Web Speech API から移行)"]

    user -- 音声 --> vad --> stt --> store
    user -- テキスト --> ui --> store
    store --> prompt
    state --> prompt
    prompt -- "/api/chat" --> ollama
    ollama -- NDJSON --> stream --> store
    store --> ui
    store --> tts
    tts -- HTTP --> voicevox
    voicevox -- WAV --> tts
    tts -- 音声 --> user

    user -. マウス .-> scene
    tts -. 口パク同期 .-> scene
    store -. 会話を保存 .-> rag
    rag -. 関連する記憶 .-> prompt
```

## 2. 音声会話の状態遷移

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> listening: マイク ON
    listening --> transcribing: 発話終了
    transcribing --> listening: 認識結果が空
    transcribing --> thinking: 認識成功
    thinking --> speaking: 最初の文を再生
    speaking --> listening: 再生終了 + 200〜500ms
    listening --> idle: マイク OFF
```

どの状態でも、マイク OFF またはエラーで `idle` に戻ります。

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
