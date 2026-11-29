import test from 'node:test';
import assert from 'node:assert/strict';
import { diff, replay, parseInput, safeScriptData } from './site/core.mjs';

const chapter = (ids, reason = '解释') => ({ ids, reason });

test('生成可执行路径，数组整体替换，特殊键保持为自有属性', () => {
  const before = { 'a/~': 1, array: [1, 2], old: true };
  const after = JSON.parse('{"a/~":2,"array":[2,1],"__proto__":{"ok":true}}');
  const ops = diff(before, after);
  assert.deepEqual(ops.map(x => x.path), ['/a~1~0', '/array', '/old', '/__proto__']);
  const states = replay({ before, after, ops, chapters: [chapter([0, 1]), chapter([2, 3])] });
  assert.deepEqual(states[2], after);
  assert.equal(states[1].old, true);
  assert.equal(before.old, true);
});

test('允许替换根值，忽略对象键顺序', () => {
  assert.deepEqual(diff({ a: 1, b: 2 }, { b: 2, a: 1 }), []);
  const ops = diff(null, [1]);
  assert.deepEqual(ops, [{ op: 'replace', path: '', value: [1] }]);
  assert.deepEqual(replay({ before: null, after: [1], ops, chapters: [chapter([0])] }), [null, [1]]);
});

test('拒绝重复、漏项、无理由、失效路径和错误终点', () => {
  const before = {};
  const after = { a: { b: 1 } };
  const ops = [{ op: 'add', path: '/a', value: {} }, { op: 'add', path: '/a/b', value: 1 }];
  const run = chapters => replay({ before, after, ops, chapters });
  assert.deepEqual(run([chapter([0]), chapter([1])]).at(-1), after);
  assert.throws(() => run([chapter([0, 0])]), /重复/);
  assert.throws(() => run([chapter([0])]), /未分配/);
  assert.throws(() => run([chapter([0, 1], ' ')]), /理由/);
  assert.throws(() => run([chapter([1]), chapter([0])]), /第 1 章.*\/a\/b/);
  assert.throws(() => replay({ before, after: {}, ops, chapters: [chapter([0, 1])] }), /目标 JSON/);
});

test('输入上限、非有限数值及操作上限', () => {
  assert.throws(() => parseInput('1e400'), /数值/);
  assert.throws(() => parseInput(JSON.stringify('中'.repeat(340000))), /1 MB/);
  assert.throws(() => diff({}, Object.fromEntries(Array.from({ length: 201 }, (_, i) => [i, i]))), /200/);
});

test('嵌入数据无法闭合 script，仍可解析回原值', () => {
  const value = { text: '</script><script>alert(1)</script>' };
  const serialized = safeScriptData(value);
  assert.equal(serialized.includes('<'), false);
  assert.deepEqual(JSON.parse(serialized), value);
});
