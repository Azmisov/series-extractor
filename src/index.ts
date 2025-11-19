export enum ExtractableFlags {
	NONE = 0b0,
	STACK = 0b1,
	ANONYMOUS = 0b10,
}

export enum ExtractableStack {
	PUSH = "PUSH",
	POP = "POP",
}

export class SyntaxError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "SyntaxError";
	}
}

export abstract class Extractable {
	public abstract extract(json: any, flags?: ExtractableFlags): Generator<Value | ExtractableStack>;
	public equals(other: any): boolean {
		throw new Error("Method 'equals' must be implemented by subclasses.");
	}
}

export enum TokenType {
	IMPLICIT_INTEGER = 0b1,
	EXPLICIT_INTEGER = 0b10,
	INTEGER = 0b11,
	STRING = 0b100,
	ANY_TYPE = 0b111,
	DIMENSION = 0b1000,
}

// Token class depends on Extractable and TokenType
export class Token extends Extractable {
	private static reUnescape = /\\(.)/g;
	private static reprMap: { [key: number]: string } = {
		[TokenType.IMPLICIT_INTEGER]: "int",
		[TokenType.EXPLICIT_INTEGER]: "#int",
		[TokenType.STRING]: "str",
		[TokenType.DIMENSION]: "var"
	};

	public name: string | number | null; // Removed readonly as it can be modified in finalizeType
	public flags: TokenType;

	constructor(name: string | number | null, flags: TokenType) {
		super();
		this.name = name;
		this.flags = flags;

		if (this.flags & TokenType.DIMENSION) {
			if (!(typeof this.name === 'string' || this.name === null)) {
				throw new SyntaxError("variable dimension name must always be string");
			}
		} else if (flags & TokenType.EXPLICIT_INTEGER) {
			if (!(typeof this.name === 'number')) {
				throw new SyntaxError("name should be int for non-variable explicit integer");
			}
		} else if (typeof this.name === 'number') {
			if (!(flags & TokenType.IMPLICIT_INTEGER)) {
				throw new SyntaxError("name type doesn't match flags");
			}
		}

		const types = this.flags & TokenType.ANY_TYPE;
		if (!this.finalized) {
			if (!(types === (TokenType.IMPLICIT_INTEGER | TokenType.STRING))) {
				throw new SyntaxError("flags must be IMPLICIT_INTEGER | STRING when not finalized");
			}
		}
	}

	public equals(other: any): boolean {
		return other instanceof Token && this.name === other.name && this.flags === other.flags;
	}

	public toString(): string {
		const attrs: (string | number)[] = [String(this.name)];
		for (const k in Token.reprMap) {
			if (this.flags & Number(k)) {
				attrs.push(Token.reprMap[Number(k)]);
			}
		}
		return `<${attrs.join('|')}>`;
	}

	public get anonymous(): boolean {
		return this.name === null;
	}

	private static _parseInteger(name: string | number | null, flags: TokenType): number | string | null {
		if (!(flags & TokenType.DIMENSION)) {
			if (typeof name === 'string') {
				try {
					const idx = parseInt(name, 10);
					if (isNaN(idx) || idx < 0) {
						throw new SyntaxError("Expected positive integer key");
					}
					return idx;
				} catch (e) {
					throw new SyntaxError("Expected positive integer key");
				}
			}
		}
		return name;
	}

	public static fromBuilder(builder: string[], flags: TokenType): Token {
		if (![
			TokenType.STRING,
			TokenType.STRING | TokenType.EXPLICIT_INTEGER,
			TokenType.ANY_TYPE
		].includes(flags)) {
			throw new SyntaxError("invalid flags argument");
		}

		let name: string | number | null = null;
		let currentFlags = flags;

		if (builder[0] === '#') {
			if (!(currentFlags & TokenType.EXPLICIT_INTEGER)) {
				throw new SyntaxError("Explicit integer key shortcut not allowed here");
			}
			currentFlags = TokenType.EXPLICIT_INTEGER;
			builder = builder.slice(1);
		} else {
			currentFlags &= ~TokenType.EXPLICIT_INTEGER;
		}

		if (builder[0] === '$') {
			currentFlags |= TokenType.DIMENSION;
			builder = builder.slice(1);
		}

		if (builder.length > 0) {
			name = builder.join('');
			name = name.replace(Token.reUnescape, "$1");
			if (currentFlags & TokenType.EXPLICIT_INTEGER) {
				name = Token._parseInteger(name, currentFlags);
			}
		} else if (!(currentFlags & TokenType.DIMENSION)) {
			throw new SyntaxError("Expected integer key after #");
		}

		return new Token(name, currentFlags);
	}

	public get finalized(): boolean {
		const bitCount = (n: number) => {
			let count = 0;
			while (n > 0) {
				n &= (n - 1);
				count++;
			}
			return count;
		};
		return bitCount(this.flags & TokenType.ANY_TYPE) === 1;
	}

