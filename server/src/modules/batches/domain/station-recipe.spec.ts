import { AssignedContainer, mergeRecipe, RecipeComponent } from './station-recipe';

const line = (seq: number, dyestuffCode: string): RecipeComponent => ({
  seq,
  dyestuffCode,
  name: dyestuffCode,
  colour: '#000000',
  targetMg: 1000 * seq,
  toleranceMg: 10,
  uom: 'g',
  lotNo: `LOT-${seq}`,
});

describe('mergeRecipe (story 003)', () => {
  it('adds each component its container and tare, keeping everything OrgaTEX sent', () => {
    const containers = new Map<number, AssignedContainer>([
      [1, { containerId: 'C-09', tareMg: 214000 }],
      [2, { containerId: 'D-03', tareMg: 1850000 }],
    ]);
    expect(mergeRecipe([line(1, 'A'), line(2, 'B')], containers)).toEqual([
      { ...line(1, 'A'), containerId: 'C-09', tareMg: 214000, flags: [] },
      { ...line(2, 'B'), containerId: 'D-03', tareMg: 1850000, flags: [] },
    ]);
  });

  it('still loads a component with no container, flagged CONTAINER_MISSING (edge case)', () => {
    const containers = new Map([[1, { containerId: 'C-09', tareMg: 214000 }]]);
    const merged = mergeRecipe([line(1, 'A'), line(2, 'B')], containers);
    expect(merged[1]).toEqual({
      ...line(2, 'B'),
      containerId: null,
      tareMg: null,
      flags: ['CONTAINER_MISSING'],
    });
  });

  it('flags every line when the batch has no assignments at all', () => {
    const merged = mergeRecipe([line(1, 'A'), line(2, 'B')], new Map());
    expect(merged.map((l) => l.flags)).toEqual([['CONTAINER_MISSING'], ['CONTAINER_MISSING']]);
  });

  it('returns the lines in recipe sequence whatever order they arrive in', () => {
    const input = [line(3, 'C'), line(1, 'A'), line(2, 'B')];
    expect(mergeRecipe(input, new Map()).map((l) => l.seq)).toEqual([1, 2, 3]);
    expect(input.map((l) => l.seq)).toEqual([3, 1, 2]);
  });

  it('an empty recipe gives no lines', () => {
    expect(mergeRecipe([], new Map())).toEqual([]);
  });
});
