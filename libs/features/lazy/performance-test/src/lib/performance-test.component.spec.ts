import { TestBed } from '@angular/core/testing';
import { EMPTY } from 'rxjs';
import { PerformanceTestComponent } from './performance-test.component';
import { PerformanceTestService } from './state/performance-test.service';

describe('PerformanceTestComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PerformanceTestComponent],
    }).compileComponents();
  });

  async function render() {
    const fixture = TestBed.createComponent(PerformanceTestComponent);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function testTitles(page: HTMLElement): string[] {
    return Array.from(page.querySelectorAll('.test-item h4')).map(
      (title) => title.textContent?.trim() ?? ''
    );
  }

  it('lists both performance tests from its store', async () => {
    const page = await render();

    expect(testTitles(page)).toEqual(['Array reduce', 'ngrx range reduce']);
  });

  it('names the array length in millions', async () => {
    const page = await render();

    expect(page.querySelector('mat-card-subtitle')?.textContent).toContain(
      '30 Million'
    );
  });

  it('starts the test that is clicked', async () => {
    const startTest = jest
      .spyOn(TestBed.inject(PerformanceTestService), 'startTest')
      .mockReturnValue(EMPTY);
    const page = await render();

    page.querySelectorAll<HTMLElement>('.test-item')[1].click();

    expect(startTest).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'ngrx range reduce' })
    );
  });
});
