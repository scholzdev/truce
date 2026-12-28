#!/bin/bash
# ins.sh "scenarios" [gpu|gl] [old new] [rounds]: million instructions per frame and lowest million cycles, (50 frames - 20 frames) / 30
cd /tmp/truce/peakfix; export NODE_OPTIONS=--no-warnings QUIET=1
i() { nice /usr/bin/time -l node --expose-gc run.mjs "$@" 2>&1 >/dev/null | awk '/instructions retired/{i=$1}/cycles elapsed/{c=$1}END{print i, c}'; }
for s in $1; do printf '%-20s' $s; for w in ${3:-old new}; do for r in $(seq ${4:-2}); do a=($(i $w ${2:-gpu} $s 20)); b=($(i $w ${2:-gpu} $s 50)); echo "$(( (b[0] - a[0]) / 3000000 )) $(( (b[1] - a[1]) / 3000000 ))"; done | awk -v w=$w '{ if(NR==1||$1<i)i=$1; if(NR==1||$2<c)c=$2 } END { printf "%s %5.1f M instr %5.1f M cyc | ", w, i/10, c/10 }'; done; echo; done
