/* One floating metadata pill shared by every viewer (image, SVG, media, Mermaid). */

export function createInfoChip(items) {
  const chip = document.createElement('div');
  chip.className = 'info-chip';
  setInfoChip(chip, items);
  return chip;
}

export function setInfoChip(chip, items) {
  chip.innerHTML = '';
  (items || []).filter(Boolean).forEach((item, index) => {
    const entry = typeof item === 'string' ? { label: item } : item;
    if (index > 0) {
      const dot = document.createElement('span');
      dot.className = 'info-chip__dot';
      dot.textContent = '·';
      chip.appendChild(dot);
    }
    const span = document.createElement('span');
    span.className = 'info-chip__item' + (entry.mono === false ? '' : ' is-mono');
    if (entry.icon) {
      const icon = document.createElement('span');
      icon.className = 'material-symbols-outlined';
      icon.textContent = entry.icon;
      span.appendChild(icon);
    }
    const text = document.createElement('span');
    text.textContent = entry.label == null ? '' : String(entry.label);
    span.appendChild(text);
    chip.appendChild(span);
  });
  return chip;
}

/* Attach a chip inside a relatively positioned stage; it floats above the content. */
export function attachInfoChip(stage, items) {
  const chip = createInfoChip(items);
  chip.classList.add('info-chip--floating');
  stage.appendChild(chip);
  return chip;
}
