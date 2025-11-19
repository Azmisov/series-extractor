# json-series-extractor

This is a TypeScript library for extracting data series from JSON structures based on a custom syntax. It is a port of the `series.py` module from the `clearguide-regression-tests-upgrade` project.

## Installation

```bash
npm install json-series-extractor
# or
yarn add json-series-extractor
```

## Usage

```typescript
import { parseSeriesSyntax } from 'json-series-extractor';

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
const nesting = parseSeriesSyntax(syntax);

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

## Series extraction

Data series can be automatically extracted from JSON responses. Once extracted, data series can
be compared more intelligently, including plotting and calculating statistics.

### Structure syntax

This library uses a custom syntax for succinctly describing JSON values that need to be extracted.
The syntax essentially outlines the JSON structure, and then labels which parts to be extracted.
You only define the JSON structure for the portions you want to extract data from.

**To specify the structure:**

-   `{key:value, ...}`: Define a JSON object
-   `[value, key:value, ...]`: Define a JSON array. The optional `key` is used to sparsely define the
    array structure. If omitted, it will use the value's index/position. For example: `[4:a, b]`,
    will be interpreted as `[2:b, 4:a]`
-   Values can be a nested definition, but keys cannot; e.g. `{a:{b:[c,d]}}`.
-   `key.value`: Shortcut for a JSON object with only one relevant key. Omit the `.` when nesting,
    except when the nesting is itself a shortcut; e.g. `key{key:value}` or `key.key.value`.
-   `#key.value`: Shortcut for a JSON array with only one relevant index. The `#` prefix indicates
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

### Dependence

Series are currently extracted into a row-based format where rows are defined by JSON's implicit
nesting. For example, the structure `$name[#$:$hobby]` might generate the following:

```json
[
  {"name":"Bob", "hobby":"tennis"},
  {"name":"Amy", "hobby":"reading"},
  {"name":"Amy", "hobby":"cooking"},
  {"name":"Amy", "hobby":"boxing"},
  {"name":"Joe", "hobby":"photography"},
  {"name":"Joe", "hobby":"gardening"}
]
```

From row-wise results, we need to label which dimensions are the independent and dependent axes; any
remaining axes will denote separate series. For example, a structure `$metric[#$x:$y]` probably
indicates a 2d series `y = metric(x)`, e.g. independent=x, dependent=y. JSON is unstructured, so
this can't be determined automatically; hence the need to explicitly label axes.

Currently only 2d and 3d series are supported for plotting: 2d as line plots, 3d as heatmaps.

## Development

-   `src/index.ts`: Contains all the core logic for parsing and extraction.
-   `package.json`: Project metadata and dependencies.
-   `tsconfig.json`: TypeScript compiler configuration.

To build the project:

```bash
npm run build
```

To run tests (after adding them):

```bash
npm test
```
