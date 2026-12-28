#!/bin/bash
# all.sh "sets": every set on both backends against ad925cd46
cd /tmp/truce/peakfix
for s in ${1:-peak more fuzz}; do for v in verify.mjs verifygl.mjs; do echo "##### $v $s"; ./run3.sh $v $s 2>&1 | grep -v "^ *old\|^ *new\|^   "; done; done
