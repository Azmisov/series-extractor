# series-extractor

This library extracts data series from nested JavaScript objects and arrays. You define the
structure of the data, and it will automatically extract values. It removes the need for
writing custom logic to iterate over deeply nested structures to extract the data you want.

## Installation

```bash
npm install series-extractor
# or
yarn add series-extractor
```

## Syntax

This library uses a custom syntax for succinctly describing nested data structures and which values
need to be extracted. The syntax essentially outlines the object/array structure, and then labels
which parts to be extracted. You only define the structure for the portions you want to extract data
from.

**To specify the structure:**

-   `{key:value, ...}`: Define an object
-   `[value, key:value, ...]`: Define an array. The optional `key` is used to sparsely define the
    array structure. If omitted, it will use the value's index/position. For example: `[4:a, b]`,
    will be interpreted as `[2:b, 4:a]`
-   Values can be a nested definition, but keys cannot; e.g. `{a:{b:[c,d]}}`.
-   `key.value`: Shortcut for an object with only one relevant key. Omit the `.` when nesting,
    except when the nesting is itself a shortcut; e.g. `key{key:value}` or `key.key.value`.
-   `#key.value`: Shortcut for an array with only one relevant index. The `#` prefix indicates
    `key` is an an index into an array

**To label parts of the structure to be extracted:**

-   Prefix keys or values with a `$` to mark them as dimension variables in the series. For example:
    `[$count]` will save the array's first value to a dimension named `count`.
-   Leaf values must
    *always* be dimension variables. For example: `a.b{c:[$d,$e],f:$g}`; note the leaves `d`, `e`, and
    `g` are all variables.
-   Use a single `$` character for an anonymous dimension. This essentially acts as a wildcard. For
    example: `{$: $value}` or `$.$value` will merge all object values (`$value`) into a single 1D
    series.
-   The `$` comes after a `#`, e.g. `#$var.$val` is equivalent to `[$var:$val]`

**Smaller syntactic details to be aware of:**

-   Whitespace is ignored. Insert whitespace anywhere to help with readability
-   You'll need to escape characters like `.`, `{`, whitespace, etc with a backslash to treat them
    literally. Typically these characters are not used as object keys, so you should rarely need to
    escape.

**Common pitfalls:**

-   **Array iteration**: `[{...}]` accesses only index 0. To iterate through all elements, use a
    dimension variable for the key: `[$idx: {...}]` or anonymous `[$: {...}]`
-   **Nested arrays**: `[[...]]` means `[0: [0: ...]]` (accessing index 0 at both levels). To
    iterate through both levels: `[$: [$: ...]]`

## Basic Usage

Extract data as rows. Ancestor and sibling variables are collected into a single row and yielded
together:

```javascript
import { seriesExtractor } from 'series-extractor';

const extractor = seriesExtractor(pattern)

for (const row of extractor.extractRows(data))
    console.log(row);
```

## Advanced Usage

Extract individual values, optionally with traversal information:

```javascript
import { seriesExtractor, ExtractableFlags, ExtractableStack } from 'series-extractor';

const extractor = seriesExtractor(pattern)

// Extract individual values
for (const value of extractor.extract(data))
    console.log(`${value.name} = ${value.value}`)

// Also include traversal information
for (const value of extractor.extract(data, ExtractableFlags.STACK | ExtractableFlags.ANONYMOUS)) {
    if (value == ExtractableStack.PUSH) {
        console.log("Entering nesting")
    } else if (value == ExtractableStack.POP) {
        console.log("Exiting nesting")
    } else if (value.name === null) {
        console.log(`Anonymous variable = ${value.value}`)
    } else {
        console.log(`${value.name} = ${value.value}`)
    }
}
```

## Example

Extract a flattened time series from nested sensor data:

```typescript
import { seriesExtractor } from 'series-extractor';

// Complex nested sensor data
const sensorData = {
	buildings: {
		"building-A": {
			floors: [
                [{ temp: 68, humidity: 45 }, { temp: 70, humidity: 48 }],
				[{ temp: 72, humidity: 50 }]
            ],
            roof: { temp: 90, humidity: 55 }
		},
		"building-B": {
			floors: [[{ temp: 69, humidity: 46 }]],
            roof: { temp: 85, humidity: 52 }
		}
    }
};

// Define extraction pattern
const extractor = seriesExtractor(`
	buildings.$building {
        floors: #$floor.#$ {
            temp: $temp,
            humidity: $humidity
        },
        roof: {
            temp: $temp,
            humidity: $humidity
        }
    }
`);

// Extract flattened rows
for (const row of extractor.extractRows(sensorData))
	console.log(row);

/* Output - complex nesting flattened to rows:
{ building: 'building-A', floor: 0, temp: 68, humidity: 45 }
{ building: 'building-A', floor: 0, temp: 70, humidity: 48 }
{ building: 'building-A', floor: 1, temp: 72, humidity: 50 }
{ building: 'building-A', temp: 90, humidity: 55 }
{ building: 'building-B', floor: 0, temp: 69, humidity: 46 }
{ building: 'building-B', temp: 85, humidity: 52 }
*/
```

## Development

-   `src/index.ts`: Contains all the core logic for parsing and extraction.
-   `package.json`: Project metadata and dependencies.
-   `tsconfig.json`: TypeScript compiler configuration.

To build the project:

```bash
npm run build
```

To run tests:

```bash
npm test
```
