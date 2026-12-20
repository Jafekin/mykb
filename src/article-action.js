const paths = {
  sparkles:
    '<path d="m9 3 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="currentColor" stroke="none"/><path d="M19 2v6m-3-3h6M19 16v4m-2-2h4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  random: '<path d="m16 3 5 0 0 5M4 20 17 7M4 4l5 5m6 6 6 6m-5 0h5v-5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  save: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>',
  complete:
    '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.2 2.4 2.4 4.8-5.2"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M5 17v3h14v-3"/>',
  edit: '<path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15Z"/>',
  back: '<path d="m10 5-7 7 7 7M3 12h18"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="1"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  trash:
    '<path d="M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7M14 10v7"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  arrowUpRight: '<path d="M7 17 17 7M7 7h10v10"/>',
  order: '<path d="M8 6v12m0 0-3-3m3 3 3-3M16 18V6m0 0-3 3m3-3 3 3"/>',
};

export function actionIcon(icon, className = "action-icon") {
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[icon]}</svg>`;
}

export function articleAction(icon, label) {
  return `${actionIcon(icon)}<span>${label}</span>`;
}
