
// Data from window
const vtuber = window.vtuberData || {};
const videos = window.videosData || [];
const activities = window.activitiesData || [];
const records = window.recordsData || [];

function escapeHtml(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeJsInAttr(str) {
    return String(str == null ? '' : str)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\r?\n/g, ' ')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function buildArtistsCatalogUrl(artistId, query) {
    const base = window.ARTISTS_PAGE_URL || '/artists';
    const params = [];
    if (artistId) params.push('artist=' + encodeURIComponent(String(artistId)));
    if (query) params.push('q=' + encodeURIComponent(query));
    return params.length ? `${base}?${params.join('&')}` : base;
}

// 這位主播唱過的歌中，還有哪些其他主播唱過：{song_id: [[主播ID, 名稱, 場數], ...]}
const songOthers = window.songOthersData || {};

// 歌單上的「另有 N 位主播唱過」膠囊：點了到原唱歌手歌單，直接篩出這首歌比對各主播版本
function otherSingersChipHtml(song) {
    const others = songOthers[song.id];
    if (!others || others.length === 0) return '';
    const artist = (song.artists || []).find(a => a.id);
    const tip = others.map(o => _f('{name}: {n} times', { name: o[1], n: o[2] })).join('\n');
    const label = escapeHtml(_f('{n} other VTubers', { n: others.length }));
    const icon = '<i class="fa-solid fa-user-group" style="font-size:10px; opacity:0.8;"></i>';
    if (!artist) {
        return `<span class="chip chip-others" title="${escapeHtml(tip)}">${icon}${label}</span>`;
    }
    const url = buildArtistsCatalogUrl(artist.id, song.title_main);
    return `<a class="chip chip-others" href="${escapeHtml(url)}" onclick="event.stopPropagation();" title="${escapeHtml(_('Compare versions by other VTubers') + '\n' + tip)}">${icon}${label}</a>`;
}

// Active states
let currentTab = 'requestable'; // 預設分頁是「歌單」，與 profile.html 的 active 標記一致
let searchQuery = '';
let currentOtherVideoFilter = 'all';
let currentRepertoireSort = 'count';

function startShareApp() {
    initTabs();
    // ?tab=history 之類的網址可直接開指定分頁
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (tabParam && tabParam !== currentTab && document.getElementById(`tab-link-${tabParam}`)) {
        currentTab = tabParam;
        window.switchTab(tabParam);
    }
    initSearch();
    if (typeof syncPlayerControlsUI === 'function') syncPlayerControlsUI();
    updateFavoritesCount();
    renderAll();
    checkUrlAutoPlay();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startShareApp);
} else {
    startShareApp();
}

function initTabs() {
    window.switchTab = (tabId) => {
        // Update sidebar links
        document.querySelectorAll('.tab-item').forEach(link => {
            link.classList.remove('active');
        });
        const activeLink = document.getElementById(`tab-link-${tabId}`);
        if (activeLink) activeLink.classList.add('active');

        // Update mobile horizontal tab pills
        document.querySelectorAll('.mobile-tab-pill').forEach(pill => {
            if (pill.getAttribute('data-tab') === tabId) {
                pill.classList.add('active');
                // 只水平捲動膠囊列；scrollIntoView 在手機上會連帶捲動整頁，和下面的回頂端互相干擾
                const bar = pill.parentElement;
                if (bar) {
                    const left = pill.offsetLeft - (bar.clientWidth - pill.offsetWidth) / 2;
                    try { bar.scrollTo({ left: Math.max(0, left), behavior: 'smooth' }); } catch (e) { bar.scrollLeft = Math.max(0, left); }
                }
            } else {
                pill.classList.remove('active');
            }
        });

        // Update panes
        document.querySelectorAll('.tab-pane').forEach(pane => {
            pane.classList.remove('active');
        });
        const activePane = document.getElementById(`pane-${tabId}`);
        if (activePane) activePane.classList.add('active');

        const tabChanged = currentTab !== tabId;
        currentTab = tabId;
        
        // Auto-close sidebar on mobile if open
        const sidebar = document.getElementById('app-sidebar');
        const overlay = document.getElementById('sidebar-overlay');
        if (sidebar && sidebar.classList.contains('show')) {
            sidebar.classList.remove('show');
            if (overlay) overlay.classList.remove('active');
        }

        renderCurrentTab(); // re-render or filter
        if (tabChanged) scrollPageToTop();
    };
    
    // Toggle sidebar function
    window.toggleSidebar = () => {
        const sidebar = document.getElementById('app-sidebar');
        const overlay = document.getElementById('sidebar-overlay');
        if (sidebar) sidebar.classList.toggle('show');
        if (overlay) overlay.classList.toggle('active');
    };

    // Toggle desktop collapse
    window.toggleDesktopSidebar = () => {
        const layout = document.querySelector('.app-layout');
        if (layout) layout.classList.toggle('collapsed');
    };
}

// 手機上若頁面還在慣性捲動，單次 scrollTo 常被吃掉，所以先停住慣性再於下一幀補一次
function forceWindowScroll(top) {
    const el = document.scrollingElement || document.documentElement;
    const apply = () => {
        window.scrollTo(0, top);
        if (el) el.scrollTop = top;
    };
    if (el) {
        const prev = el.style.overflow;
        el.style.overflow = 'hidden';
        apply();
        el.style.overflow = prev;
    } else {
        apply();
    }
    requestAnimationFrame(apply);
}

function scrollPageToTop() {
    forceWindowScroll(0);
}

// 分頁內的篩選標籤：若已往下捲過分頁開頭，就捲回分頁開頭（扣掉手機上黏在頂部的導覽列）
function scrollToActivePaneTop() {
    const pane = document.querySelector('.tab-pane.active');
    if (!pane) return;
    let stickyOffset = 0;
    ['.mobile-navbar', '.mobile-tabs-bar'].forEach(sel => {
        const el = document.querySelector(sel);
        if (el && getComputedStyle(el).display !== 'none') stickyOffset += el.offsetHeight;
    });
    const target = Math.max(0, pane.getBoundingClientRect().top + window.scrollY - stickyOffset - 8);
    if (window.scrollY > target) forceWindowScroll(target);
}

function initSearch() {
    const searchInput = document.getElementById('share-search-input');
    const clearBtn = document.getElementById('clear-search-btn');
    let shareSearchTimer = null;

    window.getSearchQuery = () => searchQuery;

    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            searchQuery = e.target.value.trim().toLowerCase();
            if (clearBtn) clearBtn.style.display = searchQuery ? 'block' : 'none';
            clearTimeout(shareSearchTimer);
            shareSearchTimer = setTimeout(() => {
                renderCurrentTab();
            }, 150);
        });
    }

    window.clearSearchInput = () => {
        clearTimeout(shareSearchTimer);
        if (searchInput) {
            searchInput.value = '';
            searchQuery = '';
            if (clearBtn) clearBtn.style.display = 'none';
            renderCurrentTab();
        }
    };
}

// Player & Playlist state
let currentPlaylist = [];
let currentPlayIndex = -1;
let isAutoplayEnabled = localStorage.getItem('vtsong_autoplay') !== 'false';
let isShuffleEnabled = localStorage.getItem('vtsong_shuffle') === 'true';
const shuffleQueue = createShuffleQueue();

function syncPlayerControlsUI() {
    const autoplayBtn = document.getElementById('player-autoplay-btn');
    if (autoplayBtn) {
        if (isAutoplayEnabled) autoplayBtn.classList.add('active');
        else autoplayBtn.classList.remove('active');
    }
    const shuffleBtn = document.getElementById('player-shuffle-btn');
    if (shuffleBtn) {
        if (isShuffleEnabled) shuffleBtn.classList.add('active');
        else shuffleBtn.classList.remove('active');
    }
}
window.syncPlayerControlsUI = syncPlayerControlsUI;

function artistMatchesQuery(a, q) {
    if (!a || !q) return false;
    return (
        (a.name_main && a.name_main.toLowerCase().includes(q)) ||
        (a.name_en && a.name_en.toLowerCase().includes(q)) ||
        (a.name_ja && a.name_ja.toLowerCase().includes(q)) ||
        (a.name_zh && a.name_zh.toLowerCase().includes(q)) ||
        (a.name_romaji && a.name_romaji.toLowerCase().includes(q))
    );
}

// 歌名比對主標題與日文／中文／羅馬拼音標題（有填才會出現在資料中）
function songMatchesQuery(song, q) {
    if (!song || !q) return false;
    return [song.title_main, song.title_ja, song.title_zh, song.title_romaji]
        .some(t => t && t.toLowerCase().includes(q));
}

