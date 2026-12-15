# Connexp

**Context × Exploration**

*Structure follows thought, not the other way around.*

Connexpは、自由に展開された思考や情報の文脈を保持し、人間と外部AIが共有・探索・編集するためのコンテキスト管理ツールです。

情報を記録する前に、話題の区切りや分類先を決める必要はありません。情報が生まれた経緯を保持しながら、同じ情報を異なる観点から整理できます。対象はAIとの会話に限らず、メモ、ブレインストーミング、設計、その他の情報生成活動を含みます。

## Design Principles

- **Exploration First** — 情報管理上の構造によって自由な探索や思考を制約しない。
- **Context Preservation** — 情報の内容だけでなく、その情報が発生・派生した文脈を保持する。
- **Independent Contexts** — 物理コンテキストと論理コンテキストを異なる構造として扱う。

## Context

- **Physical Context**: 情報が生まれ、発展した経緯を表す有向グラフ。
- **Logical Context**: 同じ情報を理解・活用するための論理構造。複数の階層構造（Layer / Group）と、階層に依存しない関連グラフを扱う。

情報の基本単位はComponentです。物理・論理コンテキストは同じComponent群に対する異なる構造であり、情報を複製しません。

Connexpの基本操作にAIは不要です。外部AIはConnexpと同じ保存形式を独立して読み書きできます。Markdownと構造化メタデータをGitで管理し、アプリ固有のDBを正本としない構成を目指します。

## Development status

情報モデルのPoC段階です。旧RepoMindのリポジトリ可視化構想から方向転換しました。旧実装はGit履歴から参照できます。技術スタックは未決定です。

- [Concept](docs/Concept.md): 概念・設計思想
- [Data model](docs/DataModel.md): 情報モデルと暫定保存仕様
- [Open questions](docs/OpenQuestions.md): 未確定事項・検証課題
- [PoC plan](docs/PoC.md): 最初の実装・検証計画
- [AGENTS.md](AGENTS.md): 開発エージェント向け指示

このリポジトリはConnexp本体の開発用です。実際に管理するコンテキストデータは別のGitリポジトリに保持します。

## Step 1 の実行

Node.js 24 で確認。ファイル操作・UUID生成・テストに標準機能を使い、YAML の解析と出力だけに js-yaml を採用した。製品の技術選定は引き続き未定。

```sh
npm ci
npm test
node validate.cjs <データルートのパス>
```

検証コマンドは読み取り専用。成功時は件数、失敗時は最初の問題のファイルと理由を出力し終了コード 1 を返す。テストは OS の一時ディレクトリに合成データを生成する。

`require('./model.cjs').load(root)` は本文と Metadata を持つ components、物理接続と論理リンクを別々の集合で持つ graph、layers、groups、fields を ID 別の Map として返す。Group の direct は直接所属、members は子孫を含む所属を示す。

### 編集 API の例

既存の有効な合成データを置いた一時ディレクトリを root に指定する。空のデータセットには Components ディレクトリと、schema_version が 1 で layers、groups、custom_fields が空配列の Definition.yaml を用意する。

```js
const { edit } = require('./edit.cjs')
const [a, b] = edit(root, tx => {
  const group = tx.group('例', tx.layer('観点'))
  const a = tx.create('起点', '# 本文')
  const b = tx.create('派生')
  tx.component(b).metadata.logical.groups = [group]
  tx.connect(a, b)
  return [a, b]
})
edit(root, tx => {
  tx.component(b).body = '更新'
  tx.component(b).metadata.title = '改題'
  tx.disconnect(a, b)
  tx.connect(b, a)
})
```

同期コールバック終了後に全体を検証し、差分のあるファイルだけを置換する。変更対象の外部更新を置換前に確認し、途中の例外ではバックアップから復元する。復元失敗時はデータルート内の作業ディレクトリを残す。単一ライターを想定し、同時書き込みや強制終了に対する複数ファイルの原子性は保証しない。変更した YAML のコメントや書式は保持しない。
## ローカルでの可視化

依存関係のインストール後、`node visualize.cjs <データルート> [Group名またはUUID]` を実行し、`out/contexts.html` をブラウザーで開く。Group の既定値は Connexp。同名が複数ある場合は UUID を指定する。

検証済みのデータを Graphviz（@viz-js/viz）でローカル描画する。全体の物理グラフ、各 Layer のツリー、無向の論理グラフ、指定 Group とその子孫に所属する Component の物理グラフを収録する。境界では外部の直接の接続先だけを表示する。番号は図間の照合用で、再生成時に変わり得る。

出力は毎回上書きされる。本文は含まないがタイトルや分類を含むため、Git 管理外のまま扱う。
