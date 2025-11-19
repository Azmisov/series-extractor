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

## Usage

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
    `[$count]` will save the array's first value to a dimension named `count`. Leaf values must
    *always* be dimension variables. For example: `a.b{c:[$d,$e],f:$g}`; note the leaves `d`, `e`, and
    `g` are all variables.
-   Use a single `$` character for an anonymous dimension. This essentially acts as a wildcard. For
    example: `{$: $value}` or `$.$value` will merge all dictionary values (`$value`) into a single 1D
    series.
-   The `$` comes after a `#`, e.g. `#$var.$val` is equivalent to `[$var:$val]`

**Smaller syntactic details to be aware of:**

-   Whitespace is ignored. Insert whitespace anywhere to help with readability
-   You'll need to escape characters like `.`, `{`, whitespace, etc with a backslash to treat them
    literally. Typically these characters are not used as JSON keys, so you should rarely need to
    escape.

## Example

```typescript
import { seriesExtractor } from 'series-extractor';

const json = {
	"data": [
		{"name": "Bob", "hobby": "tennis"},
		{"name": "Amy", "hobby": "reading"},
		{"name": "Amy", "hobby": "cooking"},
		{"name": "Amy", "hobby": "boxing"},
		{"name": "Joe", "hobby": "photography"},
		{"name": "Joe", "hobby": "gardening"}
	]
};

const syntax = "data[$name][#$:$hobby]";
const nesting = seriesExtractor(syntax);

for (const row of nesting.extractRows(json)) {
	console.log(row);
}
/* Expected output:
{ name: 'Bob', hobby: 'tennis' }
{ name: 'Amy', hobby: 'reading' }
{ name: 'Amy', hobby: 'cooking' }
{ name: 'Amy', hobby: 'boxing' }
{ name: 'Joe', hobby: 'photography' }
{ name: 'Joe', hobby: 'gardening' }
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
