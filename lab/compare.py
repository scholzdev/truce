# compare.py <base.clean> <fork.clean>: examples whose result differs from the unmodified library
import re, sys
def load(path):
    out = {}
    for line in open(path):
        m = re.search(r'([\d.]+)%.*file: (webgpu_\w+(?:-\w+)*)', line)
        if m: out[m[2]] = float(m[1]); continue
        m = re.match(r'Error: (webgpu_[\w-]+): (.*)', line)
        if m: out[m[1]] = 'ERROR ' + m[2].strip()[:110]
    return out
a, b = load(sys.argv[1]), load(sys.argv[2])
print(f'{len(a)} base, {len(b)} fork, missing in fork: {sorted(set(a)-set(b))}, new: {sorted(set(b)-set(a))}')
bad = [(n, a[n], b[n]) for n in a if n in b and (isinstance(b[n], str) or isinstance(a[n], str) or b[n] - a[n] > 0.15) and a[n] != b[n]]
for n, x, y in sorted(bad, key=lambda r: (isinstance(r[2], str), r[2] if not isinstance(r[2], str) else 0), reverse=True): print(f'  {n:55} {x} -> {y}')
print(len(bad), 'worse;', len([n for n in a if n in b and not isinstance(a[n], str) and not isinstance(b[n], str) and a[n]-b[n] > 0.15]), 'better')
