import { describe, expect, it } from 'vitest';
import {
  envelopeLanguageOf, recognizeAssertions, recognizeFailureStrings, unsupportedCodeLanguageOf,
  type RecognizedAssertions, type RecognizedFailureStrings,
} from './invariants-and-failures-recognize.js';

// syzygy-5dhm.117 (R23 S2): recognizers assertion-call v1 and failure-string v1.
// Golden fixtures per language measuring both recall and precision; every expected row is a literal written from the fixture.

const assertions = (r: RecognizedAssertions) => {
  if (!r.ok) throw new Error(`expected a reading, got ${r.parseFault}`);
  return r.assertions.map((a) => [a.call, a.matchRule, a.line, a.quote]);
};
const failures = (r: RecognizedFailureStrings) => {
  if (!r.ok) throw new Error(`expected a reading, got ${r.parseFault}`);
  return r.failures.map((f) => [f.kind, f.call, f.message, f.line, f.quote]);
};

describe('assertion-call & failure-string v1: language classification', () => {
  it('classifies all nine supported languages by extension and refuses bare extensions', () => {
    expect([
      'a.py', 'web/x.mts', 'cmd/m.go', 'J.java', 'src/server.c', 'src/server.h', 'lib/a.cpp',
      'src/lib.rs', 'app/Main.kt', 'build.kts', 'Sources/App.swift', 'App/Program.cs',
    ].map(envelopeLanguageOf)).toEqual([
      'python', 'javascript', 'go', 'java', 'c', 'c', 'c',
      'rust', 'kotlin', 'kotlin', 'swift', 'csharp',
    ]);
    for (const p of ['.py', '.rs', '.cs', 'README.md', 'values.yaml', 'Cargo.toml', 'lib/app.rb']) {
      expect(envelopeLanguageOf(p), p).toBeUndefined();
    }
  });

  it('reports recognized code languages without a call-name list, and ignores non-code formats', () => {
    expect(['lib/app.rb', 'src/main.zig', 'ext/run.php', 'mod/a.lua', 'lib/x.ex', 'app/Main.hs', 'scripts/run.sh', 'lib/A.RB'].map(unsupportedCodeLanguageOf))
      .toEqual(['Ruby', 'Zig', 'PHP', 'Lua', 'Elixir', 'Haskell', 'Shell', 'Ruby']);
    for (const p of ['a.py', 'src/lib.rs', '.rb', 'README.md', 'data.json', 'config.yaml', 'notes.txt', 'schema.sql', 'style.css', 'noext']) {
      expect(unsupportedCodeLanguageOf(p), p).toBeUndefined();
    }
  });
});

