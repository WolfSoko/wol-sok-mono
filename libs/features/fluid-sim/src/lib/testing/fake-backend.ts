import {
  FluidBackend,
  FluidBackendKind,
  FluidSizes,
  PassContext,
} from '../backend';
import { FluidConfig } from '../config';
import { Splat } from '../splats';
import { FluidPass } from '../step-plan';

/** One call a fake backend saw. */
export type BackendCall =
  | { readonly type: 'resize'; readonly sizes: FluidSizes }
  | { readonly type: 'splat'; readonly splat: Splat }
  | {
      readonly type: 'pass';
      readonly pass: FluidPass;
      readonly iterations: number;
      readonly context: PassContext;
    }
  | { readonly type: 'render'; readonly config: FluidConfig }
  | { readonly type: 'flush' }
  | { readonly type: 'destroy' };

/** A backend that only records what the simulation asks of it. */
export class FakeBackend implements FluidBackend {
  public readonly calls: BackendCall[] = [];
  /** throws from the next `render`, as a broken GPU would */
  public failNextRender?: Error;

  public constructor(public readonly kind: FluidBackendKind = 'webgl2') {}

  public resize(sizes: FluidSizes): void {
    this.calls.push({ type: 'resize', sizes });
  }

  public splat(splat: Splat): void {
    this.calls.push({ type: 'splat', splat });
  }

  public runPass(
    pass: FluidPass,
    iterations: number,
    context: PassContext
  ): void {
    this.calls.push({ type: 'pass', pass, iterations, context });
  }

  public render(config: FluidConfig): void {
    if (this.failNextRender) {
      const error = this.failNextRender;
      this.failNextRender = undefined;
      throw error;
    }
    this.calls.push({ type: 'render', config });
  }

  public flush(): void {
    this.calls.push({ type: 'flush' });
  }

  public destroy(): void {
    this.calls.push({ type: 'destroy' });
  }

  public callsOf<T extends BackendCall['type']>(
    type: T
  ): Extract<BackendCall, { type: T }>[] {
    return this.calls.filter(
      (call): call is Extract<BackendCall, { type: T }> => call.type === type
    );
  }

  public clear(): void {
    this.calls.length = 0;
  }
}