	public finalizeType(type: TokenType): void {
		if (this.finalized) {
			throw new SyntaxError("token type already finalized");
		}
		if (!((type === TokenType.INTEGER) || (type === TokenType.STRING))) {
			throw new SyntaxError("invalid type argument");
		}
		this.flags = (this.flags & ~TokenType.ANY_TYPE) | (type & TokenType.ANY_TYPE); // Clear existing type bits, then set new ones.
		// parse integer keys
		if (this.flags & TokenType.IMPLICIT_INTEGER) {
			this.name = Token._parseInteger(this.name, this.flags);
		}
	}

	public *extract(json: any, flags: ExtractableFlags = ExtractableFlags.NONE): Generator<Value> {
		if (!(this.flags & TokenType.DIMENSION)) {
			throw new SyntaxError("Cannot extract from a non-dimension token");
		}
		if ((flags & ExtractableFlags.ANONYMOUS) || !this.anonymous) {
			yield new Value(this, json);
		}
	}
}

// Value class (modified to use Token)
export class Value {
	public readonly dimension: Token;
	public readonly value: any;

	constructor(dimension: Token, value: any) {
		this.dimension = dimension;
		this.value = value;
	}

	public get name(): string | number | null {
		return this.dimension.name;
	}

	public get anonymous(): boolean {
		return this.dimension.anonymous;
	}

	public toString(): string {
		return `${this.dimension.name}=${this.value}`;
	}
}

export class Pair {
	public readonly key: Token;
	public readonly value: Extractable;

	constructor(key: Token, value: Extractable) {
		this.key = key;
		this.value = value;
	}

	public equals(other: any): boolean {
		return other instanceof Pair && this.key.equals(other.key) && this.value.equals(other.value);
	}

	public toString(): string {
		return `${this.key.toString()} → ${this.value.toString()}`;
	}
}

export abstract class Nesting extends Extractable {
	protected constant_pairs: Pair[] = [];
	protected dimension_pairs: Pair[] = [];

	constructor() {
		super();
	}

	public get length(): number {
		return this.constant_pairs.length + this.dimension_pairs.length;
	}

	public equals(other: any): boolean {
		if (!(other instanceof (this as any).constructor)) {
			return false;
		}

		// Compare constant_pairs
		if (this.constant_pairs.length !== other.constant_pairs.length) {
			return false;
		}
		for (let i = 0; i < this.constant_pairs.length; i++) {
			if (!this.constant_pairs[i].equals(other.constant_pairs[i])) {
				return false;
			}
		}

		// Compare dimension_pairs
		if (this.dimension_pairs.length !== other.dimension_pairs.length) {
			return false;
		}
		for (let i = 0; i < this.dimension_pairs.length; i++) {
			if (!this.dimension_pairs[i].equals(other.dimension_pairs[i])) {
				return false;
			}
		}
		return true;
	}

	public toString(): string {
		return `${this.constructor.name}(${this.length})`;
	}

	public add(key: Token, value: Extractable): Nesting {
		if (value instanceof Token && !(value.flags & TokenType.DIMENSION)) {
			throw new SyntaxError("Leaf value must be a dimension variable");
		}
		const pair = new Pair(key, value);
		if (key.flags & TokenType.DIMENSION) {
			this.dimension_pairs.push(pair);
		} else {
			this.constant_pairs.push(pair);
		}
		return this;
	}

	public close(): void {
		if (!this.length) {
			throw new SyntaxError("Nested structure cannot be empty");
		}
	}

	public abstract has(obj: any, key: string | number): boolean;

	public abstract iter(obj: any): Generator<[string | number, any]>;

	public *extract(json: any, flags: ExtractableFlags = ExtractableFlags.NONE): Generator<Value | ExtractableStack> {
		for (const pair of this.constant_pairs) {
			if (this.has(json, pair.key.name!)) {
				const child = json[pair.key.name!];
				yield* pair.value.extract(child);
			}
		}

		const stack = (flags & ExtractableFlags.STACK) !== 0;
		if (this.dimension_pairs.length > 0) {
			for (const [key, value] of this.iter(json)) {
				for (const pair of this.dimension_pairs) {
					yield* pair.key.extract(key, flags);
					if (stack) {
						yield ExtractableStack.PUSH;
					}
					yield* pair.value.extract(value, flags);
					if (stack) {
						yield ExtractableStack.POP;
					}
				}
			}
		}
	}

