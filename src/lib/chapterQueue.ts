type Job = {
  key: string;
  priority: () => 'current' | 'nearby' | 'stale';
  work: () => Promise<void>;
  result: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
};

export class ChapterQueue {
  private readonly jobs = new Map<string, Job>();
  private readonly waiting: Job[] = [];
  private active = 0;

  request(key: string, priority: Job['priority'], work: Job['work']): Promise<void> {
    const existing = this.jobs.get(key);
    if (existing) {
      this.refresh();
      return existing.result;
    }
    let resolve!: Job['resolve'];
    let reject!: Job['reject'];
    const result = new Promise<void>((success, failure) => {
      resolve = success;
      reject = failure;
    });
    const job = { key, priority, work, result, resolve, reject };
    this.jobs.set(key, job);
    this.waiting.push(job);
    this.refresh();
    return result;
  }

  refresh(): void {
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      const job = this.waiting[i];
      if (job.priority() === 'stale') {
        this.waiting.splice(i, 1);
        this.jobs.delete(job.key);
        job.resolve();
      }
    }

    while (this.active < 2 && this.waiting.length) {
      const current = this.waiting.findIndex(job => job.priority() === 'current');
      // Keep one slot available when only nearby chapters are queued.
      if (current < 0 && this.active > 0) break;
      const [job] = this.waiting.splice(Math.max(0, current), 1);
      this.active++;
      void this.run(job);
    }
  }

  private async run(job: Job): Promise<void> {
    try {
      await job.work();
      job.resolve();
    } catch (error) {
      job.reject(error);
    } finally {
      this.jobs.delete(job.key);
      this.active--;
      this.refresh();
    }
  }
}
