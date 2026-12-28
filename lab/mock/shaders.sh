#!/bin/bash
# shaders.sh "cases": compares the shader text of v2 and wt-peak on both backends
cd /tmp/truce/peakfix
for k in gpu gl; do for c in $1; do rm -f s0.txt s1.txt; node shader.mjs $PWD/v2 $c s0.txt $k && node shader.mjs /tmp/truce/wt-peak $c s1.txt $k && echo "$k $c $(grep -c . s0.txt) lines, $(diff s0.txt s1.txt | grep -c '^[<>]') differ" && diff s0.txt s1.txt | head -${2:-4} | cut -c1-260; done; done
