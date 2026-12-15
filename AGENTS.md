# Connexp development instructions

## Read first

- [README.md](README.md)
- [docs/Concept.md](docs/Concept.md)
- [docs/DataModel.md](docs/DataModel.md)
- [docs/OpenQuestions.md](docs/OpenQuestions.md)
- [docs/PoC.md](docs/PoC.md)

## Development rules

- 現在は情報モデルのPoC段階。最初はdocs/PoC.mdのステップ1だけを対象とする。
- 設計原則を維持し、Physical ContextとLogical Context、Componentの実体とMetadataを混同しない。
- AIは利用者であり、基本操作の必須構成要素ではない。AI APIや自動推論への依存を追加しない。
- ファイルを正本とし、外部AIとConnexpが共通の仕様で読み書きできることを維持する。
- 本文は普通のMarkdown。人間によるMetadataの直接編集の快適さは要件としない。
- リポジトリはGitの単位。プロジェクトや論理コンテキストと同一視しない。
- DataModel.mdの具体的なスキーマは暫定。変更が必要な場合は理由・影響・代替案を記録し、仕様とテストを同期する。未確定事項を勝手に確定した製品要件にしない。
- 技術スタックは未決定。必要最小限の選択とし、理由を説明する。旧RepoMindの実装はGit履歴にあるが、採用は必須ではない。
- 最小の検証可能な変更を行う。実装とともに正常系・異常系の自動テストを追加し、実行結果を報告する。
- 実データは別リポジトリ。個人的なコンテキスト、秘密情報、実データを公開の開発リポジトリにコミットしない。テストには合成データを使う。
- ユーザーのローカル変更を破棄せず、force push、履歴の書き換え、自動的な競合解消は行わない。
- Anchor、Index、完成版UI、複数リポジトリ、内蔵AIは初期PoCの対象外。
