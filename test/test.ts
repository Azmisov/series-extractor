import {
	ObjectNesting,
	ArrayNesting,
	TokenType,
	Token,
	Parser,
	seriesExtractor,
	SeriesSyntaxError,
	Value,
	Pair
} from '../src/index';

describe('Parser', () => {

	const assertError = (syntax: string, err: string) => {
		expect(() => seriesExtractor(syntax)).toThrow(SeriesSyntaxError);
		expect(() => seriesExtractor(syntax)).toThrow(new RegExp(err));
	};

		it('should consume characters as expected', () => {
			const p = new Parser("  a\\b \\ \n\t\r ");
			expect(p.next()).toBe("a"); // Call public method
			p.backtrack();
			expect(p.next()).toBe("a");
			expect(p.next()).toBe("\\b");
			expect(p.next()).toBe("\\ ");
			p.backtrack();
			expect(p.next()).toBe("\\ ");
			expect(p.next()).toBeUndefined();
			p.backtrack();
			expect(p.next()).toBeUndefined();

			const p2 = new Parser("\\");
			expect(() => p2.next()).toThrow(/missing subsequent escaped character/);
		});
	it('should parse syntax 1 correctly', () => {
		const res = seriesExtractor("a.b.$c");
		const exp = new ObjectNesting().add(
			new Token("a", TokenType.STRING),
			new ObjectNesting().add(
				new Token("b", TokenType.STRING),
				new Token("c", TokenType.STRING | TokenType.DIMENSION)
			)
		);
		expect(res.equals(exp)).toBe(true);
	});

	it('should parse syntax 2 correctly', () => {
		const res = seriesExtractor("[#3.$a, 3:$a, #$3.$a, 3.$a, $3.$a, $3:$a]");
		const a = new Token("a", TokenType.STRING | TokenType.DIMENSION);
		const exp = new ArrayNesting()
			.add(
				new Token(0, TokenType.IMPLICIT_INTEGER),
				new ArrayNesting().add(new Token(3, TokenType.EXPLICIT_INTEGER), a)
			)
			.add(
				new Token(3, TokenType.IMPLICIT_INTEGER), a
			)
			.add(
				new Token(2, TokenType.IMPLICIT_INTEGER),
				new ArrayNesting().add(new Token('3', TokenType.EXPLICIT_INTEGER | TokenType.DIMENSION), a)
			)
			.add(
				new Token(3, TokenType.IMPLICIT_INTEGER),
				new ObjectNesting().add(new Token("3", TokenType.STRING), a)
			)
			.add(
				new Token(4, TokenType.IMPLICIT_INTEGER),
				new ObjectNesting().add(new Token("3", TokenType.STRING | TokenType.DIMENSION), a)
			)
			.add(
				new Token("3", TokenType.IMPLICIT_INTEGER | TokenType.DIMENSION), a
			);
		expect(res.equals(exp)).toBe(true);
	});

	it('should parse syntax 3 correctly', () => {
		const res = seriesExtractor("#$5.#5.5.$5");
		const exp = new ArrayNesting().add(
			new Token("5", TokenType.DIMENSION | TokenType.EXPLICIT_INTEGER),
			new ArrayNesting().add(
				new Token(5, TokenType.EXPLICIT_INTEGER),
				new ObjectNesting().add(
					new Token("5", TokenType.STRING),
					new Token("5", TokenType.STRING | TokenType.DIMENSION)
				)
			)
		);
		expect(res.equals(exp)).toBe(true);
	});

	it('should parse syntax 4 correctly', () => {
		const res = seriesExtractor("a.b{$c:[6:$d], e:\\#f.$g}");
		const exp = new ObjectNesting().add(
			new Token("a", TokenType.STRING),
			new ObjectNesting().add(
				new Token("b", TokenType.STRING),
				new ObjectNesting().add(
					new Token("c", TokenType.STRING | TokenType.DIMENSION),
					new ArrayNesting().add(
						new Token(6, TokenType.IMPLICIT_INTEGER),
						new Token("d", TokenType.STRING | TokenType.DIMENSION)
					)
				)
				.add(
					new Token("e", TokenType.STRING),
					new ObjectNesting().add(
						new Token("#f", TokenType.STRING),
						new Token("g", TokenType.STRING | TokenType.DIMENSION)
					)
				)
			)
		);
		expect(res.equals(exp)).toBe(true);
	});

	it('should parse syntax 5 correctly', () => {
		const res = seriesExtractor("[[$a],{b:$c}]");
		const exp = new ArrayNesting().add(
			new Token(0, TokenType.IMPLICIT_INTEGER),
			new ArrayNesting().add(
				new Token(0, TokenType.IMPLICIT_INTEGER),
				new Token("a", TokenType.STRING | TokenType.DIMENSION)
			)
		).add(
			new Token(1, TokenType.IMPLICIT_INTEGER),
			new ObjectNesting().add(
				new Token("b", TokenType.STRING),
				new Token("c", TokenType.STRING | TokenType.DIMENSION)
			)
		);
		expect(res.equals(exp)).toBe(true);
	});

	it('should handle invalid syntax', () => {
		assertError("[]", "Empty array");
		assertError("[a", "Unclosed array");
		assertError("[", "Expected array key or value");
		assertError("[#2:", "Do not use # for integer keys inside arrays");
		assertError("a.b.$c]", "Unexpected character after end of syntax");
	});

	it('should extract rows correctly - example 1', () => {
		const json = [{ 'a': [0, 1], 'b': [2] }, { 'c': [4, 5, 6] }];
		const syntax = "#$.$x.#$.$y";
		const nesting = seriesExtractor(syntax);
		const data = Array.from(nesting.extractRows(json));
		const expected = [
			{ 'x': 'a', 'y': 0 },
			{ 'x': 'a', 'y': 1 },
			{ 'x': 'b', 'y': 2 },
			{ 'x': 'c', 'y': 4 },
			{ 'x': 'c', 'y': 5 },
			{ 'x': 'c', 'y': 6 }
		];
		expect(data).toEqual(expected);
	});

	it('should extract rows correctly - example 2', () => {
		const json = { "a": 3, "b": 4, "c": 5 };
		const syntax = "{a:$x, b:$y, c:$z}";
		const nesting = seriesExtractor(syntax);
		const data = Array.from(nesting.extractRows(json));
		const expected = [
			{ 'x': 3, 'y': 4, 'z': 5 },
		];
		expect(data).toEqual(expected);
	});

	// Test anonymous dimensions (wildcard $)
	it('should handle anonymous dimension variables', () => {
		const json = { 'a': 1, 'b': 2, 'c': 3 };
		const syntax = "{$:$val}";
		const nesting = seriesExtractor(syntax);
		const data = Array.from(nesting.extractRows(json));
		expect(data).toEqual([
			{ 'val': 1 },
			{ 'val': 2 },
			{ 'val': 3 }
		]);
	});

	// Test shortcut with anonymous dimension
	it('should parse shortcut with anonymous dimension', () => {
		const json = { 'a': { 'x': 1 }, 'b': { 'x': 2 } };
		const syntax = "{$:{x:$val}}";
		const nesting = seriesExtractor(syntax);
		const data = Array.from(nesting.extractRows(json));
		expect(data).toEqual([
			{ 'val': 1 },
			{ 'val': 2 }
		]);
	});

	// Test escaped characters
	it('should handle escaped special characters', () => {
		const json = { 'a.b': { 'c': 10 } };
		const syntax = "a\\.b{c:$val}";
		const nesting = seriesExtractor(syntax);
		const data = Array.from(nesting.extractRows(json));
		expect(data).toEqual([{ 'val': 10 }]);
	});

	// Test sparse array definitions
	it('should handle sparse array definitions', () => {
		const json = ['x', 'y', 'z', 'w', 'v'];
		const syntax = "[4:$val, $other]";
		const nesting = seriesExtractor(syntax);
		const data = Array.from(nesting.extractRows(json));
		// Index 0 is for implicit (second element in syntax), index 4 is explicit
		expect(data).toEqual([
			{ 'other': 'y', 'val': 'v' }
		]);
	});

	// Test empty object error
	it('should throw error on empty object', () => {
		assertError("{}", "Empty object");
	});

	// Test more error cases
	it('should throw error on missing colon in object', () => {
		assertError("{a}", "Expected colon");
	});

	it('should throw error on unexpected character in parseShortcut', () => {
		// This would be caught by parser logic
		assertError("a,b", "Expected value");
	});

	// Test Token edge cases
	it('should handle Token with explicit integer and dimension', () => {
		const token = new Token("5", TokenType.EXPLICIT_INTEGER | TokenType.DIMENSION);
		expect(token.name).toBe("5");
		expect(token.flags).toBe(TokenType.EXPLICIT_INTEGER | TokenType.DIMENSION);
	});

	// Test finalized token
	it('should check if token is finalized', () => {
		const token1 = new Token("a", TokenType.STRING);
		expect(token1.finalized).toBe(true);

		const token2 = new Token("a", TokenType.STRING | TokenType.IMPLICIT_INTEGER);
		expect(token2.finalized).toBe(false);
	});

	// Test finalizeType errors
	it('should throw error when finalizing already finalized token', () => {
		const token = new Token("test", TokenType.STRING);
		expect(() => token.finalizeType(TokenType.STRING)).toThrow("token type already finalized");
	});

	it('should throw error on invalid finalizeType argument', () => {
		const token = new Token("test", TokenType.STRING | TokenType.IMPLICIT_INTEGER);
		expect(() => token.finalizeType(TokenType.EXPLICIT_INTEGER)).toThrow("invalid type argument");
	});

	// Test Token.fromBuilder errors
	it('should throw error on invalid flags in fromBuilder', () => {
		expect(() => Token.fromBuilder(["test"], TokenType.IMPLICIT_INTEGER)).toThrow("invalid flags argument");
	});

	it('should throw error on # without integer key', () => {
		expect(() => Token.fromBuilder(["#"], TokenType.STRING | TokenType.EXPLICIT_INTEGER)).toThrow("Expected integer key after #");
	});

	it('should throw error when explicit integer not allowed', () => {
		expect(() => Token.fromBuilder(["#", "5"], TokenType.STRING)).toThrow("Explicit integer key shortcut not allowed here");
	});

	// Test extraction with different data types
	it('should handle extraction with null values', () => {
		const json = { 'a': null };
		const syntax = "a.$val";
		const nesting = seriesExtractor(syntax);
		const data = Array.from(nesting.extractRows(json));
		expect(data).toEqual([{ 'val': null }]);
	});

	// Test that leaf values must be dimension variables
	it('should throw error when leaf value is not a dimension', () => {
		expect(() => {
			new ObjectNesting().add(
				new Token("key", TokenType.STRING),
				new Token("value", TokenType.STRING)  // Missing DIMENSION flag
			);
		}).toThrow("Leaf value must be a dimension variable");
	});

	// Test Nesting.has with invalid JSON types
	it('should handle has() method with non-object types', () => {
		const nesting = new ObjectNesting();
		expect(nesting.has(null, "key")).toBe(false);
		expect(nesting.has(undefined, "key")).toBe(false);
		expect(nesting.has("string", "key")).toBe(false);
	});

	// Test ArrayNesting.has with invalid array
	it('should handle ArrayNesting.has with non-array types', () => {
		const nesting = new ArrayNesting();
		expect(nesting.has({} as any, 0)).toBe(false);
		expect(nesting.has(null as any, 0)).toBe(false);
	});

	// Test extraction with missing keys
	it('should skip missing keys during extraction', () => {
		const json = { 'a': 1 };
		const syntax = "{a:$x, b:$y}";
		const nesting = seriesExtractor(syntax);
		const data = Array.from(nesting.extractRows(json));
		expect(data).toEqual([{ 'x': 1 }]);  // b is missing, so y is not included
	});

	// Test toString methods
	it('should have meaningful toString representations', () => {
		const token = new Token("test", TokenType.STRING | TokenType.DIMENSION);
		expect(token.toString()).toContain("test");

		const nesting = new ObjectNesting();
		expect(nesting.toString()).toContain("ObjectNesting");
	});

	// Test Value class
	it('should create and use Value objects correctly', () => {
		const token = new Token("myVar", TokenType.STRING | TokenType.DIMENSION);
		const value = new Value(token, 42);

		expect(value.name).toBe("myVar");
		expect(value.value).toBe(42);
		expect(value.anonymous).toBe(false);
		expect(value.toString()).toContain("myVar=42");
	});

	// Test anonymous Value
	it('should handle anonymous values', () => {
		const token = new Token(null, TokenType.STRING | TokenType.DIMENSION);
		const value = new Value(token, 100);

		expect(value.anonymous).toBe(true);
		expect(value.name).toBe(null);
	});

	// Test Pair equality
	it('should compare Pairs correctly', () => {
		const key1 = new Token("a", TokenType.STRING);
		const val1 = new Token("b", TokenType.STRING | TokenType.DIMENSION);
		const pair1 = new Pair(key1, val1);

		const key2 = new Token("a", TokenType.STRING);
		const val2 = new Token("b", TokenType.STRING | TokenType.DIMENSION);
		const pair2 = new Pair(key2, val2);

		expect(pair1.equals(pair2)).toBe(true);

		const key3 = new Token("c", TokenType.STRING);
		const pair3 = new Pair(key3, val1);
		expect(pair1.equals(pair3)).toBe(false);
	});

	// Test Nesting equals with different types
	it('should return false when comparing different nesting types', () => {
		const obj = new ObjectNesting().add(
			new Token("a", TokenType.STRING),
			new Token("b", TokenType.STRING | TokenType.DIMENSION)
		);
		const arr = new ArrayNesting().add(
			new Token(0, TokenType.IMPLICIT_INTEGER),
			new Token("b", TokenType.STRING | TokenType.DIMENSION)
		);

		expect(obj.equals(arr)).toBe(false);
	});

	// Test array with explicit integers in shortcut
	it('should parse array shortcut with explicit integer', () => {
		const json = [[1, 2], [3, 4]];
		const syntax = "#0[$val]";
		const nesting = seriesExtractor(syntax);
		const data = Array.from(nesting.extractRows(json));
		// Extracts from json[0], which is [1, 2]
		expect(data).toEqual([
			{ 'val': 1 }
		]);
	});

	// Test SeriesSyntaxError structure
	it('should provide structured error information', () => {
		const syntax = "a.b.$c]";
		try {
			seriesExtractor(syntax);
			fail('Should have thrown an error');
		} catch (error) {
			expect(error).toBeInstanceOf(SeriesSyntaxError);
			if (error instanceof SeriesSyntaxError) {
				// Check structured properties
				expect(error.line).toBe(1);
				expect(error.col).toBe(7);
				expect(error.char).toBe(7);
				expect(error.syntaxInput).toBe(syntax);
				expect(error.originalMessage).toBe("Unexpected character after end of syntax");

				// Check that context is formatted
				expect(error.context).toContain('a.b.$c]');
				expect(error.context).toContain('^');

				// Check that full message includes position info
				expect(error.message).toContain('line #1');
				expect(error.message).toContain('col #7');
				expect(error.message).toContain('char #7');
				expect(error.message).toContain('a.b.$c]');
			}
		}
	});

	// Test SeriesSyntaxError formatting
	it('should format error message nicely', () => {
		const syntax = "[#2:";
		try {
			seriesExtractor(syntax);
			fail('Should have thrown an error');
		} catch (error) {
			expect(error).toBeInstanceOf(SeriesSyntaxError);
			if (error instanceof SeriesSyntaxError) {
				// The message should be human-readable
				expect(error.message).toContain('Invalid series syntax');
				expect(error.message).toContain('[#2:');
				expect(error.originalMessage).toContain('Do not use # for integer keys inside arrays');
			}
		}
	});

	// Test nested object with double nested arrays
	it('should handle nested object with double nested arrays', () => {
		const data = {
			outer: {
				"key-A": { inner: [[1, 2], [3]] },
				"key-B": { inner: [[4]] }
			}
		};

		const extractor = seriesExtractor(`
			outer {
				$key: inner [$: [$: $val]]
			}
		`);

		const result = Array.from(extractor.extractRows(data));

		// Should extract all values from both keys
		expect(result).toEqual([
			{ key: 'key-A', val: 1 },
			{ key: 'key-A', val: 2 },
			{ key: 'key-A', val: 3 },
			{ key: 'key-B', val: 4 }
		]);
	});

	// Test README example - validates the documentation example works correctly
	it('should extract data correctly for README example', () => {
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

		const data = Array.from(extractor.extractRows(sensorData));

		expect(data).toEqual([
			{ building: 'building-A', floor: 0, temp: 68, humidity: 45 },
			{ building: 'building-A', floor: 0, temp: 70, humidity: 48 },
			{ building: 'building-A', floor: 1, temp: 72, humidity: 50 },
			{ building: 'building-A', temp: 90, humidity: 55 },
			{ building: 'building-B', floor: 0, temp: 69, humidity: 46 },
			{ building: 'building-B', temp: 85, humidity: 52 }
		]);
	});
});