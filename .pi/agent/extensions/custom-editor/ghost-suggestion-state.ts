export class GhostSuggestionState {
  private suggestion: string | null = null;

  set(suggestion: string | null): void {
    this.suggestion = suggestion;
  }

  visible(input: string): string | null {
    return input.length === 0 ? this.suggestion : null;
  }

  dismiss(): void {
    this.suggestion = null;
  }
}
