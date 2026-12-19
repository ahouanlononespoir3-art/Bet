"""Generate the app's PNG icons without external dependencies."""
import math, struct, zlib
from pathlib import Path
def chunk(t,d): return struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d)&0xffffffff)
segments=[(.23,.69,.23,.31),(.23,.31,.48,.59),(.48,.59,.73,.31),(.73,.31,.73,.69)]
def distance(x,y,seg):
    a,b,c,d=seg; dx=c-a; dy=d-b
    t=max(0,min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)))
    return math.hypot(x-a-t*dx,y-b-t*dy)
for size in (192,512):
    rows=bytearray()
    for y in range(size):
        rows.append(0)
        for x in range(size):
            xx=(x+.5)/size; yy=(y+.5)/size
            color=(168,240,214) if min(distance(xx,yy,s) for s in segments)<.047 else (16,28,53)
            if math.hypot(xx-.84,yy-.69)<.045: color=(97,135,255)
            rows.extend(color)
    png=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">2I5B",size,size,8,2,0,0,0))+chunk(b"IDAT",zlib.compress(bytes(rows),9))+chunk(b"IEND",b"")
    Path(f"public/icon-{size}.png").write_bytes(png)
