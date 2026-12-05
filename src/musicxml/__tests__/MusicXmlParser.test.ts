import fs from 'node:fs';
import path from 'node:path';

import { Formatter } from 'vexflow';

import {
  buildResolvedMeasureStates,
  makeVFVoice,
} from '../../renderer/scoreParsing';
import { durationToVF } from '../../renderer/vfKeys';
import { ONE_LINE_STAFF_PITCH } from '../../percussion';
import type { Clef, Score, VoiceItem } from '../../state';
import { MusicXmlParseError, parseMusicXmlToScore } from '../MusicXmlParser';

const SIMPLE_PARTWISE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Parser Study</work-title></work>
  <identification>
    <creator type="composer">Ada Composer</creator>
    <rights>Public Domain</rights>
  </identification>
  <part-list>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>480</divisions>
        <key><fifths>4</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <staves>2</staves>
        <clef number="1"><sign>G</sign><line>2</line></clef>
        <clef number="2"><sign>F</sign><line>4</line></clef>
      </attributes>
      <direction placement="above">
        <direction-type><words>Allegro</words></direction-type>
        <staff>1</staff>
        <sound tempo="120"/>
      </direction>
      <direction placement="below">
        <direction-type><dynamics><f/></dynamics></direction-type>
        <staff>1</staff>
      </direction>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>480</duration>
        <tie type="start"/>
        <voice>1</voice>
        <type>quarter</type>
        <stem>up</stem>
        <staff>1</staff>
        <notations>
          <tied type="start"/>
          <slur type="start" number="1"/>
          <articulations><staccato/></articulations>
        </notations>
        <lyric number="1"><text>la</text></lyric>
      </note>
      <note>
        <chord/>
        <pitch><step>E</step><octave>4</octave></pitch>
        <duration>480</duration>
        <voice>1</voice>
        <type>quarter</type>
        <stem>up</stem>
        <notehead parentheses="yes">normal</notehead>
        <staff>1</staff>
        <notations>
          <articulations><staccato/><accent/></articulations>
        </notations>
      </note>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>480</duration>
        <tie type="stop"/>
        <voice>1</voice>
        <type>quarter</type>
        <staff>1</staff>
        <notations>
          <tied type="stop"/>
          <slur type="stop" number="1"/>
          <technical><fingering>1</fingering><open/></technical>
        </notations>
      </note>
      <note>
        <rest/>
        <duration>960</duration>
        <voice>5</voice>
        <type>half</type>
        <staff>2</staff>
      </note>
      <barline location="left"><repeat direction="forward"/></barline>
      <barline location="right"><bar-style>light-heavy</bar-style></barline>
    </measure>
  </part>
</score-partwise>`;

const BASS_CLEF = '<clef number="2"><sign>F</sign><line>4</line></clef>';

const BEAMED_STEMS_PARTWISE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>480</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note>
        <pitch><step>C</step><octave>4</octave></pitch>
        <duration>240</duration>
        <voice>1</voice>
        <type>eighth</type>
        <stem>down</stem>
        <staff>1</staff>
        <beam number="1">begin</beam>
      </note>
      <note>
        <pitch><step>D</step><octave>4</octave></pitch>
        <duration>240</duration>
        <voice>1</voice>
        <type>eighth</type>
        <stem>down</stem>
        <staff>1</staff>
        <beam number="1">end</beam>
      </note>
    </measure>
  </part>
</score-partwise>`;

const GRACE_NOTES_PARTWISE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Drums</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>480</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>percussion</sign></clef>
      </attributes>
      <note>
        <grace slash="yes"/>
        <pitch><step>C</step><octave>5</octave></pitch>
        <voice>1</voice>
        <type>16th</type>
        <stem>up</stem>
        <staff>1</staff>
      </note>
      <note>
        <grace slash="yes"/>
        <pitch><step>D</step><alter>1</alter><octave>5</octave></pitch>
        <voice>1</voice>
        <type>16th</type>
        <stem>up</stem>
        <staff>1</staff>
      </note>
      <note>
        <grace slash="yes"/>
        <chord/>
        <pitch><step>F</step><octave>5</octave></pitch>
        <voice>1</voice>
        <type>16th</type>
        <staff>1</staff>
      </note>
      <note>
        <pitch><step>C</step><octave>5</octave></pitch>
        <duration>480</duration>
        <voice>1</voice>
        <type>quarter</type>
        <stem>up</stem>
        <staff>1</staff>
      </note>
      <note>
        <chord/>
        <pitch><step>G</step><octave>5</octave></pitch>
        <duration>480</duration>
        <voice>1</voice>
        <type>quarter</type>
        <stem>up</stem>
        <staff>1</staff>
      </note>
      <note>
        <grace/>
        <pitch><step>E</step><octave>5</octave></pitch>
        <voice>1</voice>
        <type>eighth</type>
        <staff>1</staff>
      </note>
      <note>
        <pitch><step>C</step><octave>5</octave></pitch>
        <duration>480</duration>
        <voice>1</voice>
        <type>quarter</type>
        <stem>up</stem>
        <staff>1</staff>
      </note>
      <note>
        <rest/>
        <duration>960</duration>
        <voice>1</voice>
        <type>half</type>
        <staff>1</staff>
      </note>
    </measure>
  </part>
