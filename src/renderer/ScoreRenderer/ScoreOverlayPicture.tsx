import { useEffect, useMemo } from 'react';
import { Platform } from 'react-native';
import { Picture } from 'react-native-skia';
import {
  startMapper,
  stopMapper,
  useAnimatedReaction,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import type { VexflowRecordingCommand } from '../../base';
import FontManager from '../../base/FontManager';
import {
  disposeRetiredPictures,
  NO_PICTURES,
  retirePicture,
} from '../../base/pictureRetirement';
import { isVexflowNativeDebugEnabled } from '../../shared/debug';
import type { OverlayRecordSample, ScoreOverlayPictureProps } from './types';
import {
  addOverlayProfileSample,
  createScorePictureWorklet,
  EMPTY_OVERLAY_PROFILE,
  flushOverlayProfile,
  getEmptyOverlayPicture,
  nowMsWorklet,
} from './utils';

/**
 * Draws the style-overridden items on top of the static base picture. Only
 * the overridden groups' commands are re-recorded per override write — the
 * full command array never reaches the UI runtime. Overridden items are drawn
 * opaque over their base-colored twins at identical coordinates; with an
 * opaque override color the result matches an in-place recolor up to a ≤1px
 * anti-aliasing fringe of base ink at glyph edges.
 */
export default function ScoreOverlayPicture({
  contentSize,
  defaultFont,
  fontManager,
  groupIndex,
  itemStyleOverrides,
  scoreId,
}: ScoreOverlayPictureProps) {
  const emptyPicture = useMemo(getEmptyOverlayPicture, []);
  const picture = useSharedValue(emptyPicture);
  const sample = useSharedValue<OverlayRecordSample | null>(null);
  const retirement = useSharedValue(NO_PICTURES);
  const profile = useSharedValue(EMPTY_OVERLAY_PROFILE);
  // The debug singleton lives on the JS runtime, so a toggle takes effect on
  // the overlay's next render.
  const enableProfiling = isVexflowNativeDebugEnabled();
  // A worklets context object: each runtime builds its own from this literal,
  // so the FontManager (not serializable) never crosses runtimes.
  const replayFontManager = useMemo(
    () => ({
      __workletContextObject: true,
      instance: null as FontManager | null,
      get() {
        return (this.instance ??= new FontManager(fontManager, defaultFont));
      },
    }),
    [defaultFont, fontManager]
  );

  // A mapper rather than a derived value: no recording on JS at mount, and the
  // declared outputs order Skia's Picture mapper after it within a frame.
  useEffect(() => {
    const mapperId = startMapper(
      () => {
        'worklet';

        const overrides = itemStyleOverrides.value;
        let commands: VexflowRecordingCommand[] | null = null;
        for (const groupId in overrides) {
          const group = groupIndex[groupId];
          if (group != null) {
            (commands ??= []).push(...group);
          }
        }

        if (commands == null) {
          picture.value = emptyPicture;
          return;
        }

        const start = enableProfiling ? nowMsWorklet() : 0;
        const next = createScorePictureWorklet({
          contentSize,
          defaultFont,
          fontManager,
          recordedCommands: commands,
          replayFontManager: replayFontManager.get(),
          scoreId,
          styleOverrides: overrides,
        });
        if (enableProfiling) {
          const end = nowMsWorklet();
          sample.value = {
            commandCount: commands.length,
            durationMs: end - start,
            atMs: end,
          };
        }
        picture.value = next;
      },
      [itemStyleOverrides],
      [picture as SharedValue]
    );

    return () => stopMapper(mapperId);
  }, [
    contentSize,
    defaultFont,
    emptyPicture,
    enableProfiling,
    fontManager,
    groupIndex,
    itemStyleOverrides,
    picture,
    replayFontManager,
    sample,
    scoreId,
  ]);

  useAnimatedReaction(
    () => picture.value,
    (next, previous) => {
      if (next === previous) {
        return;
      }

      if (next === emptyPicture) {
        retirement.value = retirePicture(retirement.value, null);
        profile.value = flushOverlayProfile(profile.value, scoreId);
        return;
      }

      retirement.value = retirePicture(retirement.value, next);

      const recorded = sample.value;
      if (enableProfiling && recorded != null) {
        profile.value = addOverlayProfileSample(
          profile.value,
          scoreId,
          recorded.commandCount,
          recorded.durationMs,
          recorded.atMs
        );
      }
    },
    Platform.select({
      web: [
        emptyPicture,
        enableProfiling,
        picture,
        profile,
        retirement,
        sample,
        scoreId,
      ],
    })
  );

  useEffect(() => {
    return () => {
      scheduleOnUI(() => {
        'worklet';

        retirement.value = disposeRetiredPictures(retirement.value);
        profile.value = flushOverlayProfile(profile.value, scoreId);
      });
    };
  }, [profile, retirement, scoreId]);

  return <Picture picture={picture} />;
}
