# Seaman Modern

ドリームキャストの『シーマン』に着想を得た、ブラウザで話せる人面魚の育成アプリです。声で話しかけると、皮肉屋のクリーチャーがローカル LLM で考えて声で返します。社内の自主制作ゲームコンテスト向けに開発しています。

キャラクターの造形はオリジナルです(『シーマン』はセガの商標です)。

## 状況

2027-01-01 にコミット `9060a88` のソースを確認しました。「実装あり」は呼び出し経路を確認した範囲を示します。今回の調査ではブラウザ実行やデプロイの検証は行っていません。

| フェーズ | 内容 | 状態 |
|---|---|---|
| 1 | テキスト会話 | 完了 |
| 2 | 音声入出力 | 実装あり。VAD・Whisper・VOICEVOX とブラウザ音声合成 |
| 3 | 3D 水槽・口パク・タッチ反応 | 実装あり。口パクの挙動は音声合成方式に依存 |
| 4 | RAG による長期記憶 | 実装あり。IndexedDB に会話・埋め込み・抽出した事実を保存 |
| 5 | QLoRA による性格の調整 | 未着手 |
| 6 | EC2 デプロイ・デモ調整 | 構成・スクリプトあり。稼働状況は未確認 |

## アーキテクチャ

マイクを ON にすると、発話の終わりを自動検出してブラウザ内で文字起こしします。テキスト入力も同じ会話処理に合流します。Ollama の回答は届いた部分から画面に表示し、文が確定するたびに音声合成を始めます。先に合成した音声も、発話順に再生します。

[音声経路と状態遷移](architecture.md) に加え、[Local Voice AI Engine への流用判定](architecture.md#4-local-voice-ai-engine-への流用判定) をまとめています。Python エンジンとの接続は将来の検討事項です。

## 技術スタック

| 役割 | 技術 |
|---|---|
| フロントエンド | HTML / CSS / Vanilla JS (ES Modules) |
| LLM | Ollama + `dsasai/llama3-elyza-jp-8b:latest`（既定） |
| 音声認識 | Silero VAD（vad-web） + Whisper.cpp（WASM、ggml-tiny、日本語） |
| 音声合成 | VOICEVOX Engine + Web Audio API。起動時の検出に失敗すると SpeechSynthesis を使用 |
| 3D | Three.js。モデルは Meshy.ai → Blender → glTF |
| 記憶 | Transformers.js (`multilingual-e5-small`) + コサイン類似度 |
| 学習 | Unsloth(試作は unsloth-mlx) |

アプリ本体のロジックはブラウザで動きます。会話には Ollama が必要です。VOICEVOX を使う場合はページを開く前に Engine を起動してください。

### 通信と保存に関する注意

- 起動時に Ollama へ短い推論リクエストを送り、モデルの読み込みを促します。
- VAD は CDN からライブラリとモデルを取得し、記憶モデルも初回にダウンロードされる場合があります。ブラウザ音声も端末内の音声に限定されません。完全オフライン動作は保証されません。
- 会話とプロフィール情報は IndexedDB、ゲーム状態は localStorage に残ります。`?memory=skip` で起動すると記憶モデルと記憶 DB の初期化を省略できます。既存データは残り、ゲーム状態の保存は続きます。
- デバッグ出力に認識本文や回答の一部が含まれます。コンソールログを共有する前に内容を確認してください。

## ローカルでの起動

前提: Node.js、Ollama、Chrome または Edge（VOICEVOX は任意）。Whisper のモデルと WASM は `assets/wasm/` に配置します。

```bash
# 1. LLM(Ollama が起動済みなら一度終了してから)
OLLAMA_ORIGINS="http://localhost:*" ollama serve

# 2. モデル(未取得の場合)
ollama pull dsasai/llama3-elyza-jp-8b

# 3. VOICEVOX を起動(Engine は :50021)

# 4. アプリ(別ターミナル)
node scripts/dev-server.js
```

ブラウザで http://localhost:8181 を開きます。`python3 -m http.server` では Whisper WASM に必要な COOP / COEP ヘッダーが付きません。

## デプロイ(予定)

EC2 の GPU インスタンスに Nginx、Ollama、VOICEVOX Engine を置きます。Bedrock は使いません。

- **HTTPS が必須です。** HTTP の外部 URL ではブラウザがマイクを許可しません。
- Ollama と VOICEVOX のポートは公開せず、Nginx 経由にします。
- Basic 認証または IP 制限をかけます。

## 設計の原則

- RAG は事実と記憶、ファインチューニングは口調と性格を担当する
- 情報を開示する条件は LLM に任せず、アプリ側のコードで判定する
- 性格指示は地の文と few-shot で書き、振る舞いのルールに例文を直接書かない
- TTS の再生キューが空になった後は 300ms 待ってから VAD を再開する(自己ループ防止)
- 開発用の文書・プロンプトは英語、プレイヤー向けは日本語

## 今後の検証項目

- 短い相づちや話し途中の間に対する VAD の閾値と、再生音の再認識
- 合成中にマイクを OFF にした場合の遅延再生と、文の間に再生キューが空になる場合の入力再開
- Ollama の出力打ち切りや通信断が履歴と読み上げに与える影響

## クレジット

音声に VOICEVOX を使う場合は、使用する話者の利用規約を確認し、「VOICEVOX:話者名」の表記を追加してください。
