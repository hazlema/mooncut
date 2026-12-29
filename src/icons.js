const shapes={
  bolt:'M14 2 4 14h7l-1 8 10-12h-7Z',
  fadeIn:'M3 18h18V6L3 18ZM4 9V5h4',
  fadeOut:'M21 18H3V6l18 12ZM20 9V5h-4',
  prop:'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
  talk:'M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 1 0-7 0v6A3.5 3.5 0 0 0 12 15ZM5 10v1.5a7 7 0 0 0 14 0V10M12 19v3M9 22h6',
  none:'M3 5h7v14H3zM14 5h7v14h-7z',
  static:'M3 5h6m4 0h8M5 8h9m3 0h2M3 11h3m3 0h12M5 14h6m4 0h4M3 17h4m4 0h10M8 20h7',
  dissolve:'M15 12a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM22 12a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0ZM12 7v10',
  wipe:'M3 5h18v14H3zM6 5v14M9 5v14M12 5v14M15 9l3 3-3 3',
  region:'M8 5H4v14h4m8-14h4v14h-4M8 12h8',
  landscape:'M3 4h18v16H3ZM3 16l6-7 6 7 3-3 3 3M18 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  scenes:'M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 9 2 5l18-3 1 4ZM7 4.2l3.5 3.6m3-4.7L17 6.7',
  back:'M20 12H4m7-7-7 7 7 7',
  assets:'M3 3h7v7H3zM14 14h7v7h-7zM6.5 13l4.5 8H2zM22 6.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0Z',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  sort:'M4 5h16M4 12h11M4 19h6',
  raise:'M12 20V5M6 11l6-6 6 6',
  lower:'M12 4v15m-6-6 6 6 6-6',
  front:'M4 3h16M12 21V8m-5 5 5-5 5 5',
  backLayer:'M4 21h16M12 3v13m-5-5 5 5 5-5',
  more:'M5 12h.1M12 12h.1M19 12h.1',
  storage:'M4 5h16l2 10H2L4 5ZM2 15v4a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1v-4M6 17.5h.1M10 17.5h.1',
  shared:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM9 14h6m-3-3v6',
  pencil:'m15 6 3 3M4 16l-1 5 5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0Z',
  timeline:'M3 4h18v7H3zM3 15h11m3 0h4M3 19h4m3 0h11',
  message:'M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H9l-6 4V7a3 3 0 0 1 3-3ZM8 9h8M8 13h5',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  image:'M3 3h18v18H3zM3 16l6-6 6 6 3-3 3 3M16 7h.1',
  imagePlus:'M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M3 17l5-5 5 5 3-3 5 5M9 8h.1M18 2v8m-4-4h8',
  arrow:'M6 18 18 6M6 6h12v12',
  move:'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4',
  rotate:'M20 11A8 8 0 1 0 18 17M20 4v7h-7',
  pin:'M12 2v6m0 8v6M2 12h6m8 0h6M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 12h.01',
  thumbtack:'M14 3l7 7-2 2-1-1-5 5v4l-9-9h4l5-5-1-1ZM3 21l6-6',
  contrast:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 2v20M16 3v18M19 6v12',
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  code:'m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  rig:'M7 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm16 2a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM15 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM6 8l4.5 8.5M14 16.5 18.5 10',
  cut:'M9 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 8l13 13M8 16 21 3',
  removeClip:'M3 4v16M21 4v16M6 7h12v10H6zM10 12h4',
  duplicate:'M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM4 16a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 1M11.5 14.5h6m-3-3v6',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  grip:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
  lock:'M6 10h12a2 2 0 0 1 2 2v8H4v-8a2 2 0 0 1 2-2ZM7 10V7a5 5 0 0 1 10 0v3M12 14v2',
  unlock:'M6 10h12a2 2 0 0 1 2 2v8H4v-8a2 2 0 0 1 2-2ZM7 10V7a5 5 0 0 1 10 0M12 14v2',
  undo:'M8 5 3 10l5 5M3 10h11a6 6 0 0 1 6 6v2',redo:'M16 5l5 5-5 5M21 10H10a6 6 0 0 0-6 6v2',
  down:'M6 9l6 6 6-6',import:'M12 3v12m-5-5 5 5 5-5M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5',
  export:'M12 16V3m-5 5 5-5 5 5M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5',
  start:'M5 5v14 M18 5 8 12l10 7Z',end:'M19 5v14 M6 5l10 7-10 7Z',prev:'M6 5v14 M18 5l-7 7 7 7',next:'M18 5v14 M6 5l7 7-7 7',
  play:'M6 4.6Q6 2.9 7.5 3.7L20 11Q21.5 12 20 13L7.5 20.3Q6 21.2 6 19.4Z',
  stop:'M5 5h14v14H5Z',
  pause:'M6 4H10V20H6ZM14 4H18V20H14Z',loop:'M17 2l4 4-4 4M21 6H8a5 5 0 0 0-5 5M7 22l-4-4 4-4M3 18h13a5 5 0 0 0 5-5',
  volume:'M11 4 6 9H3v6h3l5 5zM15 8a6 6 0 0 1 0 8 M18 5a10 10 0 0 1 0 14',
  mute:'M11 4 6 9H3v6h3l5 5zM16 9l6 6M22 9l-6 6',full:'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',fit:'M3 5v14M21 5v14M7 8h10v8H7z',
  spark:'M10 3C11.1 10 12 11 19 12C12 13 11 14 10 21C9 14 8 13 1 12C8 11 9 10 10 3ZM19 1v6M16 4h6M19 17v4m-2-2h4',
  settings:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9.3 9a2.8 2.8 0 1 1 4.6 2.2Q12 12.5 12 14M12 17h.01',
  send:'M12 20V4M5 11l7-7 7 7',at:'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 8v5c0 5 6 4 6-1a10 10 0 1 0-5 8.7',
  eye:'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  closed:'M2 2l20 20M8 5Q16 2 22 12L19 16M5 8l-3 4Q9 22 16 18',
  music:'M10 18V5l10-2v13M10 18a3.5 2.7 0 1 1-7 0 3.5 2.7 0 1 1 7 0M20 16a3.5 2.7 0 1 1-7 0 3.5 2.7 0 1 1 7 0',
  close:'M6 6l12 12M6 18 18 6',check:'M4 12l5 5L20 6',replay:'M3 4v6h6 M3 10a9 9 0 1 1 2 8',
  layers:'M12 3 2 8l10 5 10-5ZM2 12l10 5 10-5M2 16l10 5 10-5', link:'M10 14l4-4M11 7l3-3a4.3 4.3 0 1 1 6 6l-3 3M13 17l-3 3a4.3 4.3 0 0 1-6-6l3-3'
};
function icon(name,size=18) {
  const solid=['pause','play','stop'].includes(name);
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(solid?'currentColor':'none')+'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(solid?0:1.8)+'"><path d="'+shapes[name]+'"/></svg>';
}
function renderIcons(root) {
  for(const el of root.querySelectorAll('[data-i]')){
    el.innerHTML=icon(el.dataset.i);
    if(el.title)el.setAttribute('aria-label',el.title);
  }
}
renderIcons(document);
if(document.getElementById('assetTemplate'))renderIcons(document.getElementById('assetTemplate').content);
