"""Build short illustrative screen recordings and matching hex fixtures with FFmpeg."""
from pathlib import Path
import json
from zipfile import ZipFile, ZIP_DEFLATED
import subprocess

root = Path(__file__).resolve().parents[1]
out = root / 'public/samples/color'
out.mkdir(exist_ok=True)
rows = [
    '243762 3569BA 38A1BB 71C6B8 F6C572 F17D5D',
    '5A3456 A74858 EA7666 F4AB70 E7C996 699C94',
    '483E81 7965C0 A28BDC E499B6 EF735C FBC378',
    '153B44 166B69 51A58B A2CB87 E5CD70 DC8153',
    '761F45 AE3569 DE6179 F5AA93 7199AB 394E71',
    '2C3444 40688B 8BA9C1 F2CF83 DF855F A34842',
    '154D5C 2E7989 68ABB3 A4C9B2 D9CC93 C48349',
    '282453 514483 8464A2 BE86AC EEAC9C F6D48C',
]
fixtures = []
for t, task in enumerate(['Freestyle', 'Contrast', 'Theme']):
    for n in range(8):
        colors = ['#' + c for c in rows[(n + t * 3) % 8].split()]
        if t == 1:
            colors = ['#' + ''.join(f'{int(int(c[k:k+2],16)*.78):02X}' for k in (1,3,5)) for c in colors]
        if t == 2:
            colors = colors[::-1]
        key = f'P{n+1:02}-{task}'
        duration = 20 + (n * 7 + t * 5) % 13
        revert = (n + t) % 2 == 0
        fixtures.append(dict(key=key, task=task, colors=colors, duration=duration, revert=revert, person=n))
        filters = []
        def rect(x,y,w,h,color,when='1'):
            filters.append(f"drawbox=x={x}:y={y}:w={w}:h={h}:color=0x{color.lstrip('#')}:t=fill:enable='{when}'")
        def label(s,x,y,size=18,c='203449',when='1'):
            filters.append(f"drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='{s}':x={x}:y={y}:fontsize={size}:fontcolor=0x{c}:enable='{when}'")
        label('Palette editor',30,24,23)
        label(f'{task}    /    P{n+1:02}',575,27,16,'54657A')
        rect(30,67,740,1,'D1DAE3')
        for j,c in enumerate(colors):
            x=30+j*124
            for col,when in [(c,'1')]+([('#8896AB', 'between(t,9,14.99)' if revert else 'lt(t,9)')] if j==3 else []):
                rect(x,94,120,102,col,when)
                rect(x,202,120,22,'F7F9FC',when)
                label(col,x+18,207,15,'39465B',when)
                h=[83,48,113,94,58,75][j]
                rect(48+j*57,378-h,42,h,col,when)
        label('Preview',425,265,20)
        for (lo,hi,action) in [(0,5,'Exploring colors'),(5,9,'Checking contrast'),(9,15,'Trying a different shade'),(15,duration-2,'Undo change' if revert else 'Keep change'),(duration-2,duration,'Palette submitted')]:
            label(action,425,310,20,'096C65',f'gte(t,{lo})*lt(t,{hi})')
        rect(30,408,740,1,'D1DAE3')
        label('Simulated recording',30,421,13,'526374')
        filters.append("drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='+':x=400+70*cos(t*0.65):y=230+95*sin(t*0.72):fontsize=31:fontcolor=black:borderw=2:bordercolor=white")
        subprocess.run(['ffmpeg','-loglevel','error','-y','-f','lavfi','-i',f'color=c=0xF7F9FC:s=800x450:r=6:d={duration}','-vf',','.join(filters),'-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',str(out / (key+'.mp4'))],check=True)
(root / 'prototype/paletteFixtures.json').write_text(json.dumps(fixtures,indent=2)+'\n')


# Two independent participant folders for trying the importer on a new project.
with ZipFile(out.parent / 'color-folders.zip','w',compression=ZIP_DEFLATED) as archive:
    for row in fixtures[:2]:
        folder = 'Freestyle/' + row['key'].split('-')[0] + '/'
        archive.write(out / (row['key'] + '.mp4'),folder+'screen.mp4')
        archive.writestr(folder+'palette.txt', ' '.join(row['colors']))
        choice = 'I prefer the original. Undo.' if row['revert'] else 'I will keep this shade.'
        archive.writestr(folder+'screen.srt', '1\n00:00:05,000 --> 00:00:09,000\nChecking the contrast.\n\n2\n00:00:09,000 --> 00:00:15,000\nTry another shade.\n\n3\n00:00:15,000 --> 00:00:18,000\n'+choice+'\n')
