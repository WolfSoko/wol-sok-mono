import { TestBed } from '@angular/core/testing';
import { AD_SLOTS, provideAdSlots } from './ad-slots';

describe('AD_SLOTS', () => {
  it('shows no slot by default (development, e2e)', () => {
    expect(TestBed.inject(AD_SLOTS).enabled).toBe(false);
  });

  it('reserves the slots with provideAdSlots(), requesting nothing itself', () => {
    TestBed.configureTestingModule({ providers: [provideAdSlots()] });
    const slots = TestBed.inject(AD_SLOTS);

    expect(slots.enabled).toBe(true);
    expect(() => {
      slots.register(101);
      slots.unregister(101);
    }).not.toThrow();
  });
});