function buildPlaylistForCurrentTab() {
    let list = [];
    if (currentTab === 'history') {
        list = filterHistoryRecords().map((r, i) => ({
            id: r.id || ('hist_' + i),
            videoId: r.video_id,
            timestamp: r.timestamp_seconds || 0,
            title: r.song ? r.song.title_main : 'Unknown Song',
            singer: (r.song && r.song.artists && r.song.artists.length > 0) ? r.song.artists.map(a => a.name_main).join(', ') : (vtuber.name_main || '')
        }));
    } else if (currentTab === 'favorites') {
        list = filterFavorites().map(f => ({
            id: f.key,
            videoId: f.videoId,
            timestamp: f.t || 0,
            title: f.title,
            singer: f.singer || (vtuber.name_main || '')
        }));
    } else if (currentTab === 'requestable') {
        const uniqueSongs = new Map();
        records.forEach(r => {
            if (!r.song) return;
            if (!uniqueSongs.has(r.song.id)) uniqueSongs.set(r.song.id, r.song);
        });
        let songs = Array.from(uniqueSongs.values());
        if (searchQuery) {
            songs = songs.filter(s => 
                songMatchesQuery(s, searchQuery) ||
                (s.artists && s.artists.some(a => artistMatchesQuery(a, searchQuery)))
            );
        }
        list = songs.map((s, i) => {
            const songRecord = records.find(r => r.song && r.song.id === s.id);
            return {
                id: s.id || ('req_' + i),
                videoId: songRecord && songRecord.video_id ? songRecord.video_id : '',
                timestamp: songRecord ? songRecord.timestamp_seconds : 0,
                title: s.title_main,
                singer: (s.artists && s.artists.length > 0) ? s.artists.map(a => a.name_main).join(', ') : (vtuber.name_main || '')
            };
        }).filter(item => item.videoId);
    } else if (currentTab === 'mv') {
        let vids = videos.filter(v => ['cover_mv', 'original_mv'].includes(v.video_type));
        if (searchQuery) vids = vids.filter(v => v.title.toLowerCase().includes(searchQuery));
        list = vids.map(v => ({
            id: v.video_id,
            videoId: v.video_id,
            timestamp: 0,
            title: v.title,
            singer: vtuber.name_main || ''
        }));
    } else if (currentTab === 'singing') {
        let vids = videos.filter(v => v.video_type === 'stream_singing');
        if (searchQuery) vids = vids.filter(v => v.title.toLowerCase().includes(searchQuery));
        list = vids.map(v => ({
            id: v.video_id,
            videoId: v.video_id,
            timestamp: 0,
            title: v.title,
            singer: vtuber.name_main || ''
        }));
    }

    if (list.length === 0) {
        // Fallback: all singing records
        list = records.map((r, i) => ({
            id: r.id || ('all_' + i),
            videoId: r.video_id,
            timestamp: r.timestamp_seconds || 0,
            title: r.song ? r.song.title_main : 'Unknown Song',
            singer: (r.song && r.song.artists && r.song.artists.length > 0) ? r.song.artists.map(a => a.name_main).join(', ') : (vtuber.name_main || '')
        })).filter(item => item.videoId);
    }
    return list;
}

function updatePlayingTrackHighlight(videoId, timestamp) {
    document.querySelectorAll('.track-item').forEach(el => {
        el.classList.remove('is-playing');
    });
    // Find track item with matching videoId and timestamp
    document.querySelectorAll('.track-item').forEach(el => {
        const onclickAttr = el.getAttribute('onclick') || '';
        if (onclickAttr.includes(`'${videoId}'`) && (onclickAttr.includes(`, ${timestamp},`) || onclickAttr.includes(`, ${timestamp})`))) {
            el.classList.add('is-playing');
            // 連續播放進入已收合的場次時，自動展開讓播放中的歌曲看得到
            const group = el.closest('details.stream-group');
            if (group && !group.open) {
                group.open = true;
                historyGroupOpenState.set(group.dataset.videoId, true);
            }
        }
    });
}

function onPlayerStateChange(event) {
    const playIcon = document.getElementById('player-play-icon');
    const playerCard = document.getElementById('player-card');
    if (event.data === YT.PlayerState.PLAYING) {
        if (playIcon) playIcon.className = 'fa-solid fa-pause';
        if (playerCard) playerCard.classList.add('is-playing');
    } else if (event.data === YT.PlayerState.PAUSED) {
        if (playIcon) playIcon.className = 'fa-solid fa-play';
        if (playerCard) playerCard.classList.remove('is-playing');
    } else if (event.data === YT.PlayerState.ENDED) {
        if (playIcon) playIcon.className = 'fa-solid fa-play';
        if (playerCard) playerCard.classList.remove('is-playing');
        if (isAutoplayEnabled) {
            setTimeout(() => {
                playNextSong();
            }, 600);
        }
    }
}

window.togglePlayPause = () => {
    if (!ytPlayer || typeof ytPlayer.getPlayerState !== 'function') {
        if (currentPlaylist.length === 0) {
            window.startRadioMode();
        } else {
            window.playNextSong();
        }
        return;
    }
    const state = ytPlayer.getPlayerState();
    if (state === YT.PlayerState.PLAYING) {
        ytPlayer.pauseVideo();
    } else {
        ytPlayer.playVideo();
    }
};

window.toggleAutoplay = () => {
    isAutoplayEnabled = !isAutoplayEnabled;
    localStorage.setItem('vtsong_autoplay', isAutoplayEnabled ? 'true' : 'false');
    syncPlayerControlsUI();
};

window.toggleShuffle = () => {
    isShuffleEnabled = !isShuffleEnabled;
    localStorage.setItem('vtsong_shuffle', isShuffleEnabled ? 'true' : 'false');
    syncPlayerControlsUI();
};

window.playNextSong = () => {
    if (currentPlaylist.length === 0) {
        currentPlaylist = buildPlaylistForCurrentTab();
    }
    if (currentPlaylist.length === 0) return;

    if (isShuffleEnabled) {
        currentPlayIndex = shuffleQueue.next(currentPlaylist, currentPlayIndex);
    } else {
        currentPlayIndex = (currentPlayIndex + 1) % currentPlaylist.length;
    }

    const item = currentPlaylist[currentPlayIndex];
    if (item) {
        window.playSong(item.videoId, item.timestamp, item.title, item.singer, true);
    }
};

window.playPrevSong = () => {
    if (currentPlaylist.length === 0) {
        currentPlaylist = buildPlaylistForCurrentTab();
    }
    if (currentPlaylist.length === 0) return;

    const prevIdx = isShuffleEnabled ? shuffleQueue.prev(currentPlaylist) : -1;
    if (prevIdx !== -1) {
        currentPlayIndex = prevIdx;
    } else {
        currentPlayIndex = (currentPlayIndex - 1 + currentPlaylist.length) % currentPlaylist.length;
    }

    const item = currentPlaylist[currentPlayIndex];
    if (item) {
        window.playSong(item.videoId, item.timestamp, item.title, item.singer, true);
    }
};

window.startRadioMode = () => {
    isAutoplayEnabled = true;
    isShuffleEnabled = true;
    localStorage.setItem('vtsong_autoplay', 'true');
    localStorage.setItem('vtsong_shuffle', 'true');
    syncPlayerControlsUI();

    currentPlaylist = buildPlaylistForCurrentTab();
    if (currentPlaylist.length === 0) return;

    shuffleQueue.reset();
    currentPlayIndex = shuffleQueue.next(currentPlaylist, -1);
    const item = currentPlaylist[currentPlayIndex];
    if (item) {
        window.playSong(item.videoId, item.timestamp, item.title, item.singer, true);
    }
};

// YT API
let ytPlayer = null;
let pendingPlayRequest = null;

window.onYouTubeIframeAPIReady = () => {
    if (pendingPlayRequest) {
        const req = pendingPlayRequest;
        pendingPlayRequest = null;
        window.playSong(req.videoId, req.timestamp, req.title, req.singer, req.fromRadio);
    }
};

let currentPlaying = { videoId: '', timestamp: 0, title: '', singer: '' };
window.playSong = (videoId, timestamp = 0, title = '', singer = '', fromRadio = false) => {
    if (!videoId) return;
    currentPlaying.videoId = videoId;
    currentPlaying.timestamp = timestamp;
    currentPlaying.title = title;
    currentPlaying.singer = singer;

    // Update player info bar immediately
    const titleEl = document.getElementById('current-song-title');
    const singerEl = document.getElementById('current-singer-name');
    if (titleEl) titleEl.textContent = title || 'Unknown';
    if (singerEl) singerEl.innerHTML = `<i class="fa-solid fa-user"></i> ${escapeHtml(singer || 'Unknown')}`;

    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
        try {
            navigator.mediaSession.metadata = new MediaMetadata({
                title: title || 'Unknown Song',
                artist: (singer ? singer + ' · ' : '') + (vtuber.name_main || ''),
                album: vtuber.name_main || 'DDDiary',
                artwork: [
                    { src: `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`, sizes: '320x180', type: 'image/jpeg' },
                    { src: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }
                ]
            });
            navigator.mediaSession.setActionHandler('play', () => window.togglePlayPause());
            navigator.mediaSession.setActionHandler('pause', () => window.togglePlayPause());
            navigator.mediaSession.setActionHandler('previoustrack', () => window.playPrevSong());
            navigator.mediaSession.setActionHandler('nexttrack', () => window.playNextSong());
        } catch (e) {}
    }

    if (typeof YT === 'undefined' || !YT.Player) {
        pendingPlayRequest = { videoId, timestamp, title, singer, fromRadio };
        return;
    }
    if (!fromRadio) {
        currentPlaylist = buildPlaylistForCurrentTab();
        const foundIdx = currentPlaylist.findIndex(p => p.videoId === videoId && Math.abs(p.timestamp - timestamp) < 2);
        if (foundIdx !== -1) {
            currentPlayIndex = foundIdx;
        }
    }
    updatePlayingTrackHighlight(videoId, timestamp);
    const container = document.getElementById('youtube-player');
    currentPlaying.videoId = videoId;
    currentPlaying.timestamp = timestamp;
    
    // Update player info bar
    document.getElementById('current-song-title').textContent = title || 'Unknown';
    document.getElementById('current-singer-name').innerHTML = `<i class="fa-solid fa-user"></i> ${escapeHtml(singer || 'Unknown')}`;

    const onPlayerError = (event) => {
        const vid = currentPlaying.videoId;
        const ts = currentPlaying.timestamp;
        
        if (ytPlayer) {
            try { ytPlayer.destroy(); } catch(e) {}
            ytPlayer = null;
        }
        
        if (event.data === 101 || event.data === 150) {
            container.innerHTML = `
                <div style="background:#000; color:#fff; width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding: 20px;">
                    <i class="fa-solid fa-triangle-exclamation" style="font-size:24px; color:#f87171; margin-bottom:10px;"></i>
                    <div style="font-size:14px; margin-bottom:12px;">${escapeHtml(_('Embedding disabled by uploader'))}</div>
                    <a href="https://www.youtube.com/watch?v=${vid}&t=${ts}s" target="_blank" class="btn-outline btn-sm" style="color:var(--vtuber-active-theme); border-color:var(--vtuber-active-theme); font-weight:600; text-decoration:none;">
                        <i class="fa-brands fa-youtube"></i> ${escapeHtml(_('Watch full video on YouTube'))}
                    </a>
                </div>
            `;
        } else {
             container.innerHTML = `
                <div style="background:#000; color:#fff; width:100%; height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
                    <i class="fa-solid fa-circle-exclamation" style="font-size:24px; color:#f87171; margin-bottom:10px;"></i>
                    <div style="font-size:14px;">${escapeHtml(_f('Video unavailable (error code: {code})', { code: event.data }))}</div>
                </div>
            `;
        }
    };

    if (!ytPlayer) {
        container.innerHTML = `<div id="yt-iframe-placeholder"></div>`;
        ytPlayer = new YT.Player('yt-iframe-placeholder', {
            height: '100%',
            width: '100%',
            videoId: videoId,
            playerVars: {
                'autoplay': 1,
                'start': timestamp
            },
            events: {
                'onReady': (event) => event.target.playVideo(),
                'onError': onPlayerError,
                'onStateChange': onPlayerStateChange
            }
        });
    } else {
        try {
            // Remove previous error listener if possible? API doesn't support removeEventListener directly.
            // But since currentPlaying is updated globally, the old onError will read the new values if it triggers.
            ytPlayer.loadVideoById({ videoId: videoId, startSeconds: timestamp });
        } catch(e) {
            // Re-init if destroyed
            container.innerHTML = `<div id="yt-iframe-placeholder"></div>`;
            ytPlayer = new YT.Player('yt-iframe-placeholder', {
                height: '100%',
                width: '100%',
                videoId: videoId,
                playerVars: { 'autoplay': 1, 'start': timestamp },
                events: {
                    'onReady': (event) => event.target.playVideo(),
                    'onError': onPlayerError
                }
            });
        }
    }
};

