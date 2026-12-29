import { GraphTooLargeError } from '../services/graphRequests';

export type Job = 'load' | 'rows' | 'find' | 'place' | 'shape' | 'names';

export class Jobs {
  private readonly running = new Map<Job, AbortController>();

  constructor(private readonly onTooLarge: () => void) {}

  stop(...jobs: Job[]): void {
    for (const job of jobs) this.running.get(job)?.abort();
  }

  stopAll(): void {
    this.stop(...this.running.keys());
  }

  async run<T>(job: Job, work: (signal: AbortSignal) => Promise<T>, failed: (text: string) => void): Promise<T | null> {
    this.stop(job);
    const controller = new AbortController();
    this.running.set(job, controller);
    try {
      const result = await work(controller.signal);
      return controller.signal.aborted ? null : result;
    } catch (error) {
      if (controller.signal.aborted) return null;
      if (error instanceof GraphTooLargeError) this.onTooLarge();
      else failed(error instanceof Error ? error.message : 'The classes could not be loaded.');
      return null;
    }
  }
}
