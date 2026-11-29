import type { Track } from './types.js';

export class Queue {
  public tracks: Track[] = [];
  public current: Track | null = null;
  public previous: Track[] = [];

  get length(): number {
    return this.tracks.length;
  }

  get isEmpty(): boolean {
    return this.tracks.length === 0;
  }

  get duration(): number {
    return this.tracks.reduce((acc, t) => acc + (t.info.length || 0), 0);
  }

  add(trackOrTracks: Track | Track[], unshift = false): this {
    if (Array.isArray(trackOrTracks)) {
      if (unshift) {
        this.tracks.unshift(...trackOrTracks);
      } else {
        this.tracks.push(...trackOrTracks);
      }
    } else {
      if (unshift) {
        this.tracks.unshift(trackOrTracks);
      } else {
        this.tracks.push(trackOrTracks);
      }
    }
    return this;
  }

  next(): Track | null {
    if (this.current) {
      this.previous.unshift(this.current);
      if (this.previous.length > 50) this.previous.pop();
    }

    this.current = this.tracks.shift() ?? null;
    return this.current;
  }

  remove(index: number): Track | undefined {
    if (index < 0 || index >= this.tracks.length) return undefined;
    return this.tracks.splice(index, 1)[0];
  }

  clear(): void {
    this.tracks = [];
  }

  shuffle(): void {
    for (let i = this.tracks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = this.tracks[i]!;
      this.tracks[i] = this.tracks[j]!;
      this.tracks[j] = temp;
    }
  }
}