window.toggleFloatingPlayerMinimize = () => {
    const wrapper = document.querySelector('.player-card-wrapper');
    if (!wrapper) return;
    if (window.innerWidth <= 992) {
        const isExpanded = wrapper.classList.toggle('mobile-video-expanded');
        wrapper.classList.remove('minimized');
        const lbl = document.querySelector('.mobile-video-toggle-label');
        if (lbl) lbl.textContent = isExpanded ? _('Collapse Video') : _('Expand Video');
    } else {
        wrapper.classList.toggle('minimized');
    }
};

window.onMobilePlayerBarClick = (event) => {
    if (window.innerWidth > 992) return;
    if (event && event.target && event.target.closest('button')) return;
    window.toggleFloatingPlayerMinimize();
};

window.filterByArtistFromBio = (artistName) => {
    const searchInput = document.getElementById('share-search-input');
    const clearBtn = document.getElementById('clear-search-btn');
    if (searchInput) {
        searchInput.value = artistName;
        searchQuery = artistName.trim().toLowerCase();
        if (clearBtn) clearBtn.style.display = searchQuery ? 'block' : 'none';
    }
    window.switchTab('requestable');
};

function renderAll() {
    renderBio();
    // other tabs will render on demand or initial
    renderCurrentTab();
}

function renderCurrentTab() {
    switch(currentTab) {
        case 'bio': renderBio(); break;
        case 'requestable': renderRepertoire(); break;
        case 'favorites': renderFavorites(); break;
        case 'singing': renderVideos('singing-grid', ['stream_singing']); break;
        case 'live': renderOtherVideosFiltered(); break;
        case 'history': renderHistory(); break;
        case 'mv': renderVideos('mv-grid', ['cover_mv', 'original_mv']); break;
        case 'clips': if (typeof window.applyClipFilters === 'function') window.applyClipFilters(); break;
    }
}

// 歌唱次數以「直播場數」計：同一場直播裡同一首歌唱了好幾次（重唱、安可）只算一次
function streamKeyOf(r) {
    return r.video_id || `record-${r.id}`;
}

// 「好久沒唱」與「最近新歌」：以這位主播最近一場歌回的日期為基準（而非今天），
// 畢業或休止的主播也能看出相對的冷門／新歌。
const STALE_SONG_DAYS = 90;
const NEW_SONG_DAYS = 30;
const STALE_MIN_STREAMS = 2;

function recordDateStr(r) {
    return (r.video && r.video.published_at) ? r.video.published_at.split('T')[0] : '';
}