describe('assertion-call v1: golden fixtures per language (recall + precision)', () => {
  it('reads Python assert statements and invariant() calls, ignoring comments, strings, defs and unlisted calls', () => {
    const text = [
      'def check_state(x):',
      '    assert x > 0',
      '    assert (x != 1), "must not be 1"',
      '    invariant(x < 100)',
      '    # assert x == 0',
      '    doc = """assert x == 2"""',
      '    self.assertEqual(x, 1)',
      '    obj.assert(x)',
      '    custom_assert(x)',
      'def invariant(cond):',
      '    pass',
    ].join('\n');
    expect(assertions(recognizeAssertions(text, 'python'))).toEqual([
      ['assert', 'closed-list', 2, 'assert x > 0'],
      ['assert', 'closed-list', 3, 'assert (x != 1), "must not be 1"'],
      ['invariant', 'closed-list', 4, 'invariant(x < 100)'],
    ]);
  });

  it('reads JavaScript/TypeScript closed-list assertion calls and rejects comments, strings, templates and unlisted names', () => {
    const text = [
      'function invariant(cond: boolean) {}',
      'assert(ready);',
      'invariant(count > 0);',
      'console.assert(ok, "bad");',
      'assert.ok(val);',
      'assert.strictEqual(a, b);',
      'assert.deepStrictEqual(x, y);',
      '// assert(commented);',
      'const s = "assert(inString)";',
      'const t = `${assert(inTemplate)}`;',
      'myAssert(x);',
      'checkBounds(x);',
      'foo_assert.ok(x);',
    ].join('\n');
    expect(assertions(recognizeAssertions(text, 'javascript'))).toEqual([
      ['assert', 'closed-list', 2, 'assert(ready);'],
      ['invariant', 'closed-list', 3, 'invariant(count > 0);'],
      ['console.assert', 'closed-list', 4, 'console.assert(ok, "bad");'],
      ['assert.ok', 'closed-list', 5, 'assert.ok(val);'],
      ['assert.strictEqual', 'closed-list', 6, 'assert.strictEqual(a, b);'],
      ['assert.deepStrictEqual', 'closed-list', 7, 'assert.deepStrictEqual(x, y);'],
    ]);
  });

  it('reads Go closed-list assertions and ignores funcs, raw strings, comments and unlisted calls', () => {
    const text = [
      'func assert(cond bool) {}',
      'func run(x int) {',
      '\tassert(x > 0)',
      '\tinvariant(x < 10)',
      '\t// assert(false)',
      '\t_ = `assert(false)`',
      '\trequireEqual(x, 1)',
      '\tobj.assert(x)',
      '}',
    ].join('\n');
    expect(assertions(recognizeAssertions(text, 'go'))).toEqual([
      ['assert', 'closed-list', 3, 'assert(x > 0)'],
      ['invariant', 'closed-list', 4, 'invariant(x < 10)'],
    ]);
  });

  it('reads Java assert statements, invariant and Guava/JDK preconditions, rejecting unlisted calls and text blocks', () => {
    const text = [
      'class Store {',
      '  void put(Object k) {',
      '    assert k != null : "null key";',
      '    Objects.requireNonNull(k);',
      '    Preconditions.checkState(ready);',
      '    Preconditions.checkArgument(size > 0);',
      '    invariant(open);',
      '    /* assert false; */',
      '    String doc = """',
      '      assert false;',
      '    """;',
      '    validateKey(k);',
      '    myObjects.requireNonNull(k);',
      '  }',
      '}',
    ].join('\n');
    expect(assertions(recognizeAssertions(text, 'java'))).toEqual([
      ['assert', 'closed-list', 3, 'assert k != null : "null key";'],
      ['Objects.requireNonNull', 'closed-list', 4, 'Objects.requireNonNull(k);'],
      ['Preconditions.checkState', 'closed-list', 5, 'Preconditions.checkState(ready);'],
      ['Preconditions.checkArgument', 'closed-list', 6, 'Preconditions.checkArgument(size > 0);'],
      ['invariant', 'closed-list', 7, 'invariant(open);'],
    ]);
  });

  it('reads C/C++ closed-list assertions and *assert* project macros while skipping #define, declarations and non-assert calls', () => {
    const text = [
      '#define serverAssert(_e) ((_e)?(void)0 : \\',
      '    (_serverAssert(#_e, __FILE__, __LINE__)))',
      'void _serverAssert(const char *estr, const char *file, int line);',
      'char *my_assert(int x);',
      'static_assert(sizeof(int) == 4, "32-bit int");',
      'void handle(client *c) {',
      '  assert(c != NULL);',
      '  invariant(c->fd >= 0);',
      '  serverAssert(c->argc >= 2);',
      '  serverAssertWithInfo(c, o, o != NULL);',
      '  /* serverAssert(0); */',
      '  const char *s = "serverAssert(0)";',
      '  obj->serverAssert(1);',
      '  validateClient(c);',
      '}',
    ].join('\n');
    expect(assertions(recognizeAssertions(text, 'c'))).toEqual([
      ['static_assert', 'closed-list', 5, 'static_assert(sizeof(int) == 4, "32-bit int");'],
      ['assert', 'closed-list', 7, 'assert(c != NULL);'],
      ['invariant', 'closed-list', 8, 'invariant(c->fd >= 0);'],
      ['serverAssert', 'assert-name-pattern', 9, 'serverAssert(c->argc >= 2);'],
      ['serverAssertWithInfo', 'assert-name-pattern', 10, 'serverAssertWithInfo(c, o, o != NULL);'],
    ]);
  });

  it('reads Rust assertion macros cleanly alongside lifetimes, escaped chars, raw strings and nested comments', () => {
    const text = [
      "fn check<'a>(s: &'a str) -> char {",
      "  let q = '\\'';",
      '  assert!(!s.is_empty());',
      '  debug_assert!(s.len() < 1024);',
      '  debug_assert_eq!(s.as_bytes()[0], b\'a\');',
      '  assert_ne!(q, \'x\');',
      '  /* outer /* inner */ debug_assert!(false); */',
      '  let raw = r#"assert!(false)"#;',
      '  custom_assert!(true);',
      '  my_debug_assert!(true);',
      '  q',
      '}',
    ].join('\n');
    expect(assertions(recognizeAssertions(text, 'rust'))).toEqual([
      ['assert!', 'closed-list', 3, 'assert!(!s.is_empty());'],
      ['debug_assert!', 'closed-list', 4, 'debug_assert!(s.len() < 1024);'],
      ['debug_assert_eq!', 'closed-list', 5, "debug_assert_eq!(s.as_bytes()[0], b'a');"],
      ['assert_ne!', 'closed-list', 6, "assert_ne!(q, 'x');"],
    ]);
  });

  it('reads Kotlin require/check/assert/invariant calls while rejecting member calls, fun defs, nested comments and raw strings', () => {
    const text = [
      'fun require(x: Boolean) {}',
      'fun open(port: Int, host: String?) {',
      '  require(port > 0) { "port must be positive" }',
      '  requireNotNull(host)',
      '  check(port < 65536)',
      '  assert(port != 22)',
      '  invariant(port != 0)',
      '  obj.require(port > 0)',
      '  obj.check(port > 0)',
      '  /* outer /* inner */ require(false) */',
      '  val s = """require(false)"""',
      '  verifyPort(port)',
      '}',
    ].join('\n');
    expect(assertions(recognizeAssertions(text, 'kotlin'))).toEqual([
      ['require', 'closed-list', 3, 'require(port > 0) { "port must be positive" }'],
      ['requireNotNull', 'closed-list', 4, 'requireNotNull(host)'],
      ['check', 'closed-list', 5, 'check(port < 65536)'],
      ['assert', 'closed-list', 6, 'assert(port != 22)'],
      ['invariant', 'closed-list', 7, 'invariant(port != 0)'],
    ]);
  });

  it('reads Swift precondition/assert/invariant calls while ignoring func defs, nested comments and unlisted calls', () => {
    const text = [
      'func precondition(_ cond: Bool) {}',
      'func start(n: Int) {',
      '  precondition(n > 0, "positive")',
      '  assert(n < 100)',
      '  preconditionFailure("unreachable")',
      '  assertionFailure("unexpected")',
      '  invariant(n != 13)',
      '  /* outer /* inner */ precondition(false) */',
      '  let text = "precondition(false)"',
      '  checkLimit(n)',
      '}',
    ].join('\n');
    expect(assertions(recognizeAssertions(text, 'swift'))).toEqual([
      ['precondition', 'closed-list', 3, 'precondition(n > 0, "positive")'],
      ['assert', 'closed-list', 4, 'assert(n < 100)'],
      ['preconditionFailure', 'closed-list', 5, 'preconditionFailure("unreachable")'],
      ['assertionFailure', 'closed-list', 6, 'assertionFailure("unexpected")'],
      ['invariant', 'closed-list', 7, 'invariant(n != 13)'],
    ]);
  });

  it('reads C# Debug.Assert, Trace.Assert and Contract calls while ignoring verbatim/interpolated strings and unlisted names', () => {
    const text = [
      'class Engine {',
      '  void Run(int n) {',
      '    Debug.Assert(n > 0);',
      '    System.Diagnostics.Debug.Assert(n < 100);',
      '    Trace.Assert(n != 0);',
      '    Contract.Requires(n > 0);',
      '    invariant(n != 7);',
      '    var v = @"Debug.Assert(false)";',
      '    var s = $"Debug.Assert({n})";',
      '    MyDebug.Assert(false);',
      '    Validate(n);',
      '  }',
      '}',
    ].join('\n');
    expect(assertions(recognizeAssertions(text, 'csharp'))).toEqual([
      ['Debug.Assert', 'closed-list', 3, 'Debug.Assert(n > 0);'],
      ['Debug.Assert', 'closed-list', 4, 'System.Diagnostics.Debug.Assert(n < 100);'],
      ['Trace.Assert', 'closed-list', 5, 'Trace.Assert(n != 0);'],
      ['Contract.Requires', 'closed-list', 6, 'Contract.Requires(n > 0);'],
      ['invariant', 'closed-list', 7, 'invariant(n != 7);'],
    ]);
  });

  it('handles CR/LF/CRLF, strips BOM on line 1, and reports unterminated syntax across scanners', () => {
    expect(assertions(recognizeAssertions('\uFEFFassert a > 0\rassert b > 0\r\nassert c > 0\n', 'python'))).toEqual([
      ['assert', 'closed-list', 1, 'assert a > 0'],
      ['assert', 'closed-list', 2, 'assert b > 0'],
      ['assert', 'closed-list', 3, 'assert c > 0'],
    ]);
    expect(recognizeAssertions('/* unterminated', 'rust')).toEqual({ ok: false, parseFault: 'unterminated' });
    expect(recognizeAssertions('let s = r#"open', 'rust')).toEqual({ ok: false, parseFault: 'unterminated' });
    expect(recognizeAssertions('val s = """open', 'kotlin')).toEqual({ ok: false, parseFault: 'unterminated' });
    expect(recognizeAssertions('let s = "open\n', 'swift')).toEqual({ ok: false, parseFault: 'unterminated' });
    expect(recognizeAssertions('var s = @"open', 'csharp')).toEqual({ ok: false, parseFault: 'unterminated' });
    expect(recognizeFailureStrings('/* open', 'c')).toEqual({ ok: false, parseFault: 'unterminated' });
  });
});

