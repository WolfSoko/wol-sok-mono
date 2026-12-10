import { TestBed } from '@angular/core/testing';
import { InstantiateFibWasmService } from '@wolsok/fib-wasm-api';
import { NEVER } from 'rxjs';
import { WasmTestQuery } from './state/wasm-test.query';
import { WasmTestService } from './state/wasm-test.service';
import { WasmTestComponent } from './wasm-test.component';

describe('WasmTestComponent', () => {
  function setup() {
    TestBed.configureTestingModule({
      imports: [WasmTestComponent],
      providers: [
        {
          provide: InstantiateFibWasmService,
          useValue: {
            instantiateWasm: () => new Promise(() => undefined),
            recursiveCalls$: NEVER,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(WasmTestComponent);
    const service = TestBed.inject(WasmTestService);
    jest.spyOn(service, 'startFibCalc').mockImplementation(() => undefined);
    jest.spyOn(service, 'startFibMemCalc').mockImplementation(() => undefined);
    return {
      component: fixture.componentInstance,
      query: TestBed.inject(WasmTestQuery),
      service,
    };
  }

  it('calculates fibonacci of the n typed into the form', () => {
    const { component, query, service } = setup();

    component.fibOptionsForm.controls.fibN.setValue(25);
    component.calcFib();

    expect(query.getValue().fibOptions.fibN).toBe(25);
    expect(service.startFibCalc).toHaveBeenCalled();
  });

  it('calculates the memoized fibonacci of the n typed into the form', () => {
    const { component, query, service } = setup();

    component.fibOptionsForm.controls.fibN.setValue(30);
    component.calcFibMem();

    expect(query.getValue().fibOptions.fibN).toBe(30);
    expect(service.startFibMemCalc).toHaveBeenCalled();
  });
});
