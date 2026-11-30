from pathlib import Path
import sys
import mido

# Six original measures. Each entry is (beat within measure, duration in beats, pitches).
right = [
    [(0, .5, [69]), (.5, .5, [72]), (1, 1, [76]), (2, 1, [74, 77]), (3, 1, [72, 76])],
    [(0, 1, [71, 74, 79]), (1, .5, [76]), (1.5, .5, [74]), (2, 2, [69, 72, 76])],
    [(0, 1, [65, 69]), (1, .5, [72]), (1.5, .5, [74]), (2, 1, [72, 77]), (3, .5, [76])],
    [(0, 1, [67, 71, 74]), (1, .5, [79]), (1.5, .5, [76]), (2, 1, [74, 77]), (3, 1, [71])],
    [(0, 1, [69, 72, 76]), (1, 1, [72, 77]), (2, .5, [76]), (2.5, .5, [74]), (3, 1, [72, 76])],
    [(0, 1, [67, 71]), (1, 1, [71, 74]), (2, 2, [69, 72, 76])],
]
left = [
    [(0, 1, [45]), (1, 1, [52, 57]), (2, 1, [48]), (3, 1, [52, 55])],
    [(0, 1, [43, 50]), (1, 1, [55]), (2, 2, [45, 52, 57])],
    [(0, 1, [41]), (1, 1, [48, 53]), (2, 1, [45]), (3, .5, [48, 53])],
    [(0, 1, [43, 50, 55]), (1, 1, [50]), (2, 1, [47, 55]), (3, 1, [50])],
    [(0, 1, [45]), (1, 1, [48, 52]), (2, 1, [41, 48]), (3, 1, [45, 53])],
    [(0, 1, [43]), (1, 1, [50, 55]), (2, 2, [45, 52, 57])],
]
midi = mido.MidiFile(ticks_per_beat=480)
midi.add_track('Conductor').extend([
    mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(120)),
    mido.MetaMessage('time_signature', numerator=4, denominator=4),
    mido.MetaMessage('key_signature', key='C'),
])
for channel, (label, hand) in enumerate([('Right hand', right), ('Left hand', left)]):
    track = midi.add_track(label)
    track.append(mido.Message('program_change', channel=channel, program=0))
    events = []
    for bar, measure in enumerate(hand):
        for beat, duration, pitches in measure:
            for pitch in pitches:
                start = round((bar * 4 + beat) * 480)
                end = start + round(duration * 480 * .94)
                events.extend([(start, 1, pitch), (end, 0, pitch)])
    cursor = 0
    for tick, on, pitch in sorted(events):
        track.append(mido.Message('note_on' if on else 'note_off', channel=channel,
                                  note=pitch, velocity=(85 if channel == 0 else 71) if on else 0,
                                  time=tick - cursor))
        cursor = tick
target = Path(sys.argv[1])
target.parent.mkdir(parents=True, exist_ok=True)
midi.save(target)