	public *extractRows(json: any): Generator<{ [key: string]: any }> {
		const stack: (Value | undefined)[][] = [[]];
		let row: { [key: string]: any } = {};
		let last: Value | undefined = undefined;

		for (const valueOrStack of this.extract(json, ExtractableFlags.STACK | ExtractableFlags.ANONYMOUS)) {
			if (valueOrStack === ExtractableStack.PUSH) {
				if (last === undefined) {
					throw new Error("stack push should always occur after yielding a Value");
				}
				stack[stack.length - 1].pop();
				stack.push([last]);
				last = undefined;
			} else if (valueOrStack === ExtractableStack.POP) {
				if (last !== undefined) {
					yield { ...row };
					last = undefined;
				}

				const poppedStack = stack.pop();
				if (poppedStack) {
					for (const nested_value of poppedStack) {
						if (nested_value && !nested_value.anonymous) {
							delete row[nested_value.name as string];
						}
					}
				}

			} else { // It's a Value
				last = valueOrStack;
				stack[stack.length - 1].push(last);
				if (!last.anonymous) {
					row[last.name as string] = last.value;
				}
			}
		}

		if (last !== undefined) {
			yield { ...row };
		}
	}
}

export class ObjectNesting extends Nesting {
	public has(obj: any, key: string): boolean {
		return typeof obj === 'object' && obj !== null && obj.hasOwnProperty(key);
	}

	public *iter(obj: { [key: string]: any }): Generator<[string, any]> {
		if (typeof obj === 'object' && obj !== null) {
			for (const key in obj) {
				if (obj.hasOwnProperty(key)) {
					yield [key, obj[key]];
				}
			}
		}
	}
}

export class ArrayNesting extends Nesting {
	public has(arr: any[], key: number): boolean {
		return Array.isArray(arr) && key >= 0 && key < arr.length;
	}

	public *iter(arr: any[]): Generator<[number, any]> {
		if (Array.isArray(arr)) {
			for (let i = 0; i < arr.length; i++) {
				yield [i, arr[i]];
			}
		}
	}

	public addImplicit(value: Extractable): ArrayNesting {
		this.add(new Token(this.length, TokenType.IMPLICIT_INTEGER), value);
		return this;
	}
}

// Simple logger for now, matching Python's `log.error` output style somewhat.
const log = {
	error: (message: string, ...args: any[]) => {
		// console.error(`ERROR: ${message}`, ...args); // Temporarily disabled for cleaner test output
	}
};

export class Parser {
	public syntax: string;
	public token: Token | null = null;
	private consumer: Generator<string | undefined>;
	private repeat: boolean = false;
	private char: number = 0;
	private col: number = 0;
	private line: number = 1;

	constructor(syntax: string) {
		this.syntax = syntax;
		this.consumer = this.consume();
	}

	public parse(): Nesting {
		try {
			const res = this.parseRoot();
			if (res instanceof Token) {
				throw new SyntaxError("Expected value after key");
			}
			if (this.next() !== undefined) { // Python's next() returns None, JS generator returns undefined
				throw new SyntaxError("Unexpected character after end of syntax");
			}
			return res as Nesting;
		} catch (e: any) {
			// Re-throw the original SyntaxError for easier debugging
			if (e instanceof SyntaxError) {
				// Optionally log the error details, but re-throw the original error without wrapping
				// const before = this.syntax.substring(0, this.char - 1);
				// let after = this.syntax.substring(this.char - 1, this.char + 20);
				// const newlineIndex = after.indexOf('\n');
				// if (newlineIndex !== -1) {
				// 	after = after.substring(0, Math.max(1, newlineIndex));
				// }
				// log.error(
				// 	`Invalid JSON structure series syntax: line #${this.line}, col #${this.col}, char #${this.char}\n` +
				// 	`${before}${after}\n` +
				// 	`${e.message}`
				// );
				throw e; // Re-throw the original error
			}
			throw e; // Re-throw other errors
		}
	}

	private *consume(): Generator<string | undefined> {
		let escape: boolean = false;
		for (const c of this.syntax) {
			this.char++;
			if (c === '\n') {
				this.line++;
				this.col = 0;
			} else {
				this.col++;
			}

			if (escape) {
				yield '\' + c;
				escape = false;
			} else if (c === '\\') {
				escape = true;
			} else if (/\\s/.test(c)) { // c.isspace()
				continue;
			} else {
				while (true) {
					yield c;
					if (!this.repeat) {
						break;
					}
					this.repeat = false;
				}
			}
		}
		if (escape) {
			throw new SyntaxError("Backslash missing subsequent escaped character");
		}
		return undefined; // Explicitly return undefined at the end of the generator
	}

	public next(): string | undefined { // Changed to public for testing
		const result = this.consumer.next();
		return result.value;
	}

	public backtrack(): void { // Changed to public for testing
		this.repeat = true;
	}

	private parseToken(include: string | null, type: TokenType): void {
		const builder: string[] = [];
		if (include !== null) {
			builder.push(include);
		}
		while (true) {
			const c = this.next();
			if (c === undefined) {
				break;
			}
			if (". ,:{}[]".includes(c)) { // Python: ". ,:{}[]" includes '.'
				this.backtrack();
				break;
			}
			builder.push(c);
		}
		this.token = Token.fromBuilder(builder, type);
	}

