import glob
import json
import os
import re


def run_tests():
    print("🔍 [3/4] 開始前端模板、onclick 函式綁定與批次檔格式深度檢測...")
    errors = []

    # 1. 驗證所有關鍵模板檔案存在
    template_files = [
        "app/templates/base.html",
        "app/templates/main/lobby.html",
        "app/templates/main/artists.html",
        "app/templates/share/profile.html",
        "app/templates/admin/layout.html",
        "app/templates/admin/dashboard.html",
        "app/templates/admin/vtubers.html",
        "app/templates/admin/songs.html",
        "app/templates/admin/artists.html",
        "app/templates/admin/videos.html",
        "app/templates/admin/singing_streams.html",
        "app/templates/admin/timeline.html",
        "app/templates/admin/records.html",
        "app/templates/admin/activities.html",
        "app/templates/admin/clips.html",
        "app/templates/admin/clip_authors.html",
        "app/templates/admin/clips_playlist_import.html",
        "app/templates/admin/diagnostics.html",
    ]

    for tpl in template_files:
        if not os.path.exists(tpl):
            errors.append(f"關鍵模板不存在：{tpl}")

    # 2. 驗證前端核心 JS 檔案存在與未完成空殼 (Stub) 檢查
    js_files = [
        "app/static/js/ui.js",
        "app/static/js/lobby.js",
        "app/static/js/share.js",
        "app/static/js/export_excel.js",
        "app/static/js/artists.js",
        "app/static/js/admin.js",
    ]

    combined_js = ""
    for js in js_files:
        if not os.path.exists(js):
            errors.append(f"核心 JS 檔案不存在：{js}")
        else:
            try:
                with open(js, "r", encoding="utf-8") as f:
                    content = f.read()
                    if len(content.strip()) == 0:
                        errors.append(f"JS 檔案為空：{js}")
                    if "即將推出" in content:
                        errors.append(f"JS 檔案 {js} 含有尚未實作完成的『即將推出』佔位空殼函式！")
                    combined_js += "\n" + content
            except Exception as e:
                errors.append(f"讀取 JS 檔案失敗 {js}: {e}")

    # 3. 交叉掃描所有 HTML 模板的 onclick="funcName(...)" 是否都有對應的 JS 實作
    builtin_calls = {"confirm", "alert", "prompt", "if", "return", "close", "open"}
    for tpl in glob.glob("app/templates/**/*.html", recursive=True):
        try:
            with open(tpl, "r", encoding="utf-8") as f:
                html = f.read()
            all_scope = combined_js + "\n" + html
            onclick_funcs = re.findall(r'onclick="([a-zA-Z_][a-zA-Z0-9_]*)\s*\(', html)
            for fn in set(onclick_funcs):
                if fn in builtin_calls:
                    continue
                is_defined = (
                    f"function {fn}" in all_scope
                    or f"window.{fn}" in all_scope
                    or f"const {fn}" in all_scope
                    or f"let {fn}" in all_scope
                )
                if not is_defined:
                    errors.append(f"模板 {tpl} 的按鈕綁定了 onclick=\"{fn}(...)\"，但在 JS 中找不到該函式定義！")
        except Exception as e:
            errors.append(f"掃描模板 {tpl} 的 onclick 綁定時發生異常：{e}")

    # 4. 關鍵前端功能特徵檢查 (Excel UTF-8 BOM 匯出、智慧時間軸多維度分割、快速新增歌手)
    if os.path.exists("app/static/js/share.js"):
        with open("app/static/js/share.js", "r", encoding="utf-8") as f:
            share_js = f.read()
        if "\\uFEFF" not in share_js or "Blob" not in share_js:
            errors.append("share.js 的 exportToExcel 缺少 UTF-8 BOM (\\uFEFF) 或 Blob 下載實作！")

    if os.path.exists("app/templates/admin/timeline.html"):
        with open("app/templates/admin/timeline.html", "r", encoding="utf-8") as f:
            tl_html = f.read()
        if "splitBySymbol" not in tl_html or "bracketRegex" not in tl_html:
            errors.append("timeline.html 缺少智慧時間軸多維度備註分割或括號提取邏輯！")

    if os.path.exists("app/templates/admin/songs.html"):
        with open("app/templates/admin/songs.html", "r", encoding="utf-8") as f:
            songs_html = f.read()
        if "quickCreateArtistPrompt" not in songs_html or "/api/v1/artists/quick_create" not in songs_html:
            errors.append("songs.html 缺少即時新增歌手 (quickCreateArtistPrompt) 綁定！")

    # 5. Windows .bat 批次檔 CRLF 換行與編碼安全檢測 (防止 cmd.exe 位元組偏移亂碼)
    for bat_file in glob.glob("*.bat"):
        try:
            with open(bat_file, "rb") as f:
                raw = f.read()
            lf_count = raw.count(b"\n")
            crlf_count = raw.count(b"\r\n")
            if lf_count != crlf_count:
                errors.append(
                    f"批次檔 {bat_file} 含有 Unix LF 換行符號 (CRLF={crlf_count}, LF={lf_count})，在 Windows CMD 執行會造成指令位移亂碼！"
                )
            text = raw.decode("utf-8")
            if any(ord(ch) > 0xFFFF for ch in text):
                errors.append(f"批次檔 {bat_file} 含有 4-byte Emoji 字元，可能導致 Windows CMD 解析崩潰！")
        except Exception as e:
            errors.append(f"檢測批次檔 {bat_file} 失敗：{e}")

    # 6. 多語系字典檔 (zh.json / en.json) 重複鍵值與 100% 鍵值對齊檢查
    def _load_locale_no_dupes(locale_path):
        def _reject_dupes(pairs):
            obj = {}
            for k, v in pairs:
                if k in obj:
                    raise ValueError(f"重複語系鍵值 '{k}'")
                obj[k] = v
            return obj

        with open(locale_path, "r", encoding="utf-8") as f:
            return json.load(f, object_pairs_hook=_reject_dupes)

    zh_path = os.path.join("app", "locales", "zh.json")
    en_path = os.path.join("app", "locales", "en.json")
    try:
        zh_dict = _load_locale_no_dupes(zh_path)
        en_dict = _load_locale_no_dupes(en_path)
        only_zh = sorted(set(zh_dict) - set(en_dict))
        only_en = sorted(set(en_dict) - set(zh_dict))
        if only_zh:
            errors.append(f"en.json 缺少與 zh.json 對齊的語系鍵值：{only_zh[:10]}")
        if only_en:
            errors.append(f"zh.json 缺少與 en.json 對齊的語系鍵值：{only_en[:10]}")
    except Exception as e:
        errors.append(f"語系字典檔檢查失敗：{e}")

    # 7. 全站 CSS Design Tokens 一體化與無未定義變數檢查
    tokens_path = os.path.join("app", "static", "css", "tokens.css")
    if not os.path.exists(tokens_path) or os.path.getsize(tokens_path) == 0:
        errors.append("app/static/css/tokens.css 統一變數檔缺失或為空！")
    else:
        with open(tokens_path, "r", encoding="utf-8") as f:
            tokens_css = re.sub(r"/\*.*?\*/", "", f.read(), flags=re.S)
        defined_tokens = set(re.findall(r"(--[a-zA-Z0-9_-]+)\s*:", tokens_css)) | {
            "--grid-columns",
            "--vt-color",
        }

        for page_css in [
            "app/static/css/lobby.css",
            "app/static/css/artists.css",
            "app/static/css/share.css",
            "app/static/css/admin.css",
        ]:
            if os.path.exists(page_css):
                with open(page_css, "r", encoding="utf-8") as f:
                    css_txt = re.sub(r"/\*.*?\*/", "", f.read(), flags=re.S)
                if re.search(r":root\s*\{", css_txt):
                    errors.append(f"{page_css} 不應自行宣告 :root 變數區塊，請統一定義於 tokens.css！")

        for css_file in [
            "app/static/css/tokens.css",
            "app/static/css/base.css",
            "app/static/css/lobby.css",
            "app/static/css/artists.css",
            "app/static/css/share.css",
            "app/static/css/admin.css",
        ]:
            if os.path.exists(css_file):
                with open(css_file, "r", encoding="utf-8") as f:
                    css_txt = re.sub(r"/\*.*?\*/", "", f.read(), flags=re.S)
                used_vars = set(re.findall(r"var\(\s*(--[a-zA-Z0-9_-]+)", css_txt))
                missing_vars = sorted(used_vars - defined_tokens)
                if missing_vars:
                    errors.append(f"{css_file} 使用了未定義於 tokens.css 的 CSS 變數：{missing_vars}")

    # 8. 靜態資源一律透過 asset_url() 引用（依內容自動產生版本號），禁止手寫 url_for('static') 或 ?v=N
    for tpl in glob.glob("app/templates/**/*.html", recursive=True):
        with open(tpl, "r", encoding="utf-8") as f:
            html = f.read()
        if re.search(r"url_for\(\s*['\"]static['\"]", html):
            errors.append(f"模板 {tpl} 直接使用 url_for('static', ...)，請改用 asset_url(...) 以自動附加版本號")

    # 9. 隱私防護：受 Git 追蹤的檔案不得含本機絕對路徑（會洩漏使用者名稱）
    errors.extend(_find_local_absolute_paths())

    return errors


_LOCAL_PATH_RE = re.compile(
    r"(?i)(?:[a-z]:[\\/]+Users[\\/]+|(?<![\w.:/])/(?:c/Users|home|Users)/[^/\s\"'<>]+/)"
)


def _find_local_absolute_paths():
    """掃描 git ls-files 列出的文字檔，回報含本機絕對路徑的位置。"""
    import subprocess

    try:
        out = subprocess.run(
            ["git", "ls-files", "-z"], capture_output=True, check=True
        ).stdout.decode("utf-8")
    except Exception:
        return []  # 非 Git 環境時略過

    found = []
    for path in filter(None, out.split("\0")):
        try:
            with open(path, "rb") as f:
                data = f.read()
        except OSError:
            continue
        if b"\0" in data[:8000]:
            continue  # 二進位檔
        text = data.decode("utf-8", errors="ignore")
        for lineno, line in enumerate(text.splitlines(), 1):
            if _LOCAL_PATH_RE.search(line):
                found.append(f"{path}:{lineno} 含本機絕對路徑（可能洩漏使用者名稱），請改用相對路徑")
                break
    return found
