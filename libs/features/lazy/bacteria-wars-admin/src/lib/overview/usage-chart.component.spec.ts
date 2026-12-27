import { TestBed } from '@angular/core/testing';
import { UsageChartComponent } from './usage-chart.component';

function render(values: (number | null)[], selected: number | null) {
  const fixture = TestBed.createComponent(UsageChartComponent);
  fixture.componentRef.setInput('label', 'Online now');
  fixture.componentRef.setInput('values', values);
  fixture.componentRef.setInput('selected', selected);
  fixture.componentRef.setInput('timeLabels', ['Mon', 'Tue', 'Wed']);
  fixture.detectChanges();
  const element: HTMLElement = fixture.nativeElement;
  return { fixture, element };
}

describe('UsageChartComponent', () => {
  it('shows the title, the axes and the value at the selected point', () => {
    const { element } = render([1000, 3000, null], 1);
    expect(element.querySelector('h3')?.textContent).toBe('Online now');
    expect(element.querySelector('.value')?.textContent).toBe('3,000');
    const texts = (selector: string) =>
      [...element.querySelectorAll(selector)].map((e) => e.textContent);
    expect(texts('.values span')).toEqual(['4,000', '2,000', '0']);
    expect(texts('.times span')).toEqual(['Mon', 'Tue', 'Wed']);
    expect(element.querySelector('.cursor')?.getAttribute('x1')).toBe('50');
    expect(element.querySelector('.marker')).not.toBeNull();
  });

  it('shows no value and no marker where there is no snapshot', () => {
    const { element } = render([1, null, 2], 1);
    expect(element.querySelector('.value')?.textContent).toBe('–');
    expect(element.querySelector('.cursor')).not.toBeNull();
    expect(element.querySelector('.marker')).toBeNull();
  });

  it('tells which point the pointer is at, and when it leaves', () => {
    const { fixture, element } = render([1, 2, 3], null);
    const picked: (number | null)[] = [];
    fixture.componentInstance.picked.subscribe((point) => picked.push(point));
    const svg = element.querySelector('svg') as SVGSVGElement;
    svg.getBoundingClientRect = () => ({ left: 10, width: 200 }) as DOMRect;

    svg.dispatchEvent(new MouseEvent('pointermove', { clientX: 112 }));
    svg.dispatchEvent(new MouseEvent('pointerdown', { clientX: 205 }));
    svg.dispatchEvent(new MouseEvent('pointerleave'));

    expect(picked).toEqual([1, 2, null]);
  });

  it('drops the point of a finger that scrolls on past the chart', () => {
    const { fixture, element } = render([1, 2, 3], null);
    const picked: (number | null)[] = [];
    fixture.componentInstance.picked.subscribe((point) => picked.push(point));
    element
      .querySelector('svg')
      ?.dispatchEvent(new MouseEvent('pointercancel'));

    expect(picked).toEqual([null]);
  });

  it('keeps the point a finger picked', () => {
    const { fixture, element } = render([1, 2, 3], null);
    const picked: (number | null)[] = [];
    fixture.componentInstance.picked.subscribe((point) => picked.push(point));
    const leave = Object.assign(new MouseEvent('pointerleave'), {
      pointerType: 'touch',
    });
    element.querySelector('svg')?.dispatchEvent(leave);

    expect(picked).toEqual([]);
  });
});
