# TODO-14: シーマンが餌に食いつく挙動の実装計画

## 概要

水槽に落下中の餌（`food.js` の球体オブジェクト）にシーマンが近づき、口を開けて食べる挙動を実装する。  
「食べた」判定のトリガーで、ゲームステート（mood / trust）も更新する。

---

## 実装方針の選択

### 口アニメーションの方法

| 方法 | GLB 変更 | 工数 | クオリティ |
|---|---|---|---|
| **A. 既存 `mouth_open` モーフを流用**（推奨） | 不要 | 低 | 中（snap 感は出る） |
| B. Blender で `bite_snap` AnimationClip を追加 | 必要 | 高 | 高（あごの動きを細かく制御） |

→ **Phase 1 は方法 A で実装**。GLB 修正なしで動作確認してから、必要なら Phase 2 で方法 B に昇格する。

### 近接判定の方法

- シーマン（`getModel()` の world position）と各餌の距離をレンダーループで毎フレーム計測
- 閾値 `EAT_DISTANCE = 0.6`（Three.js ワールド単位）以内に入ったら食べる

---

## アーキテクチャ図

```
[render loop / main.js]
  updateFood(dt)       ← 既存：重力落下
  updateFoodBite(dt)   ← 新規：食いつき制御
        │
        ├─ getActiveFoods()      ← food.js に追加
        ├─ getModel().position   ← seaman の world 位置
        │
        │ 閾値以内に餌あり？
        │   Yes
        ├─ setEatTarget(foodPos) ← swimming.js に追加
        │   └─ lerp でシーマンを餌方向へ引き寄せ
        │
        ├─ triggerBiteOpenness() ← lip-sync.js に追加
        │   └─ 口パクを 0→1→0 に素早く動かす（snap）
        │
        ├─ removeFood(i)         ← food.js に追加
        │   └─ シーン・ジオメトリ・マテリアルを解放
        │
        └─ onFoodEaten()         ← seaman-status.js 経由
            └─ mood / trust を更新
```

---

## ファイル別変更内容

### 1. `src/scene/food.js`（変更）

#### 追加エクスポート

```js
// 全アクティブ餌の参照を返す（read-only）
export function getActiveFoods() {
  return _active; // [{ mesh, vy }, ...]
}

// インデックス指定で餌を消去（食べられた時）
export function removeFood(index) {
  const item = _active[index];
  if (!item) return;
  _scene.remove(item.mesh);
  item.mesh.geometry.dispose();
  item.mesh.material.dispose();
  _active.splice(index, 1);
}
```

#### 変更点（`updateFood` の死亡処理を `removeFood` に統合）

現在 `updateFood` 内にある解放処理を `removeFood` に移し、`updateFood` から呼ぶ形にリファクタ。

---

### 2. `src/scene/swimming.js`（変更）

#### 追加変数

```js
let _eatTarget = null;  // { x, y, z } | null
let _eatTimer  = 0;     // eat target の残り有効時間（秒）
```

#### 追加エクスポート

```js
// 餌の位置をターゲットとしてセット（0.8秒間有効）
export function setEatTarget(position) {
  _eatTarget = position.clone();
  _eatTimer  = 0.8;
}
```

#### `updateSwimming` の変更

```js
// eat target がある間は x/z を餌方向に引き寄せる（sin 遊泳より優先）
if (_eatTarget && _eatTimer > 0) {
  _eatTimer -= dt;
  wrapper.position.x += (_eatTarget.x - wrapper.position.x) * Math.min(dt * 4, 1);
  wrapper.position.z += (_eatTarget.z - wrapper.position.z) * Math.min(dt * 4, 1);
  // y は bobbing を維持（_eatTarget.y に引き寄せない → 自然に近づく）
  if (_eatTimer <= 0) _eatTarget = null;
} else {
  // 既存の sin 遊泳処理
  wrapper.position.x = Math.sin(t * 0.25 + _phase) * 1.8 * amplitude;
  // ...
}
```

---

### 3. `src/scene/lip-sync.js`（変更）

#### 追加変数

```js
let _biteActive = false;
let _biteTimer  = 0;
```

#### 追加エクスポート

```js
// TTS イベントとは独立して口を snap open → close させる
export function triggerBiteOpenness() {
  _biteActive   = true;
  _biteTimer    = 0;
  _targetOpenness = 0.9; // 全開
}
```

#### `updateLipSync` の変更

```js
export function updateLipSync(mouthMorph, dt) {
  if (!mouthMorph) return;
  const { influences, idx } = mouthMorph;

  if (_biteActive) {
    _biteTimer += dt;
    if (_biteTimer < 0.12) {
      _targetOpenness = 0.9;          // 開く（120ms）
    } else if (_biteTimer < 0.25) {
      _targetOpenness = 0;            // 閉じる（130ms）
    } else {
      _biteActive = false;            // 終了
    }
  }

  influences[idx] += (_targetOpenness - influences[idx]) * Math.min(dt * 15, 1);
}
```

---

### 4. `src/scene/food-bite.js`（新規作成）