function shiftDateStr(dateStr, days) {
    const d = new Date(dateStr + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

function renderRediscover() {
    const staleList = document.getElementById('stale-songs-list');
    const newList = document.getElementById('new-songs-list');
    if (!staleList && !newList) return;

    const stats = new Map();
    let refDate = '';
    records.forEach(r => {
        if (!r.song) return;
        const date = recordDateStr(r);
        if (!date) return;
        if (date > refDate) refDate = date;
        let st = stats.get(r.song.id);
        if (!st) {
            st = { song: r.song, streams: new Set(), first: r, firstDate: date, last: r, lastDate: date };
            stats.set(r.song.id, st);
        }
        st.streams.add(streamKeyOf(r));
        if (date < st.firstDate) { st.firstDate = date; st.first = r; }
        if (date > st.lastDate) { st.lastDate = date; st.last = r; }
    });

    const rowHtml = (st, rec, idx, rightText) => {
        const title = st.song.title_main || _('Unknown');
        const artists = (st.song.artists || []).map(a => a.name_main).join(', ') || (vtuber.name_main || '');
        return `
            <li class="leaderboard-item clickable" onclick="playSong('${escapeJsInAttr(rec.video_id)}', ${rec.timestamp_seconds || 0}, '${escapeJsInAttr(title)}', '${escapeJsInAttr(artists)}')" title="${escapeHtml(_('Click to play'))}">
                <div class="leaderboard-left">
                    <span class="rank-num">${String(idx + 1).padStart(2, '0')}</span>
                    <span class="leaderboard-title">${escapeHtml(title)}</span>
                </div>
                <span class="leaderboard-count">${escapeHtml(rightText)}</span>
            </li>`;
    };
    const emptyHtml = text => `<li style="color:var(--text-muted); font-size:12px;">${escapeHtml(text)}</li>`;
    const all = Array.from(stats.values());

    if (staleList) {
        const cutoff = refDate ? shiftDateStr(refDate, -STALE_SONG_DAYS) : '';
        const stale = all
            .filter(st => st.streams.size >= STALE_MIN_STREAMS && st.lastDate <= cutoff)
            .sort((a, b) => b.streams.size - a.streams.size || a.lastDate.localeCompare(b.lastDate))
            .slice(0, 5);
        staleList.innerHTML = stale.map((st, idx) => rowHtml(st, st.last, idx, st.lastDate)).join('')
            || emptyHtml(_('Every regular song was sung recently'));
        const hint = document.getElementById('stale-songs-hint');
        if (hint) hint.textContent = refDate
            ? _f('Sung in {n}+ streams, but not in the {days} days before the latest stream ({date})', { n: STALE_MIN_STREAMS, days: STALE_SONG_DAYS, date: refDate })
            : '';
    }

    if (newList) {
        const cutoff = refDate ? shiftDateStr(refDate, -NEW_SONG_DAYS) : '';
        const fresh = all
            .filter(st => st.firstDate >= cutoff)
            .sort((a, b) => b.firstDate.localeCompare(a.firstDate) || (a.song.title_main || '').localeCompare(b.song.title_main || ''))
            .slice(0, 5);
        newList.innerHTML = fresh.map((st, idx) => rowHtml(st, st.first, idx, st.firstDate)).join('')
            || emptyHtml(_('No new songs in this period'));
        const hint = document.getElementById('new-songs-hint');
        if (hint) hint.textContent = refDate
            ? _f('First sung within {days} days before the latest stream ({date})', { days: NEW_SONG_DAYS, date: refDate })
            : '';
    }
}

function renderBio() {
    renderRediscover();

    // 1. Top Songs (Minimalist Monochrome Leaderboard)
    const topSongsList = document.getElementById('top-songs-list');
    if (topSongsList) {
        const songStreams = {};
        const songSampleRecord = {};
        records.forEach(r => {
            if (!r.song) return;
            const key = r.song.title_main;
            (songStreams[key] = songStreams[key] || new Set()).add(streamKeyOf(r));
            if (!songSampleRecord[key] && r.video_id) {
                songSampleRecord[key] = r;
            }
        });
        const songCounts = Object.fromEntries(Object.entries(songStreams).map(([k, set]) => [k, set.size]));
        const sortedSongs = Object.entries(songCounts).sort((a,b) => b[1] - a[1]).slice(0, 5);
        topSongsList.innerHTML = sortedSongs.map((s, idx) => {
            const title = s[0];
            const count = s[1];
            const numStr = String(idx + 1).padStart(2, '0');
            const rec = songSampleRecord[title];
            const safeTitleJs = escapeJsInAttr(title);
            const artists = (rec && rec.song && rec.song.artists && rec.song.artists.length > 0)
                ? rec.song.artists.map(a => a.name_main).join(', ')
                : (vtuber.name_main || '');
            const safeArtistsJs = escapeJsInAttr(artists);
            const clickHandler = rec ? `onclick="playSong('${escapeJsInAttr(rec.video_id)}', ${rec.timestamp_seconds || 0}, '${safeTitleJs}', '${safeArtistsJs}')"` : '';
            return `
                <li class="leaderboard-item ${rec ? 'clickable' : ''}" ${clickHandler} title="${rec ? escapeHtml(_('Click to play this signature song')) : ''}">
                    <div class="leaderboard-left">
                        <span class="rank-num">${numStr}</span>
                        <span class="leaderboard-title">${escapeHtml(title)}</span>
                    </div>
                    <span class="leaderboard-count">${count} ${_('times')}</span>
                </li>
            `;
        }).join('') || `<li style="color:var(--text-muted); font-size:12px;">${_('No data')}</li>`;
    }

    // 1.5 Top Artists (Minimalist Monochrome Leaderboard)
    const topArtistsList = document.getElementById('top-artists-list');
    if (topArtistsList) {
        // 原唱排行：同一場直播的同一首歌只算一次，但同場唱了該原唱的不同歌各算一次
        const artistPerformances = {};
        const artistIds = {};
        records.forEach(r => {
            if (!r.song || !r.song.artists) return;
            r.song.artists.forEach(a => {
                const key = a.name_main;
                (artistPerformances[key] = artistPerformances[key] || new Set()).add(`${r.song.id}|${streamKeyOf(r)}`);
                if (a.id && !artistIds[key]) artistIds[key] = a.id;
            });
        });
        const artistCounts = Object.fromEntries(Object.entries(artistPerformances).map(([k, set]) => [k, set.size]));
        const sortedArtists = Object.entries(artistCounts).sort((a,b) => b[1] - a[1]).slice(0, 5);
        topArtistsList.innerHTML = sortedArtists.map((s, idx) => {
            const artistName = s[0];
            const count = s[1];
            const aid = artistIds[artistName];
            const numStr = String(idx + 1).padStart(2, '0');
            const safeArtistJs = escapeJsInAttr(artistName);
            const catalogLink = aid
                ? `<a href="${escapeHtml(buildArtistsCatalogUrl(aid))}" onclick="event.stopPropagation();" title="${escapeHtml(_("See other VTubers' covers in the artist catalog"))}" style="margin-left:6px; color:var(--text-muted); text-decoration:none; font-size:11px;"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>`
                : '';
            return `
                <li class="leaderboard-item clickable" onclick="filterByArtistFromBio('${safeArtistJs}')" title="${escapeHtml(_('Show all covers of this artist'))}">
                    <div class="leaderboard-left">
                        <span class="rank-num">${numStr}</span>
                        <span class="leaderboard-title">${escapeHtml(artistName)}</span>
                    </div>
                    <span class="leaderboard-count">${count} ${_('times')}${catalogLink}</span>
                </li>
            `;
        }).join('') || `<li style="color:var(--text-muted); font-size:12px;">${_('No data')}</li>`;
    }

    // 2. Timeline
    const timelineContainer = document.getElementById('timeline-activities-container');
    if (timelineContainer) {
        const acts = activities.filter(a => !searchQuery || a.title.toLowerCase().includes(searchQuery));
        timelineContainer.innerHTML = acts.map(a => `
            <div style="margin-bottom:12px; border-left:2px solid var(--vtuber-active-theme); padding-left:12px; position:relative;">
                <div style="position:absolute; left:-6px; top:4px; width:10px; height:10px; border-radius:50%; background:var(--vtuber-active-theme);"></div>
                <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(a.event_date ? a.event_date.split('T')[0] : '')}</div>
                <div style="font-size:13px; font-weight:600;">${escapeHtml(a.title)}</div>
            </div>
        `).join('') || `<div style="color:var(--text-muted); font-size:12px;">${_('No data')}</div>`;
    }
    
    // 3. Social Links
    const socialContainer = document.getElementById('social-links-container');
    if (socialContainer && vtuber.social_links) {
        try {
            const links = typeof vtuber.social_links === 'string' ? JSON.parse(vtuber.social_links) : vtuber.social_links;
            socialContainer.innerHTML = links.map(item => {
                const link = typeof item === 'string' ? item : (item && item.url ? item.url : '');
                if (!link) return '';
                
                let iconClass = 'fa-solid fa-link';
                const lowerLink = link.toLowerCase();
                if (lowerLink.includes('youtube.com')) iconClass = 'fa-brands fa-youtube';
                else if (lowerLink.includes('twitter.com') || lowerLink.includes('x.com')) iconClass = 'fa-brands fa-x-twitter';
                else if (lowerLink.includes('facebook.com')) iconClass = 'fa-brands fa-facebook';
                else if (lowerLink.includes('instagram.com')) iconClass = 'fa-brands fa-instagram';
                else if (lowerLink.includes('discord')) iconClass = 'fa-brands fa-discord';
                else if (lowerLink.includes('twitch.tv')) iconClass = 'fa-brands fa-twitch';
                
                return `<a href="${link}" target="_blank" class="social-icon" title="${link}"><i class="${iconClass}"></i></a>`;
            }).join('');
        } catch (e) {
            console.error("Failed to parse social links", e);
        }
    }
    
    // 4. Singing Calendar
    renderCalendar();
}

function renderCalendar() {
    const container = document.getElementById('singing-calendar-container');
    if (!container) return;
    
    // Group streams by date
    window.streamDatesGlobal = new Map();
    // 週表／公告是待機框，日期為主播隨意填寫的遠期日期，不列入直播日曆
    videos.filter(v => v.video_type === 'stream_singing' || v.video_type === 'stream_other').forEach(v => {
        if (!v.published_at) return;
        const date = v.published_at.split('T')[0];
        if (!window.streamDatesGlobal.has(date)) window.streamDatesGlobal.set(date, []);
        window.streamDatesGlobal.get(date).push(v);
    });

    // Use current real-world month
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    
    const firstDay = new Date(year, month, 1).getDay(); // 0=Sun, 6=Sat
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    
    let html = `<div style="text-align:center; font-weight:bold; margin-bottom:12px;"><i class="fa-solid fa-calendar-days"></i> ${year} / ${month + 1} ${_('Live Streams')}</div>`;
    html += `<div style="display:grid; grid-template-columns:repeat(7, 1fr); gap:4px; text-align:center; font-size:12px;">`;
    
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    days.forEach(d => {
        html += `<div style="color:var(--text-muted); font-weight:bold;">${d}</div>`;
    });
    
    for (let i = 0; i < firstDay; i++) {
        html += `<div></div>`;
    }
    
    for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${year}-${String(month+1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const streams = window.streamDatesGlobal.get(dateStr);
        const hasStream = streams && streams.length > 0;
        
        let style = `padding:6px; border-radius:4px; border:1px solid var(--border-color); display:flex; align-items:center; justify-content:center;`;
        let titleAttr = '';
        let clickAttr = '';
        if (hasStream) {
            style = `padding:6px; border-radius:4px; background:var(--vtuber-active-theme); color:#fff; cursor:pointer; font-weight:bold; display:flex; align-items:center; justify-content:center;`;
            const titles = streams.map(v => escapeHtml(v.title)).join('&#10;');
            titleAttr = `title="${titles}"`;
            clickAttr = `onclick="showCalendarVideos('${dateStr}')"`;
        }
        
        html += `<div style="${style}" ${titleAttr} ${clickAttr}>${d}</div>`;
    }
    html += `</div>`;
    container.innerHTML = html;
}

window.showCalendarVideos = (dateStr) => {
    const streams = window.streamDatesGlobal.get(dateStr);
    if (!streams || streams.length === 0) return;
    
    if (streams.length === 1) {
        // Just play it directly if there's only 1
        const v = streams[0];
        playSong(v.video_id, 0, v.title, vtuber.name_main || '');
        return;
    }
    
    // Multiple videos: show modal
    const modal = document.getElementById('calendar-videos-modal');
    document.getElementById('calendar-modal-title').textContent = `${dateStr} ${_('Live Streams')}`;
    const list = document.getElementById('calendar-modal-list');
    
    list.innerHTML = streams.map(v => {
        return `
            <div class="history-item" style="cursor:pointer; border-radius:8px; margin-bottom:8px; background:var(--bg-color); border:1px solid var(--border-color);" onclick="playSong('${escapeJsInAttr(v.video_id)}', 0, '${escapeJsInAttr(v.title)}', '${escapeJsInAttr(vtuber.name_main || '')}'); document.getElementById('calendar-videos-modal').style.display='none';">
                <div style="flex:1; min-width:0;">
                    <div style="font-size:14px; font-weight:600; color:var(--text-bright);">${escapeHtml(v.title)}</div>
                    <div style="font-size:12px; color:var(--text-muted);"><i class="fa-brands fa-youtube"></i> YouTube</div>
                </div>
                <div style="color:var(--vtuber-active-theme);"><i class="fa-solid fa-play"></i></div>
            </div>
        `;
    }).join('');
    
    modal.style.display = 'flex';
};

window.sortRepertoire = (sortMode, btn) => {
    if (btn && btn.parentElement) {
        btn.parentElement.querySelectorAll('button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
    }
    currentRepertoireSort = sortMode;
    renderRepertoire();
    scrollToActivePaneTop();
};

function copyTextWithFallback(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
}

window.copySongTitle = (event, title) => {
    if (event) event.stopPropagation();
    copyTextWithFallback(title).then(() => {
        if (typeof showToast === 'function') {
            showToast(_f('toast_copied_title_request', { title: title }), 'success');
        }
    });
};

window.shareCurrentSong = () => {
    if (!currentPlaying || !currentPlaying.videoId) {
        if (typeof showToast === 'function') {
            showToast(_('Play a song first, then copy its share link!'), 'warning');
        }
        return;
    }
    try {
        const url = new URL(window.location.href);
        url.searchParams.set('play', currentPlaying.videoId);
        url.searchParams.set('t', String(currentPlaying.timestamp || 0));
        copyTextWithFallback(url.toString()).then(() => {
            if (typeof showToast === 'function') {
                showToast(_f('toast_copied_song_link', { title: currentPlaying.title || _('Current song') }), 'success');
            }
        });
    } catch (e) {
        if (typeof showToast === 'function') {
            showToast(_('Failed to copy link'), 'error');
        }
    }
};

function checkUrlAutoPlay() {
    try {
        const params = new URLSearchParams(window.location.search);
        // 只認 ?play=；且必須是 YouTube 影片 ID 格式，避免其他網址參數被誤當成影片
        const playVid = params.get('play');
        if (!playVid || !/^[A-Za-z0-9_-]{11}$/.test(playVid)) return;
        const playTs = parseInt(params.get('t') || '0', 10) || 0;

        // Find matching record or video for title & artist display
        let matchedRec = records.find(r => r.video_id === playVid && Math.abs((r.timestamp_seconds || 0) - playTs) <= 5);
        if (!matchedRec) {
            matchedRec = records.find(r => r.video_id === playVid);
        }

        let songTitle = _('Shared clip');
        let singerName = vtuber.name_main || 'VTuber';
        let streamTitle = '';
        let streamDate = '';

        if (matchedRec && matchedRec.song) {
            songTitle = matchedRec.song.title_main || songTitle;
            if (matchedRec.song.artists && matchedRec.song.artists.length > 0) {
                singerName = matchedRec.song.artists.map(a => a.name_main).join(', ');
            }
            if (matchedRec.video) {
                streamTitle = matchedRec.video.title || '';
                streamDate = recordDateStr(matchedRec);
            }
        } else {
            const matchedVid = videos.find(v => v.video_id === playVid);
            if (matchedVid) {
                songTitle = matchedVid.title;
                streamDate = matchedVid.published_at ? matchedVid.published_at.split('T')[0] : '';
            }
        }

        const landingTs = matchedRec ? (matchedRec.timestamp_seconds || 0) : playTs;
        renderShareLanding({
            videoId: playVid,
            timestamp: landingTs,
            title: songTitle,
            singer: singerName,
            streamTitle,
            streamDate,
            inTimeline: !!(matchedRec && matchedRec.song),
        });
        window.playSong(playVid, playTs, songTitle, singerName);
    } catch (e) {
        console.error('Failed to parse URL autoplay params', e);
    }
}

// ==========================================================================
// 分享連結落地卡片：從別人分享的 ?play=&t= 連結進來時，在頁面頂端清楚標示
// 「分享給你的是哪一首」，並提供播放鈕（瀏覽器常擋自動播放，需要一次點擊）
// 與「在時間軸中查看」，直接跳到那場直播的那一首。
// ==========================================================================
let shareLandingItem = null;

function renderShareLanding(item) {
    const box = document.getElementById('share-landing');
    if (!box) return;
    shareLandingItem = item;
    const meta = [
        item.singer && item.singer !== item.title ? item.singer : '',
        item.streamDate,
        item.timestamp ? formatSeconds(item.timestamp) : '',
    ].filter(Boolean).join(' · ');
    box.innerHTML = `
        <div class="share-landing-icon"><i class="fa-solid fa-share-nodes"></i></div>
        <div class="share-landing-body">
            <div class="share-landing-label">${escapeHtml(_('Shared with you'))}</div>
            <div class="share-landing-title">${escapeHtml(item.title)}</div>
            ${meta ? `<div class="share-landing-meta">${escapeHtml(meta)}</div>` : ''}
            ${item.streamTitle ? `<div class="share-landing-meta share-landing-stream">${escapeHtml(item.streamTitle)}</div>` : ''}
        </div>
        <div class="share-landing-actions">
            <button type="button" class="pill-btn pill-btn-sm share-landing-play" onclick="playShareLanding()"><i class="fa-solid fa-play"></i> ${escapeHtml(_('Play'))}</button>
            ${item.inTimeline ? `<button type="button" class="pill-btn pill-btn-sm" onclick="showShareLandingInTimeline()"><i class="fa-solid fa-clock-rotate-left"></i> ${escapeHtml(_('Show in timeline'))}</button>` : ''}
            <button type="button" class="share-landing-close" onclick="closeShareLanding()" title="${escapeHtml(_('Close'))}" aria-label="${escapeHtml(_('Close'))}"><i class="fa-solid fa-xmark"></i></button>
        </div>`;
    box.hidden = false;
}

window.playShareLanding = () => {
    const it = shareLandingItem;
    if (!it) return;
    window.playSong(it.videoId, it.timestamp, it.title, it.singer);
};

window.closeShareLanding = () => {
    const box = document.getElementById('share-landing');
    if (box) box.hidden = true;
};

window.showShareLandingInTimeline = () => {
    const it = shareLandingItem;
    if (!it) return;
    // 清掉搜尋，確保那一場一定在清單裡
    const input = document.getElementById('share-search-input');
    if (input && input.value) {
        input.value = '';
        input.dispatchEvent(new Event('input'));
    }
    switchTab('history');
    const group = document.querySelector(`#history-list details.stream-group[data-video-id="${CSS.escape(it.videoId)}"]`);
    if (!group) return;
    if (!group.open) {
        group.open = true;
        historyGroupOpenState.set(it.videoId, true);
    }
    const row = Array.from(group.querySelectorAll('.track-item')).find(el => {
        const attr = el.getAttribute('onclick') || '';
        return attr.includes(`, ${it.timestamp},`) || attr.includes(`, ${it.timestamp})`);
    }) || group;
    requestAnimationFrame(() => {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        row.classList.remove('share-landing-flash');
        void row.offsetWidth;
        row.classList.add('share-landing-flash');
    });
};

// ==========================================================================
// 我的收藏：觀眾把喜歡的「某一次演唱」（影片＋秒數）存在自己的瀏覽器
// localStorage，跨主播共用同一份清單，各主播頁只顯示該主播的收藏。
// ==========================================================================
const FAVORITES_KEY = 'vtsong_favorites';

function loadFavorites() {
    try {
        const parsed = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
        return Array.isArray(parsed) ? parsed.filter(f => f && f.videoId) : [];
    } catch (e) {
        return [];
    }
}

let favorites = loadFavorites();

function saveFavorites() {
    try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch (e) {
        if (typeof showToast === 'function') showToast(_('Could not save favorites in this browser'), 'error');
    }
}

function favKey(videoId, ts) {
    return `${videoId}@${ts || 0}`;
}

function isFavorite(videoId, ts) {
    const key = favKey(videoId, ts);
    return favorites.some(f => f.key === key);
}

function myFavorites() {
    return favorites.filter(f => f.vtuberId === vtuber.id);
}

function favButtonHtml(videoId, ts, title, singer) {
    if (!videoId) return '';
    const fav = isFavorite(videoId, ts);
    const label = escapeHtml(_(fav ? 'Remove from favorites' : 'Add to favorites'));
    return `<button type="button" class="fav-btn${fav ? ' is-fav' : ''}" data-fav-key="${escapeHtml(favKey(videoId, ts))}" aria-pressed="${fav}" title="${label}" aria-label="${label}" onclick="toggleFavorite(event, '${escapeJsInAttr(videoId)}', ${ts || 0}, '${escapeJsInAttr(title)}', '${escapeJsInAttr(singer)}')"><i class="fa-${fav ? 'solid' : 'regular'} fa-heart"></i></button>`;
}

function syncFavButtons(key, fav) {
    const label = _(fav ? 'Remove from favorites' : 'Add to favorites');
    document.querySelectorAll('.fav-btn').forEach(btn => {
        if (btn.dataset.favKey !== key) return;
        btn.classList.toggle('is-fav', fav);
        btn.setAttribute('aria-pressed', String(fav));
        btn.title = label;
        btn.setAttribute('aria-label', label);
        const icon = btn.querySelector('i');
        if (icon) icon.className = `fa-${fav ? 'solid' : 'regular'} fa-heart`;
    });
}

function updateFavoritesCount() {
    const n = myFavorites().length;
    document.querySelectorAll('.fav-count-badge').forEach(el => {
        el.textContent = n ? String(n) : '';
    });
}

window.toggleFavorite = (event, videoId, ts, title, singer) => {
    if (event) event.stopPropagation();
    const key = favKey(videoId, ts);
    const idx = favorites.findIndex(f => f.key === key);
    const nowFav = idx < 0;
    if (nowFav) {
        favorites.unshift({
            key,
            videoId,
            t: ts || 0,
            title: title || '',
            singer: singer || '',
            vtuberId: vtuber.id,
            vtuberName: vtuber.name_main || '',
            addedAt: Date.now(),
        });
    } else {
        favorites.splice(idx, 1);
    }
    saveFavorites();
    syncFavButtons(key, nowFav);
    updateFavoritesCount();
    if (currentTab === 'favorites') renderFavorites();
    if (typeof showToast === 'function') {
        showToast(_f(nowFav ? 'Added "{title}" to favorites' : 'Removed "{title}" from favorites', { title: title || _('Unknown') }), 'success');
    }
};

window.playAllFavorites = () => {
    currentPlaylist = buildPlaylistForCurrentTab();
    if (currentPlaylist.length === 0) return;
    shuffleQueue.reset();
    currentPlayIndex = isShuffleEnabled ? shuffleQueue.next(currentPlaylist, -1) : 0;
    const item = currentPlaylist[currentPlayIndex];
    window.playSong(item.videoId, item.timestamp, item.title, item.singer, true);
};

window.clearFavorites = () => {
    const mine = myFavorites();
    if (mine.length === 0) return;
    if (!window.confirm(_f('Remove all {n} favorites for this VTuber?', { n: mine.length }))) return;
    favorites = favorites.filter(f => f.vtuberId !== vtuber.id);
    saveFavorites();
    updateFavoritesCount();
    renderFavorites();
};

// 匯出／匯入收藏：收藏只存在這個瀏覽器，換手機或換瀏覽器時靠檔案搬過去。
// 匯出的是所有主播的收藏（整份清單），匯入時與現有收藏合併、略過重複。
const FAVORITES_FILE_TAG = 'vtsong-favorites';
const FAVORITES_IMPORT_MAX = 5000;

window.exportFavorites = () => {
    if (favorites.length === 0) {
        if (typeof showToast === 'function') showToast(_('No favorites to export'), 'warning');
        return;
    }
    const payload = {
        app: FAVORITES_FILE_TAG,
        version: 1,
        exportedAt: new Date().toISOString(),
        favorites: favorites,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vtsong-favorites-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (typeof showToast === 'function') showToast(_f('Exported {n} favorites', { n: favorites.length }), 'success');
};

// 把匯入檔裡的一筆收藏整理成乾淨的物件；格式不對就回傳 null
function sanitizeImportedFavorite(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const videoId = typeof raw.videoId === 'string' ? raw.videoId.trim() : '';
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return null;
    const t = Math.max(0, Math.floor(Number(raw.t) || 0));
    const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const vtuberId = Number.isInteger(raw.vtuberId) ? raw.vtuberId : null;
    const addedAt = Number.isFinite(raw.addedAt) ? raw.addedAt : Date.now();
    return {
        key: favKey(videoId, t),
        videoId,
        t,
        title: str(raw.title, 300),
        singer: str(raw.singer, 300),
        vtuberId,
        vtuberName: str(raw.vtuberName, 200),
        addedAt,
    };
}

function importFavoritesFromText(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch (e) {
        throw new Error(_('This file is not a valid favorites export'));
    }
    const list = Array.isArray(data) ? data
        : (data && data.app === FAVORITES_FILE_TAG && Array.isArray(data.favorites)) ? data.favorites
        : null;
    if (!list) throw new Error(_('This file is not a valid favorites export'));

    const existing = new Set(favorites.map(f => f.key));
    const incoming = [];
    let skipped = 0;
    list.slice(0, FAVORITES_IMPORT_MAX).forEach(raw => {
        const fav = sanitizeImportedFavorite(raw);
        if (!fav || existing.has(fav.key)) { skipped += 1; return; }
        existing.add(fav.key);
        incoming.push(fav);
    });
    skipped += Math.max(0, list.length - FAVORITES_IMPORT_MAX);

    if (incoming.length > 0) {
        favorites = favorites.concat(incoming).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
        saveFavorites();
    }
    return { added: incoming.length, skipped };
}

window.importFavorites = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        input.remove();
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
            if (typeof showToast === 'function') showToast(_('This file is not a valid favorites export'), 'error');
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const { added, skipped } = importFavoritesFromText(String(reader.result || ''));
                updateFavoritesCount();
                renderCurrentTab();
                if (typeof showToast === 'function') {
                    showToast(_f('Imported {added} favorites ({skipped} skipped as duplicates or invalid)', { added, skipped }), added > 0 ? 'success' : 'warning');
                }
            } catch (err) {
                if (typeof showToast === 'function') showToast(err.message, 'error');
            }
        };
        reader.onerror = () => {
            if (typeof showToast === 'function') showToast(_('This file is not a valid favorites export'), 'error');
        };
        reader.readAsText(file);
    });
    document.body.appendChild(input);
    input.click();
};

