import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  RotateCw,
  Search,
  Sparkles,
} from 'lucide-react';

interface WebviewElement extends HTMLElement {
  src: string;
  loadURL: (url: string) => void;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  getURL: () => string;
  executeJavaScript: <T = unknown>(code: string) => Promise<T>;
}

const CATEGORIES = [
  { id: 'camouflages', label: 'Камуфляжи', url: 'https://live.warthunder.com/feed/camouflages/' },
  { id: 'sights', label: 'Прицелы', url: 'https://live.warthunder.com/feed/sights/' },
  { id: 'sounds', label: 'Озвучки', url: 'https://live.warthunder.com/feed/sounds/' },
  { id: 'locations', label: 'Ангары', url: 'https://live.warthunder.com/feed/locations/' },
  { id: 'missions', label: 'Миссии', url: 'https://live.warthunder.com/feed/missions/' },
] as const;

const QUICK_TAGS = ['ef_2000', 'fa_18c', 'mig_29', 'su_39', 'leopard_2a4', 'anime'];

interface WtLiveTabProps {
  visible: boolean;
}

export const WtLiveTab: React.FC<WtLiveTabProps> = ({ visible }) => {
  const webviewRef = useRef<WebviewElement | null>(null);
  const [activeCat, setActiveCat] = useState<string>('camouflages');
  const [searchText, setSearchText] = useState('');
  const [currentUrl, setCurrentUrl] = useState('https://live.warthunder.com/feed/camouflages/');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv) return;

    const captureContext = async () => {
      try {
        const url = wv.getURL();
        setCurrentUrl(url);
        const info = await wv.executeJavaScript<{ title?: string; imageUrl?: string }>(`
          (() => {
            const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
            const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
            const postTitle = document.querySelector('.post_title, .title, h1')?.textContent?.trim() || '';
            const postImg = document.querySelector('.post_content img, .image_container img, .post_image img')?.getAttribute('src') || '';
            let img = ogImage || postImg || '';
            if (img && img.startsWith('//')) img = 'https:' + img;
            if (img && img.startsWith('/')) img = location.origin + img;
            return {
              title: (postTitle || ogTitle || document.title || '').replace(/\\s*-\\s*WT Live.*$/i, '').trim(),
              imageUrl: img,
            };
          })()
        `);
        await window.wtApi.setPageContext({
          title: info?.title,
          imageUrl: info?.imageUrl,
          pageUrl: url,
        });
      } catch {
        // ignore cross-origin or transient errors
      }
    };

    const injectClickCapture = () => {
      wv.executeJavaScript(`
        (() => {
          if (window.__wtModHubClickHooked) return;
          window.__wtModHubClickHooked = true;
          document.addEventListener('click', (e) => {
            const target = e.target;
            if (!target || !target.closest) return;
            const dlEl = target.closest('a[href*="download"], a[download], button, .download, [class*="download"]');
            if (!dlEl) return;
            const text = (dlEl.textContent || dlEl.getAttribute('title') || '').toLowerCase();
            const href = (dlEl.getAttribute && dlEl.getAttribute('href')) || '';
            if (!href.includes('download') && !text.includes('download') && !text.includes('скачать')) return;
            const post = dlEl.closest('.post, .feed_item, .item, article, [data-id], [class*="post_body"], [class*="post_"]') || document;
            const titleEl = post.querySelector('.post_title, .title, h1, h2, h3');
            const imgEl = post.querySelector('.post_content img, .image_container img, .post_image img, img[src*="live.warthunder"], img');
            let img = (imgEl && (imgEl.getAttribute('src') || imgEl.getAttribute('data-src'))) || '';
            if (img && img.startsWith('//')) img = 'https:' + img;
            if (img && img.startsWith('/')) img = location.origin + img;
            let title = ((titleEl && titleEl.textContent) || '').replace(/\\s+/g, ' ').trim();
            if (/^(download|скачать|camouflages|sights|sounds|locations|missions)$/i.test(title)) {
              title = '';
            }
            console.log('__WTMODHUB_CTX__:' + JSON.stringify({ title, imageUrl: img, pageUrl: location.href }));
          }, true);
        })()
      `).catch(() => {});
    };

    const onConsoleMessage = (event: Event & { message?: string }) => {
      const msg = event.message || '';
      if (!msg.startsWith('__WTMODHUB_CTX__:')) return;
      try {
        const parsed = JSON.parse(msg.slice('__WTMODHUB_CTX__:'.length));
        window.wtApi.setPageContext(parsed);
      } catch {
        // ignore malformed payload
      }
    };

    const onStartLoading = () => setIsLoading(true);
    const onStopLoading = () => {
      setIsLoading(false);
      captureContext();
      injectClickCapture();
    };
    const onDidNavigate = () => captureContext();
    const onDomReady = () => {
      captureContext();
      injectClickCapture();
    };

    wv.addEventListener('did-start-loading', onStartLoading);
    wv.addEventListener('did-stop-loading', onStopLoading);
    wv.addEventListener('did-navigate', onDidNavigate);
    wv.addEventListener('did-navigate-in-page', onDidNavigate);
    wv.addEventListener('dom-ready', onDomReady);
    wv.addEventListener('console-message', onConsoleMessage as EventListener);

    return () => {
      wv.removeEventListener('did-start-loading', onStartLoading);
      wv.removeEventListener('did-stop-loading', onStopLoading);
      wv.removeEventListener('did-navigate', onDidNavigate);
      wv.removeEventListener('did-navigate-in-page', onDidNavigate);
      wv.removeEventListener('dom-ready', onDomReady);
      wv.removeEventListener('console-message', onConsoleMessage as EventListener);
    };
  }, []);

  const navigateCategory = (catId: string, url: string) => {
    setActiveCat(catId);
    webviewRef.current?.loadURL(url);
  };

  const runSearch = (query: string) => {
    const clean = query.trim().replace(/^#/, '');
    if (!clean) return;
    const targetUrl = `https://live.warthunder.com/feed/${activeCat}/?q=%23${encodeURIComponent(clean)}`;
    webviewRef.current?.loadURL(targetUrl);
  };

  return (
    <div className={`flex flex-col h-full w-full ${visible ? '' : 'hidden'}`}>
      {/* Navigation & Search Toolbar */}
      <div
        className="shrink-0 border-b px-4 py-2.5 flex flex-col gap-2 theme-transition"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              onClick={() => webviewRef.current?.goBack()}
              className="p-1.5 rounded-lg border pressable"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title="Назад"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => webviewRef.current?.goForward()}
              className="p-1.5 rounded-lg border pressable"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title="Вперёд"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => webviewRef.current?.reload()}
              className="p-1.5 rounded-lg border pressable"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: isLoading ? 'var(--accent)' : 'var(--text-secondary)',
              }}
              title="Обновить"
            >
              <RotateCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Categories */}
          <div
            className="flex items-center gap-1 p-1 rounded-xl border"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => navigateCategory(cat.id, cat.url)}
                className="px-3 py-1 rounded-lg text-xs font-semibold pressable"
                style={{
                  backgroundColor: activeCat === cat.id ? 'var(--accent)' : 'transparent',
                  color: activeCat === cat.id ? 'var(--accent-fg)' : 'var(--text-secondary)',
                  boxShadow: activeCat === cat.id ? '0 4px 14px -4px var(--glow)' : undefined,
                }}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Search box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch(searchText);
            }}
            className="flex-1 flex items-center gap-2 border rounded-xl px-3 py-1.5 min-w-[200px] theme-transition"
            style={{
              backgroundColor: 'var(--bg-inset)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Поиск по тегу (например, ef_2000, fa_18c, anime)…"
              className="bg-transparent text-xs outline-none flex-1 placeholder:text-zinc-500"
              style={{ color: 'var(--text-primary)' }}
            />
            <button
              type="submit"
              className="text-[11px] font-semibold pressable"
              style={{ color: 'var(--accent)' }}
            >
              Найти
            </button>
          </form>

          <button
            onClick={() => window.wtApi.openExternal(currentUrl)}
            className="p-1.5 rounded-lg border pressable"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
            title="Открыть в обычном браузере"
          >
            <ExternalLink className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="mr-1" style={{ color: 'var(--text-muted)' }}>
              Быстрые теги:
            </span>
            {QUICK_TAGS.map((tag) => (
              <button
                key={tag}
                onClick={() => {
                  setSearchText(tag);
                  runSearch(tag);
                }}
                className="px-2 py-0.5 rounded-md border font-mono text-[10px] pressable hover:border-white/25"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                #{tag}
              </button>
            ))}
          </div>
          <div
            className="flex items-center gap-1.5 shrink-0 px-2.5 py-0.5 rounded-full border"
            style={{
              backgroundColor: 'rgba(16, 185, 129, 0.1)',
              borderColor: 'rgba(16, 185, 129, 0.28)',
              color: '#34D399',
            }}
          >
            <Sparkles className="w-3 h-3" />
            <span className="text-[10px] font-semibold">
              Нажми «Download» — установится само
            </span>
          </div>
        </div>
      </div>

      {/* Embedded WT Live */}
      <div className="flex-1 relative" style={{ backgroundColor: 'var(--bg-canvas)' }}>
        <webview
          ref={webviewRef as React.RefObject<HTMLElement>}
          src="https://live.warthunder.com/feed/camouflages/"
          partition="persist:wtlive"
          allowpopups={true}
          className="w-full h-full border-0"
        />
      </div>
    </div>
  );
};
