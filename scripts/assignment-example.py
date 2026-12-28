"""Build a reproducible synthetic 40-person folder import and order sheet."""
import json
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
samples = root / 'public' / 'samples'
fixtures = json.loads((root / 'prototype' / 'paletteFixtures.json').read_text())
orders = []
with zipfile.ZipFile(samples / 'assignment-400.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
    for i in range(40):
        name = f'D{i+1:02}'
        group = ['Color Buddy', 'QualPal', 'Viz Palette', 'ColorExplorer'][i // 10]
        order = ['012', '210', '102', '120', '021', '201'][i % 6]
        tasks = [['Freestyle', 'Contrast', 'Theme'][int(k)] for k in order]
        orders.append('\t'.join([name] + tasks))
        directory = f'Color Study/{group}/{name}'
        for pos, task in enumerate(tasks, 1):
            fixture = next(f for f in fixtures if f['person'] == i // 10 * 2 + i % 2 and f['task'] == task)
            archive.write(samples / 'color' / (fixture['key']+'.mp4'), f'{directory}/take{pos}.mp4')
            archive.writestr(f'{directory}/take{pos}.srt', '1\n00:00:00,000 --> 00:00:05,000\nLet me try these colors.\n')
            archive.writestr(f'{directory}/{task}.txt', ' '.join(fixture['colors']))
        archive.writestr(f'{directory}/interview.txt', f'Simulated interview for {name}')
    archive.writestr('orders.tsv', '\n'.join(orders)+'\n')
