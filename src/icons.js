const paths = {
  paw: 'M4 13a2 3 0 1 1 0-6 2 3 0 1 1 0 6M20 13a2 3 0 1 1 0-6 2 3 0 1 1 0 6M9 9a2 3 0 1 1 0-6 2 3 0 1 1 0 6M15 9a2 3 0 1 1 0-6 2 3 0 1 1 0 6M5 18q7-13 14 0c0 6-4 2-7 2s-7 4-7-2z',
  gift: 'M2 8h20v4H2zM4 12v9h16v-9M12 8v13M12 8C-1 7 8-4 12 8C16-4 25 7 12 8Z',
  up: 'M3 11l9-8 9 8M5 17l7-6 7 6M9 21l3-2.5 3 2.5',
  boss: 'M4 12Q1 7 2 3L8 8l4-5 4 5 6-5q0 5-2 9l-2 6-6 4-6-4zM6 11l4 2M18 11l-4 2M10 18l2-2 2 2',
  news: 'M4 4h15a2 2 0 0 1 2 2v12a2 2 0 1 1-4 0V8H3V6a2 2 0 0 1 2-2M17 20H4a2 2 0 0 0 1-2V8m3 4h6m-6 4h4',
  sound: 'M3 9h4l5-5v16l-5-5H3z M16 8q4 4 0 8M19 5q6 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6m0-6-6 6',
  settings:
    'M10 2h4l.6 2.6 2.4 1.3 2.4-.7 2 3.6-1.9 1.8v2.8l1.9 1.8-2 3.6-2.4-.7-2.4 1.3L14 22h-4l-.6-2.6L7 18.1l-2.4.7-2-3.6 1.9-1.8v-2.8L2.6 8.8l2-3.6 2.4.7 2.4-1.3z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  swap: 'M3 8h17l-4-4M21 16H4l4 4',
  close: 'M5 5l14 14M5 19 19 5',
  sword: 'M3 21l5-5m-4-4 8 8m-6-6L17 3l5-1-1 5-11 11m-2-2L19 5',
  shop: 'M4 11v10h16V11M2 8l3-5h14l3 5q-2 6-5 1-2 5-5 0-3 5-5 0-3 5-5-1z M10 21v-6h4v6',
  crown: 'M3 6l5 5 4-8 4 8 5-5-2 12H5z M6 21h12M12 12v2',
  auto: 'M3 11a9 9 0 0 1 16-5l2 2m0-5v5h-5M21 13a9 9 0 0 1-16 5l-2-2m0 5v-5h5M10 9l5 3-5 3z',
  gem: 'M2 9l5-6h10l5 6-10 13z M2 9h20M12 22 8 9l4-6 4 6-4 13',
  coin: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 6l4 6-4 6-4-6z',
  sun: 'M12 2l2 7 8 3-8 3-2 7-2-7-8-3 8-3z M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  shield: 'M12 2q4 4 9 4-1 12-9 16Q4 18 3 6q5 0 9-4z M12 7v10',
  ring: 'M7 8a8 8 0 1 0 10 0M12 2l4 4-4 5-4-5z',
  dash: 'M2 13h7L19 3l-3 7h6L6 22l4-7z',
}
export const icon = (key) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[key] +
  '"/></svg>'
document.querySelectorAll('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)))
