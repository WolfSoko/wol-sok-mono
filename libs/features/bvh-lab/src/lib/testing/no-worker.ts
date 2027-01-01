/** Stands in for `worker/start-worker` where Jest runs without workers. */
export const startWorker = (): never => {
  throw new Error('This spec needs a fake playground, not a worker.');
};
