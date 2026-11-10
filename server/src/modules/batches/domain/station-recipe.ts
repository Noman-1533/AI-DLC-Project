/**
 * The station recipe (story 003): OrgaTEX's recipe lines merged with the container each one is
 * weighed into, from WeighingMS's container master (D-10). Pure functions.
 */
export interface RecipeComponent {
  seq: number;
  dyestuffCode: string;
  name: string;
  colour: string;
  targetMg: number;
  toleranceMg: number;
  uom: 'g' | 'kg';
  lotNo: string;
}

export interface AssignedContainer {
  containerId: string;
  tareMg: number;
}

export type RecipeLineFlag = 'CONTAINER_MISSING';

export interface StationRecipeLine extends RecipeComponent {
  containerId: string | null;
  tareMg: number | null;
  /** `CONTAINER_MISSING` when no container is assigned; the session blocks Confirm (bolt 007). */
  flags: RecipeLineFlag[];
}

/**
 * One line per component, in recipe sequence. A component without an assigned container still
 * loads (story edge case), flagged `CONTAINER_MISSING`.
 */
export function mergeRecipe(
  components: readonly RecipeComponent[],
  containersBySeq: ReadonlyMap<number, AssignedContainer>,
): StationRecipeLine[] {
  return [...components]
    .sort((a, b) => a.seq - b.seq)
    .map((component) => {
      const container = containersBySeq.get(component.seq);
      return container
        ? { ...component, containerId: container.containerId, tareMg: container.tareMg, flags: [] }
        : { ...component, containerId: null, tareMg: null, flags: ['CONTAINER_MISSING'] };
    });
}