	private parseRoot(): Extractable {
		const c = this.next();
		if (c === undefined || ". ,:}]”.includes(c)) {
			throw new SyntaxError("Expected value");
		}
		if (c === '[') {
			return this.parseArray();
		}
		if (c === '{') {
			return this.parseObject();
		}
		this.parseToken(c, TokenType.STRING | TokenType.EXPLICIT_INTEGER);
		return this.parseShortcut();
	}

	private parseArray(): ArrayNesting {
		const nesting = new ArrayNesting();
		let state = 0;
		while (true) {
			const c = this.next();
			// 0: look for array key/idx or value
			if (state === 0) {
				if (c === ']') break;
				if (c === undefined || ". ,:} ".includes(c)) {
					throw new SyntaxError("Expected array key or value");
				}
				if (c === '[') {
					nesting.addImplicit(this.parseArray());
					state = 1;
				} else if (c === '{') {
					nesting.addImplicit(this.parseObject());
					state = 1;
				} else {
					this.parseToken(c, TokenType.ANY_TYPE);
					state = 2;
				}

			} else if (state === 1) { // 1: look for array separator or end of array
				if (c === ']') break;
				if (c !== ',') {
					throw new SyntaxError("Expected comma or end of array");
				}
				state = 0;

			} else if (state === 2) { // 2: look for value pair to go with token, or interpret token as value itself
				if (c === undefined) {
					throw new SyntaxError("Unclosed array");
				}
				if (c === '}') {
					throw new SyntaxError("Unexpected closing brace inside array");
				}
				if (c === ']' || c === ',') {
					if (this.token?.finalized) { // Use optional chaining
						throw new SyntaxError("Missing value after explicit integer shortcut");
					}
					if (this.token) {
						this.token.finalizeType(TokenType.STRING);
						nesting.addImplicit(this.token);
					}
					if (c === ']') break;
					state = 0;
				} else if (c === ':') {
					if (this.token?.finalized) {
						throw new SyntaxError("Do not use # for integer keys inside arrays");
					}
					if (this.token) {
						this.token.finalizeType(TokenType.INTEGER);
						nesting.add(this.token, this.parseRoot());
					}
					state = 1;
				} else { // remaining characters are one of {[.
					if (!this.token?.finalized) {
						this.token?.finalizeType(TokenType.STRING);
					}
					this.backtrack();
					nesting.addImplicit(this.parseShortcut());
					state = 1;
				}
			}
		}
		if (!nesting.length) {
			throw new SyntaxError("Empty array");
		}
		return nesting;
	}

	private parseObject(): ObjectNesting {
		const nesting = new ObjectNesting();
		let state = 0;
		while (true) {
			const c = this.next();
			// 0: look for object key
			if (state === 0) {
				if (c === '}') break;
				if (c === undefined || ". ,:[]{{".includes(c)) { // Python: ". ,:[]{"
					throw new SyntaxError("Expected object key");
				}
				this.parseToken(c, TokenType.STRING);
				state = 1;

			} else if (state === 1) { // 1: look for colon
				if (c !== ':') {
					throw new SyntaxError("Expected colon");
				}
				if (this.token) {
					nesting.add(this.token, this.parseRoot());
				}
				state = 2;

			} else if (state === 2) { // 2: look for comma or end of object
				if (c === '}') break;
				if (c !== ',') {
					throw new SyntaxError("Expected comma or end of object");
				}
				state = 0;
			}
		}
		if (!nesting.length) {
			throw new SyntaxError("Empty object");
		}
		return nesting;
	}

	private parseShortcut(): Extractable {
		// Expects a token to have been previously parsed, and its type finalized to be one of STRING or EXPLICIT_INTEGER
		const isArray = (this.token!.flags & TokenType.EXPLICIT_INTEGER) !== 0; // ! asserts token is not null
		const c = this.next();

		if (c === undefined || ",:}]".includes(c)) {
			if (isArray) {
				throw new SyntaxError("Missing value after explicit integer shortcut");
			}
			this.backtrack();
			return this.token!; // ! asserts token is not null
		}

		const nesting = isArray ? new ArrayNesting() : new ObjectNesting();
		if (c === '{') {
			nesting.add(this.token!, this.parseObject());
		} else if (c === '[') {
			nesting.add(this.token!, this.parseArray());
		} else { // remaining character is '.'
			const key = this.token!;
			this.parseToken(null, TokenType.STRING | TokenType.EXPLICIT_INTEGER);
			nesting.add(key, this.parseShortcut());
		}
		return nesting;
	}
}

export function parseSeriesSyntax(syntax: string): Nesting {
	return new Parser(syntax).parse();
}
