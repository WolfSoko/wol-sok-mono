import {
  AfterViewChecked,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  output,
  viewChild,
} from '@angular/core';
import P5 from 'p5';
import { hasInk, toMnistImage } from '../mnist-image';

/** Values per pixel in p5's pixel array (RGBA). */
const RGBA_CHANNELS = 4;
/** The largest value of a colour channel. */
const CHANNEL_MAX = 255;

class Path {
  constructor(
    public x: number,
    public y: number
  ) {}

  isEnd() {
    return false;
  }

  isStart() {
    return false;
  }
}

class End extends Path {
  override isEnd() {
    return true;
  }
}

class Start extends Path {
  override isStart() {
    return true;
  }
}

@Component({
  imports: [],
  selector: 'feat-lazy-tensor-app-draw-digit',
  templateUrl: './draw-digit.component.html',
  styleUrls: ['./draw-digit.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DrawDigitComponent implements AfterViewChecked {
  updatePixels = output<Float32Array>();
  private sketch!: P5;
  private readonly size = 28 * 10;

  private path: Path[] = [];

  private drawCanvas =
    viewChild.required<ElementRef<HTMLElement>>('drawCanvas');

  reset() {
    this.path = [];
  }

  /**
   * Reads the ink as intensities from 0 to 1: the stroke is white on black,
   * so the red channel holds it.
   */
  private readInk(rgba: ArrayLike<number>): Float32Array {
    const ink = new Float32Array(this.size * this.size);
    for (let pixel = 0; pixel < ink.length; pixel++) {
      ink[pixel] = rgba[pixel * RGBA_CHANNELS] / CHANNEL_MAX;
    }
    return ink;
  }

  private initSketch() {
    if (this.sketch) {
      return;
    }
    this.sketch = new P5((p: P5) => {
      let shapedStarted = false;
      p.setup = () => {
        p.pixelDensity(1);
        p.createCanvas(this.size, this.size);
        p.background(0);
        p.stroke(255, 255, 255, 230);
        p.strokeCap(p.ROUND);
        p.strokeJoin(p.MITER);
        p.strokeWeight(12);
      };

      const mouseInRange = () => {
        const x = p.mouseX;
        const y = p.mouseY;
        return x >= 0 && x < this.size && y < this.size && y >= 0;
      };

      p.mousePressed = () => {
        if (mouseInRange()) {
          if (!shapedStarted) {
            shapedStarted = true;
            this.path.push(new Start(p.mouseX, p.mouseY));
          }
        }
      };

      p.draw = () => {
        p.background(0);
        p.noFill();
        p.beginShape();
        this.path.forEach((pathElem) => {
          if (pathElem.isStart()) {
            p.beginShape();
          }
          p.splineVertex(pathElem.x, pathElem.y);
          if (pathElem.isEnd()) {
            p.endShape();
          }
        });
        p.endShape();
      };

      p.mouseReleased = () => {
        if (shapedStarted) {
          shapedStarted = false;
          this.path.push(new End(p.mouseX, p.mouseY));
          p.loadPixels();
          const nextImage = toMnistImage(this.readInk(p.pixels), this.size);
          // A click without a stroke leaves nothing to recognise.
          if (hasInk(nextImage)) {
            this.updatePixels.emit(nextImage);
          }
        }
      };

      p.mouseDragged = () => {
        if (mouseInRange()) {
          if (shapedStarted) {
            this.path.push(new Path(p.mouseX, p.mouseY));
          }
          return false;
        }
        return true;
      };
    }, this.drawCanvas().nativeElement);
  }

  ngAfterViewChecked(): void {
    this.initSketch();
  }
}
