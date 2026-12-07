import { Game } from './game/Game';
import './style.css';

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function boot() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement | null;
  if (!canvas) return;
  if (!hasWebGL()) {
    document.getElementById('fatal')?.classList.remove('hidden');
    const msg = document.getElementById('fatal-msg');
    if (msg) msg.textContent = '当前浏览器或设备不支持 WebGL，请使用较新的 Chrome / Edge / Safari。';
    return;
  }
  try {
    const game = new Game(canvas);
    (window as unknown as { __tidefront: Game }).__tidefront = game;
  } catch (e) {
    console.error(e);
    document.getElementById('fatal')?.classList.remove('hidden');
    const msg = document.getElementById('fatal-msg');
    if (msg) msg.textContent = '初始化失败：' + (e instanceof Error ? e.message : String(e));
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
