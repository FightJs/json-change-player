const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const escapeKey = key => key.replaceAll('~', '~0').replaceAll('/', '~1');

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (!object(value)) return JSON.stringify(value);
  return '{' + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
}

export function parseInput(text) {
  if (new TextEncoder().encode(text).length > 1_000_000) throw Error('每份 JSON 最多 1 MB。');
  return JSON.parse(text, (_, value) => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw Error('JSON 数值超出有限表示范围。');
    return value;
  });
}

export function diff(before, after) {
  const ops = [];
  function push(op) {
    if (ops.length === 200) throw Error('最多支持 200 项变更。');
    ops.push(op);
  }
  function walk(left, right, path) {
    if (object(left) && object(right)) {
      for (const key of Object.keys(left)) {
        const child = path + '/' + escapeKey(key);
        if (Object.hasOwn(right, key)) walk(left[key], right[key], child);
        else push({ op: 'remove', path: child });
      }
      for (const key of Object.keys(right)) {
        if (!Object.hasOwn(left, key)) push({ op: 'add', path: path + '/' + escapeKey(key), value: right[key] });
      }
    } else if (canonical(left) !== canonical(right)) {
      push({ op: 'replace', path, value: right });
    }
  }
  walk(before, after, '');
  return ops;
}

function apply(root, { op, path, value }) {
  if (!['add', 'remove', 'replace'].includes(op)) throw Error('操作类型不受支持。');
  if (path === '' && op === 'replace') return structuredClone(value);
  if (!path.startsWith('/') || /~(?![01])/.test(path)) throw Error('JSON Pointer 无效。');
  const keys = path.slice(1).split('/').map(key => key.replaceAll('~1', '/').replaceAll('~0', '~'));
  const key = keys.pop();
  let parent = root;
  for (const segment of keys) {
    if (!object(parent) || !Object.hasOwn(parent, segment)) throw Error('父路径不存在。');
    parent = parent[segment];
  }
  if (!object(parent)) throw Error('父路径必须指向对象。');
  if (op !== 'add' && !Object.hasOwn(parent, key)) throw Error('目标路径不存在。');
  if (op === 'remove') delete parent[key];
  else Object.defineProperty(parent, key, {
    value: structuredClone(value), enumerable: true, writable: true, configurable: true,
  });
  return root;
}

export function replay({ before, after, ops, chapters }) {
  if (!ops.length || ops.length > 200 || !chapters.length || chapters.length > 10) {
    throw Error('需要 1–200 项变更和 1–10 个章节。');
  }
  const seen = new Set();
  const states = [structuredClone(before)];
  for (const [index, { ids, reason }] of chapters.entries()) {
    if (!reason.trim()) throw Error('第 ' + (index + 1) + ' 章缺少理由。');
    if (!ids.length) throw Error('第 ' + (index + 1) + ' 章没有变更。');
    let state = structuredClone(states.at(-1));
    for (const id of ids) {
      if (seen.has(id)) throw Error('变更重复分配。');
      if (!Number.isInteger(id) || !ops[id]) throw Error('变更编号无效。');
      seen.add(id);
      try {
        state = apply(state, ops[id]);
      } catch (error) {
        throw Error('第 ' + (index + 1) + ' 章 ' + ops[id].path + '：' + error.message);
      }
    }
    states.push(state);
  }
  if (seen.size !== ops.length) throw Error('仍有变更未分配。');
  if (canonical(states.at(-1)) !== canonical(after)) throw Error('末章结果与目标 JSON 不一致。');
  return states;
}

export async function hashes(states) {
  return Promise.all(states.map(async state => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(state)));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }));
}

export function safeScriptData(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}
