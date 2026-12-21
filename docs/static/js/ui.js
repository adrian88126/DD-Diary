// app/static/js/ui.js

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => {
      toast.remove();
    });
  }, 3000);
}

function formatSeconds(seconds) {
  if (!seconds || isNaN(seconds)) return "00:00";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

document.addEventListener('DOMContentLoaded', () => {
  // Theme Toggle
  const themeToggle = document.getElementById('theme-toggle');
  const html = document.documentElement;
  
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme) {
    html.setAttribute('data-theme', savedTheme);
  }

  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const currentTheme = html.getAttribute('data-theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
      html.setAttribute('data-theme', newTheme);
      localStorage.setItem('theme', newTheme);
    });
  }

  // Mobile Menu
  const hamburger = document.querySelector('.hamburger');
  const navLinks = document.querySelector('.nav-links');
  if (hamburger && navLinks) {
    hamburger.addEventListener('click', () => {
      navLinks.classList.toggle('active');
    });
  }

  // Lazy load images
  if ('IntersectionObserver' in window) {
    const imgObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const img = entry.target;
          if (img.dataset.src) {
            img.src = img.dataset.src;
            img.removeAttribute('data-src');
          }
          observer.unobserve(img);
        }
      });
    });

    document.querySelectorAll('img[data-src]').forEach(img => {
      imgObserver.observe(img);
    });
  }
});

function openDrawer(drawerId) {
  const drawer = document.getElementById(drawerId);
  if (drawer) {
    drawer.classList.add('open');
  }
}

function closeDrawer(drawerId) {
  const drawer = document.getElementById(drawerId);
  if (drawer) {
    drawer.classList.remove('open');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-drawer-target]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const targetId = btn.getAttribute('data-drawer-target');
      openDrawer(targetId);
    });
  });

  document.querySelectorAll('.drawer-close').forEach(btn => {
    btn.addEventListener('click', () => {
      const drawer = btn.closest('.drawer');
      if (drawer) {
        drawer.classList.remove('open');
      }
    });
  });
});

/**
 * i18n Translation helper
 * @param {string} key 
 * @returns {string} translated text
 */
function _(key) {
    if (window.I18N && window.I18N[key]) {
        return window.I18N[key];
    }
    return key;
}

/**
 * Translate, then fill {placeholders}: _f('{n} songs total', { n: 5 })
 * Values are inserted as-is; escape them first when the result goes into HTML.
 */
function _f(key, params) {
    let text = _(key);
    if (params) {
        Object.keys(params).forEach(name => {
            text = text.split('{' + name + '}').join(String(params[name]));
        });
    }
    return text;
}

// Keyboard activation for accessible role="button" and role="tab" elements
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const target = e.target;
  if (!target || typeof target.matches !== 'function') return;
  if (target.matches('[role="button"][tabindex="0"], [role="tab"][tabindex="0"]')) {
    if (e.key === ' ') e.preventDefault();
    target.click();
  }
});

/**
 * 隨機播放用的洗牌佇列：一輪內清單裡每首都會播到一次，不會重複，
 * 整輪播完才重新洗牌（且新一輪的第一首不會和剛播完的那首相同）。
 * 以「影片＋秒數」辨識每一首，所以清單重新產生（例如搜尋後）也能沿用已播過的紀錄。
 *
 *   const q = createShuffleQueue();
 *   nextIdx = q.next(playlist, currentIdx);   // 下一首的索引
 *   prevIdx = q.prev(playlist);               // 上一首（沒有歷史時回傳 -1）
 *   q.reset();                                 // 開始新的一輪
 */
function createShuffleQueue() {
    let played = new Set();
    let history = [];
    const keyOf = item => item ? `${item.videoId}@${item.timestamp || 0}` : '';

    return {
        reset() {
            played = new Set();
            history = [];
        },
        next(list, currentIdx) {
            if (!list || list.length === 0) return -1;
            const current = list[currentIdx];
            if (current) {
                played.add(keyOf(current));
                history.push(keyOf(current));
                if (history.length > 200) history.shift();
            }
            let candidates = [];
            list.forEach((item, i) => { if (!played.has(keyOf(item))) candidates.push(i); });
            if (candidates.length === 0) {
                // 整輪播完：重新洗牌，但避免馬上重播剛剛那首
                played = new Set();
                candidates = list.map((_item, i) => i).filter(i => list.length === 1 || i !== currentIdx);
            }
            return candidates[Math.floor(Math.random() * candidates.length)];
        },
        prev(list) {
            while (history.length > 0) {
                const key = history.pop();
                played.delete(key);
                const idx = list.findIndex(item => keyOf(item) === key);
                if (idx !== -1) return idx;
            }
            return -1;
        },
    };
}

// Make it global for easy access in other scripts or inline handlers if needed
window.createShuffleQueue = createShuffleQueue;
window._ = _;
window._f = _f;
window.showToast = showToast;
window.formatSeconds = formatSeconds;
window.openDrawer = openDrawer;
window.closeDrawer = closeDrawer;