function favoritesTransferButtonsHtml() {
    return `
        <button type="button" class="pill-btn pill-btn-xs" onclick="exportFavorites()" title="${escapeHtml(_('Download all your favorites (every VTuber) as a file'))}"><i class="fa-solid fa-file-export"></i> ${escapeHtml(_('Export'))}</button>
        <button type="button" class="pill-btn pill-btn-xs" onclick="importFavorites()" title="${escapeHtml(_('Load favorites from an exported file and merge them in'))}"><i class="fa-solid fa-file-import"></i> ${escapeHtml(_('Import'))}</button>`;
}

function filterFavorites() {
    let list = myFavorites();
    if (searchQuery) {
        list = list.filter(f =>
            (f.title && f.title.toLowerCase().includes(searchQuery)) ||
            (f.singer && f.singer.toLowerCase().includes(searchQuery))
        );
    }
    return list;
}

function renderFavorites() {
    const container = document.getElementById('favorites-list');
    if (!container) return;
    const list = filterFavorites();

    if (myFavorites().length === 0) {
        container.innerHTML = `<div class="favorites-empty"><i class="fa-regular fa-heart fa-3x"></i><p>${escapeHtml(_('No favorites yet'))}</p><p class="favorites-empty-hint">${escapeHtml(_('Tap the heart next to any performance in the songlist or timeline to save it here. Favorites are stored only in this browser.'))}</p><p class="favorites-empty-hint">${escapeHtml(_('Moving from another device? Export there and import the file here.'))}</p><div class="favorites-empty-actions">${favoritesTransferButtonsHtml()}</div></div>`;
        return;
    }

    // 收藏時存下歌名與原唱；日期與直播標題從目前資料查回（找不到就留白）
    const recordByKey = new Map(records.map(r => [favKey(r.video_id, r.timestamp_seconds), r]));

    const rows = list.map((f, idx) => {
        const rec = recordByKey.get(f.key);
        const dateStr = rec && rec.video && rec.video.published_at ? rec.video.published_at.split('T')[0] : '';
        const videoTitle = rec && rec.video ? rec.video.title : '';
        return `
            <div class="track-item" onclick="playSong('${escapeJsInAttr(f.videoId)}', ${f.t || 0}, '${escapeJsInAttr(f.title)}', '${escapeJsInAttr(f.singer)}')">
                <div class="track-index-wrapper">
                    <span class="track-index">${idx + 1}</span>
                    <span class="track-play-btn"><i class="fa-solid fa-play"></i></span>
                </div>
                <div class="track-info">
                    <div style="font-size:15px; font-weight:500; color:var(--text-bright); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(f.title || _('Unknown'))}</div>
                    <div style="font-size:13px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml([f.singer, dateStr, videoTitle].filter(Boolean).join(' · '))}</div>
                </div>
                ${favButtonHtml(f.videoId, f.t, f.title, f.singer)}
                <div class="performance-time">${formatSeconds(f.t || 0)}</div>
            </div>`;
    }).join('');

    container.innerHTML = `
        <div class="history-toolbar">
            <span class="history-summary">${escapeHtml(_f('{n} songs', { n: list.length }))}</span>
            <div class="history-toolbar-actions">
                <button type="button" class="pill-btn pill-btn-xs" onclick="playAllFavorites()"><i class="fa-solid fa-play"></i> ${escapeHtml(_('Play all'))}</button>
                ${favoritesTransferButtonsHtml()}
                <button type="button" class="pill-btn pill-btn-xs" onclick="clearFavorites()"><i class="fa-solid fa-trash-can"></i> ${escapeHtml(_('Clear'))}</button>
            </div>
        </div>
        <div class="favorites-tracks">${rows || `<div class="favorites-empty"><p>${escapeHtml(_('No favorites match the search'))}</p></div>`}</div>`;
}