</score-partwise>`;

const PERCUSSION_CLEF = '<clef><sign>percussion</sign></clef>';

const DRUM_KIT_PARTWISE = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list>
    <score-part id="P1">
      <part-name>Drum Set</part-name>
      <score-instrument id="P1-I36"><instrument-name>Bass Drum</instrument-name></score-instrument>
      <score-instrument id="P1-I39"><instrument-name>Snare</instrument-name></score-instrument>
      <score-instrument id="P1-I43"><instrument-name>Hi-Hat</instrument-name></score-instrument>
      <score-instrument id="P1-I50"><instrument-name>Crash</instrument-name></score-instrument>
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        ${PERCUSSION_CLEF}
        <staff-details><staff-lines>5</staff-lines></staff-details>
      </attributes>
      <note>
        <unpitched><display-step>G</display-step><display-octave>5</display-octave></unpitched>
        <duration>1</duration>
        <instrument id="P1-I43"/>
        <voice>1</voice>
        <type>eighth</type>
        <stem>up</stem>
        <notehead>x</notehead>
        <staff>1</staff>
      </note>
      <note>
        <chord/>
        <unpitched><display-step>F</display-step><display-octave>4</display-octave></unpitched>
        <duration>1</duration>
        <instrument id="P1-I36"/>
        <voice>1</voice>
        <type>eighth</type>
        <stem>up</stem>
        <staff>1</staff>
      </note>
      <note>
        <unpitched><display-step>G</display-step><display-octave>5</display-octave></unpitched>
        <duration>1</duration>
        <instrument id="P1-I43"/>
        <voice>1</voice>
        <type>eighth</type>
        <stem>up</stem>
        <notehead>x</notehead>
        <staff>1</staff>
      </note>
      <note>
        <grace slash="yes"/>
        <unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched>
        <instrument id="P1-I39"/>
        <voice>1</voice>
        <type>eighth</type>
        <staff>1</staff>
      </note>
      <note>
        <unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched>
        <duration>2</duration>
        <instrument id="P1-I39"/>
        <voice>1</voice>
        <type>quarter</type>
        <stem>up</stem>
        <staff>1</staff>
      </note>
      <note>
        <unpitched/>
        <duration>2</duration>
        <instrument id="P1-I39"/>
        <voice>1</voice>
        <type>quarter</type>
        <stem>up</stem>
        <notehead parentheses="yes">normal</notehead>
        <staff>1</staff>
      </note>
      <note>
        <unpitched><display-step>A</display-step><display-octave>5</display-octave></unpitched>
        <duration>1</duration>
        <tie type="start"/>
        <instrument id="P1-I50"/>
        <voice>1</voice>
        <type>eighth</type>
        <stem>up</stem>
        <notehead>x</notehead>
        <staff>1</staff>
        <notations><tied type="start"/></notations>
      </note>
      <note>
        <chord/>
        <unpitched><display-step>F</display-step><display-octave>4</display-octave></unpitched>
        <duration>1</duration>
        <tie type="start"/>
        <instrument id="P1-I36"/>
        <voice>1</voice>
        <type>eighth</type>
        <stem>up</stem>
        <staff>1</staff>
        <notations><tied type="start"/></notations>
      </note>
      <note>
        <unpitched><display-step>A</display-step><display-octave>5</display-octave></unpitched>
        <duration>1</duration>
        <tie type="stop"/>
        <instrument id="P1-I50"/>
        <voice>1</voice>
        <type>eighth</type>
        <stem>up</stem>
        <notehead>x</notehead>
        <staff>1</staff>
        <notations><tied type="stop"/></notations>
      </note>
      <note>
        <chord/>
        <unpitched><display-step>F</display-step><display-octave>4</display-octave></unpitched>
        <duration>1</duration>
        <tie type="stop"/>
        <instrument id="P1-I36"/>
        <voice>1</voice>
        <type>eighth</type>
        <stem>up</stem>
        <staff>1</staff>
        <notations><tied type="stop"/></notations>
      </note>
    </measure>
  </part>
</score-partwise>`;

