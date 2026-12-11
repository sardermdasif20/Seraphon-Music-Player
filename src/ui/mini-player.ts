import { player } from '@/core/player';

type DocumentPiP = { window: Window | null; requestWindow(options: { width: number; height: number }): Promise<Window> };

export async function openMiniPlayer(accent: string) {
  const api = (window as Window & { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
  if (api) {
    const popup = api.window || await api.requestWindow({ width: 365, height: 170 });
    if (api.window === popup && popup.document.querySelector('main')) return true;
    const doc = popup.document;
    doc.title = 'Seraphon';
    const style = doc.createElement('style');
    style.textContent = 'body{color:#f8f4ff;background:#161322;font:15px system-ui;margin:0}main{display:grid;grid-template-columns:64px minmax(0,1fr);gap:14px;padding:17px;align-items:center}img{width:64px;height:64px;border-radius:10px;object-fit:cover}strong,small{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}small{color:#bcb1cc;margin-top:4px}.controls{grid-column:1/-1;justify-self:center;display:flex;gap:10px}button{border:1px solid #393049;color:inherit;background:#282137;border-radius:20px;padding:6px 12px;cursor:pointer}button:nth-child(2){background:' + accent + ';color:#100d18;font-weight:700}';
    const root = doc.createElement('main');
    const cover = doc.createElement('img');
    cover.alt = '';
    cover.referrerPolicy = 'no-referrer';
    const caption = doc.createElement('section');
    const title = doc.createElement('strong');
    const artist = doc.createElement('small');
    const controls = doc.createElement('div');
    controls.className = 'controls';
    const button = (text: string, action: () => void) => {
      const item = doc.createElement('button'); item.textContent = text;
      item.addEventListener('click', action); controls.append(item);
      return item;
    };
    button('Previous', player.previous);
    const play = button('Play', player.toggle);
    button('Next', player.next);
    caption.append(title, artist);
    root.append(cover, caption, controls);
    doc.head.append(style);
    doc.body.replaceChildren(root);
    function redraw() {
      const state = player.getSnapshot();
      title.textContent = state.current.title; artist.textContent = state.current.artist;
      const src = new URL(player.getArtwork(), location.href).href;
      if (src !== cover.src) cover.src = src;
      play.textContent = state.playing ? 'Pause' : 'Play';
    }
    const unsubscribe = player.subscribe(redraw);
    popup.addEventListener('pagehide', unsubscribe, { once: true });
    redraw();
    return true;
  }
  if (!document.pictureInPictureEnabled || !HTMLCanvasElement.prototype.captureStream) return false;
  if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return true; }
  const canvas = document.createElement('canvas');
  canvas.width = 480; canvas.height = 270;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const cover = new Image();
  cover.referrerPolicy = 'no-referrer';
  let image = '';
  function redraw() {
    const { current, playing, position, duration } = player.getSnapshot();
    const url = player.getArtwork();
    if (url !== image) {
      image = url; cover.crossOrigin = 'anonymous'; cover.src = image;
    }
    ctx!.fillStyle = '#191426'; ctx!.fillRect(0,0,480,270);
    if (cover.complete && cover.naturalWidth) ctx!.drawImage(cover,18,18,130,130);
    ctx!.fillStyle = '#f8ecff'; ctx!.font = 'bold 23px system-ui'; ctx!.fillText(current.title,164,66,298);
    ctx!.fillStyle = '#c5accf'; ctx!.font = '17px system-ui'; ctx!.fillText(current.artist,164,98,298);
    ctx!.fillStyle = '#544961'; ctx!.fillRect(18,216,444,4);
    ctx!.fillStyle = accent; ctx!.fillRect(18,216,444 * (duration ? position / duration : 0),4);
    ctx!.fillText(playing ? 'Playing' : 'Paused',18,249);
  }
  redraw();
  const stream = canvas.captureStream(12);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.style.cssText = 'position:fixed;width:1px;height:1px;left:-100px;top:0';
  video.srcObject = stream;
  document.body.append(video);
  const interval = setInterval(redraw, 220);
  const cleanup = () => { clearInterval(interval); stream.getTracks().forEach(track => track.stop()); video.remove(); };
  try { await video.play(); await video.requestPictureInPicture(); }
  catch { cleanup(); return false; }
  video.addEventListener('leavepictureinpicture', cleanup, { once: true });
  return true;
}
