"""後台路由：依資源拆分成多個模組，這裡負責全部匯入以完成註冊。

endpoint 名稱沿用函式名稱（例如 url_for('admin.list_vtubers')），拆分後不變。
"""
from app.blueprints.admin import (  # noqa: F401
    dashboard,
    vtubers,
    songs,
    artists,
    videos,
    records,
    activities,
    diagnostics,
    backup,
    bulk,
    clip_authors,
    clips,
    playlist_import,
)
