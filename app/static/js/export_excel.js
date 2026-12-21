/**
 * app/static/js/export_excel.js
 * 主播專頁「精美 Excel (.xlsx) / CSV 匯出」獨立模組
 *
 * 特色：
 * 1. 按需動態載入 ExcelJS（MIT 授權），零首屏效能負擔，支援動態站與純靜態站。
 * 2. 依主播 theme_color 自動演算 3 階和諧色票、關閉雜亂格線、中英日加權欄寬、凍結表頭與自動篩選。
 * 3. 多工作表跨頁互聯（總覽統計 / 歌單總表 / 完整演唱紀錄 / 全部影片清單 / 精選切片 / 活動紀錄 / 我的最愛），
 *    點擊即可在 Excel 內互相跳轉，並附可直接點擊的 YouTube 時間軸超連結與完整網址。
 */
(function () {
    'use strict';

    const EXCELJS_CDNS = [
        'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js',
        'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js',
    ];

    let excelJsLoadPromise = null;

    function t(key) {
        return typeof window._ === 'function' ? window._(key) : key;
    }

    function tf(key, vars) {
        if (typeof window._f === 'function') return window._f(key, vars);
        let out = t(key);
        if (vars) {
            Object.keys(vars).forEach(k => {
                out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), String(vars[k]));
            });
        }
        return out;
    }

    function notify(msg, type) {
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type || 'info');
        } else {
            alert(msg);
        }
    }

    function fmtTime(sec) {
        if (typeof window.formatSeconds === 'function') return window.formatSeconds(sec);
        const s0 = Math.max(0, parseInt(sec, 10) || 0);
        const h = Math.floor(s0 / 3600);
        const m = Math.floor((s0 % 3600) / 60);
        const s = s0 % 60;
        if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    function ytWatchUrl(videoId, seconds) {
        if (!videoId) return '';
        const sec = parseInt(seconds, 10) || 0;
        return sec > 0
            ? `https://www.youtube.com/watch?v=${videoId}&t=${sec}s`
            : `https://www.youtube.com/watch?v=${videoId}`;
    }

    // ------------------------------------------------------------------
    // 1. 按需載入 ExcelJS（雙 CDN 備援）
    // ------------------------------------------------------------------
    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.async = true;
            s.crossOrigin = 'anonymous';
            s.onload = () => resolve();
            s.onerror = () => {
                s.remove();
                reject(new Error(`Failed to load ${src}`));
            };
            document.head.appendChild(s);
        });
    }

    function ensureExcelJS() {
        if (window.ExcelJS && window.ExcelJS.Workbook) {
            return Promise.resolve(window.ExcelJS);
        }
        if (excelJsLoadPromise) return excelJsLoadPromise;

        excelJsLoadPromise = (async () => {
            for (const url of EXCELJS_CDNS) {
                try {
                    await loadScript(url);
                    if (window.ExcelJS && window.ExcelJS.Workbook) {
                        return window.ExcelJS;
                    }
                } catch (_err) {
                    // 嘗試下一個備援 CDN
                }
            }
            excelJsLoadPromise = null;
            throw new Error('EXCELJS_LOAD_FAILED');
        })();

        return excelJsLoadPromise;
    }

    // ------------------------------------------------------------------
    // 2. 主播主題色票演算器
    // ------------------------------------------------------------------
    function parseHexColor(hex) {
        if (!hex || typeof hex !== 'string') return { r: 139, g: 92, b: 246 };
        let clean = hex.trim().replace(/^#/, '');
        if (clean.length === 3) {
            clean = clean.split('').map(c => c + c).join('');
        }
        if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 139, g: 92, b: 246 };
        return {
            r: parseInt(clean.slice(0, 2), 16),
            g: parseInt(clean.slice(2, 4), 16),
            b: parseInt(clean.slice(4, 6), 16),
        };
    }

    function rgbToArgb({ r, g, b }) {
        const toHex = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
        return `FF${toHex(r)}${toHex(g)}${toHex(b)}`;
    }

    function mixRgb(c1, c2, ratio) {
        return {
            r: c1.r * (1 - ratio) + c2.r * ratio,
            g: c1.g * (1 - ratio) + c2.g * ratio,
            b: c1.b * (1 - ratio) + c2.b * ratio,
        };
    }

    function relativeLuminance({ r, g, b }) {
        const norm = v => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * norm(r) + 0.7152 * norm(g) + 0.0722 * norm(b);
    }

    function buildThemePalette(themeHex) {
        const base = parseHexColor(themeHex);
        const white = { r: 255, g: 255, b: 255 };
        const dark = { r: 15, g: 23, b: 42 };

        // 若主播主題色過亮，壓深一點作為橫幅與表頭，視覺更有質感且白字更清楚
        const baseLum = relativeLuminance(base);
        const primaryRgb = baseLum > 0.45 ? mixRgb(base, dark, 0.28) : base;
        const primaryText = relativeLuminance(primaryRgb) > 0.5 ? 'FF0F172A' : 'FFFFFFFF';
        const subHeaderRgb = mixRgb(primaryRgb, white, 0.86);
        const zebraRgb = mixRgb(primaryRgb, white, 0.95);
        const accentDarkRgb = mixRgb(primaryRgb, dark, 0.25);

        return {
            primary: rgbToArgb(primaryRgb),
            primaryText,
            subHeaderBg: rgbToArgb(subHeaderRgb),
            zebraBg: rgbToArgb(zebraRgb),
            accentText: rgbToArgb(accentDarkRgb),
            border: 'FFE2E8F0',
            borderStrong: 'FFCBD5E1',
            textDark: 'FF1E293B',
            textMuted: 'FF64748B',
            linkBlue: 'FF2563EB',
            white: 'FFFFFFFF',
            badgeOriginalBg: 'FFFEF3C7',
            badgeOriginalText: 'FF92400E',
            badgeCoverBg: 'FFEEF2FF',
            badgeCoverText: 'FF3730A3',
            videoBadges: {
                stream_singing: { bg: 'FFFCE7F3', fg: 'FF9D174D' },
                mv: { bg: 'FFEDE9FE', fg: 'FF5B21B6' },
                stream_other: { bg: 'FFE0F2FE', fg: 'FF075985' },
                short: { bg: 'FFDCFCE7', fg: 'FF166534' },
                other: { bg: 'FFF1F5F9', fg: 'FF475569' },
            },
        };
    }

    // ------------------------------------------------------------------
    // 3. 工具函式：工作表名稱、內部跳轉、字寬估算、樣式助手
    // ------------------------------------------------------------------
    function safeSheetName(name) {
        const cleaned = String(name || 'Sheet')
            .replace(/[:\\/?*[\]]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        return cleaned.slice(0, 31) || 'Sheet';
    }

    function internalRef(sheetName, cellRef) {
        const escaped = String(sheetName).replace(/'/g, "''");
        return `#'${escaped}'!${cellRef || 'A1'}`;
    }

    function estimateWidth(str) {
        if (str === null || str === undefined) return 0;
        const text = String(str);
        let maxLine = 0;
        text.split(/\r?\n/).forEach(line => {
            let w = 0;
            for (let i = 0; i < line.length; i++) {
                const code = line.charCodeAt(i);
                w += code > 0x2E80 ? 2.1 : 1.05;
            }
            if (w > maxLine) maxLine = w;
        });
        return maxLine;
    }

    const FONT_FAMILY = 'Microsoft JhengHei';

    function makeFont(opts) {
        return Object.assign({ name: FONT_FAMILY, size: 10.5 }, opts || {});
    }

    function thinBorder(colorArgb) {
        return { style: 'thin', color: { argb: colorArgb } };
    }

    function applyBannerHeader(ws, palette, colCount, titleText, subtitleText, overviewSheetName) {
        ws.mergeCells(1, 1, 1, overviewSheetName ? Math.max(1, colCount - 1) : colCount);
        const titleCell = ws.getCell(1, 1);
        titleCell.value = titleText;
        titleCell.font = makeFont({ size: 15, bold: true, color: { argb: palette.primaryText } });
        titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

        for (let c = 1; c <= colCount; c++) {
            const cell = ws.getCell(1, c);
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.primary } };
        }

        if (overviewSheetName && colCount >= 2) {
            const backCell = ws.getCell(1, colCount);
            backCell.value = {
                text: `↩ ${t('Back to Overview')}`,
                hyperlink: internalRef(overviewSheetName, 'A1'),
            };
            backCell.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.primaryText } });
            backCell.alignment = { vertical: 'middle', horizontal: 'center' };
        }
        ws.getRow(1).height = 34;

        // 第 2 列：副標題摘要列
        ws.mergeCells(2, 1, 2, colCount);
        const subCell = ws.getCell(2, 1);
        subCell.value = subtitleText;
        subCell.font = makeFont({ size: 9.5, color: { argb: palette.accentText } });
        subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        for (let c = 1; c <= colCount; c++) {
            const cell = ws.getCell(2, c);
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.subHeaderBg } };
            cell.border = { bottom: thinBorder(palette.borderStrong) };
        }
        ws.getRow(2).height = 22;
    }

    function styleTableHeaderRow(ws, rowIdx, headers, palette) {
        const row = ws.getRow(rowIdx);
        row.values = headers;
        row.height = 28;
        headers.forEach((_h, idx) => {
            const cell = row.getCell(idx + 1);
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.primary } };
            cell.font = makeFont({ size: 10.5, bold: true, color: { argb: palette.primaryText } });
            cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
            cell.border = {
                bottom: { style: 'medium', color: { argb: palette.borderStrong } },
            };
        });
    }

    function applyRowBaseStyle(row, colCount, isZebra, palette) {
        row.height = 23;
        for (let c = 1; c <= colCount; c++) {
            const cell = row.getCell(c);
            if (isZebra) {
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.zebraBg } };
            }
            cell.font = makeFont({ size: 10, color: { argb: palette.textDark } });
            cell.alignment = { vertical: 'middle', horizontal: 'left' };
            cell.border = { bottom: thinBorder(palette.border) };
        }
    }

    function applyBadgeCell(cell, text, bgArgb, fgArgb) {
        cell.value = text;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
        cell.font = makeFont({ size: 9.5, bold: true, color: { argb: fgArgb } });
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
    }

    function applyAutoWidths(ws, colSpecs, headerRowIdx) {
        colSpecs.forEach((spec, idx) => {
            const col = ws.getColumn(idx + 1);
            let maxW = estimateWidth(spec.header || '') + 4;
            ws.eachRow((row, rowNumber) => {
                if (rowNumber < headerRowIdx) return;
                const val = row.getCell(idx + 1).value;
                const text = (val && typeof val === 'object' && 'text' in val) ? val.text : val;
                const w = estimateWidth(text) + 3.5;
                if (w > maxW) maxW = w;
            });
            const minW = spec.min || 10;
            const maxCap = spec.max || 46;
            col.width = Math.max(minW, Math.min(maxCap, Math.ceil(maxW)));
        });
    }

    function configureSheetView(ws, freezeRow, colCount, filterRow) {
        ws.views = [{
            showGridLines: false,
            state: freezeRow > 0 ? 'frozen' : 'normal',
            ySplit: freezeRow > 0 ? freezeRow : 0,
        }];
        if (filterRow && colCount > 0) {
            ws.autoFilter = {
                from: { row: filterRow, column: 1 },
                to: { row: filterRow, column: colCount },
            };
        }
        ws.pageSetup = {
            orientation: 'landscape',
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
        };
    }

    // ------------------------------------------------------------------
    // 4. 資料彙整與預處理
    // ------------------------------------------------------------------
    function getActiveData() {
        const vt = window.vtuberData || {};
        const recs = window.recordsData || [];
        const vids = window.videosData || [];
        const clips = window.clipsData || [];
        const acts = window.activitiesData || [];
        const q = (typeof window.getSearchQuery === 'function' ? window.getSearchQuery() : '').trim().toLowerCase();

        // 讀取此主播的我的最愛
        let favList = [];
        try {
            const allFavs = JSON.parse(localStorage.getItem('vtsong_favorites') || '[]');
            if (Array.isArray(allFavs)) {
                favList = allFavs.filter(f => f && f.vtuberId === vt.id);
            }
        } catch (_e) {
            favList = [];
        }

        // 依搜尋詞過濾演唱紀錄
        let filteredRecs = recs;
        if (q) {
            filteredRecs = recs.filter(r => {
                const songMatch = typeof window.songMatchesQuery === 'function'
                    ? window.songMatchesQuery(r.song, q)
                    : (r.song && (r.song.title_main || '').toLowerCase().includes(q));
                const artistMatch = r.song && r.song.artists && r.song.artists.some(a =>
                    typeof window.artistMatchesQuery === 'function'
                        ? window.artistMatchesQuery(a, q)
                        : (a.name_main || '').toLowerCase().includes(q)
                );
                const videoMatch = r.video && r.video.title && r.video.title.toLowerCase().includes(q);
                const noteMatch = r.note && r.note.toLowerCase().includes(q);
                return songMatch || artistMatch || videoMatch || noteMatch;
            });
        }

        return { vt, recs, filteredRecs, vids, clips, acts, favList, searchQuery: q };
    }

    function getSongKey(song) {
        if (!song) return '';
        return song.id != null ? `id:${song.id}` : `t:${(song.title_main || '').trim().toLowerCase()}`;
    }

    function getSongArtistsText(song) {
        if (!song || !Array.isArray(song.artists) || song.artists.length === 0) return '';
        return song.artists.map(a => a.name_main).filter(Boolean).join(', ');
    }

    function getSongTypeLabel(songType) {
        if (songType === 'original') return t('Original Song');
        if (songType === 'cover') return t('Cover Song');
        return songType || '';
    }

    function classifyVideo(video, hasSingingRecords) {
        const vt = (video.video_type || '').toLowerCase();
        const titleLower = (video.title || '').toLowerCase();
        if (vt === 'stream_singing' || hasSingingRecords) {
            return { key: 'stream_singing', label: t('Singing Stream') };
        }
        if (vt === 'mv' || vt === 'cover' || vt === 'original') {
            return { key: 'mv', label: t('MV') };
        }
        if (vt === 'short' || vt === 'shorts' || titleLower.includes('shorts')) {
            return { key: 'short', label: 'Shorts' };
        }
        if (vt === 'stream_other' || vt === 'other') {
            return { key: 'stream_other', label: t('Other Streams') };
        }
        return { key: 'other', label: t('Other') };
    }

    function parseSocialLinks(raw) {
        if (!raw) return [];
        let arr = [];
        try {
            arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
        } catch (_e) {
            return [];
        }
        if (!Array.isArray(arr)) return [];
        return arr.map(item => {
            const url = typeof item === 'string' ? item : (item && item.url ? item.url : '');
            if (!url) return null;
            const lower = url.toLowerCase();
            let label = (item && item.name) || '';
            if (!label) {
                if (lower.includes('youtube.com') || lower.includes('youtu.be')) label = 'YouTube';
                else if (lower.includes('twitter.com') || lower.includes('x.com')) label = 'X (Twitter)';
                else if (lower.includes('twitch.tv')) label = 'Twitch';
                else if (lower.includes('discord')) label = 'Discord';
                else if (lower.includes('instagram.com')) label = 'Instagram';
                else if (lower.includes('facebook.com')) label = 'Facebook';
                else label = t('Website');
            }
            return { label, url };
        }).filter(Boolean);
    }

    function buildRepertoireList(targetRecords) {
        const map = new Map();
        targetRecords.forEach(r => {
            if (!r.song) return;
            const key = getSongKey(r.song);
            const dateStr = (r.video && r.video.published_at) ? r.video.published_at.split('T')[0] : '';
            if (!map.has(key)) {
                map.set(key, {
                    key,
                    song: r.song,
                    count: 0,
                    latestDate: dateStr,
                    latestVideoId: r.video_id || '',
                    latestVideoTitle: (r.video && r.video.title) || '',
                    latestTs: r.timestamp_seconds || 0,
                    notes: new Set(),
                });
            }
            const entry = map.get(key);
            entry.count += 1;
            if (r.note && r.note.trim()) entry.notes.add(r.note.trim());
            if (dateStr && (!entry.latestDate || dateStr > entry.latestDate)) {
                entry.latestDate = dateStr;
                entry.latestVideoId = r.video_id || '';
                entry.latestVideoTitle = (r.video && r.video.title) || '';
                entry.latestTs = r.timestamp_seconds || 0;
            }
        });
        return Array.from(map.values()).sort((a, b) => {
            if (b.count !== a.count) return b.count - a.count;
            return (b.latestDate || '').localeCompare(a.latestDate || '');
        });
    }

    function buildMergedVideos(allVideos, targetRecords) {
        const countByVideo = new Map();
        targetRecords.forEach(r => {
            if (!r.video_id) return;
            countByVideo.set(r.video_id, (countByVideo.get(r.video_id) || 0) + 1);
        });

        const merged = new Map();
        (allVideos || []).forEach(v => {
            if (!v || !v.video_id) return;
            merged.set(v.video_id, {
                video_id: v.video_id,
                title: v.title || v.video_id,
                published_at: v.published_at || '',
                video_type: v.video_type || 'other',
                songCount: countByVideo.get(v.video_id) || 0,
            });
        });

        // 補入在演唱紀錄裡出現但不在 videosData 中的影片（例如聯動外部頻道），確保內部連結 100% 不斷鏈
        targetRecords.forEach(r => {
            if (!r.video_id || merged.has(r.video_id)) return;
            merged.set(r.video_id, {
                video_id: r.video_id,
                title: (r.video && r.video.title) || r.video_id,
                published_at: (r.video && r.video.published_at) || '',
                video_type: 'stream_singing',
                songCount: countByVideo.get(r.video_id) || 0,
            });
        });

        return Array.from(merged.values()).sort((a, b) => {
            const da = (a.published_at || '').split('T')[0];
            const db = (b.published_at || '').split('T')[0];
            if (db !== da) return db.localeCompare(da);
            return (b.video_id || '').localeCompare(a.video_id || '');
        });
    }

    function resolveFavoriteRows(favList, allRecords) {
        // 用 video_id + timestamp_seconds 反查完整紀錄，補齊原唱/類型/直播標題
        const recByKey = new Map();
        allRecords.forEach(r => {
            const k = `${r.video_id || ''}:${parseInt(r.timestamp_seconds, 10) || 0}`;
            if (!recByKey.has(k)) recByKey.set(k, r);
        });
        return favList.map(f => {
            const k = `${f.videoId || ''}:${parseInt(f.ts, 10) || 0}`;
            const rec = recByKey.get(k) || null;
            return {
                fav: f,
                record: rec,
                song: rec ? rec.song : null,
                songTitle: (rec && rec.song && rec.song.title_main) || f.title || t('Unknown'),
                artists: rec && rec.song ? getSongArtistsText(rec.song) : '',
                songType: rec && rec.song ? (rec.song.song_type || 'cover') : '',
                dateStr: (rec && rec.video && rec.video.published_at) ? rec.video.published_at.split('T')[0] : '',
                videoId: f.videoId || (rec ? rec.video_id : ''),
                videoTitle: (rec && rec.video && rec.video.title) || '',
                ts: parseInt(f.ts, 10) || 0,
                note: (rec && rec.note) || '',
            };
        });
    }

    // ------------------------------------------------------------------
    // 5. Excel (.xlsx) 建置主流程
    // ------------------------------------------------------------------
    async function generateBeautifulExcel(options) {
        const ExcelJS = await ensureExcelJS();
        const data = getActiveData();
        const vt = data.vt;
        const vtName = vt.name_main || 'VTuber';
        const today = new Date().toISOString().split('T')[0];
        const palette = buildThemePalette(vt.theme_color);

        // 決定本次匯出的目標演唱紀錄
        let scopeLabel = t('Export scope: All records');
        let targetRecords = data.recs;
        if (options.scope === 'filtered' && data.searchQuery) {
            targetRecords = data.filteredRecs;
            scopeLabel = tf('Export scope: Search "{q}"', { q: data.searchQuery });
        } else if (options.scope === 'favorites') {
            const favResolved = resolveFavoriteRows(data.favList, data.recs);
            targetRecords = favResolved.map(fr => fr.record).filter(Boolean);
            scopeLabel = t('Export scope: My Favorites');
        }

        const repertoireList = buildRepertoireList(targetRecords);
        const mergedVideos = buildMergedVideos(
            options.scope === 'all' ? data.vids : [],
            targetRecords
        );
        const favResolved = resolveFavoriteRows(data.favList, data.recs);

        const include = {
            overview: Boolean(options.sheets.overview),
            repertoire: Boolean(options.sheets.repertoire),
            history: Boolean(options.sheets.history),
            videos: Boolean(options.sheets.videos),
            clips: Boolean(options.sheets.clips) && data.clips.length > 0,
            activities: Boolean(options.sheets.activities) && data.acts.length > 0,
            favorites: Boolean(options.sheets.favorites) && favResolved.length > 0,
        };

        if (!Object.values(include).some(Boolean)) {
            notify(t('Please select at least one sheet to export.'), 'warning');
            return false;
        }

        const names = {
            overview: safeSheetName(t('Sheet Overview')),
            repertoire: safeSheetName(t('Sheet Repertoire')),
            history: safeSheetName(t('Sheet History')),
            videos: safeSheetName(t('Sheet All Videos')),
            clips: safeSheetName(t('Sheet Clips')),
            activities: safeSheetName(t('Sheet Activities')),
            favorites: safeSheetName(t('Sheet Favorites')),
        };
        const overviewName = include.overview ? names.overview : null;

        // ── 第一階段：預先計算跨工作表互聯的目標列號 ──
        // 所有資料表都是：第 1 列橫幅、第 2 列副標題、第 3 列空白緩衝、第 4 列表頭、第 5 列起為資料
        const DATA_START_ROW = 5;
        const HEADER_ROW = 4;

        const songRowMap = new Map();       // songKey -> row in Repertoire
        const songTitleRowMap = new Map();  // lower title_main -> row in Repertoire
        if (include.repertoire) {
            repertoireList.forEach((item, idx) => {
                const rowNum = DATA_START_ROW + idx;
                songRowMap.set(item.key, rowNum);
                const titleKey = (item.song.title_main || '').trim().toLowerCase();
                if (titleKey && !songTitleRowMap.has(titleKey)) {
                    songTitleRowMap.set(titleKey, rowNum);
                }
            });
        }

        const videoRowMap = new Map();      // video_id -> row in All Videos
        if (include.videos) {
            mergedVideos.forEach((v, idx) => {
                videoRowMap.set(v.video_id, DATA_START_ROW + idx);
            });
        }

        const videoFirstHistoryRow = new Map(); // video_id -> first row in History
        if (include.history) {
            targetRecords.forEach((r, idx) => {
                if (r.video_id && !videoFirstHistoryRow.has(r.video_id)) {
                    videoFirstHistoryRow.set(r.video_id, DATA_START_ROW + idx);
                }
            });
        }

        const wb = new ExcelJS.Workbook();
        wb.creator = 'DDDiary (VTSong Database)';
        wb.created = new Date();
        wb.modified = new Date();

        // --------------------------------------------------------------
        // Sheet 1: 總覽統計（儀表板 + 社群連結 + 快捷目錄 + Top 10）
        // --------------------------------------------------------------
        if (include.overview) {
            const ws = wb.addWorksheet(names.overview, {
                properties: { tabColor: { argb: palette.primary } },
            });
            const TOTAL_COLS = 8;

            applyBannerHeader(
                ws,
                palette,
                TOTAL_COLS,
                `🎵 ${vtName} — ${t('Excel Workbook Title')}`,
                `${scopeLabel}  |  ${t('Exported on')}: ${today}  |  DDDiary`,
                null
            );

            let curRow = 4;

            // 主播簡介（若有）
            if (vt.description && vt.description.trim()) {
                ws.mergeCells(curRow, 1, curRow, TOTAL_COLS);
                const descCell = ws.getCell(curRow, 1);
                const cleanDesc = vt.description.replace(/\s+/g, ' ').trim();
                descCell.value = cleanDesc.length > 220 ? cleanDesc.slice(0, 220) + '…' : cleanDesc;
                descCell.font = makeFont({ size: 9.5, italic: true, color: { argb: palette.textMuted } });
                descCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
                ws.getRow(curRow).height = cleanDesc.length > 90 ? 34 : 22;
                curRow += 1;
            }

            // 社群連結列（若有）
            const socials = parseSocialLinks(vt.social_links);
            if (socials.length > 0) {
                const labelCell = ws.getCell(curRow, 1);
                labelCell.value = `🔗 ${t('Social Links')}`;
                labelCell.font = makeFont({ size: 10, bold: true, color: { argb: palette.accentText } });
                labelCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

                socials.slice(0, TOTAL_COLS - 1).forEach((s, idx) => {
                    const c = ws.getCell(curRow, idx + 2);
                    c.value = { text: s.label, hyperlink: s.url };
                    c.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.linkBlue } });
                    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.subHeaderBg } };
                    c.alignment = { vertical: 'middle', horizontal: 'center' };
                    c.border = {
                        top: thinBorder(palette.border),
                        bottom: thinBorder(palette.border),
                        left: thinBorder(palette.border),
                        right: thinBorder(palette.border),
                    };
                });
                ws.getRow(curRow).height = 24;
                curRow += 2;
            } else {
                curRow += 1;
            }

            // ── KPI 數據卡片（4 張，每張佔 2 欄）──
            const originalCount = repertoireList.filter(s => s.song && s.song.song_type === 'original').length;
            const kpis = [
                { label: t('Unique Songs'), value: repertoireList.length, unit: t('songs_unit') },
                { label: t('Total Performances'), value: targetRecords.length, unit: t('times_unit') },
                { label: t('All Videos'), value: mergedVideos.length, unit: t('videos_unit') },
                {
                    label: data.clips.length > 0 ? t('Featured Clips') : t('Original Song'),
                    value: data.clips.length > 0 ? data.clips.length : originalCount,
                    unit: data.clips.length > 0 ? t('videos_unit') : t('songs_unit'),
                },
            ];

            kpis.forEach((kpi, idx) => {
                const startCol = idx * 2 + 1;
                const endCol = startCol + 1;
                ws.mergeCells(curRow, startCol, curRow, endCol);
                ws.mergeCells(curRow + 1, startCol, curRow + 1, endCol);

                const topCell = ws.getCell(curRow, startCol);
                topCell.value = kpi.label;
                topCell.font = makeFont({ size: 9.5, bold: true, color: { argb: palette.textMuted } });
                topCell.alignment = { vertical: 'bottom', horizontal: 'center' };

                const valCell = ws.getCell(curRow + 1, startCol);
                valCell.value = `${kpi.value.toLocaleString()} ${kpi.unit}`;
                valCell.font = makeFont({ size: 17, bold: true, color: { argb: palette.accentText } });
                valCell.alignment = { vertical: 'middle', horizontal: 'center' };

                for (let r = curRow; r <= curRow + 1; r++) {
                    for (let c = startCol; c <= endCol; c++) {
                        const cell = ws.getCell(r, c);
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.subHeaderBg } };
                        cell.border = {
                            top: r === curRow ? { style: 'medium', color: { argb: palette.primary } } : undefined,
                            bottom: r === curRow + 1 ? thinBorder(palette.borderStrong) : undefined,
                            left: c === startCol ? thinBorder(palette.borderStrong) : undefined,
                            right: c === endCol ? thinBorder(palette.borderStrong) : undefined,
                        };
                    }
                }
            });
            ws.getRow(curRow).height = 22;
            ws.getRow(curRow + 1).height = 34;
            curRow += 3;

            // ── 快捷目錄導覽區（跨頁跳轉）──
            ws.mergeCells(curRow, 1, curRow, TOTAL_COLS);
            const navTitle = ws.getCell(curRow, 1);
            navTitle.value = `📑 ${t('Quick Sheet Directory')}`;
            navTitle.font = makeFont({ size: 11, bold: true, color: { argb: palette.primaryText } });
            navTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
            for (let c = 1; c <= TOTAL_COLS; c++) {
                ws.getCell(curRow, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.primary } };
            }
            ws.getRow(curRow).height = 26;
            curRow += 1;

            const navItems = [];
            if (include.repertoire) navItems.push({ name: names.repertoire, desc: tf('{n} unique songs', { n: repertoireList.length }) });
            if (include.history) navItems.push({ name: names.history, desc: tf('{n} performances', { n: targetRecords.length }) });
            if (include.videos) navItems.push({ name: names.videos, desc: tf('{n} videos with URLs', { n: mergedVideos.length }) });
            if (include.clips) navItems.push({ name: names.clips, desc: tf('{n} featured clips', { n: data.clips.length }) });
            if (include.activities) navItems.push({ name: names.activities, desc: tf('{n} activities', { n: data.acts.length }) });
            if (include.favorites) navItems.push({ name: names.favorites, desc: tf('{n} favorites', { n: favResolved.length }) });

            navItems.forEach((item, idx) => {
                const row = ws.getRow(curRow);
                row.height = 23;
                ws.mergeCells(curRow, 1, curRow, 3);
                ws.mergeCells(curRow, 4, curRow, TOTAL_COLS);

                const linkCell = ws.getCell(curRow, 1);
                linkCell.value = { text: `➜  ${item.name}`, hyperlink: internalRef(item.name, 'A1') };
                linkCell.font = makeFont({ size: 10.5, bold: true, underline: true, color: { argb: palette.linkBlue } });
                linkCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

                const descCell = ws.getCell(curRow, 4);
                descCell.value = item.desc;
                descCell.font = makeFont({ size: 10, color: { argb: palette.textMuted } });
                descCell.alignment = { vertical: 'middle', horizontal: 'left' };

                for (let c = 1; c <= TOTAL_COLS; c++) {
                    const cell = ws.getCell(curRow, c);
                    if (idx % 2 === 1) {
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.zebraBg } };
                    }
                    cell.border = { bottom: thinBorder(palette.border) };
                }
                curRow += 1;
            });

            curRow += 1;

            // ── 左右雙欄排行榜：Top 10 歌曲（左 1~4 欄）＆ Top 10 原唱歌手（右 5~8 欄）──
            const topSongs = repertoireList.slice(0, 10);
            const artistCounts = new Map();
            targetRecords.forEach(r => {
                if (!r.song || !Array.isArray(r.song.artists)) return;
                r.song.artists.forEach(a => {
                    if (!a || !a.name_main) return;
                    artistCounts.set(a.name_main, (artistCounts.get(a.name_main) || 0) + 1);
                });
            });
            const topArtists = Array.from(artistCounts.entries())
                .sort((a, b) => b[1] - a[1])
                .slice(0, 10);

            const maxSongCount = topSongs.length > 0 ? topSongs[0].count : 1;
            const maxArtistCount = topArtists.length > 0 ? topArtists[0][1] : 1;

            const makeBar = (val, maxVal) => {
                const filled = Math.max(1, Math.round((val / Math.max(1, maxVal)) * 8));
                return '█'.repeat(filled) + '░'.repeat(8 - filled) + `  ${val}`;
            };

            ws.mergeCells(curRow, 1, curRow, 4);
            ws.mergeCells(curRow, 5, curRow, 8);
            const leftH = ws.getCell(curRow, 1);
            leftH.value = `🏆 ${t('Top 10 Most Sung Songs')}`;
            leftH.font = makeFont({ size: 11, bold: true, color: { argb: palette.primaryText } });
            leftH.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

            const rightH = ws.getCell(curRow, 5);
            rightH.value = `🎤 ${t('Top 10 Original Artists')}`;
            rightH.font = makeFont({ size: 11, bold: true, color: { argb: palette.primaryText } });
            rightH.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

            for (let c = 1; c <= TOTAL_COLS; c++) {
                ws.getCell(curRow, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.primary } };
            }
            ws.getRow(curRow).height = 26;
            curRow += 1;

            // 子表頭
            const subLabels = ['#', t('Song Title'), t('Original Artist'), t('Times Sung'), '#', t('Original Artist'), '', t('Times Sung')];
            ws.mergeCells(curRow, 6, curRow, 7);
            subLabels.forEach((lbl, i) => {
                if (i === 6) return;
                const cell = ws.getCell(curRow, i + 1);
                cell.value = lbl;
                cell.font = makeFont({ size: 9.5, bold: true, color: { argb: palette.accentText } });
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.subHeaderBg } };
                cell.alignment = { vertical: 'middle', horizontal: (i === 0 || i === 3 || i === 4 || i === 7) ? 'center' : 'left' };
                cell.border = { bottom: thinBorder(palette.borderStrong) };
            });
            ws.getCell(curRow, 7).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.subHeaderBg } };
            ws.getCell(curRow, 7).border = { bottom: thinBorder(palette.borderStrong) };
            ws.getRow(curRow).height = 22;
            curRow += 1;

            const rankRows = Math.max(topSongs.length, topArtists.length);
            for (let i = 0; i < rankRows; i++) {
                ws.mergeCells(curRow, 6, curRow, 7);
                const isZebra = i % 2 === 1;
                const row = ws.getRow(curRow);
                row.height = 22;
                for (let c = 1; c <= TOTAL_COLS; c++) {
                    const cell = row.getCell(c);
                    if (isZebra) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.zebraBg } };
                    cell.font = makeFont({ size: 10, color: { argb: palette.textDark } });
                    cell.alignment = { vertical: 'middle', horizontal: 'left' };
                    cell.border = { bottom: thinBorder(palette.border) };
                }

                if (topSongs[i]) {
                    const sItem = topSongs[i];
                    const r1 = row.getCell(1);
                    r1.value = i + 1;
                    r1.alignment = { vertical: 'middle', horizontal: 'center' };
                    r1.font = makeFont({ size: 10, bold: i < 3, color: { argb: i < 3 ? palette.accentText : palette.textMuted } });

                    const r2 = row.getCell(2);
                    const targetRow = songRowMap.get(sItem.key);
                    if (include.repertoire && targetRow) {
                        r2.value = { text: sItem.song.title_main || '', hyperlink: internalRef(names.repertoire, `B${targetRow}`) };
                        r2.font = makeFont({ size: 10, bold: i < 3, underline: true, color: { argb: palette.linkBlue } });
                    } else {
                        r2.value = sItem.song.title_main || '';
                    }

                    row.getCell(3).value = getSongArtistsText(sItem.song);
                    const r4 = row.getCell(4);
                    r4.value = makeBar(sItem.count, maxSongCount);
                    r4.font = makeFont({ size: 9.5, color: { argb: palette.accentText } });
                }

                if (topArtists[i]) {
                    const [artistName, artistCnt] = topArtists[i];
                    const r5 = row.getCell(5);
                    r5.value = i + 1;
                    r5.alignment = { vertical: 'middle', horizontal: 'center' };
                    r5.font = makeFont({ size: 10, bold: i < 3, color: { argb: i < 3 ? palette.accentText : palette.textMuted } });
                    r5.border = { bottom: thinBorder(palette.border), left: thinBorder(palette.borderStrong) };

                    row.getCell(6).value = artistName;
                    const r8 = row.getCell(8);
                    r8.value = makeBar(artistCnt, maxArtistCount);
                    r8.font = makeFont({ size: 9.5, color: { argb: palette.accentText } });
                }
                curRow += 1;
            }

            // 固定總覽欄寬以確保雙欄卡片比例勻稱
            [6, 26, 20, 15, 6, 18, 12, 15].forEach((w, idx) => {
                ws.getColumn(idx + 1).width = w;
            });
            configureSheetView(ws, 0, TOTAL_COLS, null);
        }

        // --------------------------------------------------------------
        // Sheet 2: 歌單總表（去重 Repertoire）
        // --------------------------------------------------------------
        if (include.repertoire) {
            const ws = wb.addWorksheet(names.repertoire, {
                properties: { tabColor: { argb: palette.primary } },
            });
            const colSpecs = [
                { header: '#', min: 6, max: 8 },
                { header: t('Song Title'), min: 22, max: 42 },
                { header: t('Original Artist'), min: 16, max: 30 },
                { header: t('Song Type'), min: 11, max: 14 },
                { header: t('Times Sung'), min: 11, max: 13 },
                { header: t('Latest Date'), min: 13, max: 15 },
                { header: t('Latest Stream'), min: 24, max: 44 },
                { header: t('YouTube Link'), min: 16, max: 20 },
                { header: t('Note'), min: 14, max: 32 },
            ];

            applyBannerHeader(
                ws,
                palette,
                colSpecs.length,
                `🎵 ${vtName} — ${names.repertoire}`,
                `${tf('{n} unique songs', { n: repertoireList.length })}  |  ${scopeLabel}`,
                overviewName
            );
            ws.getRow(3).height = 8;
            styleTableHeaderRow(ws, HEADER_ROW, colSpecs.map(s => s.header), palette);

            repertoireList.forEach((item, idx) => {
                const rowIdx = DATA_START_ROW + idx;
                const row = ws.getRow(rowIdx);
                applyRowBaseStyle(row, colSpecs.length, idx % 2 === 1, palette);

                const c1 = row.getCell(1);
                c1.value = idx + 1;
                c1.alignment = { vertical: 'middle', horizontal: 'center' };
                c1.font = makeFont({ size: 9.5, color: { argb: palette.textMuted } });

                const c2 = row.getCell(2);
                c2.value = item.song.title_main || '';
                c2.font = makeFont({ size: 10.5, bold: true, color: { argb: palette.textDark } });

                row.getCell(3).value = getSongArtistsText(item.song);

                const isOrig = item.song.song_type === 'original';
                applyBadgeCell(
                    row.getCell(4),
                    getSongTypeLabel(item.song.song_type),
                    isOrig ? palette.badgeOriginalBg : palette.badgeCoverBg,
                    isOrig ? palette.badgeOriginalText : palette.badgeCoverText
                );

                const c5 = row.getCell(5);
                c5.value = item.count;
                c5.alignment = { vertical: 'middle', horizontal: 'center' };
                c5.font = makeFont({ size: 10.5, bold: true, color: { argb: palette.accentText } });

                const c6 = row.getCell(6);
                c6.value = item.latestDate || '';
                c6.alignment = { vertical: 'middle', horizontal: 'center' };

                const c7 = row.getCell(7);
                const vRow = videoRowMap.get(item.latestVideoId);
                if (include.videos && vRow && item.latestVideoTitle) {
                    c7.value = { text: item.latestVideoTitle, hyperlink: internalRef(names.videos, `C${vRow}`) };
                    c7.font = makeFont({ size: 10, underline: true, color: { argb: palette.linkBlue } });
                } else {
                    c7.value = item.latestVideoTitle || '';
                }

                const c8 = row.getCell(8);
                if (item.latestVideoId) {
                    c8.value = {
                        text: `▶ ${t('Watch')} (${fmtTime(item.latestTs)})`,
                        hyperlink: ytWatchUrl(item.latestVideoId, item.latestTs),
                    };
                    c8.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.linkBlue } });
                    c8.alignment = { vertical: 'middle', horizontal: 'center' };
                }

                row.getCell(9).value = Array.from(item.notes).join(' / ');
            });

            applyAutoWidths(ws, colSpecs, HEADER_ROW);
            configureSheetView(ws, HEADER_ROW, colSpecs.length, HEADER_ROW);
        }

        // --------------------------------------------------------------
        // Sheet 3: 完整演唱紀錄（History）
        // --------------------------------------------------------------
        if (include.history) {
            const ws = wb.addWorksheet(names.history, {
                properties: { tabColor: { argb: palette.primary } },
            });
            const colSpecs = [
                { header: t('Date Sung'), min: 13, max: 15 },
                { header: t('Song Title'), min: 22, max: 40 },
                { header: t('Original Artist'), min: 16, max: 28 },
                { header: t('Song Type'), min: 11, max: 14 },
                { header: t('Stream Title'), min: 26, max: 46 },
                { header: t('Timestamp'), min: 11, max: 13 },
                { header: t('YouTube Link'), min: 16, max: 20 },
                { header: t('Note'), min: 14, max: 30 },
            ];

            applyBannerHeader(
                ws,
                palette,
                colSpecs.length,
                `📜 ${vtName} — ${names.history}`,
                `${tf('{n} performances', { n: targetRecords.length })}  |  ${scopeLabel}`,
                overviewName
            );
            ws.getRow(3).height = 8;
            styleTableHeaderRow(ws, HEADER_ROW, colSpecs.map(s => s.header), palette);

            targetRecords.forEach((r, idx) => {
                const rowIdx = DATA_START_ROW + idx;
                const row = ws.getRow(rowIdx);
                applyRowBaseStyle(row, colSpecs.length, idx % 2 === 1, palette);

                const dateStr = (r.video && r.video.published_at) ? r.video.published_at.split('T')[0] : '';
                const c1 = row.getCell(1);
                c1.value = dateStr;
                c1.alignment = { vertical: 'middle', horizontal: 'center' };

                const songTitle = r.song ? (r.song.title_main || '') : '';
                const c2 = row.getCell(2);
                const sRow = r.song ? songRowMap.get(getSongKey(r.song)) : null;
                if (include.repertoire && sRow && songTitle) {
                    c2.value = { text: songTitle, hyperlink: internalRef(names.repertoire, `B${sRow}`) };
                    c2.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.linkBlue } });
                } else {
                    c2.value = songTitle;
                    c2.font = makeFont({ size: 10, bold: true, color: { argb: palette.textDark } });
                }

                row.getCell(3).value = getSongArtistsText(r.song);

                const songType = r.song ? (r.song.song_type || 'cover') : 'cover';
                const isOrig = songType === 'original';
                applyBadgeCell(
                    row.getCell(4),
                    getSongTypeLabel(songType),
                    isOrig ? palette.badgeOriginalBg : palette.badgeCoverBg,
                    isOrig ? palette.badgeOriginalText : palette.badgeCoverText
                );

                const videoTitle = (r.video && r.video.title) || '';
                const c5 = row.getCell(5);
                const vRow = videoRowMap.get(r.video_id);
                if (include.videos && vRow && videoTitle) {
                    c5.value = { text: videoTitle, hyperlink: internalRef(names.videos, `C${vRow}`) };
                    c5.font = makeFont({ size: 10, underline: true, color: { argb: palette.linkBlue } });
                } else {
                    c5.value = videoTitle;
                }

                const ts = r.timestamp_seconds || 0;
                const c6 = row.getCell(6);
                c6.value = fmtTime(ts);
                c6.alignment = { vertical: 'middle', horizontal: 'center' };
                c6.font = makeFont({ size: 9.5, color: { argb: palette.textMuted } });

                const c7 = row.getCell(7);
                if (r.video_id) {
                    c7.value = {
                        text: `▶ ${t('Watch')} (${fmtTime(ts)})`,
                        hyperlink: ytWatchUrl(r.video_id, ts),
                    };
                    c7.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.linkBlue } });
                    c7.alignment = { vertical: 'middle', horizontal: 'center' };
                }

                row.getCell(8).value = r.note || '';
            });

            applyAutoWidths(ws, colSpecs, HEADER_ROW);
            configureSheetView(ws, HEADER_ROW, colSpecs.length, HEADER_ROW);
        }

        // --------------------------------------------------------------
        // Sheet 4: 全部影片清單（All Videos + 完整網址 + 歌回跳轉）
        // --------------------------------------------------------------
        if (include.videos) {
            const ws = wb.addWorksheet(names.videos, {
                properties: { tabColor: { argb: palette.primary } },
            });
            const colSpecs = [
                { header: t('Published Date'), min: 13, max: 15 },
                { header: t('Video Category'), min: 13, max: 16 },
                { header: t('Video Title'), min: 30, max: 54 },
                { header: t('Songs Recorded'), min: 13, max: 16 },
                { header: t('Quick Open'), min: 13, max: 16 },
                { header: t('Full Video URL'), min: 44, max: 48 },
            ];

            applyBannerHeader(
                ws,
                palette,
                colSpecs.length,
                `🎬 ${vtName} — ${names.videos}`,
                `${tf('{n} videos with URLs', { n: mergedVideos.length })}  |  ${t('Click song count to jump to setlist')}`,
                overviewName
            );
            ws.getRow(3).height = 8;
            styleTableHeaderRow(ws, HEADER_ROW, colSpecs.map(s => s.header), palette);

            mergedVideos.forEach((v, idx) => {
                const rowIdx = DATA_START_ROW + idx;
                const row = ws.getRow(rowIdx);
                applyRowBaseStyle(row, colSpecs.length, idx % 2 === 1, palette);

                const dateStr = v.published_at ? v.published_at.split('T')[0] : '';
                const c1 = row.getCell(1);
                c1.value = dateStr;
                c1.alignment = { vertical: 'middle', horizontal: 'center' };

                const cat = classifyVideo(v, v.songCount > 0);
                const badge = palette.videoBadges[cat.key] || palette.videoBadges.other;
                applyBadgeCell(row.getCell(2), cat.label, badge.bg, badge.fg);

                const c3 = row.getCell(3);
                c3.value = v.title || '';
                c3.font = makeFont({ size: 10, bold: v.songCount > 0, color: { argb: palette.textDark } });

                const c4 = row.getCell(4);
                c4.alignment = { vertical: 'middle', horizontal: 'center' };
                const firstHistRow = videoFirstHistoryRow.get(v.video_id);
                if (v.songCount > 0 && include.history && firstHistRow) {
                    c4.value = {
                        text: `${v.songCount} ${t('songs_unit')} ➜`,
                        hyperlink: internalRef(names.history, `A${firstHistRow}`),
                    };
                    c4.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.linkBlue } });
                } else if (v.songCount > 0) {
                    c4.value = `${v.songCount} ${t('songs_unit')}`;
                    c4.font = makeFont({ size: 10, bold: true, color: { argb: palette.accentText } });
                } else {
                    c4.value = '—';
                    c4.font = makeFont({ size: 10, color: { argb: palette.textMuted } });
                }

                const fullUrl = ytWatchUrl(v.video_id, 0);
                const c5 = row.getCell(5);
                c5.value = { text: `▶ ${t('Open Video')}`, hyperlink: fullUrl };
                c5.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.linkBlue } });
                c5.alignment = { vertical: 'middle', horizontal: 'center' };

                const c6 = row.getCell(6);
                c6.value = { text: fullUrl, hyperlink: fullUrl };
                c6.font = makeFont({ size: 9.5, underline: true, color: { argb: palette.textMuted } });
            });

            applyAutoWidths(ws, colSpecs, HEADER_ROW);
            configureSheetView(ws, HEADER_ROW, colSpecs.length, HEADER_ROW);
        }

        // --------------------------------------------------------------
        // Sheet 5: 精選切片（Clips）
        // --------------------------------------------------------------
        if (include.clips) {
            const ws = wb.addWorksheet(names.clips, {
                properties: { tabColor: { argb: palette.primary } },
            });
            const colSpecs = [
                { header: t('Published Date'), min: 13, max: 15 },
                { header: t('Clip Title'), min: 28, max: 48 },
                { header: t('Clipper'), min: 14, max: 24 },
                { header: t('Related Song'), min: 18, max: 32 },
                { header: t('Tags'), min: 14, max: 26 },
                { header: t('Quick Open'), min: 13, max: 16 },
                { header: t('Full Video URL'), min: 44, max: 48 },
            ];

            applyBannerHeader(
                ws,
                palette,
                colSpecs.length,
                `✂️ ${vtName} — ${names.clips}`,
                tf('{n} featured clips', { n: data.clips.length }),
                overviewName
            );
            ws.getRow(3).height = 8;
            styleTableHeaderRow(ws, HEADER_ROW, colSpecs.map(s => s.header), palette);

            data.clips.forEach((c, idx) => {
                const rowIdx = DATA_START_ROW + idx;
                const row = ws.getRow(rowIdx);
                applyRowBaseStyle(row, colSpecs.length, idx % 2 === 1, palette);

                const c1 = row.getCell(1);
                c1.value = c.published_at ? c.published_at.split('T')[0] : '';
                c1.alignment = { vertical: 'middle', horizontal: 'center' };

                row.getCell(2).value = c.title || '';
                row.getCell(3).value = c.author_name || '';

                const c4 = row.getCell(4);
                const relTitle = c.song_title || '';
                const matchedRow = relTitle ? songTitleRowMap.get(relTitle.trim().toLowerCase()) : null;
                if (include.repertoire && matchedRow) {
                    c4.value = { text: relTitle, hyperlink: internalRef(names.repertoire, `B${matchedRow}`) };
                    c4.font = makeFont({ size: 10, underline: true, color: { argb: palette.linkBlue } });
                } else {
                    c4.value = relTitle;
                }

                row.getCell(5).value = c.tags || '';

                const fullUrl = ytWatchUrl(c.video_id, 0);
                const c6 = row.getCell(6);
                c6.value = { text: `▶ ${t('Watch')}`, hyperlink: fullUrl };
                c6.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.linkBlue } });
                c6.alignment = { vertical: 'middle', horizontal: 'center' };

                const c7 = row.getCell(7);
                c7.value = { text: fullUrl, hyperlink: fullUrl };
                c7.font = makeFont({ size: 9.5, underline: true, color: { argb: palette.textMuted } });
            });

            applyAutoWidths(ws, colSpecs, HEADER_ROW);
            configureSheetView(ws, HEADER_ROW, colSpecs.length, HEADER_ROW);
        }

        // --------------------------------------------------------------
        // Sheet 6: 活動紀錄（Activities）
        // --------------------------------------------------------------
        if (include.activities) {
            const ws = wb.addWorksheet(names.activities, {
                properties: { tabColor: { argb: palette.primary } },
            });
            const colSpecs = [
                { header: t('Date'), min: 13, max: 15 },
                { header: t('Category'), min: 13, max: 18 },
                { header: t('Activity Title'), min: 30, max: 52 },
                { header: t('Link'), min: 30, max: 50 },
            ];

            applyBannerHeader(
                ws,
                palette,
                colSpecs.length,
                `📅 ${vtName} — ${names.activities}`,
                tf('{n} activities', { n: data.acts.length }),
                overviewName
            );
            ws.getRow(3).height = 8;
            styleTableHeaderRow(ws, HEADER_ROW, colSpecs.map(s => s.header), palette);

            data.acts.forEach((a, idx) => {
                const rowIdx = DATA_START_ROW + idx;
                const row = ws.getRow(rowIdx);
                applyRowBaseStyle(row, colSpecs.length, idx % 2 === 1, palette);

                const c1 = row.getCell(1);
                c1.value = a.event_date ? a.event_date.split('T')[0] : '';
                c1.alignment = { vertical: 'middle', horizontal: 'center' };

                const c2 = row.getCell(2);
                c2.value = a.activity_type || '';
                c2.alignment = { vertical: 'middle', horizontal: 'center' };

                row.getCell(3).value = a.title || '';

                const c4 = row.getCell(4);
                if (a.link_url) {
                    c4.value = { text: a.link_url, hyperlink: a.link_url };
                    c4.font = makeFont({ size: 9.5, underline: true, color: { argb: palette.linkBlue } });
                }
            });

            applyAutoWidths(ws, colSpecs, HEADER_ROW);
            configureSheetView(ws, HEADER_ROW, colSpecs.length, HEADER_ROW);
        }

        // --------------------------------------------------------------
        // Sheet 7: 我的最愛（Favorites）
        // --------------------------------------------------------------
        if (include.favorites) {
            const ws = wb.addWorksheet(names.favorites, {
                properties: { tabColor: { argb: 'FFEF4444' } },
            });
            const colSpecs = [
                { header: t('Song Title'), min: 22, max: 40 },
                { header: t('Original Artist'), min: 16, max: 28 },
                { header: t('Song Type'), min: 11, max: 14 },
                { header: t('Date Sung'), min: 13, max: 15 },
                { header: t('Stream Title'), min: 24, max: 44 },
                { header: t('Timestamp'), min: 11, max: 13 },
                { header: t('YouTube Link'), min: 16, max: 20 },
            ];

            applyBannerHeader(
                ws,
                palette,
                colSpecs.length,
                `❤️ ${vtName} — ${names.favorites}`,
                tf('{n} favorites', { n: favResolved.length }),
                overviewName
            );
            ws.getRow(3).height = 8;
            styleTableHeaderRow(ws, HEADER_ROW, colSpecs.map(s => s.header), palette);

            favResolved.forEach((item, idx) => {
                const rowIdx = DATA_START_ROW + idx;
                const row = ws.getRow(rowIdx);
                applyRowBaseStyle(row, colSpecs.length, idx % 2 === 1, palette);

                const c1 = row.getCell(1);
                const sRow = item.song
                    ? songRowMap.get(getSongKey(item.song))
                    : songTitleRowMap.get(item.songTitle.trim().toLowerCase());
                if (include.repertoire && sRow) {
                    c1.value = { text: item.songTitle, hyperlink: internalRef(names.repertoire, `B${sRow}`) };
                    c1.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.linkBlue } });
                } else {
                    c1.value = item.songTitle;
                    c1.font = makeFont({ size: 10, bold: true, color: { argb: palette.textDark } });
                }

                row.getCell(2).value = item.artists;

                if (item.songType) {
                    const isOrig = item.songType === 'original';
                    applyBadgeCell(
                        row.getCell(3),
                        getSongTypeLabel(item.songType),
                        isOrig ? palette.badgeOriginalBg : palette.badgeCoverBg,
                        isOrig ? palette.badgeOriginalText : palette.badgeCoverText
                    );
                }

                const c4 = row.getCell(4);
                c4.value = item.dateStr;
                c4.alignment = { vertical: 'middle', horizontal: 'center' };

                const c5 = row.getCell(5);
                const vRow = videoRowMap.get(item.videoId);
                if (include.videos && vRow && item.videoTitle) {
                    c5.value = { text: item.videoTitle, hyperlink: internalRef(names.videos, `C${vRow}`) };
                    c5.font = makeFont({ size: 10, underline: true, color: { argb: palette.linkBlue } });
                } else {
                    c5.value = item.videoTitle;
                }

                const c6 = row.getCell(6);
                c6.value = fmtTime(item.ts);
                c6.alignment = { vertical: 'middle', horizontal: 'center' };

                const c7 = row.getCell(7);
                if (item.videoId) {
                    c7.value = {
                        text: `▶ ${t('Watch')} (${fmtTime(item.ts)})`,
                        hyperlink: ytWatchUrl(item.videoId, item.ts),
                    };
                    c7.font = makeFont({ size: 10, bold: true, underline: true, color: { argb: palette.linkBlue } });
                    c7.alignment = { vertical: 'middle', horizontal: 'center' };
                }
            });

            applyAutoWidths(ws, colSpecs, HEADER_ROW);
            configureSheetView(ws, HEADER_ROW, colSpecs.length, HEADER_ROW);
        }

        // ── 寫出二進位並觸發下載 ──
        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${vtName}_${t('csv_filename_part')}_${today}.xlsx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        const sheetCount = wb.worksheets.length;
        notify(tf('Exported styled Excel ({sheets} sheets)!', { sheets: sheetCount }), 'success');
        return true;
    }

    // ------------------------------------------------------------------
    // 6. 匯出設定彈窗（Export Modal）互動控制
    // ------------------------------------------------------------------
    function syncExportModalState() {
        const data = getActiveData();
        const hasSearch = Boolean(data.searchQuery);
        const hasFavs = data.favList.length > 0;
        const hasClips = data.clips.length > 0;
        const hasActs = data.acts.length > 0;

        const setText = (id, txt) => {
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
        };

        const uniqueTotal = buildRepertoireList(data.recs).length;
        const allVideosCount = buildMergedVideos(data.vids, data.recs).length;

        setText('export-count-all', tf('{n} records / {u} songs', { n: data.recs.length, u: uniqueTotal }));
        setText(
            'export-count-filtered',
            hasSearch
                ? tf('"{q}" ({n} records)', { q: data.searchQuery, n: data.filteredRecs.length })
                : t('No active search filter')
        );
        setText('export-count-favorites', tf('{n} favorites', { n: data.favList.length }));

        setText('export-badge-videos', String(allVideosCount));
        setText('export-badge-clips', String(data.clips.length));
        setText('export-badge-activities', String(data.acts.length));
        setText('export-badge-favorites', String(data.favList.length));

        // 切換可否點選
        const filteredRadio = document.getElementById('export-scope-filtered');
        const favRadio = document.getElementById('export-scope-favorites');
        const allRadio = document.getElementById('export-scope-all');

        if (filteredRadio) {
            filteredRadio.disabled = !hasSearch || data.filteredRecs.length === 0;
            filteredRadio.closest('.export-radio-row')?.classList.toggle('is-disabled', filteredRadio.disabled);
        }
        if (favRadio) {
            favRadio.disabled = !hasFavs;
            favRadio.closest('.export-radio-row')?.classList.toggle('is-disabled', favRadio.disabled);
        }
        // 若有正在搜尋，預設選「目前搜尋結果」，否則選「全部」
        if (hasSearch && data.filteredRecs.length > 0 && filteredRadio) {
            filteredRadio.checked = true;
        } else if (allRadio) {
            allRadio.checked = true;
        }

        const toggleSheetOpt = (id, available, defaultChecked) => {
            const cb = document.getElementById(id);
            if (!cb) return;
            cb.disabled = !available;
            cb.checked = available && defaultChecked;
            cb.closest('.export-check-chip')?.classList.toggle('is-disabled', !available);
        };
        toggleSheetOpt('export-sheet-clips', hasClips, hasClips);
        toggleSheetOpt('export-sheet-activities', hasActs, hasActs);
        toggleSheetOpt('export-sheet-favorites', hasFavs, hasFavs);

        onExportFormatChange();
    }

    function onExportFormatChange() {
        const fmtInput = document.querySelector('input[name="export-format"]:checked');
        const isXlsx = !fmtInput || fmtInput.value === 'xlsx';
        const sheetsBlock = document.getElementById('export-sheets-section');
        if (sheetsBlock) {
            sheetsBlock.style.display = isXlsx ? 'block' : 'none';
        }
        document.querySelectorAll('.export-format-card').forEach(card => {
            const input = card.querySelector('input[name="export-format"]');
            card.classList.toggle('is-selected', Boolean(input && input.checked));
        });
    }

    window.onExportFormatChange = onExportFormatChange;

    window.openExportModal = function () {
        const modal = document.getElementById('export-modal');
        if (!modal) {
            if (typeof window.exportToCsv === 'function') window.exportToCsv();
            return;
        }
        syncExportModalState();
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    };

    window.closeExportModal = function () {
        const modal = document.getElementById('export-modal');
        if (!modal) return;
        modal.style.display = 'none';
        document.body.style.overflow = '';
    };

    window.runExportFromModal = async function () {
        const confirmBtn = document.getElementById('export-confirm-btn');
        if (confirmBtn && confirmBtn.disabled) return;

        const fmtInput = document.querySelector('input[name="export-format"]:checked');
        const scopeInput = document.querySelector('input[name="export-scope"]:checked');
        const format = fmtInput ? fmtInput.value : 'xlsx';
        const scope = scopeInput ? scopeInput.value : 'all';

        if (format === 'csv') {
            if (typeof window.exportToCsv === 'function') {
                window.exportToCsv(scope);
            }
            window.closeExportModal();
            return;
        }

        const isChecked = id => Boolean(document.getElementById(id)?.checked);
        const options = {
            scope,
            sheets: {
                overview: isChecked('export-sheet-overview'),
                repertoire: isChecked('export-sheet-repertoire'),
                history: isChecked('export-sheet-history'),
                videos: isChecked('export-sheet-videos'),
                clips: isChecked('export-sheet-clips'),
                activities: isChecked('export-sheet-activities'),
                favorites: isChecked('export-sheet-favorites'),
            },
        };

        const origHtml = confirmBtn ? confirmBtn.innerHTML : '';
        if (confirmBtn) {
            confirmBtn.disabled = true;
            confirmBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${t('Generating Excel...')}`;
        }

        try {
            const ok = await generateBeautifulExcel(options);
            if (ok) window.closeExportModal();
        } catch (err) {
            console.error('Excel export failed:', err);
            if (err && err.message === 'EXCELJS_LOAD_FAILED') {
                notify(t('Could not load Excel library (network offline?). Try CSV format instead.'), 'error');
            } else {
                notify(t('Excel export failed. Please try again or use CSV format.'), 'error');
            }
        } finally {
            if (confirmBtn) {
                confirmBtn.disabled = false;
                confirmBtn.innerHTML = origHtml;
            }
        }
    };

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            const modal = document.getElementById('export-modal');
            if (modal && modal.style.display === 'flex') {
                window.closeExportModal();
            }
        }
    });
})();
