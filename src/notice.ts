const shownFor = 2600, undoFor = 8000;

export class Notice {
  private readonly text: HTMLElement;
  private readonly action: HTMLButtonElement;
  private timer = 0;
  private expired: (() => void) | null = null;

  constructor(private readonly host: HTMLElement) {
    this.text = host.querySelector('span')!; this.action = host.querySelector('button')!;
  }

  say(message: string) { this.show(message, shownFor); }

  offerUndo(message: string, undo: () => void, onExpire: () => void) {
    this.show(message, undoFor);
    this.expired = onExpire; this.action.hidden = false;
    this.action.onclick = () => { this.expired = null; this.close(); undo(); };
  }

  close() {
    clearTimeout(this.timer);
    this.host.classList.remove('is-shown');
    this.expired?.(); this.expired = null;
  }

  private show(message: string, duration: number) {
    this.close();
    this.text.textContent = message; this.action.hidden = true;
    this.host.classList.add('is-shown');
    this.timer = window.setTimeout(() => this.close(), duration);
  }
}
