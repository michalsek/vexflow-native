import { useEffect, useRef } from 'react';
import type { SkPicture } from 'react-native-skia';

/**
 * Deferred picture disposal state. react-native-skia commits the Canvas tree
 * asynchronously, so a replaced picture may still be referenced by the
 * committed Picture node or a commit in flight; it is disposed only when the
 * third picture after it arrives.
 */
export interface PictureRetirement {
  /** The picture on screen; null while none is shown (or a shared one). */
  current: SkPicture | null;
  /** Replaced pictures awaiting disposal, oldest first. */
  retired: SkPicture[];
}

export const NO_PICTURES: PictureRetirement = { current: null, retired: [] };

/** `next === null` marks a frame without an owned picture; it never enters the ring. */
export function retirePicture(
  state: PictureRetirement,
  next: SkPicture | null
): PictureRetirement {
  'worklet';

  if (state.current === next) {
    return state;
  }

  if (state.current == null) {
    return { current: next, retired: state.retired };
  }

  const retired = [...state.retired, state.current];

  while (retired.length > 2) {
    retired.shift()?.dispose();
  }

  return { current: next, retired };
}

/** Disposes the replaced pictures only; the current one stays alive. */
export function disposeRetiredPictures(
  state: PictureRetirement
): PictureRetirement {
  'worklet';

  for (const picture of state.retired) {
    picture.dispose();
  }

  return { current: state.current, retired: [] };
}

/**
 * Retires each replaced picture and disposes the retired ones on effect
 * cleanup. Cleanup also runs without unmounting (a hidden <Activity>,
 * StrictMode), after which the memoized picture is drawn again, so the
 * current picture is left to the GC.
 */
export function usePictureRetirement(picture: SkPicture | null) {
  const retirement = useRef(NO_PICTURES);

  useEffect(() => {
    retirement.current = retirePicture(retirement.current, picture);
  }, [picture]);

  useEffect(() => {
    return () => {
      retirement.current = disposeRetiredPictures(retirement.current);
    };
  }, []);
}
