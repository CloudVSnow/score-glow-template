"""Associate engraved positions with the MIDI events and write React assets."""
import json
import math
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

work, project = map(Path, sys.argv[1:3])
title, fps = sys.argv[3], int(sys.argv[4])
timing = json.loads((work / 'timing.json').read_text(encoding='utf-8'))
source = (work / 'engraved.svg').read_text(encoding='utf-8')
events = timing['events']
measure_times = timing['measureTimes']
svg = '{http://www.w3.org/2000/svg}'
inner = ET.fromstring(source).find(svg + 'svg')
margin = inner.find(svg + 'g')

def numbers(element, attribute):
    return [float(value) for value in re.findall(r'-?\d+(?:\.\d+)?', element.get(attribute))]

_, _, width, height = numbers(inner, 'viewBox')
offset_x, offset_y = numbers(margin, 'transform')
systems = []
seen = set()
measure_index = 0
for system in margin.findall(svg + "g[@class='system']"):
    notes, starts, edges = [], [], []
    for measure in system.findall(svg + "g[@class='measure']"):
        staffs = measure.findall(svg + "g[@class='staff']")
        left, top, right, _ = numbers(staffs[0].find(svg + 'path'), 'd')
        bottom = numbers(staffs[-1].findall(svg + 'path')[4], 'd')[1]
        if not starts:
            center_y = round(((top + bottom) / 2 + offset_y) / 10, 2)
        starts.append(measure_times[measure_index])
        edges.append((left, right))
        measure_index += 1
        for note in measure.iter(svg + 'g'):
            note_id = note.get('id')
            if note_id not in events:
                continue
            head = note.find(svg + "g[@class='notehead']/" + svg + 'use')
            if head is None:
                continue
            x, y, *_ = numbers(head, 'transform')
            notes.append(dict(**events[note_id], x=round((x + offset_x + 82) / 10, 2),
                              y=round((y + offset_y + 4) / 10, 2)))
            seen.add(note_id)
    notes.sort(key=lambda note: (note['time'], note['hand'], note['pitch']))
    x_positions = []
    for time, (left, right) in zip(starts, edges):
        onsets = [note['x'] for note in notes if abs(note['time'] - time) < 1e-7]
        x = sum(onsets) / len(onsets) if onsets else (left + min(850, (right - left) / 4) + offset_x) / 10
        x_positions.append(round(x, 2))
    if not systems:
        x_positions[0] = max(x_positions[0], 245)
    final_x = (edges[-1][1] + offset_x) / 10
    if measure_index == len(measure_times) - 1 and notes:
        final_x = max(x_positions[-1], min(final_x, max(note['x'] for note in notes) + 100))
    systems.append(dict(start=starts[0], centerY=center_y, cameraTimes=starts + [measure_times[measure_index]],
                        cameraX=x_positions + [round(final_x, 2)], notes=notes))

if len(seen) != len(events) or measure_index != len(measure_times) - 1:
    raise SystemExit(f'Engraving mapped {len(seen)}/{len(events)} MIDI notes and {measure_index} measures.')
assets = project / 'public' / 'generated'
assets.mkdir(parents=True, exist_ok=True)
source = re.sub(r'viewBox="0 0 \d+ \d+"', f'viewBox="0 0 {width / 10:g} {height / 10:g}"', source, count=1)
(assets / 'score.svg').write_text(source, encoding='utf-8')
score = dict(title=title, fps=fps, frames=math.ceil(timing['duration'] * fps),
             width=width / 10, height=height / 10, systems=systems)
(project / 'src' / 'generated.ts').write_text('export const score = ' + json.dumps(score, indent=2) + ';\n', encoding='utf-8')
(work / 'frames.json').write_text(json.dumps({'frames': score['frames'], 'fps': fps, 'notes': len(seen),
                                             'systems': len(systems)}), encoding='utf-8')
print(f"Mapped {len(seen)} notes across {len(systems)} score lines.")