// 其他分頁（或其他主播頁）改了收藏時同步
window.addEventListener('storage', (e) => {
    if (e.key !== FAVORITES_KEY) return;
    favorites = loadFavorites();
    updateFavoritesCount();
    renderCurrentTab();
});

// 歌單中使用者展開「全部演唱」的歌曲（重新渲染、搜尋時保留）
const expandedRepertoireSongs = new Set();

window.togglePerformances = (event, songId) => {
    event.stopPropagation();
    const list = document.getElementById('perf-list-' + songId);
    if (!list) return;
    const open = list.hidden;
    list.hidden = !open;
    event.currentTarget.setAttribute('aria-expanded', String(open));
    if (open) expandedRepertoireSongs.add(songId);
    else expandedRepertoireSongs.delete(songId);
};

function renderRepertoire() {
    const grid = document.getElementById('repertoire-list');
    if (!grid) return;

    // Extract distinct songs along with singing count & latest sung record
    const songStats = new Map();
    records.forEach(r => {
        if (!r.song) return;
        const sid = r.song.id;
        const dateStr = (r.video && r.video.published_at) ? r.video.published_at.split('T')[0] : '';
        if (!songStats.has(sid)) {
            songStats.set(sid, {
                song: r.song,
                streams: new Set([streamKeyOf(r)]),
                latestRecord: r,
                latestDate: dateStr,
                records: [r]
            });
        } else {
            const st = songStats.get(sid);
            st.streams.add(streamKeyOf(r));
            st.records.push(r);
            if (dateStr && (!st.latestDate || dateStr > st.latestDate)) {
                st.latestDate = dateStr;
                st.latestRecord = r;
            }
        }
    });

    let items = Array.from(songStats.values());
    items.forEach(it => { it.count = it.streams.size; });
    if (searchQuery) {
        items = items.filter(it => 
            songMatchesQuery(it.song, searchQuery) ||
            (it.song.artists && it.song.artists.some(a => artistMatchesQuery(a, searchQuery)))
        );
    }

    if (currentRepertoireSort === 'count') {
        items.sort((a, b) => (b.count - a.count) || (b.latestDate || '').localeCompare(a.latestDate || ''));
    } else if (currentRepertoireSort === 'recent') {
        items.sort((a, b) => (b.latestDate || '').localeCompare(a.latestDate || '') || (b.count - a.count));
    } else if (currentRepertoireSort === 'title') {
        items.sort((a, b) => (a.song.title_main || '').localeCompare(b.song.title_main || '', 'zh-Hant'));
    }

    const totalBadge = document.getElementById('repertoire-total-badge');
    if (totalBadge) {
        totalBadge.textContent = _f('{n} songs total', { n: items.length });
    }

    grid.innerHTML = items.map((it, idx) => {
        const song = it.song;
        const artists = song.artists && song.artists.length > 0 
            ? song.artists.map(a => a.name_main).join(', ') 
            : _('Unknown');
        const artistsHtml = song.artists && song.artists.length > 0
            ? song.artists.map(a => {
                if (a.id) {
                    return `<a href="${escapeHtml(buildArtistsCatalogUrl(a.id))}" onclick="event.stopPropagation();" style="color:inherit; text-decoration:underline dotted; text-underline-offset:2px;" title="${escapeHtml(_f("View {name}'s songs across all VTubers", { name: a.name_main }))}">${escapeHtml(a.name_main)}</a>`;
                }
                return escapeHtml(a.name_main);
            }).join(', ')
            : escapeHtml(_('Unknown'));
        const songRecord = it.latestRecord;
        const videoId = songRecord && songRecord.video_id ? songRecord.video_id : '';
        const timestamp = songRecord ? songRecord.timestamp_seconds : 0;
        const safeTitleJs = escapeJsInAttr(song.title_main || '');
        const safeArtistsJs = escapeJsInAttr(artists);
        
        // 唱過多次的歌：次數膠囊可展開全部演唱，讓觀眾挑要聽哪一次（records 已依日期新→舊排序）
        const songId = song.id;
        const hasMany = it.records.length > 1;
        const isExpanded = hasMany && expandedRepertoireSongs.has(songId);
        const countLabel = escapeHtml(_f('{n} times', { n: it.count }));
        const countChip = hasMany
            ? `<button type="button" class="chip chip-toggle" onclick="togglePerformances(event, ${songId})" aria-expanded="${isExpanded}" aria-controls="perf-list-${songId}" title="${escapeHtml(_f('Choose from all {n} performances', { n: it.records.length }))}"><i class="fa-solid fa-microphone-lines" style="font-size:10px; opacity:0.8;"></i>${countLabel}<i class="fa-solid fa-chevron-down chip-toggle-caret"></i></button>`
            : `<span class="chip" title="${escapeHtml(_f('Times sung (last sung: {date})', { date: it.latestDate || _('Unknown') }))}"><i class="fa-solid fa-microphone-lines" style="font-size:10px; margin-right:3px; opacity:0.8;"></i>${countLabel}</span>`;
        const performances = hasMany ? it.records.map(r => {
            const perfDate = r.video && r.video.published_at ? r.video.published_at.split('T')[0] : '';
            const perfVideo = r.video ? r.video.title : _('Unknown');
            return `
                <div class="track-item performance-item" onclick="playSong('${escapeJsInAttr(r.video_id)}', ${r.timestamp_seconds || 0}, '${safeTitleJs}', '${safeArtistsJs}')">
                    <span class="track-play-btn-inline"><i class="fa-solid fa-play"></i></span>
                    <div class="track-info">
                        <div class="performance-date">${escapeHtml(perfDate)}</div>
                        <div class="performance-video">${escapeHtml(perfVideo)}</div>
                    </div>
                    ${favButtonHtml(r.video_id, r.timestamp_seconds || 0, song.title_main, artists)}
                    <div class="performance-time">${formatSeconds(r.timestamp_seconds || 0)}</div>
                </div>`;
        }).join('') : '';

        return `
          <div class="song-entry">
            <div class="track-item" onclick="playSong('${escapeJsInAttr(videoId)}', ${timestamp}, '${safeTitleJs}', '${safeArtistsJs}')">
                <div class="track-index-wrapper">
                    <span class="track-index">${idx + 1}</span>
                    <span class="track-play-btn"><i class="fa-solid fa-play"></i></span>
                </div>
                <div class="track-info">
                    <div style="font-size:15px; font-weight:600; color:var(--text-bright); display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span>${escapeHtml(song.title_main)}</span>
                        ${countChip}
                        ${otherSingersChipHtml(song)}
                    </div>
                    <div style="font-size:13px; color:var(--text-muted);">${artistsHtml}${it.latestDate ? ` · ${escapeHtml(_f('Last sung: {date}', { date: it.latestDate }))}` : ''}</div>
                </div>
                <div class="track-actions">
                    ${favButtonHtml(videoId, timestamp, song.title_main, artists)}
                    <button type="button" class="pill-btn pill-btn-xs" onclick="copySongTitle(event, '${safeTitleJs}')" title="${escapeHtml(_('Copy the song title (to request it in chat)'))}">
                        <i class="fa-regular fa-copy"></i> ${escapeHtml(_('Copy Title'))}
                    </button>
                    <span class="chip">${escapeHtml(song.song_type || 'cover')}</span>
                </div>
            </div>
            ${hasMany ? `<div class="performance-list" id="perf-list-${songId}"${isExpanded ? '' : ' hidden'}>${performances}</div>` : ''}
          </div>
        `;
    }).join('') || `<div style="text-align:center; padding:40px; color:var(--text-muted);"><i class="fa-solid fa-music fa-3x" style="margin-bottom:16px; opacity:0.5;"></i><br>${_('No related songs yet!')}</div>`;
}

