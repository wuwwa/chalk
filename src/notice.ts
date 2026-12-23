const shownFor = 2600, undoFor = 8000, fadeFor = 200;

export class Notice {
  private readonly text: HTMLElement;
  private readonly action: HTMLButtonElement;
  private timer = 0;
  private fading = 0;
  private remaining = 0;
  private countingSince = 0;
  private isShown = false;
  private isHovered = false;
  private isFocused = false;

  constructor(private readonly host: HTMLElement, private readonly afterwards: HTMLElement) {
    this.text = host.querySelector('span')!; this.action = host.querySelector('button')!;
    host.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { this.isHovered = true; this.recount(); } });
    host.addEventListener('pointerleave', () => { this.isHovered = false; this.recount(); });
    host.addEventListener('focusin', () => { this.isFocused = true; this.recount(); });
    host.addEventListener('focusout', () => { this.isFocused = false; this.recount(); });
  }

  get isOffering() { return this.isShown && !this.action.hidden; }
  say(message: string) { this.show(message, shownFor); }

  offerUndo(message: string, undo: () => void) {
    this.show(message, undoFor);
    this.action.hidden = this.action.disabled = false;
    this.action.onclick = () => { this.close(); undo(); };
  }

  close() {
    if (!this.isShown) return;
    this.isShown = false;
    this.pause();
    if (this.action.matches(':focus')) this.afterwards.focus({ preventScroll: true });
    this.action.disabled = true;
    this.host.classList.remove('is-shown');
    this.fading = window.setTimeout(() => this.empty(), fadeFor);
  }

  private show(message: string, duration: number) {
    this.close();
    clearTimeout(this.fading);
    this.empty();
    this.text.textContent = message;
    this.host.classList.add('is-shown');
    this.isShown = true; this.remaining = duration;
    this.recount();
  }

  private empty() { this.text.textContent = ''; this.action.hidden = true; }

  private recount() {
    this.pause();
    if (!this.isShown || this.isHovered || this.isFocused) return;
    this.countingSince = performance.now();
    this.timer = window.setTimeout(() => this.close(), this.remaining);
  }

  private pause() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = 0;
    this.remaining = Math.max(0, this.remaining - (performance.now() - this.countingSince));
  }
}