describe('parseMusicXmlToScore', () => {
  it('maps partwise MusicXML into Score state', () => {
    const score = parseMusicXmlToScore(SIMPLE_PARTWISE, {
      scoreId: 'simple',
    });

    expect(score).toMatchObject({
      id: 'simple',
      metadata: {
        title: 'Parser Study',
        composer: 'Ada Composer',
        copyright: 'Public Domain',
      },
      defaults: {
        meter: { beats: 4, beatUnit: 4 },
        keySignature: { tonic: 'E', mode: 'major' },
        tempo: { bpm: 120 },
      },
    });
    expect(score.staves).toHaveLength(2);
    expect(score.staffGroups?.[0]).toMatchObject({
      role: 'grandStaff',
      staffIds: ['P1-staff-1', 'P1-staff-2'],
    });

    const trebleVoice = score.staves[0]?.measures[0]?.voices[0];
    expect(trebleVoice?.items[0]).toMatchObject({
      type: 'chord',
      duration: { length: 'q' },
      stemDirection: 'up',
      pitches: [
        { step: 'C', octave: 4 },
        { step: 'E', octave: 4, parenthesized: true },
      ],
    });
    expect(score.staves[1]?.measures[0]?.voices[0]?.items[0]).toMatchObject({
      type: 'rest',
      duration: { length: 'h' },
    });
    expect(score.attachments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'dynamic',
          dynamic: 'f',
          placement: 'below',
        }),
        expect.objectContaining({
          type: 'articulation',
          articulation: 'open',
        }),
        expect.objectContaining({ type: 'lyric', text: 'la', verse: 1 }),
      ])
    );
    expect(
      score.attachments?.filter(
        (attachment) =>
          attachment.ownerId === trebleVoice?.items[0]?.id &&
          attachment.type === 'articulation'
      )
    ).toEqual([
      expect.objectContaining({
        articulation: 'staccato',
        pitchIndices: [0, 1],
      }),
      expect.objectContaining({ articulation: 'accent', pitchIndices: [1] }),
    ]);
    expect(
      score.staves[0]?.measures[0]?.directions?.map(({ type }) => type)
    ).toEqual(['text', 'tempo']);
    expect(score.staves[1]?.measures[0]?.directions).toBeUndefined();
    expect(score.ties).toHaveLength(1);
    expect(score.slurs).toHaveLength(1);
    expect(score.staves[0]?.measures[0]).toMatchObject({
      leftModifiers: { startBarline: 'repeat-begin' },
      rightModifiers: { endBarline: 'end' },
    });
  });

  it.each([
    ['x', 'x'],
    ['circle-x', 'circle-x'],
    ['diamond', 'diamond'],
    ['circled', 'circle'],
    ['square', 'square'],
    ['triangle', 'triangle'],
    ['inverted triangle', 'triangle-down'],
    ['slash', 'slash'],
    ['normal', undefined],
    ['cluster', undefined],
  ])('imports <notehead>%s</notehead> as %s', (value, notehead) => {
    const score = parseMusicXmlToScore(
      SIMPLE_PARTWISE.replace(
        '<notehead parentheses="yes">normal</notehead>',
        `<notehead>${value}</notehead>`
      )
    );
    const chord = score.staves[0]?.measures[0]?.voices[0]?.items[0];

    expect(chord?.type === 'chord' && chord.pitches[1]?.notehead).toBe(
      notehead
    );
  });

  it.each([
    ['1', 1],
    ['3', 3],
    ['5', 5],
    ['4', undefined],
  ])('imports <staff-lines>%s</staff-lines> as %s', (value, lines) => {
    const score = parseMusicXmlToScore(
      SIMPLE_PARTWISE.replace(
        BASS_CLEF,
        `${BASS_CLEF}<staff-details number="2"><staff-lines>${value}</staff-lines></staff-details>`
      )
    );

    expect(score.staves[0]?.lines).toBeUndefined();
    expect(score.staves[1]?.lines).toBe(lines);
  });

  it('keeps the opening <staff-lines> when a later measure redeclares it', () => {
    const score = parseMusicXmlToScore(
      SIMPLE_PARTWISE.replace(
        BASS_CLEF,
        `${BASS_CLEF}<staff-details number="2"><staff-lines>1</staff-lines></staff-details>`
      ).replace(
        '</measure>',
        `</measure><measure number="2"><attributes><staff-details number="2"><staff-lines>3</staff-lines></staff-details></attributes></measure>`
      )
    );

    expect(score.staves[1]?.lines).toBe(1);
  });

  it('imports an <unpitched> drum-kit part', () => {
    const score = parseMusicXmlToScore(DRUM_KIT_PARTWISE);
    const staff = score.staves[0];
    const items = staff?.measures[0]?.voices[0]?.items;

    expect(staff).toMatchObject({ defaultClef: 'percussion', lines: 5 });
    expect(items).toEqual([
      expect.objectContaining({
        type: 'chord',
        pitches: [
          { step: 'G', octave: 5, notehead: 'x' },
          { step: 'F', octave: 4 },
        ],
      }),
      expect.objectContaining({
        type: 'note',
        pitch: { step: 'G', octave: 5, notehead: 'x' },
      }),
      expect.objectContaining({
        type: 'note',
        pitch: { step: 'C', octave: 5 },
      }),
      expect.objectContaining({
        type: 'note',
        pitch: { step: 'B', octave: 4, parenthesized: true },
      }),
      ...Array.from({ length: 2 }, () =>
        expect.objectContaining({
          type: 'chord',
          pitches: [
            { step: 'A', octave: 5, notehead: 'x' },
            { step: 'F', octave: 4 },
          ],
        })
      ),
    ]);
    expect(score.attachments).toEqual([
      expect.objectContaining({
        ownerId: items?.[2]?.id,
        type: 'grace',
        slash: true,
        notes: [{ pitch: { step: 'C', octave: 5 }, duration: { length: '8' } }],
      }),
    ]);
    expect(
      score.ties?.map(({ fromNoteId, toNoteId }) => [fromNoteId, toNoteId])
    ).toEqual([
      [items?.[4]?.id, items?.[5]?.id],
      [items?.[4]?.id, items?.[5]?.id],
    ]);
  });

  it.each([
    [PERCUSSION_CLEF, ONE_LINE_STAFF_PITCH],
    ['<clef><sign>G</sign><line>2</line></clef>', { step: 'B', octave: 4 }],
    ['<clef><sign>F</sign><line>4</line></clef>', { step: 'D', octave: 3 }],
    ['<clef><sign>C</sign><line>3</line></clef>', { step: 'C', octave: 4 }],
  ])('places <unpitched/> under %s on the middle line', (clef, middleLine) => {
    const score = parseMusicXmlToScore(
      DRUM_KIT_PARTWISE.replace(PERCUSSION_CLEF, clef)
    );
    const ghost = score.staves[0]?.measures[0]?.voices[0]?.items[3];

    expect(ghost?.type === 'note' && ghost.pitch).toEqual({
      ...middleLine,
      parenthesized: true,
    });
  });

  it('ties a note across the barline', () => {
    const tied = (type: string) => `<note>
        <pitch><step>C</step><octave>5</octave></pitch>
        <duration>4</duration>
        <tie type="${type}"/>
        <voice>1</voice>
        <type>whole</type>
        <staff>1</staff>
      </note>`;
    const score = parseMusicXmlToScore(`<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Flute</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      ${tied('start')}
    </measure>
    <measure number="2">${tied('stop')}</measure>
  </part>
</score-partwise>`);
    const [first, second] = score.staves[0]?.measures ?? [];

    expect(score.ties).toEqual([
      expect.objectContaining({
        fromNoteId: first?.voices[0]?.items[0]?.id,
        toNoteId: second?.voices[0]?.items[0]?.id,
      }),
    ]);
  });

  it('preserves explicit stems on beamed MusicXML notes', () => {
    const score = parseMusicXmlToScore(BEAMED_STEMS_PARTWISE, {
      scoreId: 'beamed-stems',
    });

    const notes = score.staves[0]?.measures[0]?.voices[0]?.items.filter(
      (item) => item.type === 'note'
    );

    expect(notes).toEqual([
      expect.objectContaining({
        type: 'note',
        stemDirection: 'down',
      }),
      expect.objectContaining({
        type: 'note',
        stemDirection: 'down',
      }),
    ]);
  });

  it('collects grace notes into a grace attachment on the next note', () => {
    const score = parseMusicXmlToScore(GRACE_NOTES_PARTWISE, {
      scoreId: 'grace-notes',
    });
    const items = score.staves[0]?.measures[0]?.voices[0]?.items ?? [];

    // Grace notes carry no <duration>, so they must not occupy the voice.
    expect(items.map((item) => item.type)).toEqual(['chord', 'note', 'rest']);
    expect(items[0]).toMatchObject({
      type: 'chord',
      duration: { length: 'q' },
      pitches: [
        { step: 'C', octave: 5 },
        { step: 'G', octave: 5 },
      ],
    });

    const graceAttachments = (score.attachments ?? []).filter(
      (attachment) => attachment.type === 'grace'
    );
    expect(graceAttachments).toEqual([
      {
        id: `${items[0]!.id}-grace`,
        ownerId: items[0]!.id,
        type: 'grace',
        slash: true,
        notes: [
          { pitch: { step: 'C', octave: 5 }, duration: { length: '16' } },
          {
            pitch: { step: 'D', octave: 5, accidental: '#' },
            duration: { length: '16' },
          },
        ],
      },
      {
        id: `${items[1]!.id}-grace`,
        ownerId: items[1]!.id,
        type: 'grace',
        notes: [{ pitch: { step: 'E', octave: 5 }, duration: { length: '8' } }],
      },
    ]);
  });

  it('skips a grace note that carries no <voice>', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Drums</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>percussion</sign></clef>
      </attributes>
      <note>
        <grace/>
        <pitch><step>C</step><octave>5</octave></pitch>
        <type>eighth</type>
        <staff>1</staff>
      </note>
      <note>
        <pitch><step>C</step><octave>5</octave></pitch>
        <duration>4</duration>
        <voice>1</voice>
        <type>whole</type>
        <staff>1</staff>
      </note>
    </measure>
  </part>
</score-partwise>`;

    const score = parseMusicXmlToScore(xml, { scoreId: 'voiceless-grace' });

    expect(score.staves[0]?.measures[0]?.voices[0]?.items).toHaveLength(1);
    expect(score.attachments).toBeUndefined();
  });

  it.each([
    [
      'grace note',
      `<note>
        <grace/>
        <pitch><step>D</step><octave>5</octave></pitch>
        <voice>1</voice>
        <type>eighth</type>
        <staff>1</staff>
      </note>`,
    ],
    [
      'dynamic',
      `<direction>
        <direction-type><dynamics><p/></dynamics></direction-type>
        <staff>1</staff>
      </direction>`,
    ],
  ])("drops a %s trailing part 1's last note", (_, trailing) => {
    const measure = (tail: string) => `<measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <note>
        <pitch><step>C</step><octave>5</octave></pitch>
        <duration>4</duration>
        <voice>1</voice>
        <type>whole</type>
        <staff>1</staff>
      </note>
      ${tail}
    </measure>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>One</part-name></score-part>
    <score-part id="P2"><part-name>Two</part-name></score-part>
  </part-list>
  <part id="P1">${measure(trailing)}</part>
  <part id="P2">${measure('')}</part>
</score-partwise>`;

    const score = parseMusicXmlToScore(xml, { scoreId: 'trailing-pending' });

    expect(score.staves).toHaveLength(2);
    expect(score.attachments).toBeUndefined();
  });

  it.each([
    ['key', '<key><fifths>2</fifths></key>', { showKeySignature: true }],
    [
      'time',
      '<time><beats>4</beats><beat-type>4</beat-type></time>',
      { showMeter: true },
    ],
    [
      'key and time',
      '<key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>',
      { showKeySignature: true, showMeter: true },
    ],
  ])('shows only the signature a %s change carries', (_, change, expected) => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list><score-part id="P1"><part-name>One</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions>${change}</attributes>
      <note><rest/><duration>4</duration><voice>1</voice><type>whole</type><staff>1</staff></note>
    </measure>
  </part>
</score-partwise>`;

    expect(
      parseMusicXmlToScore(xml, { scoreId: 'signature-change' }).staves[0]
        ?.measures[0]?.leftModifiers
    ).toEqual(expected);
  });

  it('parses the bundled MusicXML fixture', () => {
    const fixturePath = path.join(
      __dirname,
      '..',
      '__fixtures__',
      'lg-8102429.musicxml'
    );
    const xml = fs.readFileSync(fixturePath, 'utf8');
    const score = parseMusicXmlToScore(xml);

    expect(score.staves).toHaveLength(2);
    expect(score.staves[0]?.measures).toHaveLength(201);
    expect(score.staves[1]?.measures).toHaveLength(201);
    expect(score.staves[0]?.measures[0]?.voices.length).toBeGreaterThan(0);
    expect(score.staves[1]?.measures[0]?.voices.length).toBeGreaterThan(0);
    expect(score.ties?.length).toBeGreaterThan(0);
    expect(score.slurs?.length).toBeGreaterThan(0);
    expect(score.tuplets?.length).toBeGreaterThan(0);

    const firstTrebleVoice = score.staves[0]?.measures[0]?.voices.find(
      (voice) => voice.name === '1'
    );
    const firstBassVoiceNames = score.staves[1]?.measures[0]?.voices.map(
      (voice) => voice.name
    );

    expect(firstTrebleVoice?.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ targetStaffId: 'P1-staff-2' }),
      ])
    );
    expect(firstBassVoiceNames).not.toContain('1');

    const allItems = score.staves.flatMap((staff) =>
      staff.measures.flatMap((measure) =>
        measure.voices.flatMap((voice) => voice.items)
      )
    );
    expect(allItems.some((item) => item.duration.length === 'long')).toBe(true);
  });

  it('builds complete VexFlow voices for the bundled MusicXML fixture', () => {
    const fixturePath = path.join(
      __dirname,
      '..',
      '__fixtures__',
      'lg-8102429.musicxml'
    );
    const xml = fs.readFileSync(fixturePath, 'utf8');
    const score = parseMusicXmlToScore(xml);
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const previousDocument = (
      globalThis as typeof globalThis & { document?: unknown }
    ).document;

    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement: (tagName: string) =>
          tagName === 'canvas'
            ? {
                getContext: () => ({
                  measureText: () => ({
                    actualBoundingBoxAscent: 0,
                    actualBoundingBoxDescent: 0,
                    actualBoundingBoxLeft: 0,
                    actualBoundingBoxRight: 0,
                    width: 0,
                  }),
                }),
              }
            : {
                style: {},
              },
      },
    });

    try {
      expect(() => {
        score.staves.forEach((staff) => {
          const resolvedStates = buildResolvedMeasureStates(score, staff);

          staff.measures.forEach((measure, measureIndex) => {
            const resolvedState = resolvedStates[measureIndex]!;

            measure.voices.forEach((voice) => {
              const { vfVoice } = makeVFVoice(
                score,
                resolvedState.meter,
                resolvedState.clef,
                voice,
                {
                  resolveClef: (item) =>
                    resolveTargetClef(score, item, measureIndex) ??
                    resolvedState.clef,
                }
              );

              Formatter.getResolutionMultiplier([vfVoice]);
            });
          });
        });
      }).not.toThrow();
    } finally {
      warnSpy.mockRestore();
      Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: previousDocument,
      });
    }
  });

  it.each([
    ['<type>quarter</type>', '<type>maxima</type>', 'Unsupported'],
    [
      '<pitch><step>C</step><octave>4</octave></pitch>',
      '',
      'Missing <pitch> or <unpitched> at note',
    ],
  ])('throws a parser error when %s becomes %j', (from, to, message) => {
    const parse = () => parseMusicXmlToScore(SIMPLE_PARTWISE.replace(from, to));

    expect(parse).toThrow(MusicXmlParseError);
    expect(parse).toThrow(message);
  });

  it('renders preserved long durations using VexFlow double-whole notation', () => {
    expect(durationToVF({ length: 'long' })).toBe('1/2');
    expect(durationToVF({ length: 'breve' })).toBe('1/2');
    expect(durationToVF({ length: 'long' }, true)).toBe('1/2r');
  });
});

function resolveTargetClef(
  score: Score,
  item: VoiceItem,
  measureIndex: number
): Clef | undefined {
  const targetStaff = item.targetStaffId
    ? score.staves.find((staff) => staff.id === item.targetStaffId)
    : undefined;

  if (!targetStaff) {
    return undefined;
  }

  return (
    targetStaff.measures[measureIndex]?.state?.clef ?? targetStaff.defaultClef
  );
}
