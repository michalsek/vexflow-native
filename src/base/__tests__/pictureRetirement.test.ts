import type { SkPicture } from 'react-native-skia';

import {
  disposeRetiredPictures,
  NO_PICTURES,
  retirePicture,
} from '../pictureRetirement';

describe('picture retirement', () => {
  it.each([
    { ops: ['A', 'B', 'C', 'D'], disposed: ['A'], current: 'D' },
    { ops: ['A', 'A'], disposed: [], current: 'A' },
    { ops: ['A', null, 'B'], disposed: [], current: 'B' },
    {
      ops: ['A', 'B', 'C', 'D', 'disposeRetired'],
      disposed: ['A', 'B', 'C'],
      current: 'D',
    },
  ])('$ops disposes $disposed', ({ ops, disposed, current }) => {
    const log: string[] = [];
    const pictures = new Map(
      ['A', 'B', 'C', 'D'].map((name) => [
        name,
        {
          dispose: () => {
            log.push(name);
          },
        } as SkPicture,
      ])
    );

    let state = NO_PICTURES;
    for (const op of ops) {
      state =
        op === 'disposeRetired'
          ? disposeRetiredPictures(state)
          : retirePicture(state, op == null ? null : pictures.get(op)!);
    }

    expect(log).toEqual(disposed);
    expect(state.current).toBe(current == null ? null : pictures.get(current));
  });
});
