import { ConsentChoice, ConsentSource } from './consent';
import { TcData, tcfConsent } from './tcf-consent';

type Listener = (tcData: TcData | null, success: boolean) => void;
type TcfWindow = typeof globalThis & { __tcfapi?: unknown };

const REQUIREMENT = { vendor: 755, purposes: [1, 8] } as const;

/** What the CMP reports once the visitor agreed to everything needed. */
const CONSENTED: TcData = {
  gdprApplies: true,
  eventStatus: 'useractioncomplete',
  purpose: { consents: { 1: true, 7: false, 8: true } },
  vendor: { consents: { 755: true } },
};

describe('tcfConsent', () => {
  let listeners: Listener[];
  let applied: ConsentChoice[];

  beforeEach(() => {
    listeners = [];
    applied = [];
    (globalThis as TcfWindow).__tcfapi = vi.fn(
      (command: string, version: number, listener: Listener) => {
        if (command === 'addEventListener' && version === 2) {
          listeners.push(listener);
        }
      }
    );
  });

  afterEach(() => {
    delete (globalThis as TcfWindow).__tcfapi;
  });

  function restored(): ConsentSource {
    const consent = tcfConsent(REQUIREMENT)((choice) => applied.push(choice));
    consent.restore();
    return consent;
  }

  function report(tcData: TcData | null, success = true): void {
    listeners.forEach((listener) => listener(tcData, success));
  }

  it('never asks itself: the CMP asks', () => {
    const consent = restored();

    consent.ask();

    expect(consent.asking()).toBe(false);
    expect(consent.choice()).toBeNull();
  });

  it('ignores decisions from the app', () => {
    const consent = restored();

    consent.decide('granted');

    expect(consent.choice()).toBeNull();
    expect(applied).toEqual([]);
  });

  it('listens to the TCF API only once restored', () => {
    tcfConsent(REQUIREMENT)((choice) => applied.push(choice));

    expect(listeners).toHaveLength(0);
  });

  it('grants once the final choice holds the vendor and every purpose', () => {
    const consent = restored();

    report(CONSENTED);

    expect(consent.choice()).toBe('granted');
    expect(applied).toEqual(['granted']);
  });

  it('grants on a choice restored from an earlier visit (tcloaded)', () => {
    const consent = restored();

    report({ ...CONSENTED, eventStatus: 'tcloaded' });

    expect(consent.choice()).toBe('granted');
  });

  it('stays undecided while the consent window is still open', () => {
    const consent = restored();

    report({ ...CONSENTED, eventStatus: 'cmpuishown' });

    expect(consent.choice()).toBeNull();
    expect(applied).toEqual([]);
  });

  it('denies where the GDPR does not apply, since no one was asked', () => {
    const consent = restored();

    report({ ...CONSENTED, gdprApplies: false });

    expect(consent.choice()).toBe('denied');
    expect(applied).toEqual(['denied']);
  });

  it('denies without consent to the vendor', () => {
    const consent = restored();

    report({ ...CONSENTED, vendor: { consents: { 755: false } } });

    expect(consent.choice()).toBe('denied');
  });

  it('denies without consent to one of the purposes', () => {
    const consent = restored();

    report({ ...CONSENTED, purpose: { consents: { 1: true } } });

    expect(consent.choice()).toBe('denied');
  });

  it('denies when the choice lacks the consent maps', () => {
    const consent = restored();

    report({ gdprApplies: true, eventStatus: 'useractioncomplete' });

    expect(consent.choice()).toBe('denied');
  });

  it('applies a later withdrawal in the consent window', () => {
    const consent = restored();
    report(CONSENTED);

    report({ ...CONSENTED, vendor: { consents: {} } });

    expect(consent.choice()).toBe('denied');
    expect(applied).toEqual(['granted', 'denied']);
  });

  it('passes a repeated consent on, so a failed start of the SDK tries again', () => {
    restored();

    report({ ...CONSENTED, eventStatus: 'tcloaded' });
    report(CONSENTED);

    expect(applied).toEqual(['granted', 'granted']);
  });

  it('applies a repeated refusal only once', () => {
    restored();

    report({ ...CONSENTED, gdprApplies: false, eventStatus: 'tcloaded' });
    report({ ...CONSENTED, gdprApplies: false });

    expect(applied).toEqual(['denied']);
  });

  it('ignores a failed or empty answer of the CMP', () => {
    const consent = restored();

    report(CONSENTED, false);
    report(null);

    expect(consent.choice()).toBeNull();
    expect(applied).toEqual([]);
  });

  it('stays undecided where no CMP answers (blocked script)', () => {
    delete (globalThis as TcfWindow).__tcfapi;

    const consent = restored();

    expect(consent.choice()).toBeNull();
    expect(applied).toEqual([]);
  });
});