```js
import { getActiveFoods, removeFood } from './food.js';
import { getModel }                   from './seaman-model.js';
import { setEatTarget }               from './swimming.js';
import { triggerBiteOpenness }        from './lip-sync.js';
import { onFed }                      from '../state/seaman-status.js';

const EAT_DISTANCE = 0.6; // ワールド単位

let _cooldown = 0; // 連続食べ防止（秒）

export function updateFoodBite(dt) {
  if (_cooldown > 0) { _cooldown -= dt; return; }

  const seamanPos = getModel()?.position;
  if (!seamanPos) return;

  const foods = getActiveFoods();
  for (let i = foods.length - 1; i >= 0; i--) {
    const food = foods[i];
    const dx = food.mesh.position.x - seamanPos.x;
    const dy = food.mesh.position.y - seamanPos.y;
    const dz = food.mesh.position.z - seamanPos.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (dist < EAT_DISTANCE) {
      setEatTarget(food.mesh.position);   // 近づく
      triggerBiteOpenness();              // 口パク snap
      removeFood(i);                      // 餌を消す
      onFed();                            // ゲームステート更新
      _cooldown = 1.5;                    // 1.5 秒クールダウン
      break;
    }
  }
}
```

---

### 5. `src/main.js`（変更）

#### import 追加

```js
import { updateFoodBite } from './scene/food-bite.js';
```

#### レンダーループに追加

```js
startRenderLoop((now) => {
  const dt = lastTime > 0 ? (now - lastTime) / 1000 : 0;
  lastTime = now;
  updateSwimming(getModel(), now / 1000, chatStore.getVoiceState());
  updateBubbles(dt, now / 1000);
  updateLipSync(getMouthMorph(), dt);
  updateFood(dt);
  updateFoodBite(dt);   // ← 追加
});
```

---

## GLB ファイルの対応

### Phase 1（GLB 変更なし）

- 既存の `mouth_open` MorphTarget のみを使用
- 口の動きは `triggerBiteOpenness()` による `_targetOpenness` の直接制御で実現

### Phase 2（オプション：より高品質な bite アニメーション）

以下の条件を満たす場合に Blender でアニメーション追加を検討：

1. **jaw_open ボーン**が存在する場合 → SkinnedMesh のボーンアニメーションで下顎を動かす
2. **body_snap** などの体全体が前に出るアニメーションを追加したい場合

#### Blender での作業手順（Phase 2 のみ）

1. `seaman.glb` を Blender でインポート
2. ドープシートで新規アクション `bite_snap` を作成
3. 0–3 フレーム：前方に 0.1 units 移動 + 口全開（MorphTarget weight 1.0）
4. 3–8 フレーム：元の位置に戻る + 口閉じ（weight 0.0）
5. NLA エディタでアクションを非ループ設定
6. GLTF エクスポート（Animations: Include All）

#### Three.js 側（Phase 2 のみ）

```js
// seaman-model.js に追加
let _biteAction = null;

export function initBiteAnimation(gltf) {
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const clip  = THREE.AnimationClip.findByName(gltf.animations, 'bite_snap');
  if (clip) {
    _biteAction = mixer.clipAction(clip);
    _biteAction.setLoop(THREE.LoopOnce, 1);
    _biteAction.clampWhenFinished = true;
  }
  return mixer;
}

export function playBiteAnimation() {
  if (!_biteAction) return;
  _biteAction.reset().play();
}
```

---

## 実装フェーズ

| Phase | 内容 | GLB 変更 | 優先度 |
|---|---|---|---|
| **Phase 1** | food.js / swimming.js / lip-sync.js / food-bite.js / main.js のコード変更 | **なし** | 高 |
| Phase 2 | Blender で `bite_snap` AnimationClip 追加 → Three.js AnimationMixer 連携 | 必要 | 中（Phase 1 確認後） |

---

## 既知の制約と注意事項

1. **`setEatTarget` はラッパー位置を参照する**：`getModel()` はラッパーグループを返す。Startle は innerModel を動かすため干渉はないが、食いつきアニメーション中に Startle が同時に起きると innerModel/ラッパーが二重に動く。→ Startle 中は `updateFoodBite` をスキップする対策が必要な場合あり。
2. **`_biteActive` が lip-sync の TTS イベントと競合**：食べる途中に TTS boundary イベントが来ると `_targetOpenness` が上書きされる。`_biteActive` フラグ中は TTS イベントの `_targetOpenness` 更新を抑制する処理が必要。
3. **`onFed()` は既存の給餌ボタンと同じ関数を呼ぶ**：UI ボタンの `onFed` + 自動食い付きの `onFed` が同じフレームで両方呼ばれる可能性は低いが、クールダウン `_cooldown` で二重実行を抑制している。
4. **EAT_DISTANCE はモデルスケールに依存**：`_normalizeModel` で高さ 1.0 に正規化されるため、`EAT_DISTANCE = 0.6` は体長の約 60% に相当。実際の GLB を確認して調整が必要な場合あり。
