'use strict';
// Store the requested follower position briefly so that a delayed UI Automation
// update doesn't start another round-trip. No continuous writes to an idle view.
class Link {
  constructor(a, b, {tracking='percentage',feedbackDelayMs=350}={}) {
    // Anchor to the positions at link time to avoid rounding drift at the ends.
    this.offset = tracking==='relative' ? b-a : 0;
    this.feedbackDelayMs=feedbackDelayMs;
    this.previous = [a, b];
    this.pending = [null, null];
  }
  next(values, hover, now) {
    const changed = values.map((value, i) => {
      if (!Number.isFinite(value) || value < 0 || value > 100) throw Error('Invalid scroll percentage');
      const delta = Math.abs(value - this.previous[i]);
      this.previous[i] = value;
      const p = this.pending[i];
      if (p) {
        if (Math.abs(value - p.value) < 0.15) { this.pending[i] = null; return false; }
        if (now < p.until && hover !== i) return false;
        this.pending[i] = null;
      }
      return delta > 0.001;
    });
    if (!changed[0] && !changed[1]) return;
    const source = changed[0] && changed[1] ? (hover === 1 ? 1 : 0) : (changed[0] ? 0 : 1);
    const target = 1 - source;
    const value = Math.max(0, Math.min(100, values[source] + (source===0 ? this.offset : -this.offset)));
    if (Math.abs(value - values[target]) < 0.005) return;
    this.pending[target] = {value, until: now + this.feedbackDelayMs};
    return {target, value};
  }
}
module.exports = Link;
