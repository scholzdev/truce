# SortUtils

## Import

SortUtils is an addon, and must be imported explicitly, see [Installation#Addons](https://github.com/scholzdev/truce).

```js
import * as SortUtils from 'truce/addons/utils/SortUtils.js';
```

## Static Methods

### .radixSort( arr : Array.<Object>, opt : Object )

Hybrid radix sort from.

*   [https://gist.github.com/sciecode/93ed864dd77c5c8803c6a86698d68dab](https://gist.github.com/sciecode/93ed864dd77c5c8803c6a86698d68dab)
*   upstream #27202

Expects unsigned 32b integer values.

**arr**

The array to sort.

**opt**

The options

## Source

[examples/jsm/utils/SortUtils.js](https://github.com/scholzdev/truce/blob/main/examples/jsm/utils/SortUtils.js)