/** The chart's drawing area: a square the page stretches to its size. */
export const CHART_SIZE = 100;

/** The axis tops of one power of ten: even, so the middle is whole too. */
const TOPS = [2, 4, 6, 8, 10];

type Values = readonly (number | null)[];

/** The value axis' top: the next round, even number no value exceeds. */
export function axisTop(values: Values): number {
  const highest = Math.max(0, ...values.map((value) => value ?? 0));
  let power = 1;
  while (highest > 10 * power) {
    power *= 10;
  }
  const top = TOPS.find((candidate) => candidate * power >= highest) ?? 10;
  return top * power;
}

/** The point's place on the time axis. */
export function chartX(point: number, points: number): number {
  return points > 1 ? (point / (points - 1)) * CHART_SIZE : 0;
}

/** The value's height, 0 at the bottom. */
export function chartY(value: number, top: number): number {
  return (1 - value / top) * CHART_SIZE;
}

/** The point nearest to a place on the time axis, 0 (left) to 1 (right). */
export function pointAt(place: number, points: number): number {
  const last = points - 1;
  return Math.min(last, Math.max(0, Math.round(place * last)));
}

/** The paths of a chart, as SVG path data; empty where there is nothing. */
export interface UsageLines {
  line: string;
  /** The way to an unfinished last point. */
  open: string;
  /** Points with a gap on both sides, as lines without length. */
  dots: string;
  /** An unfinished last point with a gap before it, drawn the same way. */
  openDot: string;
}

const path = (places: readonly string[]) =>
  places.length > 1 ? `M${places.join('L')}` : '';

/** The values' line, broken where one is missing. */
export function usageLines(
  values: Values,
  top: number,
  { openEnd }: { openEnd: boolean }
): UsageLines {
  const lines: UsageLines = { line: '', open: '', dots: '', openDot: '' };
  let run: string[] = [];
  const endRun = (isOpen: boolean) => {
    if (run.length === 1 && isOpen) {
      lines.openDot = `M${run[0]}h0`;
    } else if (run.length === 1) {
      lines.dots += `M${run[0]}h0`;
    } else if (isOpen) {
      lines.line += path(run.slice(0, -1));
      lines.open = path(run.slice(-2));
    } else {
      lines.line += path(run);
    }
    run = [];
  };
  values.forEach((value, point) => {
    if (value === null) {
      endRun(false);
    } else {
      run.push(`${chartX(point, values.length)} ${chartY(value, top)}`);
    }
  });
  endRun(openEnd);
  return lines;
}
