# Data Model — PoC draft v0.1

本書の概念部分は現時点の合意に基づく。具体的なキー名、UUIDの利用、ディレクトリ構成、Edgeの正本の置き方、検証規則はPoCを開始するための暫定仕様であり、実データで変更できる。

## 保存構成（暫定）

```text
<context data root>/
├── System.md
├── Definition.yaml
└── Components/
    ├── <uuid>.md
    ├── <uuid>.yaml
    └── ...
```

- System.md: 外部AI・ツール向けの読み書きルール。データ側に置き、開発用AGENTS.mdとは分離する。
- Definition.yaml: Layer・Group・カスタムメタデータ定義。
- Components/<uuid>.md: 純粋なMarkdown本文の正本。一般的なエディターで閲覧・編集可能。
- Components/<uuid>.yaml: 対応するComponentのMetadataの正本。
- ファイルペアは同じUUIDを持つ。Component作成・削除時はペアを同一の変更単位として扱う。
- Indexは当初なし。必要なら後から正本から生成する。DBやキャッシュを利用する場合も正本はファイルとする。

人間によるMetadata / Definitionの直接編集は通常運用として想定しない。Connexp経由で操作する。外部AIはSystem.mdとデータ仕様に従って直接読み書きできる。

## Component Metadata

暫定例（架空のID。本文ファイル名と同じIDを使う）:

```yaml
id: "00000000-0000-4000-8000-000000000002"
title: 情報モデルの設計
physical:
  incoming:
    - component: "00000000-0000-4000-8000-000000000001"
logical:
  groups:
    - "10000000-0000-4000-8000-000000000002"
    - "10000000-0000-4000-8000-000000000003"
  related: []
custom:
  status: draft
```

- id / title: 基本属性。IDは自動生成するUUIDで、タイトルの変更に影響されない。
- physical.incoming: 派生元ComponentのID。AがBの派生元ならBのincomingにAを記録する。逆方向の情報は読み込み時に導出する。複数の派生元と空配列を許容する。
- logical.groups: 所属先Group ID。Layer IDはComponentに記述しない。Group定義から解決する。親Groupへの所属は階層から導出する。
- logical.related: L-Edgeの暫定表現。PoCでは無向のComponent間関連として扱い、片側（IDの辞書順が小さい側）だけに記録する案とする。方向・型・独立グラフの要否は未決定。
- custom: ユーザー定義属性の値。キーは安定したフィールドIDを使用する。未設定はキーなしで表現する。
- Anchorは初期仕様に含めない。

## Definition

```yaml
schema_version: 1
layers:
  - id: "20000000-0000-4000-8000-000000000001"
    name: プロジェクト
  - id: "20000000-0000-4000-8000-000000000002"
    name: 情報の性質
groups:
  - id: "10000000-0000-4000-8000-000000000001"
    name: 個人開発
    layer: "20000000-0000-4000-8000-000000000001"
    parent: null
  - id: "10000000-0000-4000-8000-000000000002"
    name: Connexp
    layer: "20000000-0000-4000-8000-000000000001"
    parent: "10000000-0000-4000-8000-000000000001"
  - id: "10000000-0000-4000-8000-000000000003"
    name: 設計
    layer: "20000000-0000-4000-8000-000000000002"
    parent: null
custom_fields:
  - id: status
    name: Status
    type: string
```

Groupの所属Layerと親Groupの定義はDefinition側を正本とする。Groupに所属するComponentの一覧は重複保持せず、各Componentのlogical.groupsから導出する。Group名称変更や同じLayer内での階層変更に際して、Componentの書き換えは不要。

カスタムフィールドの名前変更は安定したIDを維持する。初期PoCは文字列程度の最小限の型でよい。型の変更・廃止・既存データへの反映方法は未確定。

## 初期検証規則（暫定）

- YAMLを安全に解析し、型と必須属性を検証する。重複キーやID、ファイル名とIDの不一致、片側だけのファイルを検出する。
- P-EdgeおよびL-Edgeの参照先、Group参照、Layer参照の存在を確認する。重複Edge、自己参照は初期PoCでエラーとする（P-Edgeの循環全般は未確定）。
- Groupの親は同一Layerに所属し、親子構造の循環を禁止する。
- 同一Layer内で一つのComponentが複数Groupに直接所属することを禁止する。未所属は許容する。
- customの値は定義されたフィールド型に従う。
- 破損や未解決参照は明示的に報告し、勝手に補正・削除しない。
- Componentの削除やGroupの移動・削除により参照が不整合になる場合は、初期PoCでは処理を拒否して理由を示してよい。参照の自動整理や移行UXは後で検討する。

## 生成・編集

### Step 1 の実装上の仮定と改善案

- UUID の大文字・小文字が混在すると、ファイル名の比較と L-Edge の保存側の判定が環境によってずれ得る。PoC では小文字のハイフン付き UUID を使い、表記違いはエラーとする。外部ツールとの交換規則として明記するか、入力時だけ正規化して重複を検出する案を検討する。
- 空の属性を省略できるかは例だけでは判別しにくい。欠損を空と誤認しないよう例示のキーを必須とし、空配列、空の custom、ルートの parent: null を明示する。省略を認める場合は既定値と対象キーを列挙したい。YAML は UTF-8、Core スキーマで扱い、数値や真偽値に見える文字列は引用する。
- ID の重複は参照先の種別ごとに検査する。P-Edge は自己参照以外の循環を禁止しない。L-Edge は辞書順の小さい側だけに保存し、逆側への記載は自動修正せず報告する。

### 操作

人間がConnexpで独立したComponentを作成したり、既存Componentとの接続を指定して新規作成できる。既存の接続先や方向、Group所属、カスタム属性はAIなしで編集できるようにする。外部AIは会話等から同じ構造を生成できる。保存方式の詳細は実データで検証して改訂する。
