/** Replaces force-graph's float-tooltip (which injects inline <style> and pulls in dompurify/preact). Labels are drawn on canvas instead. */
export default class NoopTooltip {
  content(): this {
    return this;
  }
}
