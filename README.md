# Seaman Modern

ドリームキャストの『シーマン』に着想を得た、ブラウザで話せる人面魚の育成アプリです。声で話しかけると、皮肉屋のクリーチャーがローカル LLM で考えて声で返します。社内の自主制作ゲームコンテスト向けに開発しています。

キャラクターの造形はオリジナルです(『シーマン』はセガの商標です)。

## 状況

| フェーズ | 内容 | 状態 |
|---|---|---|
| 1 | テキスト会話 | 完了 |
| 2 | 音声入出力 | 完了(TTS は VOICEVOX へ移行予定) |
| 3 | 3D 水槽・口パク・タッチ反応 | 計画を条件付き承認 |
| 4 | RAG による長期記憶 | 未着手 |
| 5 | QLoRA による性格の調整 | 未着手 |
| 6 | EC2 デプロイ・デモ調整 | 未着手 |

## アーキテクチャ

[architecture.md](architecture.md) を参照してください。

## 技術スタック

| 役割 | 技術 |
|---|---|
| フロントエンド | HTML / CSS / Vanilla JS (ES Modules) |
| LLM | Ollama + `dsasai/llama3-elyza-jp-8b`(予備: `gemma3:4b`) |
| 音声認識 | Whisper.cpp (WASM) + VAD |
| 音声合成 | VOICEVOX(将来候補: Style-Bert-VITS2) |
| 3D | Three.js。モデルは Meshy.ai → Blender → glTF |
| 記憶 | Transformers.js (`multilingual-e5-small`) + コサイン類似度 |
| 学習 | Unsloth(試作は unsloth-mlx) |

アプリ本体のロジックはブラウザで動きます。別プロセスとして Ollama と VOICEVOX Engine が必要です。

## ローカルでの起動

前提: Node.js、Ollama、VOICEVOX、Chrome または Edge。Whisper のモデルと WASM は `assets/wasm/` に配置します。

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
- TTS 再生後は 200〜500ms 待ってから VAD を再開する(自己ループ防止)
- 開発用の文書・プロンプトは英語、プレイヤー向けは日本語

## 未決事項

- Whisper.cpp WASM の統合方式と VAD の設定値
- Whisper をブラウザとサーバーのどちらで動かすか
- 会話記憶の永続化方法(IndexedDB が候補)

## クレジット

音声に VOICEVOX を使う場合は、使用する話者の利用規約を確認し、「VOICEVOX:話者名」の表記を追加してください。