function renderVideos(gridId, types) {
    const grid = document.getElementById(gridId);
    if (!grid) return;

    let vids = videos.filter(v => Array.isArray(types) ? types.includes(v.video_type) : v.video_type === types);
    if (searchQuery) {
        vids = vids.filter(v => v.title.toLowerCase().includes(searchQuery));
    }

    grid.innerHTML = vids.map(v => {
        const dateStr = v.published_at ? v.published_at.split('T')[0] : '';
        const thumb = v.thumbnail_url || `https://img.youtube.com/vi/${v.video_id}/mqdefault.jpg`;
        return `
            <div class="card album-card" style="cursor:pointer; overflow:hidden; border-radius:12px; padding: 12px;" onclick="playSong('${escapeJsInAttr(v.video_id)}', 0, '${escapeJsInAttr(v.title)}', '${escapeJsInAttr(vtuber.name_main || '')}')">
                <div class="album-img-wrapper">
                    <img src="${escapeHtml(thumb)}" style="width:100%; aspect-ratio:16/9; object-fit:cover; display:block; border-radius: 8px;">
                    <div class="album-play-btn"><i class="fa-solid fa-play"></i></div>
                </div>
                <div>
                    <h4 style="margin:0 0 4px; font-size:14px; font-weight:600; color:var(--text-bright); display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${escapeHtml(v.title)}</h4>
                    <div style="font-size: 12px; color: var(--text-muted);">${escapeHtml(dateStr)}</div>
                </div>
            </div>
        `;
    }).join('') || `<div style="grid-column: 1/-1; text-align:center; padding:40px; color:var(--text-muted);"><i class="fa-solid fa-video-slash fa-3x" style="margin-bottom:16px; opacity:0.5;"></i><br>${_('No videos here yet!')}</div>`;
}

function filterHistoryRecords() {
    if (!searchQuery) return records;
    return records.filter(r =>
        songMatchesQuery(r.song, searchQuery) ||
        (r.song && r.song.artists && r.song.artists.some(a => artistMatchesQuery(a, searchQuery))) ||
        (r.video && r.video.title.toLowerCase().includes(searchQuery))
    );
}

// 依場次分組：records 已由後端依直播日期（新→舊）、場內秒數（前→後）排好，
// 相鄰且同一支影片的紀錄即為同一場。
function groupRecordsByStream(recs) {
    const groups = [];
    recs.forEach(r => {
        const last = groups[groups.length - 1];
        if (last && last.videoId === r.video_id) {
            last.records.push(r);
        } else {
            groups.push({ videoId: r.video_id, video: r.video, records: [r] });
        }
    });
    return groups;
}

// 使用者手動展開／收合過的場次；沒動過的場次預設只展開最新幾場
const HISTORY_DEFAULT_OPEN = 3;
const historyGroupOpenState = new Map();

window.onHistoryGroupToggle = (el) => {
    historyGroupOpenState.set(el.dataset.videoId, el.open);
};

window.setAllHistoryGroups = (open) => {
    document.querySelectorAll('#history-list details.stream-group').forEach(d => {
        d.open = open;
        historyGroupOpenState.set(d.dataset.videoId, open);
    });
};

window.playHistoryStream = (event, videoId) => {
    event.preventDefault();
    event.stopPropagation();
    const first = filterHistoryRecords().find(r => r.video_id === videoId);
    if (!first) return;
    const songTitle = first.song ? first.song.title_main : _('Unknown');
    const artists = first.song && first.song.artists && first.song.artists.length > 0 ? first.song.artists.map(a => a.name_main).join(', ') : _('Unknown');
    playSong(first.video_id, first.timestamp_seconds, songTitle, artists);
};

function renderHistory() {
    const list = document.getElementById('history-list');
    if (!list) return;

    const groups = groupRecordsByStream(filterHistoryRecords());
    if (groups.length === 0) {
        list.innerHTML = '<div style="text-align:center; padding:40px; color:var(--text-muted);"><i class="fa-solid fa-clock-rotate-left fa-3x" style="margin-bottom:16px; opacity:0.5;"></i><br>' + escapeHtml(_('No singing history yet!')) + '</div>';
        return;
    }

    const totalSongs = groups.reduce((n, g) => n + g.records.length, 0);
    const toolbar = `
        <div class="history-toolbar">
            <span class="history-summary">${escapeHtml(_f('{n} streams · {m} songs', { n: groups.length, m: totalSongs }))}</span>
            <div class="history-toolbar-actions">
                <button type="button" class="pill-btn pill-btn-xs" onclick="setAllHistoryGroups(true)"><i class="fa-solid fa-angles-down"></i> ${escapeHtml(_('Expand All'))}</button>
                <button type="button" class="pill-btn pill-btn-xs" onclick="setAllHistoryGroups(false)"><i class="fa-solid fa-angles-up"></i> ${escapeHtml(_('Collapse All'))}</button>
            </div>
        </div>`;

    const groupsHtml = groups.map((g, gIdx) => {
        const videoTitle = g.video ? g.video.title : _('Unknown');
        const dateStr = g.video && g.video.published_at ? g.video.published_at.split('T')[0] : '';
        // 搜尋時展開所有符合的場次；否則依使用者操作，沒動過的預設展開最新幾場
        const isOpen = searchQuery
            ? true
            : (historyGroupOpenState.has(g.videoId) ? historyGroupOpenState.get(g.videoId) : gIdx < HISTORY_DEFAULT_OPEN);
        const safeVid = escapeJsInAttr(g.videoId);

        const tracks = g.records.map((r, idx) => {
            const songTitle = r.song ? r.song.title_main : _('Unknown');
            const artists = r.song && r.song.artists && r.song.artists.length > 0 ? r.song.artists.map(a => a.name_main).join(', ') : _('Unknown');
            return `
                <div class="track-item" onclick="playSong('${safeVid}', ${r.timestamp_seconds}, '${escapeJsInAttr(songTitle)}', '${escapeJsInAttr(artists)}')">
                    <div class="track-index-wrapper">
                        <span class="track-index">${idx + 1}</span>
                        <span class="track-play-btn"><i class="fa-solid fa-play"></i></span>
                    </div>
                    <div class="track-info">
                        <div style="font-size:15px; font-weight:500; color:var(--text-bright); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(songTitle)}</div>
                        <div style="font-size:13px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(artists)}</div>
                    </div>
                    ${favButtonHtml(g.videoId, r.timestamp_seconds, songTitle, artists)}
                    <div style="color: var(--text-muted); font-variant-numeric: tabular-nums;">
                        ${formatSeconds(r.timestamp_seconds)}
                    </div>
                </div>`;
        }).join('');

        return `
            <details class="stream-group" data-video-id="${escapeHtml(g.videoId)}"${isOpen ? ' open' : ''} ontoggle="onHistoryGroupToggle(this)">
                <summary class="stream-group-header">
                    <i class="fa-solid fa-chevron-right stream-group-caret"></i>
                    <div class="stream-group-info">
                        <div class="stream-group-title">${escapeHtml(videoTitle)}</div>
                        <div class="stream-group-meta">
                            <span>${escapeHtml(dateStr)}</span>
                            <span class="chip">${escapeHtml(_f('{n} songs', { n: g.records.length }))}</span>
                        </div>
                    </div>
                    <div class="stream-group-actions">
                        <button type="button" class="pill-btn pill-btn-xs" onclick="playHistoryStream(event, '${safeVid}')" title="${escapeHtml(_('Play this stream'))}"><i class="fa-solid fa-play"></i> <span class="stream-group-btn-label">${escapeHtml(_('Play this stream'))}</span></button>
                        <a class="stream-group-yt" href="https://www.youtube.com/watch?v=${encodeURIComponent(g.videoId)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();" title="${escapeHtml(_('Open stream on YouTube'))}" aria-label="${escapeHtml(_('Open stream on YouTube'))}"><i class="fa-brands fa-youtube"></i></a>
                    </div>
                </summary>
                <div class="stream-group-tracks">${tracks}</div>
            </details>`;
    }).join('');

    list.innerHTML = toolbar + groupsHtml;
}

