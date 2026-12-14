const outputs = new Map<string, string>();
const controls = new Map<string, ReviewControls>();
const listeners = new Set<() => void>();

export function getLiveReviewOutput(id: string): string | undefined {
  return outputs.get(id);
}

export function setLiveReviewOutput(id: string, output: string): void {
  outputs.set(id, output);
  refreshReviewViews();
}

export function refreshReviewViews(): void {
  for (const listener of listeners) listener();
}

export function subscribeReviewViews(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getReviewControls(id: string): ReviewControls | undefined {
  return controls.get(id);
}

export function setReviewControls(id: string, control?: ReviewControls): void {
  if (control) controls.set(id, control);
  else controls.delete(id);
  refreshReviewViews();
}

export class ReviewControls {
  child = new AbortController();
  interrupted = false;
  exited = false;
  private paused?: Promise<void>;
  private release?: () => void;

  interrupt(): void {
    if (this.interrupted || this.exited) return;
    this.interrupted = true;
    this.paused = new Promise((resolve) => { this.release = resolve; });
    this.child.abort();
    refreshReviewViews();
  }

  continue(): void {
    if (!this.interrupted || this.exited) return;
    this.interrupted = false;
    this.release?.();
    refreshReviewViews();
  }

  exit(): void {
    this.exited = true;
    this.child.abort();
    this.release?.();
    refreshReviewViews();
  }

  async waitForContinuation(): Promise<void> {
    await this.paused;
    if (!this.exited) this.child = new AbortController();
  }
}
