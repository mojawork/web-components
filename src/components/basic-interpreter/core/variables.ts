import { basicError } from './errors';
import { Value, VarType, varTypeOf, toInt16 } from './values';

/**
 * Variable storage with authentic C64 rules:
 * only the first two characters of a name are significant (VALUE ≡ VA),
 * %/$ suffixes create distinct variables (A, A%, A$ coexist),
 * scalars and arrays live in separate namespaces (A and A() coexist),
 * arrays auto-DIM to 11 elements per dimension on first access,
 * strings are limited to 255 characters, integers to -32768..32767.
 */

interface BasicArray {
  dims: number[]; // max index per dimension (DIM A(10) → [10] → 11 slots)
  data: Value[];
}

interface FnDef {
  param: string; // normalized parameter name
  /** Token stream of the body expression, re-evaluated per call. */
  body: unknown;
}

export class Variables {
  private scalars = new Map<string, Value>();
  private arrays = new Map<string, BasicArray>();
  private fns = new Map<string, FnDef>();

  /** First two significant characters + type suffix. */
  normalize(name: string): string {
    const upper = name.toUpperCase();
    const suffix = upper.endsWith('$') || upper.endsWith('%') ? upper[upper.length - 1] : '';
    const bare = suffix ? upper.slice(0, -1) : upper;
    return bare.slice(0, 2) + suffix;
  }

  private defaultFor(type: VarType): Value {
    return type === 'string' ? '' : 0;
  }

  /** Coerce + validate a value for the variable type; throws TYPE MISMATCH etc. */
  private conform(name: string, value: Value, line?: number): Value {
    const type = varTypeOf(name);
    if (type === 'string') {
      if (typeof value !== 'string') throw basicError('TYPE MISMATCH', line);
      if (value.length > 255) throw basicError('STRING TOO LONG', line);
      return value;
    }
    if (typeof value !== 'number') throw basicError('TYPE MISMATCH', line);
    if (type === 'int') return toInt16(value, line);
    return value;
  }

  get(name: string): Value {
    const key = this.normalize(name);
    return this.scalars.get(key) ?? this.defaultFor(varTypeOf(key));
  }

  set(name: string, value: Value, line?: number): void {
    const key = this.normalize(name);
    this.scalars.set(key, this.conform(key, value, line));
  }

  dim(name: string, dims: number[], line?: number): void {
    const key = this.normalize(name);
    if (this.arrays.has(key)) throw basicError("REDIM'D ARRAY", line);
    this.createArray(key, dims, line);
  }

  private createArray(key: string, dims: number[], line?: number): void {
    let size = 1;
    for (const d of dims) {
      if (d < 0) throw basicError('ILLEGAL QUANTITY', line);
      size *= d + 1;
      if (size > 65536) throw basicError('OUT OF MEMORY', line);
    }
    const fill = this.defaultFor(varTypeOf(key));
    this.arrays.set(key, { dims: [...dims], data: new Array<Value>(size).fill(fill) });
  }

  private arrayIndex(key: string, indices: number[], line?: number): { arr: BasicArray; offset: number } {
    let arr = this.arrays.get(key);
    if (!arr) {
      // Auto-DIM to 10 per dimension on first access (11 slots each).
      this.createArray(key, indices.map(() => 10), line);
      arr = this.arrays.get(key)!;
    }
    if (indices.length !== arr.dims.length) throw basicError('BAD SUBSCRIPT', line);
    let offset = 0;
    for (let d = 0; d < indices.length; d++) {
      const idx = Math.floor(indices[d]);
      if (idx < 0) throw basicError('ILLEGAL QUANTITY', line);
      if (idx > arr.dims[d]) throw basicError('BAD SUBSCRIPT', line);
      offset = offset * (arr.dims[d] + 1) + idx;
    }
    return { arr, offset };
  }

  getArray(name: string, indices: number[], line?: number): Value {
    const { arr, offset } = this.arrayIndex(this.normalize(name), indices, line);
    return arr.data[offset];
  }

  setArray(name: string, indices: number[], value: Value, line?: number): void {
    const key = this.normalize(name);
    const { arr, offset } = this.arrayIndex(key, indices, line);
    arr.data[offset] = this.conform(key, value, line);
  }

  defineFn(name: string, param: string, body: unknown): void {
    this.fns.set(this.normalize(name), { param: this.normalize(param), body });
  }

  lookupFn(name: string, line?: number): FnDef {
    const fn = this.fns.get(this.normalize(name));
    if (!fn) throw basicError("UNDEF'D FUNCTION", line);
    return fn;
  }

  /** CLR: wipe all variables, arrays and function definitions. */
  clear(): void {
    this.scalars.clear();
    this.arrays.clear();
    this.fns.clear();
  }
}
