import { NEIGHBOURS } from './neighbours';

export const EMPTY_CELL = -1;
export const WALL_CELL = -2;

/**
 * The state the CPU simulation's rules share: the occupancy grid, the
 * fields laid over it and the scratch the passes reuse from tick to tick.
 *
 * It holds no rule: it only allocates. Every rule takes it as a parameter
 * and reads the arrays it needs into locals once per call, so a hot loop
 * never walks a property chain per cell.
 */
export class CpuGrid {
  public width = 0;
  public height = 0;

  /** Occupancy: colony index, {@link EMPTY_CELL} or {@link WALL_CELL}. */
  public owner = new Int32Array(0);
  /** Pristine grid with only the walls in it, memcopied at the frame start. */
  public baseOwner = new Int32Array(0);
  /** The static walls alone - the moving ones are stamped on top of it. */
  public staticOwner = new Int32Array(0);
  /** The zone under each cell - see `ZONE_CODE`, 0 for none. */
  public zone = new Uint8Array(0);
  /** False on a map without zones - the lookups are skipped then. */
  public hasZones = false;
  /** True on a map with a zone to hold, whose bacteria are counted. */
  public hasHill = false;
  /**
   * Energy snapshot of the frame start, read by the combat phase - of the
   * cells a bacterium stood on then, and stale everywhere else.
   */
  public energy = new Float32Array(0);
  /** Energy handed out by nutrients this frame. */
  public nutrientBonus = new Float32Array(0);
  /** The boxes of cells {@link nutrientBonus} holds any in, 4 per pellet. */
  public bonusBoxes = new Int32Array(0);
  public bonusBoxCount = 0;
  /** Each colony's bacteria within reach of the pellet being drained. */
  public eaters = new Int32Array(0);
  /** Energy left behind by a kill, consumed by whoever stands there next. */
  public feed = new Float32Array(0);
  /** The cells {@link feed} holds any in - one twice when two kills fed it. */
  public readonly fedCells: number[] = [];

  public influenceWidth = 0;
  public influenceHeight = 0;
  /** Bacteria per coarse cell, per colony. */
  public influence = new Float32Array(0);
  /** Bacteria per coarse cell, all colonies together. */
  public influenceTotal = new Float32Array(0);
  /** Unit vector per coarse cell and colony, pointing at the closest enemies. */
  public huntFieldX = new Float32Array(0);
  public huntFieldY = new Float32Array(0);
  /**
   * 1 per coarse cell and colony with a bacterium of another colony in the
   * cell or one of the eight around it: only there can a bacterium have an
   * enemy for a neighbour - see `runCombat`.
   */
  public enemiesNear = new Uint8Array(0);
  /**
   * The enemies per coarse cell of the colony whose hunt field is being
   * built, with a border of empty cells around the coarse grid.
   */
  public enemiesAround = new Float64Array(0);
  /** The coarse cells with bacteria in or around them - see `crowdedCells`. */
  public crowded = new Int32Array(0);
  public crowdedCount = 0;
  /** The coarse column of each arena column, and the coarse row offset of each row. */
  public coarseColumn = new Int32Array(0);
  public coarseRow = new Int32Array(0);
  /**
   * The index offsets of the {@link NEIGHBOURS}, in their order - for a
   * cell away from the arena's edges.
   */
  public neighbourOffsets = new Int32Array(NEIGHBOURS.length);

  /**
   * Reallocates the arena-sized arrays and the coarse grid for a new size,
   * walls and zones cleared. A no-op answering false when the size is
   * unchanged.
   */
  public resize(width: number, height: number, cellSize: number): boolean {
    if (this.width === width && this.height === height) {
      return false;
    }
    this.width = width;
    this.height = height;

    const cells = width * height;
    this.owner = new Int32Array(cells);
    this.baseOwner = new Int32Array(cells).fill(EMPTY_CELL);
    this.staticOwner = new Int32Array(cells).fill(EMPTY_CELL);
    this.zone = new Uint8Array(cells);
    this.energy = new Float32Array(cells);
    this.nutrientBonus = new Float32Array(cells);
    this.bonusBoxCount = 0;
    this.feed = new Float32Array(cells);
    this.fedCells.length = 0;

    this.influenceWidth = Math.ceil(width / cellSize);
    this.influenceHeight = Math.ceil(height / cellSize);
    const coarseCells = this.influenceWidth * this.influenceHeight;
    this.influenceTotal = new Float32Array(coarseCells);
    this.enemiesAround = new Float64Array(
      (this.influenceWidth + 2) * (this.influenceHeight + 2)
    );
    this.crowded = new Int32Array(coarseCells);
    this.coarseColumn = Int32Array.from({ length: width }, (_, x) =>
      Math.floor(x / cellSize)
    );
    this.coarseRow = Int32Array.from(
      { length: height },
      (_, y) => Math.floor(y / cellSize) * this.influenceWidth
    );
    this.neighbourOffsets = Int32Array.from(
      NEIGHBOURS,
      ([dx, dy]) => dy * width + dx
    );
    return true;
  }

  /**
   * Readies the per-colony coarse fields for this many colonies: allocated
   * anew when their size changed, else only the density cleared - the hunt
   * field and the enemies near are rebuilt whole each tick.
   */
  public prepareColonyFields(colonyCount: number): void {
    const cells = this.influenceWidth * this.influenceHeight * colonyCount;
    if (this.influence.length !== cells) {
      this.influence = new Float32Array(cells);
      this.huntFieldX = new Float32Array(cells);
      this.huntFieldY = new Float32Array(cells);
      this.enemiesNear = new Uint8Array(cells);
    } else {
      this.influence.fill(0);
    }
  }

  /** True for a cell inside the arena that no wall covers. */
  public readonly isOpen = (x: number, y: number): boolean =>
    this.baseOwner[y * this.width + x] === EMPTY_CELL;
}
