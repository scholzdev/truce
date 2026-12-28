#!/bin/bash
# mins.sh "scenes" [rounds] [frames]: fastest frame of alternating runs: old renderer | WebGPU before, after | WebGL 2 before, after
P=/tmp/truce; cd $P/peak
m() { sed 's/.*min \([0-9.]*\).*/\1/'; }; best() { echo $* | tr ' ' '\n' | sort -n | head -1; }
for s in $1; do o=; a=; b=; c=; d=; for r in $(seq ${2:-3}); do f=${3:-30}
o="$o $(node glcounts.mjs $P/wt-peak old $s $f 2>/dev/null | m)"; a="$a $(node profrun.mjs $P/wt-perf-a $s $f 2>/dev/null | m)"; b="$b $(node profrun.mjs $P/wt-peak $s $f 2>/dev/null | m)"
c="$c $(node glcounts.mjs $P/wt-perf-a new $s $f 2>/dev/null | m)"; d="$d $(node glcounts.mjs $P/wt-peak new $s $f 2>/dev/null | m)"; done
printf '%-10s old %5s | WebGPU %5s -> %5s | WebGL2 %5s -> %5s\n' $s $(best $o) $(best $a) $(best $b) $(best $c) $(best $d); done
