#!/bin/bash
# run3.sh <verify.mjs|verifygl.mjs> <peak|more|fuzz> [case,case]: wt-peak against ad925cd46 (wt-zlayer), same order of the opaque objects on both sides
P=/tmp/truce; cd $P/peakfix; export SET=$2; t=$2-${1%.mjs}${3:+-part}
[ -f ref-$t.json ] && [ -z "$3" ] && [ -z "$REDO" ] || REFERENCE=1 OLDORDER=1 nice node $1 $P/wt-zlayer ref-$t.json $3 > ref-$t.log 2>&1
nice node $1 $P/wt-peak new-$t.json $3 > new-$t.log 2>&1
grep -hc FAILED ref-$t.log; grep -h FAILED new-$t.log | head; tail -qn 1 new-$t.log | cut -c1-200
node compare.mjs ref-$t.json new-$t.json | cut -c1-${W:-300}
