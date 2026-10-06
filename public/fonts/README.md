# ととのえの印刷用フォント

これらのフォントはアプリと同じオリジンから配信します。Google Fonts などへの実行時の通信は不要です。サンプルの文章に合わせたサブセット化はしていません。

| 表示名 | CSS の family 名 | 配布ファイル | ウェイト | サイズ |
| --- | --- | --- | --- | ---: |
| 明朝 | `Totonoe Mincho` | `noto-serif-jp-variable.woff2` | 200–900 可変 | 5,965,452 bytes |
| ゴシック | `Totonoe Gothic` | `noto-sans-jp-variable.woff2` | 100–900 可変 | 4,350,080 bytes |
| 丸ゴシック | `Totonoe Maru` | `zen-maru-gothic-regular.woff2` | 400 | 1,558,372 bytes |
| 丸ゴシック（太字） | `Totonoe Maru` | `zen-maru-gothic-bold.woff2` | 700 | 1,616,536 bytes |

フォント4ファイルの合計は **13,490,440 bytes（約12.87 MiB）** です。丸ゴシックの本文は400、見出しは700を指定すると、配布された実際のウェイトで表示できます。

## アプリでの読み込み

`src/lib/print-fonts.ts` で選択された書体だけを `FontFace.load()` で読み込み、`document.fonts` に登録します。400と700に対応するすべてのファイルと `document.fonts.ready` を待ってから、ページ数を計測します。失敗時は印刷を無効にして、再試行で新しい `FontFace` を作成します。

以下は同じ書体をCSSで宣言する場合の参考例です。アプリでは選択した書体の読み込みと失敗時の再試行を制御するため、JavaScriptから登録しています。

以下の family 名はアプリ内の別名です。フォント内部の名前は変更していません。端末のフォントに置き換わらないよう、`local()` は指定しません。

```css
@font-face {
  font-family: 'Totonoe Mincho';
  src: url('/fonts/noto-serif-jp-variable.woff2') format('woff2');
  font-style: normal;
  font-weight: 200 900;
  font-display: swap;
}
@font-face {
  font-family: 'Totonoe Gothic';
  src: url('/fonts/noto-sans-jp-variable.woff2') format('woff2');
  font-style: normal;
  font-weight: 100 900;
  font-display: swap;
}
@font-face {
  font-family: 'Totonoe Maru';
  src: url('/fonts/zen-maru-gothic-regular.woff2') format('woff2');
  font-style: normal;
  font-weight: 400;
  font-display: swap;
}
@font-face {
  font-family: 'Totonoe Maru';
  src: url('/fonts/zen-maru-gothic-bold.woff2') format('woff2');
  font-style: normal;
  font-weight: 700;
  font-display: swap;
}
```

## 配布元とライセンス

公式 [Google Fonts リポジトリ](https://github.com/google/fonts/tree/7085eb89a950e85db5b166b7a58d414544b4140c) のコミット `7085eb89a950e85db5b166b7a58d414544b4140c` から取得しています。

- [Noto Serif JP](https://github.com/google/fonts/tree/7085eb89a950e85db5b166b7a58d414544b4140c/ofl/notoserifjp) — [同梱のライセンス](licenses/noto-serif-jp-OFL.txt)
- [Noto Sans JP](https://github.com/google/fonts/tree/7085eb89a950e85db5b166b7a58d414544b4140c/ofl/notosansjp) — [同梱のライセンス](licenses/noto-sans-jp-OFL.txt)
- [Zen Maru Gothic](https://github.com/google/fonts/tree/7085eb89a950e85db5b166b7a58d414544b4140c/ofl/zenmarugothic) — [同梱のライセンス](licenses/zen-maru-gothic-OFL.txt)

いずれも SIL Open Font License 1.1 です。配布元の著作権表記とライセンス全文をそのまま同梱しています。ライセンスはアプリ全体や、このフォントを使って作成した文書に適用されるものではありません。

## 変換と検証

配布元のTTFを FontTools 4.60.2 / Brotli 1.2.0 で WOFF2 に圧縮しています。グリフの削除・追加、字形編集、ウェイトの固定、フォント名の変更は行っていません。変換前後でグリフ順、Unicode対応表、横方向メトリクスが一致することを確認しました。

- Noto Serif JP：17,923グリフ、16,726のUnicodeコードポイント
- Noto Sans JP：17,936グリフ、16,732のUnicodeコードポイント
- Zen Maru Gothic：各7,864グリフ、7,812のUnicodeコードポイント

これは配布元の日本語フォント全体の収録範囲を保持するもので、Unicode全体やあらゆる異体字の収録を保証するものではありません。ファイルごとの取得元URL、元ファイルと配布ファイルのSHA-256、ウェイト範囲は [sources.json](sources.json) に記録しています。

再生成する場合は `sources.json` の固定URLからTTFを取得し、次のように圧縮します。アプリの依存パッケージに FontTools を追加する必要はありません。

```python
from fontTools.ttLib import TTFont

font = TTFont('upstream.ttf', recalcTimestamp=False)
font.flavor = 'woff2'
font.save('output.woff2', reorderTables=False)
```
