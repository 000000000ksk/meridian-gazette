# THE MERIDIAN GAZETTE — Android ネイティブホームアプリ (v24)

Android 端末のデフォルトホーム画面（ランチャー）として動作する、THE MERIDIAN GAZETTE v24 の完全プロジェクト一式です。

## 主なネイティブ機能
- **Android デフォルトホーム登録**（`CATEGORY_HOME` / `CATEGORY_DEFAULT`）
- **端末内アプリの全自動読み込み＆1タップ直接起動**（`§ INDEX`・紙面シェルフ・電報検索すべて対応）
- **バッテリー残量表示**（上部ステータスバーに自動表示）
- **通知未読バッジ**（`TUNER → 通知バッジを許可` から任意で有効化）
- **戻るボタン対応**（シート・ビューア・階層を順に閉じる）

---

## 方法A：PC・Android Studio なしで `.apk` を作る（完全無料・GitHub Actions）

1. GitHub で新しいリポジトリを作成します（Public でも Private でも無料です）。
2. この ZIP を解凍した中身（`.github/` を含む全ファイル）をリポジトリ直下にアップロード（Push）します。
3. リポジトリ上部の **Actions** タブを開き、**Build Meridian Gazette APK** が緑のチェック（完了・約2〜4分）になるのを待ちます。
4. 完了した実行結果の下部にある **Artifacts → `meridian-gazette-v24-apk`** をタップしてダウンロードし、中の `app-debug.apk` を Android スマホで開いてインストールします。
5. インストール後、アプリを開いて **⚙ TUNER → デフォルトホームに設定** をタップし、「THE MERIDIAN GAZETTE」を選べば完了です。

---

## 方法B：手元の PC（Android Studio）でビルドする

1. Android Studio でこのフォルダを開きます（Gradle 同期が自動で走ります）。
2. USB デバッグをオンにした Android 端末を繋いで **Run (▶)** を押すか、メニューの **Build → Build Bundle(s) / APK(s) → Build APK(s)** で `app-debug.apk` を生成します。