describe('failure-string v1: golden fixtures per language (recall + precision)', () => {
  it('reads Python errors, panic exits, error/warn logs and error enums, skipping f-strings, info logs and non-error enums', () => {
    const text = [
      'class AuthError(Enum):',
      '    EXPIRED = "token expired"',
      '    REVOKED = 2',
      'class Color(Enum):',
      '    RED = "red"',
      'def handle(x, msg):',
      '    raise ValueError("negative timeout")',
      '    raise ValueError(f"bad {x}")',
      '    raise ValueError(msg)',
      '    raise CustomAppError("unlisted call")',
      '    logger.error("connection dropped")',
      '    logger.info("request complete")',
      '    logging.warning("retry budget low")',
      '    sys.exit("fatal config error")',
      '    # logger.error("in comment")',
      '    note = "fatal error not in call"',
    ].join('\n');
    expect(failures(recognizeFailureStrings(text, 'python'))).toEqual([
      ['error-enum', 'AuthError', 'EXPIRED: token expired', 2, 'EXPIRED = "token expired"'],
      ['error-enum', 'AuthError', 'REVOKED', 3, 'REVOKED = 2'],
      ['error', 'ValueError', 'negative timeout', 7, 'raise ValueError("negative timeout")'],
      ['log', 'logger.error', 'connection dropped', 11, 'logger.error("connection dropped")'],
      ['log', 'logging.warning', 'retry budget low', 13, 'logging.warning("retry budget low")'],
      ['panic', 'sys.exit', 'fatal config error', 14, 'sys.exit("fatal config error")'],
    ]);
  });

  it('reads JavaScript/TypeScript errors, panics, error/warn logs and TS error enums with strict precision', () => {
    const text = [
      'export enum ParseErrorCode {',
      '  UnexpectedEof = "unexpected end of input",',
      '  InvalidHeader = 2,',
      '}',
      'enum Terrain { Hill = "hill" }',
      'function run(msg: string) {',
      '  throw new Error("bad \\"key\\"");',
      '  throw new TypeError(msg);',
      '  throw new Error(`bad ${msg}`);',
      '  throw new Error(lookup("nested-key"));',
      '  throw new CustomError("not in closed list");',
      '  assert.fail("invariant broken");',
      '  console.error("disk full", "ignored-second-arg");',
      '  console.warn("slow flush");',
      '  console.log("normal log");',
      '  logger.info("ignored info");',
      '  logger.error(',
      '    "multiline failure"',
      '  );',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(text, 'javascript'))).toEqual([
      ['error-enum', 'ParseErrorCode', 'UnexpectedEof: unexpected end of input', 2, 'UnexpectedEof = "unexpected end of input",'],
      ['error-enum', 'ParseErrorCode', 'InvalidHeader', 3, 'InvalidHeader = 2,'],
      ['error', 'Error', 'bad "key"', 7, 'throw new Error("bad \\"key\\"");'],
      ['panic', 'assert.fail', 'invariant broken', 12, 'assert.fail("invariant broken");'],
      ['log', 'console.error', 'disk full', 13, 'console.error("disk full", "ignored-second-arg");'],
      ['log', 'console.warn', 'slow flush', 14, 'console.warn("slow flush");'],
      ['log', 'logger.error', 'multiline failure', 18, '"multiline failure"'],
    ]);
  });

  it('reads Go errors.New, fmt.Errorf, panic/Fatal, slog/logger error+warn and typed error const blocks', () => {
    const text = [
      'const (',
      '\tErrNotFound ErrorCode = iota',
      '\tErrTimeout',
      ')',
      'const (',
      '\tStatusOK Status = iota',
      ')',
      'func work() error {',
      '\tslog.Error("flush failed", "unit", "store")',
      '\tslog.Info("started")',
      '\tpanic("corrupt index")',
      '\tlog.Fatalf("cannot bind %s", addr)',
      '\tcustomFail("outside list")',
      '\treturn errors.New("empty key")',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(text, 'go'))).toEqual([
      ['error-enum', 'ErrorCode', 'ErrNotFound', 2, 'ErrNotFound ErrorCode = iota'],
      ['error-enum', 'ErrorCode', 'ErrTimeout', 3, 'ErrTimeout'],
      ['log', 'slog.Error', 'flush failed', 9, 'slog.Error("flush failed", "unit", "store")'],
      ['panic', 'panic', 'corrupt index', 11, 'panic("corrupt index")'],
      ['panic', 'log.Fatalf', 'cannot bind %s', 12, 'log.Fatalf("cannot bind %s", addr)'],
      ['error', 'errors.New', 'empty key', 14, 'return errors.New("empty key")'],
    ]);
  });

  it('reads Java exceptions, AssertionError, error/warn logs and error enums stopping at enum method semicolon', () => {
    const text = [
      'public enum StorageError {',
      '  CORRUPT("corrupt block"),',
      '  FULL("disk full");',
      '  private final String msg, detail;',
      '  StorageError(String msg, String detail) { this.msg = msg; this.detail = detail; }',
      '}',
      'class Svc {',
      '  void go() {',
      '    logger.error("io timeout");',
      '    logger.info("ready");',
      '    throw new IllegalStateException("closed");',
      '    throw new AssertionError("bad state");',
      '    customWarn("outside list");',
      '  }',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(text, 'java'))).toEqual([
      ['error-enum', 'StorageError', 'CORRUPT: corrupt block', 2, 'CORRUPT("corrupt block"),'],
      ['error-enum', 'StorageError', 'FULL: disk full', 3, 'FULL("disk full");'],
      ['log', 'logger.error', 'io timeout', 9, 'logger.error("io timeout");'],
      ['error', 'IllegalStateException', 'closed', 11, 'throw new IllegalStateException("closed");'],
      ['panic', 'AssertionError', 'bad state', 12, 'throw new AssertionError("bad state");'],
    ]);
  });

  it('reads C/C++ serverPanic, errx, perror, log_warn and error-code enums (including typedef enum)', () => {
    const text = [
      'typedef enum {',
      '  ERR_NONE = 0,',
      '  ERR_OOM = 1,',
      '} StorageErrno;',
      'enum Color { COLOR_RED = 0 };',
      'void run(int fd) {',
      '  if (fd < 0) perror("open failed");',
      '  serverPanic("corrupt listpack");',
      '  errx(1, "invalid configuration");',
      '  log_warn("slow sync");',
      '  log_info("ignored");',
      '  custom_panic("outside list");',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(text, 'c'))).toEqual([
      ['error-enum', 'StorageErrno', 'ERR_NONE', 2, 'ERR_NONE = 0,'],
      ['error-enum', 'StorageErrno', 'ERR_OOM', 3, 'ERR_OOM = 1,'],
      ['error', 'perror', 'open failed', 7, 'if (fd < 0) perror("open failed");'],
      ['panic', 'serverPanic', 'corrupt listpack', 8, 'serverPanic("corrupt listpack");'],
      ['panic', 'errx', 'invalid configuration', 9, 'errx(1, "invalid configuration");'],
      ['log', 'log_warn', 'slow sync', 10, 'log_warn("slow sync");'],
    ]);
  });

  it('reads Rust Err/bail!/panic!/log::error! and error enums without double-matching qualified macros', () => {
    const text = [
      'pub enum IoErrorKind {',
      '  #[doc = "missing"]',
      '  NotFound,',
      '  TimedOut,',
      '}',
      'fn run<\'a>(x: &\'a str) {',
      '  log::error!("socket reset");',
      '  tracing::warn!("queue near limit");',
      '  tracing::info!("ignored info");',
      '  panic!("broken invariant");',
      '  bail!("invalid frame");',
      '  let _ = Err("empty input");',
      '  custom_fail!("outside list");',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(text, 'rust'))).toEqual([
      ['error-enum', 'IoErrorKind', 'NotFound', 3, 'NotFound,'],
      ['error-enum', 'IoErrorKind', 'TimedOut', 4, 'TimedOut,'],
      ['log', 'log::error!', 'socket reset', 7, 'log::error!("socket reset");'],
      ['log', 'tracing::warn!', 'queue near limit', 8, 'tracing::warn!("queue near limit");'],
      ['panic', 'panic!', 'broken invariant', 10, 'panic!("broken invariant");'],
      ['error', 'bail!', 'invalid frame', 11, 'bail!("invalid frame");'],
      ['error', 'Err', 'empty input', 12, 'let _ = Err("empty input");'],
    ]);
  });

  it('reads Kotlin, Swift and C# failure calls and error enums while skipping interpolated strings and unlisted calls', () => {
    const kt = [
      'enum class NetError { TIMEOUT, REFUSED; fun code() = 1 }',
      'fun f(x: Int) {',
      '  logger.error("connect failed")',
      '  logger.warn("retrying $x")',
      '  foo.error("unlisted receiver")',
      '  error("missing token")',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(kt, 'kotlin'))).toEqual([
      ['error-enum', 'NetError', 'TIMEOUT', 1, 'enum class NetError { TIMEOUT, REFUSED; fun code() = 1 }'],
      ['error-enum', 'NetError', 'REFUSED', 1, 'enum class NetError { TIMEOUT, REFUSED; fun code() = 1 }'],
      ['log', 'logger.error', 'connect failed', 3, 'logger.error("connect failed")'],
      ['error', 'error', 'missing token', 6, 'error("missing token")'],
    ]);

    const sw = [
      'enum DecodeError: Error {',
      '  case truncated, badHeader',
      '}',
      'func run(x: Int) {',
      '  fatalError("unsupported version")',
      '  fatalError("bad \\(x)")',
      '  logger.warning("cache miss storm")',
      '  customLog("ignored")',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(sw, 'swift'))).toEqual([
      ['error-enum', 'DecodeError', 'truncated', 2, 'case truncated, badHeader'],
      ['error-enum', 'DecodeError', 'badHeader', 2, 'case truncated, badHeader'],
      ['panic', 'fatalError', 'unsupported version', 5, 'fatalError("unsupported version")'],
      ['log', 'logger.warning', 'cache miss storm', 7, 'logger.warning("cache miss storm")'],
    ]);

    const cs = [
      'public enum RpcFault { Unavailable = 1, DeadlineExceeded = 2 }',
      'class Svc {',
      '  void Run(int x) {',
      '    _logger.LogError("channel closed");',
      '    _logger.LogError($"channel {x}");',
      '    _logger.LogError($@"verbatim {x}");',
      '    Environment.FailFast("fatal corruption");',
      '    throw new InvalidOperationException("not initialized");',
      '    _logger.LogInformation("ignored");',
      '  }',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(cs, 'csharp'))).toEqual([
      ['error-enum', 'RpcFault', 'Unavailable', 1, 'public enum RpcFault { Unavailable = 1, DeadlineExceeded = 2 }'],
      ['error-enum', 'RpcFault', 'DeadlineExceeded', 1, 'public enum RpcFault { Unavailable = 1, DeadlineExceeded = 2 }'],
      ['log', '_logger.LogError', 'channel closed', 4, '_logger.LogError("channel closed");'],
      ['panic', 'Environment.FailFast', 'fatal corruption', 7, 'Environment.FailFast("fatal corruption");'],
      ['error', 'InvalidOperationException', 'not initialized', 8, 'throw new InvalidOperationException("not initialized");'],
    ]);
  });

  it('classifies uppercase supported extensions case-insensitively without marking them unsupported', () => {
    expect(envelopeLanguageOf('src/Main.PY')).toBe('python');
    expect(envelopeLanguageOf('src/Server.C')).toBe('c');
    expect(envelopeLanguageOf('src/App.CPP')).toBe('c');
    expect(envelopeLanguageOf('src/Lib.RS')).toBe('rust');
    expect(unsupportedCodeLanguageOf('src/Main.PY')).toBeUndefined();
    expect(unsupportedCodeLanguageOf('src/Server.C')).toBeUndefined();
    expect(unsupportedCodeLanguageOf('src/App.CPP')).toBeUndefined();
    expect(unsupportedCodeLanguageOf('src/Lib.RS')).toBeUndefined();
  });

  it('does not confuse C functions returning or accepting enum types with error-code enums, and accepts newline-before-brace typedefs', () => {
    const c = [
      'enum StorageError open_db(const char *path) {',
      '  log_debug("opening");',
      '  return ERR_OK;',
      '}',
      'void handle(enum StorageError err) {',
      '  int x = 1, y = 2;',
      '}',
      'typedef enum',
      '{',
      '  ERR_NL = 1,',
      '} NewlineError;',
      'enum class CppError : uint32_t',
      '{',
      '  BadFrame = 1,',
      '};',
    ].join('\n');
    expect(failures(recognizeFailureStrings(c, 'c'))).toEqual([
      ['error-enum', 'NewlineError', 'ERR_NL', 10, 'ERR_NL = 1,'],
      ['error-enum', 'CppError', 'BadFrame', 14, 'BadFrame = 1,'],
    ]);
  });

  it('balances nested-quote interpolations in Kotlin, Swift and C# without splitting strings or emitting false positives', () => {
    const kt = [
      'fun run(map: Map<String, String>) {',
      '  logger.error("bad ${map["key"]}")',
      '  val s = "bad ${map["assert(false)"]}"',
      '  val raw = """bad ${map["assert(false)"]}"""',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(kt, 'kotlin'))).toEqual([]);
    expect(assertions(recognizeAssertions(kt, 'kotlin'))).toEqual([]);
    expect(recognizeFailureStrings('logger.error("bad ${map["key"]', 'kotlin')).toEqual({ ok: false, parseFault: 'unterminated' });

    const sw = [
      'func run(dict: [String: String]) {',
      '  fatalError("bad \\(dict["key"] ?? "none")")',
      '  let s = "bad \\(dict["precondition(false)"] ?? "")"',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(sw, 'swift'))).toEqual([]);
    expect(assertions(recognizeAssertions(sw, 'swift'))).toEqual([]);
    expect(recognizeFailureStrings('fatalError("bad \\(dict["key"]', 'swift')).toEqual({ ok: false, parseFault: 'unterminated' });

    const cs = [
      'class Svc {',
      '  void Run(Dictionary<string, string> dict, bool ok) {',
      '    _logger.LogError($"channel {dict["key"]}");',
      '    _logger.LogError($@"channel {dict["key"]}");',
      '    var s = $"msg {dict["Debug.Assert(false)"]}";',
      '    var v = $@"msg {dict["Debug.Assert(false)"]}";',
      '    var esc = $"{{literal}}"; Debug.Assert(ok);',
      '  }',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(cs, 'csharp'))).toEqual([]);
    expect(assertions(recognizeAssertions(cs, 'csharp'))).toEqual([
      ['Debug.Assert', 'closed-list', 7, 'var esc = $"{{literal}}"; Debug.Assert(ok);'],
    ]);
    expect(recognizeFailureStrings('var bad = $"msg {dict["key"]";', 'csharp')).toEqual({ ok: false, parseFault: 'unterminated' });
  });

  it('skips single-quoted character/rune literals in C, Go and Java failure calls and enum descriptions', () => {
    const c = [
      'enum ParseError { ERR_COMMA = \',\', };',
      'void run() {',
      '  errx(\'x\', "invalid configuration");',
      '}',
    ].join('\n');
    expect(failures(recognizeFailureStrings(c, 'c'))).toEqual([
      ['error-enum', 'ParseError', 'ERR_COMMA', 1, 'enum ParseError { ERR_COMMA = \',\', };'],
      ['panic', 'errx', 'invalid configuration', 3, 'errx(\'x\', "invalid configuration");'],
    ]);
    expect(failures(recognizeFailureStrings('logger.error(msg, \'x\');', 'java'))).toEqual([]);
    expect(failures(recognizeFailureStrings('panic(\'x\')', 'go'))).toEqual([]);
  });

  it('excludes C/C++ declarations with custom or reference return types while keeping calls after return/else/&&', () => {
    const c = [
      'uint32_t get_assert_count(void);',
      'struct Foo my_assert(int x) {}',
      'int& ref_assert(int x);',
      'void run(int ok, int x, int y, int z) {',
      '  if (!ok) return serverAssert(x);',
      '  else serverAssert(y);',
      '  ok && serverAssert(z);',
      '}',
    ].join('\n');
    expect(assertions(recognizeAssertions(c, 'c'))).toEqual([
      ['serverAssert', 'assert-name-pattern', 5, 'if (!ok) return serverAssert(x);'],
      ['serverAssert', 'assert-name-pattern', 6, 'else serverAssert(y);'],
      ['serverAssert', 'assert-name-pattern', 7, 'ok && serverAssert(z);'],
    ]);
  });

  it('handles Rust C-string literals and Python BOM-prefixed error enums', () => {
    const rs = 'let a = c"assert!(false)"; let b = cr#"say "assert!(false)""#;';
    expect(assertions(recognizeAssertions(rs, 'rust'))).toEqual([]);

    const py = '\uFEFFclass AuthError(Enum):\n    EXPIRED = "expired"\n';
    expect(failures(recognizeFailureStrings(py, 'python'))).toEqual([
      ['error-enum', 'AuthError', 'EXPIRED: expired', 2, 'EXPIRED = "expired"'],
    ]);
  });
});
