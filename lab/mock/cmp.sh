#!/bin/bash
# cmp.sh "scenarios" [gpu|gl] [frames] [old new]: calls and bytes per frame
cd /tmp/truce/peakfix; export NODE_OPTIONS=--no-warnings
for sc in $1; do for w in ${4:-old new}; do nice node --expose-gc run.mjs $w ${2:-gpu} $sc ${3:-8} 2>&1 | grep -v "^  first {" | sed 's/info {.*}/ /' | cut -c1-420; done; done
