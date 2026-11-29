export const find = id => document.getElementById(id);
export const pretty = value => JSON.stringify(value, null, 2);
export const pathLabel = ({ op, path }) => op + ' ' + (path || '（根值）');

export function make(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

export function showPlayer(bundle, states) {
  const { before, chapters, ops } = bundle;
  const labels = ['起始状态', ...chapters.map((chapter, index) => chapter.title || '第 ' + (index + 1) + ' 章')];
  const buttons = labels.map((title, index) => {
    const button = make('button', title);
    button.onclick = () => render(index);
    return button;
  });
  find('steps').replaceChildren(...buttons);
  find('original').textContent = pretty(before);
  function render(step) {
    const chapter = chapters[step - 1];
    find('step-title').textContent = labels[step];
    find('reason').textContent = chapter?.reason ?? '选择章节，查看这一步为何修改以及改完后的 JSON。';
    find('current').textContent = pretty(states[step]);
    find('paths').replaceChildren(...(chapter?.ids ?? []).map(id => make('li', pathLabel(ops[id]))));
    buttons.forEach((button, index) => {
      if (index === step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    find('prev').disabled = step === 0;
    find('next').disabled = step === chapters.length;
    find('prev').onclick = () => render(step - 1);
    find('next').onclick = () => render(step + 1);
  }
  render(0);
}
