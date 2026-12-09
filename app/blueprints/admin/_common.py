"""後台各模組共用的小工具與常數。"""
from flask import request, redirect, url_for

# 後台列表一次載入全部資料（頁面在瀏覽器端搜尋／排序，沒有分頁）；原本寫死 1000 筆，
# 歌曲與演唱紀錄超過 1000 筆後最舊的資料就看不到了
ADMIN_LIST_LIMIT = 100_000

VALID_VIDEO_TYPES = {'stream_singing', 'stream_other', 'cover_mv', 'original_mv', 'short', 'schedule', 'announcement', 'clip'}


def redirect_with_args(endpoint, **explicit_args):
    """重定向並完整保留目前請求的查詢參數 (search, vtuber_id, _anchor 等)"""
    args = dict(request.args)
    args.update(explicit_args)
    args = {k: v for k, v in args.items() if v is not None}
    return redirect(url_for(endpoint, **args))
