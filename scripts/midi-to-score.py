"""Engrave a piano MIDI while preserving its original playback timing."""
import argparse
from bisect import bisect_right
from collections import defaultdict, deque
import json
import math
from pathlib import Path
from statistics import median
import xml.etree.ElementTree as ET

import mido

parser = argparse.ArgumentParser()
parser.add_argument('midi', type=Path)
parser.add_argument('work', type=Path)
parser.add_argument('--bars-per-line', type=int, default=6, choices=range(2, 9))
parser.add_argument('--swap-hands', action='store_true')
parser.add_argument('--split-pitch', type=int, choices=range(1, 128), default=60)
args = parser.parse_args()

midi = mido.MidiFile(args.midi)
if midi.type not in (0, 1) or midi.ticks_per_beat <= 0:
    raise SystemExit('Use a beat-based MIDI file in format 0 or 1.')
tempos = {0: 500000}
meters = {0: (4, 4)}
piano_tracks = []
last_tick = 0
key = 'C'
for track in midi.tracks:
    tick = 0
    starts = defaultdict(deque)
    events = []
    for message in track:
        tick += message.time
        if message.type == 'set_tempo':
            tempos[tick] = message.tempo
        elif message.type == 'time_signature':
            if message.denominator not in (1, 2, 4, 8, 16, 32):
                raise SystemExit('This template supports MIDI time-signature denominators from 1 to 32.')
            meters[tick] = (message.numerator, message.denominator)
        elif message.type == 'key_signature' and tick == 0:
            key = message.key
        elif message.type == 'note_on' and message.velocity:
            if message.channel == 9:
                raise SystemExit('Remove the percussion track before importing.')
            starts[(message.channel, message.note)].append(tick)
        elif message.type in ('note_on', 'note_off'):
            pending = starts[(message.channel, message.note)]
            if pending:
                events.append((pending.popleft(), tick, message.note, message.channel))
        elif message.type == 'program_change' and message.program != 0:
            raise SystemExit('Set both note tracks to General MIDI Acoustic Grand Piano (program 0).')
    if any(starts.values()):
        raise SystemExit('MIDI contains a note without a corresponding note-off event.')
    if events:
        piano_tracks.append(events)
    last_tick = max(last_tick, tick)
if not piano_tracks:
    raise SystemExit('No piano notes found in the MIDI.')
if len(piano_tracks) != 2:
    channels = defaultdict(list)
    for event in (event for track in piano_tracks for event in track):
        channels[event[3]].append(event)
    if len(channels) == 2:
        piano_tracks = sorted(channels.values(), key=lambda events: median(event[2] for event in events), reverse=True)
        print('Separated the two MIDI channels by pitch range.')
    else:
        events = [event for track in channels.values() for event in track]
        piano_tracks = [[event for event in events if event[2] >= args.split_pitch],
                        [event for event in events if event[2] < args.split_pitch]]
        print(f'Estimated staff assignment with MIDI pitch {args.split_pitch} as the split point.')
if args.swap_hands:
    piano_tracks.reverse()

tempo_ticks, tempo_values = zip(*sorted(tempos.items()))
tempo_seconds = [0.0]
for index in range(1, len(tempo_ticks)):
    elapsed = mido.tick2second(tempo_ticks[index] - tempo_ticks[index - 1], midi.ticks_per_beat, tempo_values[index - 1])
    tempo_seconds.append(tempo_seconds[-1] + elapsed)

def seconds(tick):
    index = bisect_right(tempo_ticks, tick) - 1
    return tempo_seconds[index] + mido.tick2second(tick - tempo_ticks[index], midi.ticks_per_beat, tempo_values[index])

DIVISIONS = 480
GRID = DIVISIONS // 8

def quantize(tick):
    return round(tick * DIVISIONS / midi.ticks_per_beat / GRID) * GRID

note_events = {}
all_voices = []
last_notated = 0
for hand, events in enumerate(piano_tracks):
    groups = defaultdict(list)
    for onset, release, pitch, _ in sorted(events):
        start = quantize(onset)
        length = max(GRID, quantize(release - onset))
        event_id = (hand, start, pitch)
        if event_id in note_events:
            raise SystemExit('Two attacks quantize to the same pitch and position. Try a more regular MIDI.')
        note_events[event_id] = dict(time=seconds(onset), release=seconds(release), hand=hand, pitch=pitch)
        groups[(start, length)].append(pitch)
        last_notated = max(last_notated, start + length)
    voices = []
    for (start, length), pitches in sorted(groups.items(), key=lambda entry: (entry[0][0], -entry[0][1])):
        voice = next((items for items in voices if items[-1][0] + items[-1][1] <= start), None)
        if voice is None:
            voice = []
            voices.append(voice)
        voice.append((start, length, sorted(pitches)))
    all_voices.append(voices or [[]])

def add(parent, tag, value=None, **attrs):
    element = ET.SubElement(parent, tag, attrs)
    if value is not None:
        element.text = str(value)
    return element

score = ET.Element('score-partwise', version='4.0')
parts = add(score, 'part-list')
add(add(parts, 'score-part', id='P1'), 'part-name', 'Piano')
music = add(score, 'part', id='P1')
symbols = {1920: ('whole', 0), 1440: ('half', 1), 960: ('half', 0), 720: ('quarter', 1),
           480: ('quarter', 0), 360: ('eighth', 1), 240: ('eighth', 0), 180: ('16th', 1),
           120: ('16th', 0), 60: ('32nd', 0)}
