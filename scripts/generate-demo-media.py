"""Generate two tiny synthetic videos. No research participant footage is used."""
from pathlib import Path
import subprocess
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'samples'
OUT.mkdir(parents=True, exist_ok=True)
for kind, seconds, offset in [('screen', 96, 0), ('room', 100, 2)]:
    filters = []
    def box(x,y,w,h,color):
        filters.append(f'drawbox=x={x}:y={y}:w={w}:h={h}:color={color}:t=fill')
    def text(label,x,y,size=16,color='white', enable=None):
        f = f"drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='{label}':x={x}:y={y}:fontsize={size}:fontcolor={color}"
        if enable: f += f":enable='{enable}'"
        filters.append(f)
    if kind == 'screen':
        box(0,0,640,40,'0x252c3e'); text('FIELDNOTES / Route planning',22,13,16)
        box(20,58,148,272,'0xe8e5f3'); text('PROJECT',34,78,12,'0x776b9b'); text('Plan a route',34,112,16,'0x29263e')
        text('01  Search',34,156,14,'0x777185'); text('02  Compare',34,192,14,'0x777185'); text('03  Review',34,228,14,'0x777185')
        box(188,58,430,76,'0xffffff'); text('Your next destination',206,74,20,'0x29263e'); text('Compare routes and check the constraints.',206,110,13,'0x777185')
        for i in range(3):
            box(188,152+i*52,430,42,'0xffffff'); box(202,164+i*52,16,16,'0xb8a9e6'); text(['Route A - Riverside','Route B - Central station','Route C - University'][i],234,164+i*52,15,'0x555064')
        # Highlight the currently explored option and move a synthetic cursor.
        filters.append("drawbox=x=188:y=152:w=430:h=42:color=0x8570df@0.22:t=fill:enable='lt(mod(t,48),16)'")
        filters.append("drawbox=x=188:y=204:w=430:h=42:color=0x64b5a2@0.25:t=fill:enable='between(mod(t,48),16,32)'")
        filters.append("drawbox=x=188:y=256:w=430:h=42:color=0xe3b264@0.25:t=fill:enable='gte(mod(t,48),32)'")
        text('SYNTHETIC DEMO - no participant data',20,340,12,'0x888195')
        filters.append("drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='+':x=240+180*sin(t/3):y=180+75*cos(t/4):fontsize=24:fontcolor=0x32294f")
        bg='0xf3f1f7'
    else:
        bg='0xe8e0d5'; box(0,230,640,130,'0xb69e87'); box(30,20,130,175,'0xb5c7bf'); box(36,26,118,163,'0xd7e5de')
        box(414,160,180,110,'0x4e5564'); box(422,168,164,90,'0xc7badf'); box(480,270,52,7,'0x626574')
        box(160,165,118,95,'0x8d9eae'); filters.append("drawbox=x=185:y=102:w=65:h=65:color=0xc9ab93:t=fill")
        filters.append("drawtext=fontfile=/System/Library/Fonts/Supplemental/Arial.ttf:text='o':x=245+40*sin((t-2)/4):y=218+12*cos((t-2)/3):fontsize=28:fontcolor=0xc9ab93")
        text('CAM 02 / Context view',22,18,18,'0x514c50'); text('SYNTHETIC DEMO / MEDIA OFFSET +2s',20,333,12,'0x514c50')
        for label,lo,hi in [('Exploring options',0,16),('Asking and retrying',16,27),('Reviewing the decision',27,48)]:
            text(label,330,55,16,'0x514c50',f'between(mod(t-2,48),{lo},{hi})')
    subprocess.run(['/opt/homebrew/bin/ffmpeg','-hide_banner','-loglevel','error','-y','-f','lavfi','-i',f'color=c={bg}:s=640x360:r=8:d={seconds}', '-vf',','.join(filters),'-an','-c:v','libx264','-preset','fast','-crf','30','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT/f'{kind}.mp4')],check=True)
    print(f'Created {kind}.mp4', flush=True)
