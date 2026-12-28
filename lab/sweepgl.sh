#!/bin/zsh
# sweep.sh <checkout> <first port> <output file> <shards> [examples...]
dir=$1; port=$2; out=$3; shards=$4; shift 4
cd "$dir" || exit 1
: > "$out"
for i in {0..$((shards-1))}; do
  sed -e "s#const injection = await#const injection = \"if ( typeof Navigator !== 'undefined' ) delete Navigator.prototype.gpu;\\\\n\" + await#" -e "s/const port = 123[0-9]/const port = $((port+i))/" -e "s/'CI' in process.env/'SHARD' in process.env/" -e "s/process.env.CI )/process.env.SHARD )/" -e "s/const numCIJobs = [0-9]*/const numCIJobs = $shards/" -e "s#./.puppeteer_profile#./.puppeteer_profile_gl$i#" test/e2e/puppeteer.js > test/e2e/glshard-$i.js
  SHARD=$i node test/e2e/glshard-$i.js "$@" > "$out.$i" 2>&1 &
done
wait
cat "$out".<0-9> > "$out"; grep -c "running under WebGL2" "$out"; rm -rf test/e2e/glshard-*.js .puppeteer_profile_gl* "$out".<0-9>
sed $'s/\033\\[[0-9;]*m//g' "$out" | grep -E "Diff|^Error" | sort -u > "$out.clean"
n=$(wc -l < "$out.clean"); echo "$n results in $out.clean"; [ "$n" -gt 0 ]
