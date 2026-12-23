const shownFor = 2600, undoFor = 8000;

export class Notice {
  private readonly text: HTMLElement;
  private readonly action: HTMLButtonElement;
  private timer = 0;

  constructor(private readonly host: HTMLElement) {
    this.text = host.querySelector('span')!; this.action = host.querySelector('button')!;
  }

  say(message: string) { this.show(message, shownFor); }

  offerUndo(message: string, undo: () => void) {
    this.show(message, undoFor);
    this.action.hidden = false;
    this.action.onclick = () => { this.close(); undo(); };
  }

  close() {
    clearTimeout(this.timer);
    this.host.classList.remove('is-shown');
  }

  private show(message: string, duration: number) {
    this.close();
    this.text.textContent = message; this.action.hidden = true;
    this.host.classList.add('is-shown');
    this.timer = window.setTimeout(() => this.close(), duration);
  }
}
