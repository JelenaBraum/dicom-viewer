import { frameSize } from './compression.js';

// Only decoded pixel buffers count toward the cache budget. The active image,
// canvas and a single speculative read are separate working memory.
export const profiles = {
  low: { mib: 8, radius: 0 },
  balanced: { mib: 48, radius: 2 },
  high: { mib: 128, radius: 5 },
};

export function frameIndex(group) {
  let total = 0;
  const starts = group.map(item => {
    const start = total;
    total += item.image.frames;
    return start;
  });
  return {
    total,
    at(index) {
      if (index < 0 || index >= total) return null;
      let lo = 0, hi = starts.length;
      while (lo + 1 < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (starts[mid] <= index) lo = mid;
        else hi = mid;
      }
      return { item: group[lo], frame: index - starts[lo] };
    },
  };
}

export class FrameCache {
  constructor(load, update = () => {}) {
    this.load = load;
    this.update = update;
    this.entries = new Map();
    this.pending = new Map();
    this.generation = 0;
    this.setProfile('balanced');
  }
  clear() {
    this.generation++;
    this.pending.clear();
    this.entries.clear();
    this.bytes = 0;
    this.queue = [];
    clearTimeout(this.timer);
    this.update(this);
  }
  setProfile(name) {
    this.limit = profiles[name].mib * 1024 ** 2;
    this.radius = profiles[name].radius;
    this.clear();
  }
  async get(index, entry) {
    const hit = this.entries.get(index);
    if (hit) {
      this.entries.delete(index);
      this.entries.set(index, hit);
      return hit;
    }
    if (this.pending.has(index)) return this.pending.get(index);
    const generation = this.generation;
    const job = this.load(entry).then(image => {
      const size = image.bytes.byteLength;
      if (this.generation !== generation || size > this.limit) return image;
      while (this.bytes + size > this.limit || this.entries.size >= 64) {
        const oldest = this.entries.keys().next().value;
        this.bytes -= this.entries.get(oldest).bytes.byteLength;
        this.entries.delete(oldest);
      }
      this.entries.set(index, image);
      this.bytes += size;
      this.update(this);
      return image;
    }).finally(() => {
      if (generation === this.generation) this.pending.delete(index);
    });
    this.pending.set(index, job);
    return job;
  }
  schedule(series, index, size) {
    this.queue = [];
    clearTimeout(this.timer);
    const radius = Math.min(this.radius, Math.floor((this.limit / size - 1) / 2));
    for (let d = 1; d <= radius; d++) {
      for (const i of [index + d, index - d]) {
        const entry = series.at(i);
        if (entry && !this.entries.has(i) && frameSize(entry.item.image) <= this.limit - size) {
          this.queue.push({ i, entry });
        }
      }
    }
    if (this.queue.length) this.timer = setTimeout(() => this.prefetch(), 60);
  }
  async prefetch() {
    if (this.prefetching) return;
    this.prefetching = true;
    try {
      while (this.queue.length) {
        const { i, entry } = this.queue.shift();
        try { await this.get(i, entry); }
        catch { /* Retry and report errors only if the user requests this frame. */ }
      }
    } finally { this.prefetching = false; }
  }
}