names = ['C', 'C', 'D', 'E', 'E', 'F', 'F', 'G', 'A', 'A', 'B', 'B']
accidentals = {1: 1, 3: -1, 6: 1, 8: -1, 10: -1}
fifths = {name: count for count, name in enumerate(
    'Cb Gb Db Ab Eb Bb F C G D A E B F# C#'.split(), -7)}
minor_fifths = {name: count for count, name in enumerate(
    'Abm Ebm Bbm Fm Cm Gm Dm Am Em Bm F#m C#m G#m D#m A#m'.split(), -7)}
engraving_events = {}

def emit(measure, hand, voice_id, start, length, pitches=(), incoming=False, outgoing=False, hide=False):
    while length:
        duration = next(value for value in symbols if value <= length)
        for index, pitch in enumerate(pitches or [None]):
            note_id = f'n{hand}-{start}-{pitch}'
            note = add(measure, 'note', **({'id': note_id} if pitch is not None else {'print-object': 'no'} if hide else {}))
            if pitch is None:
                add(note, 'rest')
            else:
                if index:
                    add(note, 'chord')
                xml_pitch = add(note, 'pitch')
                add(xml_pitch, 'step', names[pitch % 12])
                if pitch % 12 in accidentals:
                    add(xml_pitch, 'alter', accidentals[pitch % 12])
                add(xml_pitch, 'octave', pitch // 12 - 1)
            add(note, 'duration', duration)
            stop = pitch is not None and incoming
            begin = pitch is not None and (outgoing or length > duration)
            if stop:
                add(note, 'tie', type='stop')
            if begin:
                add(note, 'tie', type='start')
            add(note, 'voice', voice_id)
            add(note, 'type', symbols[duration][0])
            if symbols[duration][1]:
                add(note, 'dot')
            add(note, 'staff', hand + 1)
            if stop or begin:
                notation = add(note, 'notations')
                if stop:
                    add(notation, 'tied', type='stop')
                if begin:
                    add(notation, 'tied', type='start')
            if pitch is not None and not incoming:
                engraving_events[note_id] = note_events[(hand, start, pitch)]
        incoming = True
        start += duration
        length -= duration

quantized_meters = {quantize(tick): meter for tick, meter in sorted(meters.items())}
meter_by_tick = {}
previous_meter = None
for tick, meter in quantized_meters.items():
    if meter != previous_meter:
        meter_by_tick[tick] = meter
        previous_meter = meter
meter_changes = sorted(meter_by_tick)
measures = []
left = 0
while left < last_notated:
    change_index = bisect_right(meter_changes, left) - 1
    numerator, denominator = meter_by_tick[meter_changes[change_index]]
    measure_length = numerator * 4 * DIVISIONS // denominator
    next_change = meter_changes[change_index + 1] if change_index + 1 < len(meter_changes) else math.inf
    right = min(left + measure_length, next_change)
    measures.append((left, right, numerator, denominator, right - left < measure_length))
    left = right

for bar, (left, right, numerator, denominator, partial) in enumerate(measures):
    measure = add(music, 'measure', number=str(bar + 1))
    if partial:
        measure.set('implicit', 'yes')
    if bar and bar % args.bars_per_line == 0:
        add(measure, 'print', **{'new-system': 'yes'})
    if bar == 0 or left in meter_by_tick:
        attrs = add(measure, 'attributes')
        if bar == 0:
            add(attrs, 'divisions', DIVISIONS)
            add(add(attrs, 'key'), 'fifths', (fifths | minor_fifths).get(key, 0))
        meter = add(attrs, 'time')
        add(meter, 'beats', numerator)
        add(meter, 'beat-type', denominator)
    if bar == 0:
        add(attrs, 'staves', 2)
        for hand, sign, line in [(1, 'G', 2), (2, 'F', 4)]:
            clef = add(attrs, 'clef', number=str(hand))
            add(clef, 'sign', sign)
            add(clef, 'line', line)
    for hand, voices in enumerate(all_voices):
        for index, voice in enumerate(voices):
            entries = [(start, length, pitches) for start, length, pitches in voice if start < right and start + length > left]
            if index and not entries:
                continue
            if hand or index:
                add(add(measure, 'backup'), 'duration', right - left)
            voice_id = hand * 100 + index + 1
            cursor = left
            for start, length, pitches in entries:
                note_start, note_end = max(left, start), min(right, start + length)
                emit(measure, hand, voice_id, cursor, note_start - cursor, hide=bool(index))
                emit(measure, hand, voice_id, note_start, note_end - note_start, pitches, start < left, start + length > right)
                cursor = note_end
            emit(measure, hand, voice_id, cursor, right - cursor, hide=bool(index))

if len(engraving_events) != len(note_events):
    raise SystemExit('Could not associate every MIDI note with a MusicXML onset.')
measure_times = [seconds(0)] + [seconds(right * midi.ticks_per_beat / DIVISIONS) for _, right, *_ in measures]
duration = max(measure_times[-1], seconds(last_tick) + 0.65)
args.work.mkdir(parents=True, exist_ok=True)
ET.ElementTree(score).write(args.work / 'score.musicxml', encoding='utf-8', xml_declaration=True)
(args.work / 'timing.json').write_text(json.dumps({
    'events': engraving_events, 'measureTimes': measure_times, 'duration': duration,
}), encoding='utf-8')
