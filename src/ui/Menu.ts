import type { Channel } from '../audio/AudioMixer';
import type { Quality } from '../render/post';

export interface MenuHandlers {
  /** Start a new match against the given AI difficulty. */
  onPlay: (difficulty: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveLobby: () => void;
  onResume: () => void;
  onRestart: () => void;
  /** Leave the match for the main menu (background battle resumes). */
  onQuit: () => void;
  onQuality: (q: Quality | 'auto') => void;
  getQuality: () => Quality | 'auto';
  getVolume: (ch: Channel) => number;
  onVolume: (ch: Channel, v: number) => void;
}

type Page = 'main' | 'play' | 'multiplayer' | 'how' | 'options' | 'credits' | 'pause';

const DIFFICULTIES: Array<{ id: string; name: string; blurb: string }> = [
  { id: 'easy', name: 'Easy', blurb: 'Earns less gold and never buys upgrades.' },
  { id: 'normal', name: 'Normal', blurb: 'Same income as you; buys upgrades.' },
  { id: 'hard', name: 'Hard', blurb: 'Starts richer, earns 30% more and reacts fast.' },
];

const QUALITIES: Array<{ id: Quality | 'auto'; name: string; blurb: string }> = [
  { id: 'auto', name: 'Auto', blurb: 'Starts at High, steps down if the frame rate drops' },
  { id: 'high', name: 'High', blurb: 'Ambient occlusion, bloom, colour grade' },
  { id: 'medium', name: 'Medium', blurb: 'Bloom and colour grade, no ambient occlusion' },
  { id: 'low', name: 'Low', blurb: 'No post-processing' },
];

/**
 * Main menu and pause menu: a framed wooden panel over the live battle, which the page blurs
 * behind it (`backdrop-filter`). Main menu shows an AI-vs-AI fight; the pause menu shows the
 * frozen match.
 */
export class Menu {
  private readonly root: HTMLElement;
  private page: Page = 'main';
  private visible = false;

  constructor(
    host: HTMLElement,
    private readonly h: MenuHandlers,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'menu';
    host.appendChild(this.root);
  }

  /** Esc while the menu is open: resume from pause, or go back one page. */
  escape(): void {
    if (!this.visible) return;
    if (this.page === 'pause') this.h.onResume();
    else if (this.page !== 'main') this.show(this.inGame ? 'pause' : 'main');
  }

  private inGame = false;
  private mpRoomCode: string | null = null;
  private mpStatus = '';

  setMultiplayerRoom(code: string | null, status: string): void {
    this.mpRoomCode = code;
    this.mpStatus = status;
    if (this.visible && this.page === 'multiplayer') {
      this.show('multiplayer');
    }
  }

  setMultiplayerStatus(status: string): void {
    this.mpStatus = status;
    const el = this.root.querySelector<HTMLElement>('[data-mp-status]');
    if (el) el.textContent = status;
  }

  get isOpen(): boolean {
    return this.visible;
  }

  /** Show the main menu (no match running). */
  openMain(): void {
    this.inGame = false;
    this.show('main');
  }

  /** Show the pause menu over a running match. */
  openPause(): void {
    this.inGame = true;
    this.show('pause');
  }

  close(): void {
    this.visible = false;
    this.root.classList.remove('show');
    document.body.classList.remove('menu-open');
  }

