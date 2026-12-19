// Safe arithmetic evaluator for the agent's `calculate` tool. No eval():
// tokenise -> shunting-yard -> RPN. Supports + - * / ^, parentheses, unary minus,
// numbers, variables and the functions sum, avg, min, max, abs, round.

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string } | { t: "(" } | { t: ")" } | { t: "," };

const FUNCS: Record<string, (...a: number[]) => number> = {
  sum: (...a) => a.reduce((s, x) => s + x, 0),
  avg: (...a) => a.reduce((s, x) => s + x, 0) / a.length,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d,
};

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = src.slice(i).match(/^\d+(\.\d+)?([eE][-+]?\d+)?/);
    if (num) { out.push({ t: "num", v: parseFloat(num[0]) }); i += num[0].length; continue; }
    const id = src.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
    if ("+-*/^".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    if (c === "(") { out.push({ t: "(" }); i++; continue; }
    if (c === ")") { out.push({ t: ")" }); i++; continue; }
    if (c === ",") { out.push({ t: "," }); i++; continue; }
    throw new Error(`Unexpected character "${c}" at position ${i}`);
  }
  return out;
}

const PREC: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2, "u-": 3, "^": 4 };
const RIGHT = new Set(["^", "u-"]);

type Rpn = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string } | { t: "fn"; v: string; argc: number };

function toRpn(tokens: Tok[]): Rpn[] {
  const out: Rpn[] = [];
  const stack: ({ t: "op"; v: string } | { t: "(" } | { t: "fn"; v: string; argc: number })[] = [];
  let prev: Tok | null = null;
  for (let k = 0; k < tokens.length; k++) {
    const tok = tokens[k];
    if (tok.t === "num") out.push(tok);
    else if (tok.t === "id") {
      if (tokens[k + 1]?.t === "(") {
        if (!FUNCS[tok.v]) throw new Error(`Unknown function "${tok.v}"`);
        stack.push({ t: "fn", v: tok.v, argc: 1 });
      } else out.push(tok);
    } else if (tok.t === "op") {
      const unary = tok.v === "-" && (prev === null || prev.t === "op" || prev.t === "(" || prev.t === ",");
      const op = unary ? "u-" : tok.v;
      if (tok.v === "+" && (prev === null || prev.t === "op" || prev.t === "(" || prev.t === ",")) { prev = tok; continue; }
      while (stack.length) {
        const top = stack[stack.length - 1];
        if (top.t !== "op") break;
        if (PREC[top.v] > PREC[op] || (PREC[top.v] === PREC[op] && !RIGHT.has(op))) out.push(stack.pop() as Rpn);
        else break;
      }
      stack.push({ t: "op", v: op });
    } else if (tok.t === "(") stack.push(tok);
    else if (tok.t === ",") {
      while (stack.length && stack[stack.length - 1].t !== "(") out.push(stack.pop() as Rpn);
      const fn = stack[stack.length - 2];
      if (!fn || fn.t !== "fn") throw new Error("Comma outside a function call");
      fn.argc++;
    } else if (tok.t === ")") {
      while (stack.length && stack[stack.length - 1].t !== "(") out.push(stack.pop() as Rpn);
      if (!stack.length) throw new Error("Mismatched parentheses");
      stack.pop();
      if (stack.length && stack[stack.length - 1].t === "fn") out.push(stack.pop() as Rpn);
    }
    prev = tok;
  }
  while (stack.length) {
    const top = stack.pop()!;
    if (top.t === "(") throw new Error("Mismatched parentheses");
    out.push(top as Rpn);
  }
  return out;
}

export function evaluate(expr: string, vars: Record<string, number>): number {
  const st: number[] = [];
  for (const tok of toRpn(tokenize(expr))) {
    if (tok.t === "num") st.push(tok.v);
    else if (tok.t === "id") {
      if (!(tok.v in vars)) throw new Error(`Variable "${tok.v}" is not defined`);
      st.push(vars[tok.v]);
    } else if (tok.t === "fn") {
      if (st.length < tok.argc) throw new Error(`Not enough arguments for ${tok.v}`);
      const args = st.splice(st.length - tok.argc, tok.argc);
      st.push(FUNCS[tok.v](...args));
    } else if (tok.v === "u-") {
      if (!st.length) throw new Error("Malformed expression");
      st.push(-st.pop()!);
    } else {
      if (st.length < 2) throw new Error("Malformed expression");
      const b = st.pop()!;
      const a = st.pop()!;
      st.push(tok.v === "+" ? a + b : tok.v === "-" ? a - b : tok.v === "*" ? a * b : tok.v === "/" ? a / b : a ** b);
    }
  }
  if (st.length !== 1) throw new Error("Malformed expression");
  return st[0];
}
