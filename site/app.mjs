import { diff, parseInput, replay, hashes, safeScriptData } from './core.mjs';
import { find, make, pathLabel, pretty, showPlayer } from './player.mjs';

const exampleBefore = {
  id: 'ord_1042', customer_name: '林晓', total_cents: 3880,
  status: 'paid', items: [{ sku: 'MUG-01', qty: 2 }],
};
const exampleAfter = {
  id: 'ord_1042', customer: { displayName: '林晓' },
  total: { amount: 3880, currency: 'CNY' }, status: 'confirmed',
  items: [{ sku: 'MUG-01', quantity: 2 }],
};
let draft;
let verified;
let dragging;

function status(id, message, error = false) {
  find(id).textContent = message;
  find(id).dataset.error = error;
}

function invalidate() {
  verified = undefined;
  find('download').disabled = true;
  status('status', '内容已修改，播放区保留上一次预览。请重新校验。');
}

function drawEditor() {
  find('chapters').replaceChildren();
  find('assignments').replaceChildren();
  find('add').disabled = !draft?.ops.length || draft.chapters.length === 10;
  find('verify').disabled = !draft?.ops.length;
  if (!draft) return;
  const { chapters, ops } = draft;
  function move(from, to) {
    if (to < 0 || to >= chapters.length || from === to) return;
    chapters.splice(to, 0, chapters.splice(from, 1)[0]);
    invalidate();
    drawEditor();
  }
  chapters.forEach((chapter, index) => {
    const li = make('li', '');
    const row = make('div', '');
    row.className = 'actions';
    li.draggable = true;
    li.ondragstart = event => {
      dragging = index;
      event.dataTransfer.setData('text/plain', String(index));
    };
    li.ondragover = event => { if (dragging !== undefined) event.preventDefault(); };
    li.ondrop = event => {
      if (dragging === undefined) return;
      event.preventDefault();
      move(dragging, index);
      dragging = undefined;
    };
    li.ondragend = () => { dragging = undefined; };
    for (const [field, label] of [['title', '标题'], ['reason', '理由']]) {
      const input = make('input', '');
      input.placeholder = label;
      input.setAttribute('aria-label', '第 ' + (index + 1) + ' 章' + label);
      input.value = chapter[field];
      input.oninput = () => {
        chapter[field] = input.value;
        invalidate();
        if (field === 'title') {
          find('assignments').querySelectorAll('select').forEach(select => {
            select.options[index + 1].textContent = chapter.title || '第 ' + (index + 1) + ' 章';
          });
        }
      };
      row.append(input);
    }
    for (const [label, action, disabled] of [
      ['上移', () => move(index, index - 1), index === 0],
      ['下移', () => move(index, index + 1), index === chapters.length - 1],
      ['删除', () => { chapters.splice(index, 1); invalidate(); drawEditor(); }, false],
    ]) {
      const button = make('button', label);
      button.setAttribute('aria-label', label + '第 ' + (index + 1) + ' 章');
      button.onclick = action;
      button.disabled = disabled;
      row.append(button);
    }
    li.append(row);
    find('chapters').append(li);
  });
  ops.forEach((op, id) => {
    const label = make('label', '');
    const select = make('select', '');
    select.append(make('option', '未分配'));
    chapters.forEach((chapter, index) => select.append(make('option', chapter.title || '第 ' + (index + 1) + ' 章')));
    select.selectedIndex = chapters.findIndex(chapter => chapter.ids.includes(id)) + 1;
    select.onchange = () => {
      for (const chapter of chapters) chapter.ids = chapter.ids.filter(value => value !== id);
      const chapter = chapters[select.selectedIndex - 1];
      if (chapter) {
        chapter.ids.push(id);
        chapter.ids.sort((a, b) => a - b);
      }
      invalidate();
    };
    label.append(make('code', pathLabel(op)), select);
    find('assignments').append(label);
  });
}

function verify() {
  try {
    const bundle = { ...structuredClone(draft), version: 1 };
    const states = replay(bundle);
    verified = { bundle, states };
    showPlayer(bundle, states);
    status('status', '已校验通过。末章与目标 JSON 一致。');
    status('editor-status', '校验通过，播放已回到起始状态。');
    find('download').disabled = false;
  } catch (error) {
    invalidate();
    status('editor-status', error.message, true);
  }
}

