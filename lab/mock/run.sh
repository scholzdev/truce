#!/bin/bash
# run.sh <verify.mjs|verifygl.mjs> <tag>: base sorted by z, base with the reference order, new; one node at a time
cd /tmp/truce/peak; B=/tmp/truce/wt-zlayer; N=/tmp/truce/wt-peak
if [ -z "$NEWONLY" ]; then
OLDORDER=1 nice node $1 $B old-$2.json > old-$2.log 2>&1; OLDORDER=1 REFERENCE=1 nice node $1 $B ref-$2.json > ref-$2.log 2>&1; fi
nice node $1 $N new-$2.json > new-$2.log 2>&1
grep -h "FAILED" old-$2.log ref-$2.log new-$2.log | head; tail -qn 2 new-$2.log
echo "== exact order against the base with the reference order"; node compare.mjs ref-$2.json new-$2.json | cut -c1-300 | tail -20
echo "== sets against the base sorted by z"; node compareset.mjs old-$2.json new-$2.json
