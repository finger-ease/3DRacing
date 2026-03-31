# Oval Sprint — Web 3D カーレーシング

Three.js 製のミニマルなオーバルコースレースです。ES Modules と CDN（`esm.sh`）のみで動作し、ビルドは不要です。

## 起動方法

`file://` ではモジュール読み込みがブロックされるため、ローカルサーバーで開いてください。

```bash
cd /path/to/Drive
python3 -m http.server 8080
```

ブラウザで `http://localhost:8080` を開きます。

## 操作

| キー | 動作 |
|------|------|
| W / ↑ | アクセル |
| S / ↓ | ブレーキ・バック |
| A D / ← → | ステアリング |
| Space | ハンドブレーキ |
| R | リスタート |

## 構成

- `index.html` — キャンバスと HUD
- `js/main.js` — ゲームループ・ラップ判定
- `js/scene.js` — シーン・ライト・カメラ追従
- `js/track.js` — CatmullRomCurve3 によるコース
- `js/car.js` — 車モデル・簡易物理・砂煙パーティクル
- `js/input.js` — キーボード
- `js/ui.js` — 速度・ラップ・ゴール画面