  private show(page: Page): void {
    this.page = page;
    this.visible = true;
    this.root.classList.add('show');
    document.body.classList.add('menu-open');
    this.root.innerHTML = `<div class="menu-panel wood">${this.render(page)}</div>`;
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-go]')) {
      el.addEventListener('click', () => this.act(el.dataset.go!));
    }
    const joinBtn = this.root.querySelector<HTMLButtonElement>('[data-mp-join]');
    const joinInput = this.root.querySelector<HTMLInputElement>('[data-mp-code]');
    if (joinBtn && joinInput) {
      const submit = () => this.h.onJoinRoom(joinInput.value);
      joinBtn.addEventListener('click', submit);
      joinInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submit();
      });
    }
    const copyBtn = this.root.querySelector<HTMLButtonElement>('[data-mp-copy]');
    if (copyBtn && this.mpRoomCode) {
      copyBtn.addEventListener('click', () => {
        void navigator.clipboard?.writeText(this.mpRoomCode!);
        copyBtn.textContent = 'Copied!';
        setTimeout(() => {
          copyBtn.textContent = 'Copy';
        }, 1500);
      });
    }
    for (const el of this.root.querySelectorAll<HTMLInputElement>('input[data-vol]')) {
      el.addEventListener('input', () => {
        this.h.onVolume(el.dataset.vol as Channel, Number(el.value) / 100);
        const out = el.parentElement?.querySelector('output');
        if (out) out.textContent = `${el.value}%`;
      });
    }
    this.root.querySelector<HTMLElement>('[data-go]')?.focus();
  }

  private act(go: string): void {
    const [cmd, arg] = go.split(':');
    switch (cmd) {
      case 'page':
        this.show(arg as Page);
        break;
      case 'play':
        this.h.onPlay(arg!);
        break;
      case 'mp-create':
        this.h.onCreateRoom();
        break;
      case 'mp-back':
        this.mpRoomCode = null;
        this.mpStatus = '';
        this.h.onLeaveLobby();
        this.show('main');
        break;
      case 'resume':
        this.h.onResume();
        break;
      case 'restart':
        this.h.onRestart();
        break;
      case 'quit':
        this.h.onQuit();
        break;
      case 'quality':
        this.h.onQuality(arg as Quality | 'auto');
        this.show('options');
        break;
      case 'back':
        this.show(this.inGame ? 'pause' : 'main');
        break;
    }
  }

  private render(page: Page): string {
    const back = `<button class="mbtn ghost" data-go="back">Back</button>`;
    switch (page) {
      case 'main':
        return `
          <div class="title"><span class="t1">Age of Wars</span><span class="t2">Dawn of the Tribes</span></div>
          <div class="mlist">
            <button class="mbtn big" data-go="page:play">Start Game</button>
            <button class="mbtn big" data-go="page:multiplayer">1v1 Multiplayer</button>
            <button class="mbtn" data-go="page:how">How to Play</button>
            <button class="mbtn" data-go="page:options">Options</button>
            <button class="mbtn" data-go="page:credits">Credits</button>
          </div>`;
      case 'pause':
        return `
          <div class="title small"><span class="t1">Paused</span></div>
          <div class="mlist">
            <button class="mbtn big" data-go="resume">Resume</button>
            <button class="mbtn" data-go="restart">Restart Match</button>
            <button class="mbtn" data-go="page:how">How to Play</button>
            <button class="mbtn" data-go="page:options">Options</button>
            <button class="mbtn" data-go="quit">Main Menu</button>
          </div>`;
      case 'play':
        return `
          <div class="title small"><span class="t1">Choose your foe</span></div>
          <div class="mlist">
            ${DIFFICULTIES.map((d) => `<button class="mbtn choice" data-go="play:${d.id}"><b>${d.name}</b><small>${d.blurb}</small></button>`).join('')}
            ${back}
          </div>`;
      case 'multiplayer':
        return `
          <div class="title small"><span class="t1">1v1 Multiplayer</span></div>
          <div class="mtext" style="text-align:center">
            ${
              this.mpRoomCode
                ? `<p>Room Code:</p>
                   <div style="display:flex;gap:8px;justify-content:center;align-items:center;margin:8px 0">
                     <strong style="font-size:1.6em;letter-spacing:3px">${this.mpRoomCode}</strong>
                     <button class="mbtn" style="width:auto;padding:6px 14px" data-mp-copy>Copy</button>
                   </div>`
                : `<button class="mbtn big" data-go="mp-create">Create Room (Oda Kur)</button>
                   <div style="margin:14px 0 8px;opacity:0.8">— or join a room —</div>
                   <div style="display:flex;gap:8px;justify-content:center;align-items:center">
                     <input type="text" data-mp-code placeholder="ROOM CODE" maxlength="8" style="text-transform:uppercase;padding:8px 12px;font-size:1em;width:140px;text-align:center;border-radius:6px;border:1px solid #6b5438;background:#1e160d;color:#f4e8d1" />
                     <button class="mbtn" style="width:auto;padding:8px 16px" data-mp-join>Join</button>
                   </div>`
            }
            <p data-mp-status style="margin-top:12px;min-height:1.4em;color:#ffd27d">${this.mpStatus}</p>
          </div>
          <div class="mlist">
            <button class="mbtn ghost" data-go="mp-back">Back</button>
          </div>`;
      case 'how':
        return `
          <div class="title small"><span class="t1">How to Play</span></div>
          <div class="mtext">
            <p>Destroy the enemy cave before they destroy yours.</p>
            <ul>
              <li><b>Train units</b> from the <b>Menu</b> panel (top right) or with keys <kbd>1</kbd>-<kbd>3</kbd>. They march down the path and fight on their own.</li>
              <li><b>Gold</b> only comes from killing enemies (and selling turrets), so spend it wisely. <b>XP</b> counts toward evolving.</li>
              <li><b>Turrets</b> sit on your tower. Buy more tower slots with <b>Add slot</b>; sell a turret for half its price.</li>
              <li>Click a unit in the <b>training queue</b> (top centre) to cancel it and get your gold back.</li>
              <li><b>Move the view</b> along the battlefield: drag, scroll, <kbd>A</kbd>/<kbd>D</kbd> or the arrow keys, or hold the mouse at the screen edge.</li>
              <li><kbd>Esc</kbd> pauses the game.</li>
            </ul>
          </div>
          <div class="mlist">${back}</div>`;
      case 'options': {
        const cur = this.h.getQuality();
        return `
          <div class="title small"><span class="t1">Options</span></div>
          <div class="mtext vols">
            ${(['music', 'sfx'] as const)
              .map((ch) => {
                const v = Math.round(this.h.getVolume(ch) * 100);
                return `<label class="vol"><span>${ch === 'music' ? 'Music' : 'Sound effects'}</span><input type="range" min="0" max="100" step="1" value="${v}" data-vol="${ch}"><output>${v}%</output></label>`;
              })
              .join('')}
          </div>
          <div class="mtext"><p class="label">Graphics quality</p></div>
          <div class="mlist">
            ${QUALITIES.map((q) => `<button class="mbtn choice${q.id === cur ? ' on' : ''}" data-go="quality:${q.id}"><b>${q.name}</b><small>${q.blurb}</small></button>`).join('')}
            ${back}
          </div>`;
      }
      case 'credits':
        return `
          <div class="title small"><span class="t1">Credits</span></div>
          <div class="mtext">
            <p>A lane battler made with Three.js.</p>
            <ul>
              <li>Camps, watchtower, trees, gear and HUD: original procedural work for this game.</li>
              <li>Rocks, cliffs, plants and ground textures: <b>Poly Haven</b> artists (CC0).</li>
              <li>Cave rocks: <b>Ron Kapaun / 3TD Studios</b> (CC0).</li>
            </ul>
          </div>
          <div class="mlist">${back}</div>`;
    }
  }
}
