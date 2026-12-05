import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { LEVELS } from '@wolsok/feat-shared-bacteria-engine';
import { ArenaSelectComponent } from './arena-select.component';

describe('ArenaSelectComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [NoopAnimationsModule] });
  });

  async function render(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(ArenaSelectComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    const picks: (string | null)[] = [];
    fixture.componentInstance.pick.subscribe((arena) => picks.push(arena));
    const select =
      await TestbedHarnessEnvironment.loader(fixture).getHarness(
        MatSelectHarness
      );
    return { fixture, select, picks };
  }

  it("starts on each level's own arena", async () => {
    const { select } = await render();

    expect(await select.getValueText()).toBe('Each level its own');
  });

  it('offers every level, a locked one disabled with what opens it', async () => {
    const [first, second] = LEVELS;
    const { select } = await render({
      locks: { [second.id]: 'Gold on the second' },
    });
    await select.open();

    const options = await select.getOptions();
    expect(options).toHaveLength(LEVELS.length + 1);
    expect(await options[1].isDisabled()).toBe(false);
    expect(await options[2].isDisabled()).toBe(true);
    expect(await options[2].getText()).toMatch(/Gold on/);
    expect(await options[1].getText()).not.toMatch(/Gold on/);
    expect(first.id).not.toBe(second.id);
  });

  it('reports the arena picked, and null for the own', async () => {
    const { select, picks, fixture } = await render();
    await select.open();
    const options = await select.getOptions();
    const name = await options[3].getText();
    await options[3].click();

    expect(picks).toEqual([LEVELS[2].id]);
    fixture.componentRef.setInput('value', LEVELS[2].id);
    expect(await select.getValueText()).toBe(name);

    await select.open();
    await select.clickOptions({ text: 'Each level its own' });
    expect(picks).toEqual([LEVELS[2].id, null]);
  });
});
