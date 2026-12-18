export class Clock {
  private debt = 0;
  advance(ms: number, step: () => void) {
    this.debt += ms * 60;
    while (this.debt >= 1000 - 1e-7) {
      this.debt -= 1000;
      step();
    }
  }
  reset() {
    this.debt = 0;
  }
}
