#!/bin/bash
# unit.sh [stash]: the unit tests that need no GPU, in node
cd /tmp/truce/peakfix; W=/tmp/truce/wt-peak/test/unit/src
for t in materials/nodes/manager/NodeMaterialObserver renderers/common/ObjectTable renderers/common/RenderList renderers/common/RenderObjects renderers/common/ClippingContext; do [ -f $W/$t.tests.js ] && echo "$t: $(node qunit.mjs $W/$t.tests.js 2>&1 | tail -8 | cut -c1-300)"; done
