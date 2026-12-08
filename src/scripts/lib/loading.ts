/**
 * What a page waits for before it shows itself: the opening page's gate
 * (src/scripts/gate.ts) reads how much of it has arrived. Whoever loads something the
 * first window needs says so here (the gate itself, src/webgl/loader.ts).
 */
export class Loading {
  private whole = 0;
  private there = 0;

  /**
   * Something to wait for, `share` of the whole by weight. Call what this returns once
   * it has arrived, or is known not to come: a page opens without what failed.
   */
  wait(share: number): () => void {
    this.whole += share;
    let counted = false;
    return () => {
      if (counted) return;
      counted = true;
      this.there += share;
    };
  }

  /** The same for a promise: settled either way, it has been waited for. */
  until(share: number, arrival: Promise<unknown>) {
    const arrived = this.wait(share);
    arrival.then(arrived, arrived);
  }

  /** How much has arrived, 0…1. With nothing to wait for, all of it. */
  get arrived(): number {
    return this.whole > 0 ? this.there / this.whole : 1;
  }
}

/** The weights of what is waited for, roughly by how long each takes to come. */
export const SHARE = { font: 1, picture: 1, engine: 6, atlas: 3, scene: 1 } as const;

/** This page's. */
export const pageLoading = new Loading();
