import { extOf, escapeHtml, formatSize, shell, VIDEO_EXT, AUDIO_EXT } from '../core.js';
import { attachInfoChip, setInfoChip } from '../components/info-chip.js';
import { viewerSettings } from '../settings.js';

export async function mountMedia(el, ctx) {
  const ext = extOf(ctx.file.name);
  const isVideo = VIDEO_EXT.includes(ext);
  const url = await ctx.url();
  const root = shell('media-viewer');

  const toolbar = shell('image-toolbar');
  toolbar.setAttribute('data-viewer-tools', 'media');
  const mute = document.createElement('button');
  mute.type = 'button';
  mute.className = 'icon-btn';
  mute.title = '静音 / 取消静音';
  mute.innerHTML = '<span class="material-symbols-outlined">volume_up</span>';
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'icon-btn';
  open.title = '在新窗口打开';
  open.innerHTML = '<span class="material-symbols-outlined">open_in_new</span>';
  toolbar.append(mute, open);

  if (!isVideo) {
    const art = shell('audio-art');
    art.innerHTML = '<span class="material-symbols-outlined">graphic_eq</span>';
    root.appendChild(art);
  }

  const media = document.createElement(isVideo ? 'video' : 'audio');
  const mediaCfg = viewerSettings('media') || {};
  media.src = url;
  media.controls = true;
  media.preload = mediaCfg.preload || 'metadata';
  media.loop = !!mediaCfg.loop;
  if (isVideo) {
    const poster = await ctx.asset(ctx.file.name.replace(/\.[^.]+$/, '-poster.png'));
    if (poster) media.poster = poster;
  }
  if (isVideo) media.playsInline = true;
  root.appendChild(media);
  mute.addEventListener('click', () => {
    media.muted = !media.muted;
    mute.innerHTML = '<span class="material-symbols-outlined">' + (media.muted ? 'volume_off' : 'volume_up') + '</span>';
  });
  open.addEventListener('click', () => window.open(url, '_blank', 'noopener'));

  const info = attachInfoChip(root, [
    { icon: isVideo ? 'movie' : 'graphic_eq', label: ctx.file.name },
    { icon: 'database', label: formatSize(ctx.file.size) },
    { icon: 'schedule', label: '读取中…' }
  ]);
  info.classList.add('info-chip--on-dark');
  el.appendChild(root);
  if (!isVideo) {
    root.style.justifyContent = 'center';
    root.style.background = 'var(--surface-sunken)';
    info.classList.remove('info-chip--on-dark');
  }

  media.addEventListener('loadedmetadata', () => {
    let text = '—';
    if (Number.isFinite(media.duration)) {
      const total = Math.round(media.duration);
      text = Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
    }
    if (isVideo && media.videoWidth) text += ' · ' + media.videoWidth + '×' + media.videoHeight;
    setInfoChip(info, [
      { icon: isVideo ? 'movie' : 'graphic_eq', label: ctx.file.name },
      { icon: 'database', label: formatSize(ctx.file.size) },
      { icon: 'schedule', label: text }
    ]);
    if (mediaCfg.autoplay) { try { media.play().catch(() => {}); } catch (err) { /* autoplay blocked */ } }
  });
  media.addEventListener('error', () => {
    setInfoChip(info, [{ icon: 'error', label: '浏览器无法播放这个格式' }]);
  });

  return () => {
    try { media.pause(); } catch (err) { /* ignore */ }
    media.removeAttribute('src'); media.load();
    root.remove();
  };
}

export function mediaViewer() {
  return {
    id: 'media', name: '视频 / 音频', icon: 'movie',
    description: '原生播放器，铺满预览区，显示时长与分辨率',
    extensions: VIDEO_EXT.concat(AUDIO_EXT), priority: 84, fullscreen: true, mount: mountMedia,
    settings: {
      title: '视频 / 音频', icon: 'movie', order: 40,
      defaults: { autoplay: false, loop: false, preload: 'metadata' },
      fields: [
        { key: 'autoplay', label: '打开后自动播放', type: 'switch' },
        { key: 'loop', label: '循环播放', type: 'switch' },
        { key: 'preload', label: '预加载', type: 'select', pickLabel: '媒体的预加载方式', pickIcon: 'download', options: [{ label: '元数据', value: 'metadata', icon: 'data_usage' }, { label: '自动', value: 'auto', icon: 'bolt' }, { label: '不预加载', value: 'none', icon: 'block' }] }
      ]
    }
  };
}