// UI Helpers (Lightbox, Export)
window.openLightbox = (url, caption) => {
    const modal = document.getElementById('image-lightbox-modal');
    const img = document.getElementById('lightbox-img');
    const cap = document.getElementById('lightbox-caption');
    if (modal && img) {
        img.src = url;
        img.style.transform = 'scale(1)';
        if (cap) cap.textContent = caption || '';
        modal.classList.add('active');
    }
};

window.closeLightbox = () => {
    const modal = document.getElementById('image-lightbox-modal');
    if (modal) modal.classList.remove('active');
};

window.toggleLightboxZoom = (event) => {
    const img = event.target;
    if (img.style.transform === 'scale(1)') {
        img.style.transform = 'scale(1.5)';
        img.style.cursor = 'zoom-out';
    } else {
        img.style.transform = 'scale(1)';
        img.style.cursor = 'zoom-in';
    }
};

window.exportToExcel = () => {
    if (typeof window.openExportModal === 'function') {
        window.openExportModal();
        return;
    }
    window.exportToCsv();
};

window.exportToCsv = (scope) => {
    const recs = (typeof records !== 'undefined' && records) ? records : (window.recordsData || []);
    if (!recs || recs.length === 0) {
        if (typeof showToast === 'function') {
            showToast(_('No song records to export!'), 'warning');
        } else {
            alert(_('No song records to export!'));
        }
        return;
    }

    let exportList = recs;
    const q = (typeof searchQuery === 'string') ? searchQuery.trim().toLowerCase() : '';
    const effectiveScope = scope || (q ? 'filtered' : 'all');

    if (effectiveScope === 'favorites') {
        const favKeys = new Set((typeof myFavorites === 'function' ? myFavorites() : []).map(f => `${f.videoId}:${parseInt(f.ts, 10) || 0}`));
        exportList = recs.filter(r => favKeys.has(`${r.video_id}:${parseInt(r.timestamp_seconds, 10) || 0}`));
        if (exportList.length === 0) {
            if (typeof showToast === 'function') {
                showToast(_('No favorites to export'), 'warning');
            } else {
                alert(_('No favorites to export'));
            }
            return;
        }
    } else if (effectiveScope === 'filtered' && q) {
        exportList = recs.filter(r => {
            const titleMatch = songMatchesQuery(r.song, q);
            const artistMatch = r.song && r.song.artists && r.song.artists.some(a => artistMatchesQuery(a, q));
            const videoMatch = r.video && r.video.title && r.video.title.toLowerCase().includes(q);
            const noteMatch = r.note && r.note.toLowerCase().includes(q);
            return titleMatch || artistMatch || videoMatch || noteMatch;
        });
    }

    if (exportList.length === 0) {
        if (typeof showToast === 'function') {
            showToast(_('No records match the current search!'), 'warning');
        } else {
            alert(_('No records match the current search!'));
        }
        return;
    }

    const escapeCsv = (str) => {
        if (str === null || str === undefined) return '""';
        const text = String(str).replace(/"/g, '""');
        return `"${text}"`;
    };

    const formatTime = (sec) => {
        if (typeof formatSeconds === 'function') return formatSeconds(sec);
        if (!sec || isNaN(sec)) return '00:00';
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = Math.floor(sec % 60);
        if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    const headers = ['Song Title', 'Original Artist', 'Song Type', 'Note', 'Date Sung', 'Stream Title', 'Timestamp', 'YouTube Link'].map(k => _(k));
    const rows = [headers.map(escapeCsv).join(',')];

    exportList.forEach(r => {
        const songTitle = r.song ? (r.song.title_main || '') : '';
        const artists = (r.song && r.song.artists && r.song.artists.length > 0)
            ? r.song.artists.map(a => a.name_main).join(', ')
            : '';
        let songType = r.song ? (r.song.song_type || 'cover') : '';
        if (songType === 'original') songType = _('Original Song');
        else if (songType === 'cover') songType = _('Cover Song');
        
        const note = r.note || '';
        const dateStr = (r.video && r.video.published_at) ? r.video.published_at.split('T')[0] : '';
        const videoTitle = r.video ? (r.video.title || '') : '';
        const timeStr = formatTime(r.timestamp_seconds || 0);
        const ytLink = r.video_id ? `https://www.youtube.com/watch?v=${r.video_id}&t=${r.timestamp_seconds || 0}s` : '';

        rows.push([
            escapeCsv(songTitle),
            escapeCsv(artists),
            escapeCsv(songType),
            escapeCsv(note),
            escapeCsv(dateStr),
            escapeCsv(videoTitle),
            escapeCsv(timeStr),
            escapeCsv(ytLink)
        ].join(','));
    });

    // UTF-8 BOM (\uFEFF) ensures Excel on Windows displays Japanese and Chinese correctly without garbled text
    const csvContent = '\uFEFF' + rows.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const vtuberName = (typeof vtuber !== 'undefined' && vtuber.name_main) ? vtuber.name_main : 'VTuber';
    const today = new Date().toISOString().split('T')[0];
    a.href = url;
    a.download = `${vtuberName}_${_('csv_filename_part')}_${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    if (typeof showToast === 'function') {
        const msg = (effectiveScope === 'filtered' && q)
            ? _f('Exported {n} records matching "{q}"!', { n: exportList.length, q: q })
            : _f('Exported all {n} records!', { n: exportList.length });
        showToast(msg, 'success');
    }
};

window.filterOtherVideos = (filterType, btn) => {
    const bar = btn.parentElement;
    bar.querySelectorAll('button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    currentOtherVideoFilter = filterType;
    renderOtherVideosFiltered();
    scrollToActivePaneTop();
};

function renderOtherVideosFiltered() {
    const grid = document.getElementById('live-grid');
    if (!grid) return;

    let vids = videos.filter(v => ['stream_other', 'other', 'short', 'shorts'].includes(v.video_type));
    
    if (searchQuery) {
        vids = vids.filter(v => v.title.toLowerCase().includes(searchQuery));
    }

    if (currentOtherVideoFilter === 'talk') {
        vids = vids.filter(v => !isCollabTitle(v.title));
    } else if (currentOtherVideoFilter === 'collab') {
        vids = vids.filter(v => isCollabTitle(v.title));
    } else if (currentOtherVideoFilter === 'shorts') {
        vids = vids.filter(v => v.title.toLowerCase().includes('shorts') || v.video_type === 'short' || v.video_type === 'shorts');
    }

    grid.innerHTML = vids.map(v => {
        const dateStr = v.published_at ? v.published_at.split('T')[0] : '';
        const thumb = v.thumbnail_url || `https://img.youtube.com/vi/${v.video_id}/mqdefault.jpg`;
        return `
            <div class="card album-card" style="cursor:pointer; overflow:hidden; border-radius:12px; padding: 12px;" onclick="playSong('${escapeJsInAttr(v.video_id)}', 0, '${escapeJsInAttr(v.title)}', '${escapeJsInAttr(vtuber.name_main || '')}')">
                <div class="album-img-wrapper">
                    <img src="${escapeHtml(thumb)}"style="width:100%; aspect-ratio:16/9; object-fit:cover; display:block; border-radius: 8px;">
                    <div class="album-play-btn"><i class="fa-solid fa-play"></i></div>
                </div>
                <div>
                    <h4 style="margin:0 0 4px; font-size:14px; font-weight:600; color:var(--text-bright); display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${escapeHtml(v.title)}</h4>
                    <div style="font-size: 12px; color: var(--text-muted);">${dateStr}</div>
                </div>
            </div>
        `;
    }).join('') || `<div style="grid-column: 1/-1; text-align:center; padding:40px; color:var(--text-muted);"><i class="fa-solid fa-video-slash fa-3x" style="margin-bottom:16px; opacity:0.5;"></i><br>${_('No videos here yet!')}</div>`;
}

function isCollabTitle(title) {
    const t = title.toLowerCase();
    return t.includes('連動') || t.includes('合作') || t.includes('collab') || t.includes('連同') || t.includes('w/') || t.includes('feat') || t.includes('ft.');
}

// Keyboard accessibility for role="button" and role="tab" elements (standalone profile page)
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target;
    if (!target || typeof target.matches !== 'function') return;
    if (target.matches('[role="button"][tabindex="0"], [role="tab"][tabindex="0"]')) {
        if (e.key === ' ') e.preventDefault();
        target.click();
    }
});
