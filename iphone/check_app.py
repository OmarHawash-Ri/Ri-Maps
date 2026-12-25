#!/usr/bin/env python3
"""Stops a build that would close as soon as it opens: Capacitor's added functions and every plugin must be in the app."""
import json, struct, sys, zipfile

d = zipfile.ZipFile(sys.argv[1]).read('Payload/RiMaps.app/RiMaps')
config = json.loads(zipfile.ZipFile(sys.argv[1]).read('Payload/RiMaps.app/capacitor.config.json'))
ncmds=struct.unpack_from('<I',d,16)[0]; off=32; segs=[]; secs={}
for _ in range(ncmds):
    c,l=struct.unpack_from('<2I',d,off)
    if c==0x19:
        vm,vs,fo,fs=struct.unpack_from("<4Q",d,off+24)
        if fs: segs.append((vm,fs,fo))        # only what is stored in the file
        for i in range(struct.unpack_from('<I',d,off+64)[0]):
            s=off+72+80*i; name=d[s:s+16].rstrip(b'\0').decode(); a,z=struct.unpack_from('<2Q',d,s+32); secs[name]=(a,z)
    off+=l
base=min(v for v,_,f in segs if f==0 and v>0)
def at(va):
    for v,s,f in segs:
        if v<=va<v+s: return va-v+f
def ptr(o):
    raw=struct.unpack_from('<Q',d,o)[0]
    if raw==0: return 0              # no list at all
    va=raw & 0xFFFFFFFFF            # chained fixups keep the address in the low bits
    if at(va) is None and at(va+base) is not None: va+=base
    return va
def cstr(va):
    if at(va) is None: return '?'
    o=at(va); return d[o:d.index(b'\0',o)].decode(errors='replace') if o is not None else '?'
def methods(va):
    o=at(va) if va else None
    if o is None: return []
    flags,count=struct.unpack_from('<2I',d,o); out=[]
    for i in range(count):
        if flags&0x80000000:        # relative method list
            e=o+8+12*i; rel=struct.unpack_from('<i',d,e)[0]
            here=va+8+12*i; sel=here+rel; so=at(sel); out.append(cstr(ptr(so)) if so is not None else '?')
        else: out.append(cstr(ptr(o+8+24*i)))
    return out
a,z=secs['__objc_catlist']; names=[]
for i in range(z//8):
    cat=ptr(at(a)+8*i); o=at(cat)
    if o is None: continue
    m=methods(ptr(o+16))+methods(ptr(o+24)); names.append((cstr(ptr(o)),m))
problems = [] if any('setBridge:' in m for _, m in names) else ['Capacitor is missing setBridge:, so no plugin can load']
problems += [f'the plugin {p} is not in the app' for p in config.get('packageClassList', []) if p.encode() not in d]
if problems:
    sys.exit('; '.join(problems))
print(f"App check passed: {len(config.get('packageClassList', []))} plugins and Capacitor's functions are in place")
