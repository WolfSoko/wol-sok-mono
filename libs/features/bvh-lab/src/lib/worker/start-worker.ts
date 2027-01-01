/** In a file of its own: the bundler needs exactly this form to find the script. */
export const startWorker = (): Worker =>
  new Worker(new URL('./bvh.worker', import.meta.url), { type: 'module' });
