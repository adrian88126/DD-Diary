"""後台：系統自檢與 UI 參考頁"""
import json

from flask import render_template, request, redirect, url_for, flash, jsonify, send_file, current_app

from flask_login import login_required

from app.blueprints.admin import admin_bp
from app.blueprints.admin._common import redirect_with_args, VALID_VIDEO_TYPES
from app.services import (
    vtuber_service, song_service, artist_service, video_service,
    record_service, activity_service, youtube_service, diagnostics_service,
    clip_service
)
from app.extensions import db

# --- Diagnostics ---
@admin_bp.route('/diagnostics')
def diagnostics():
    report = diagnostics_service.get_system_health_report()
    return render_template('admin/diagnostics.html', report=report)


# --- UI Style Guide (僅本機後台，不會被 build_static.py 打包) ---
def _load_design_tokens():
    """解析 tokens.css 的 :root 區塊，依前綴分組回傳 [(group, [(name, value, comment)])]。

    頁面直接讀 tokens.css，因此新增或刪除 token 後 style guide 會自動同步。
    """
    import os
    import re

    path = os.path.join(current_app.static_folder, 'css', 'tokens.css')
    with open(path, encoding='utf-8') as f:
        css = f.read()

    root_match = re.search(r':root\s*\{(.*?)\n\}', css, flags=re.S)
    body = root_match.group(1) if root_match else ''

    groups = [
        ('font-size', '字級 Font Size', lambda n: n.startswith('--font-size-')),
        ('spacing', '間距 Spacing', lambda n: n.startswith('--spacing-')),
        ('radius', '圓角 Radius', lambda n: n.startswith('--radius')),
        ('shadow', '陰影 Shadow', lambda n: n.startswith('--shadow-') or n.startswith('--text-shadow')),
        ('typography', '字體 Typography', lambda n: n.startswith('--font-') or n in ('--base-size', '--line-height')),
        ('motion', '動態 Motion', lambda n: n.startswith('--transition') or n.startswith('--ease')),
        ('z', '層級 Z-index', lambda n: n.startswith('--z-')),
        ('layout', '版面 Layout', lambda n: n in ('--sidebar-width', '--header-height', '--grid-columns')),
        ('color', '顏色 Color', lambda n: True),
    ]
    buckets = {key: [] for key, _, _ in groups}

    pattern = re.compile(r'(--[\w-]+)\s*:\s*([^;]+);[ \t]*(?:/\*\s*(.*?)\s*\*/)?')
    for name, value, comment in pattern.findall(body):
        for key, _, match in groups:
            if match(name):
                buckets[key].append((name, value.strip(), comment or ''))
                break

    return [(key, label, buckets[key]) for key, label, _ in groups if buckets[key]]


@admin_bp.route('/styleguide')
@login_required
def styleguide():
    return render_template('admin/styleguide.html', token_groups=_load_design_tokens())

@admin_bp.route('/diagnostics/auto_link_duplicates', methods=['POST'])
def diagnostics_auto_link_duplicates():
    res = diagnostics_service.auto_link_duplicates()
    flash(f"已成功合併 {res['cleaned_count']} 首重複歌曲！", 'success')
    return redirect(url_for('admin.diagnostics'))

@admin_bp.route('/diagnostics/auto_link_duplicate_artists', methods=['POST'])
def diagnostics_auto_link_duplicate_artists():
    res = diagnostics_service.auto_link_duplicate_artists()
    flash(f"已成功合併 {res['cleaned_count']} 位重複歌手！", 'success')
    return redirect(url_for('admin.diagnostics'))

@admin_bp.route('/diagnostics/auto_merge_wikidata_artists', methods=['POST'])
def diagnostics_auto_merge_wikidata_artists():
    res = diagnostics_service.auto_merge_wikidata_duplicate_artists()
    flash(f"已依 Wikidata QID 成功合併 {res['cleaned_count']} 筆跨語言重複歌手！", 'success')
    return redirect(url_for('admin.diagnostics'))

@admin_bp.route('/diagnostics/auto_fix_untagged_clips', methods=['POST'])
def diagnostics_auto_fix_untagged_clips():
    res = diagnostics_service.auto_fix_untagged_clips()
    flash(f"已為 {res['fixed_count']} 部切片智慧自動補上標籤！", 'success')
    return redirect(url_for('admin.diagnostics'))

@admin_bp.route('/diagnostics/auto_clean_duplicate_records', methods=['POST'])
def diagnostics_auto_clean_duplicate_records():
    res = diagnostics_service.auto_clean_duplicate_records()
    flash(f"已清除 {res['deleted_count']} 筆重複演唱紀錄！", 'success')
    return redirect(url_for('admin.diagnostics'))

@admin_bp.route('/diagnostics/run_system_tests', methods=['POST'])
def diagnostics_run_system_tests():
    import sys
    import subprocess
    import json
    try:
        proc = subprocess.run(
            [sys.executable, "run_tests.py", "--json"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="ignore",
            timeout=60
        )
        out = (proc.stdout or "").strip()
        # 取最後一行 JSON 輸出
        lines = [line.strip() for line in out.splitlines() if line.strip().startswith("{")]
        if lines:
            result_data = json.loads(lines[-1])
            return jsonify({"success": True, "result": result_data})
        return jsonify({
            "success": False,
            "error": proc.stderr or out or "無法解析測試輸出"
        }), 500
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500
