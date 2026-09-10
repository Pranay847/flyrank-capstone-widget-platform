export class JobWorker {
  constructor({ jobs, notification, pollMs = 500 }) {
    this.jobs = jobs;
    this.notification = notification;
    this.pollMs = pollMs;
    this.timer = null;
    this.running = false;
  }

  async processNext() {
    const job = this.jobs.claimNext();
    if (!job) return false;
    try {
      if (job.type === "lead-notification") {
        await this.notification.send(job.payload);
      } else {
        throw new Error("Unknown job type: " + job.type);
      }
      this.jobs.complete(job.id);
    } catch (error) {
      if (job.attempts >= job.maxAttempts) {
        this.jobs.fail(job, error);
      } else {
        const delayMs = Math.min(30_000, 100 * 2 ** (job.attempts - 1));
        this.jobs.retry(job, error, delayMs);
      }
    }
    return true;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(async () => {
      if (this.running) return;
      this.running = true;
      try {
        while (await this.processNext()) {}
      } finally {
        this.running = false;
      }
    }, this.pollMs);
    this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