function loadExample() {
  find('before').value = pretty(exampleBefore);
  find('after').value = pretty(exampleAfter);
  const ops = diff(exampleBefore, exampleAfter);
  const chapter = (title, reason, paths) => ({
    title, reason, ids: paths.map(path => ops.findIndex(op => op.path === path)),
  });
  draft = {
    before: exampleBefore, after: exampleAfter, ops,
    chapters: [
      chapter('规范金额字段', '同时传递金额和币种，消费方可以按正确的货币渲染。', ['/total_cents', '/total']),
      chapter('整理客户与商品结构', '将客户显示名放进 customer，并统一商品数量的字段名。', ['/customer_name', '/customer', '/items']),
      chapter('明确订单状态', '以 confirmed 表示订单已确认，让订单状态与支付状态各自独立。', ['/status']),
    ],
  };
  drawEditor();
  verify();
}

for (const id of ['before', 'after']) {
  find(id).oninput = () => {
    draft = undefined;
    invalidate();
    drawEditor();
    status('editor-status', '原始或目标 JSON 已修改，请重新生成变更。');
  };
}
find('example').onclick = loadExample;
find('generate').onclick = () => {
  invalidate();
  draft = undefined;
  try {
    let before, after;
    try { before = parseInput(find('before').value); }
    catch (error) { throw Error('原始 JSON：' + error.message); }
    try { after = parseInput(find('after').value); }
    catch (error) { throw Error('目标 JSON：' + error.message); }
    const ops = diff(before, after);
    draft = { before, after, ops, chapters: ops.length ? [{ title: '', reason: '', ids: [] }] : [] };
    status('editor-status', ops.length ? '已找到 ' + ops.length + ' 项变更。' : '两份 JSON 的结构和值相同。');
  } catch (error) {
    status('editor-status', error.message, true);
  }
  drawEditor();
};
find('add').onclick = () => {
  draft.chapters.push({ title: '', reason: '', ids: [] });
  invalidate();
  drawEditor();
};
find('verify').onclick = verify;

find('download').onclick = async () => {
  const snapshot = verified;
  if (!snapshot) return;
  const { bundle, states } = snapshot;
  find('download').disabled = true;
  try {
    const [style, core, player, digests] = await Promise.all([
      ...['style.css', 'core.mjs', 'player.mjs'].map(async file => {
        const response = await fetch(new URL(file, import.meta.url));
        if (!response.ok) throw Error('无法读取播放器资源。');
        return response.text();
      }),
      hashes(states),
    ]);
    if (verified !== snapshot) return;
    const shell = document.querySelector('.workbench').cloneNode(true);
    for (const id of ['steps', 'reason', 'paths', 'original', 'current', 'status']) {
      shell.querySelector('#' + id).replaceChildren();
    }
    shell.querySelector('#step-title').textContent = '正在校验';
    shell.querySelector('#download').remove();
    const script = (core + '\n' + player).replace(/^export /gm, '');
    const data = safeScriptData({ ...bundle, hashes: digests });
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>JSON 变更讲解</title><style>' + style +
      '</style><main class="frame"><div class="intro"><h1>JSON 变更讲解</h1></div>' + shell.outerHTML +
      '<p><a href="https://github.com/FightJs/json-change-player">获取编辑器源码</a></p></main><script id="bundle" type="application/json">' + data +
      '</script><script>' + script + '\n' + '(' + openOffline.toString() + ')();</script></html>';
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const link = make('a', '');
    link.href = url;
    link.download = 'json-change-playback.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } catch (error) {
    if (verified === snapshot) status('status', '导出失败：' + error.message, true);
  } finally {
    if (verified === snapshot) find('download').disabled = false;
  }
};

async function openOffline() {
  try {
    const bundle = JSON.parse(find('bundle').textContent);
    if (bundle.version !== 1) throw Error('播放器版本不匹配。');
    const states = replay(bundle);
    if (JSON.stringify(await hashes(states)) !== JSON.stringify(bundle.hashes)) {
      throw Error('步骤摘要不一致。');
    }
    showPlayer(bundle, states);
    find('status').textContent = '离线复核通过。末章与目标 JSON 一致。';
  } catch (error) {
    find('step-title').textContent = '校验失败';
    find('status').textContent = error.message;
    find('status').dataset.error = true;
  }
}

loadExample();
