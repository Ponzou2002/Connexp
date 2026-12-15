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
