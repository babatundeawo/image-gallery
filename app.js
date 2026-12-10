const $ = id => document.getElementById(id);
let db, all = [], shown = [], urls = [], current, bigUrl, onlyFavs = false, installEvent;
for (const c of ['Nature','Animals','Technology','Travel','Food','Architecture','Art']) { $('cat').add(new Option(c)); $('filter').add(new Option(c)); }
const done = req => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
const store = mode => db.transaction('img', mode).objectStore('img');
const say = text => { $('status').textContent = text; };

async function load() {
  all = (await done(store('readonly').getAll())).sort((a, b) => b.added - a.added);
  render();
}
function render() {
  const q = $('q').value.trim().toLowerCase(), c = $('filter').value;
  shown = all.filter(i => (!c || i.category === c) && (!onlyFavs || i.fav) && [i.title, i.category, ...i.tags].join(' ').toLowerCase().includes(q));
  urls.forEach(u => URL.revokeObjectURL(u));
  urls = [];
  $('grid').replaceChildren(...shown.map(item => {
    const card = document.createElement('button'), img = new Image(), label = document.createElement('span');
    img.loading = 'lazy';
    img.src = URL.createObjectURL(item.thumb);
    urls.push(img.src);
    img.alt = item.title;
    label.textContent = (item.fav ? '♥ ' : '') + item.title;
    card.append(img, label);
    card.onclick = () => view(item);
    return card;
  }));
  say(shown.length ? shown.length + ' photo(s)' : all.length ? 'No matches.' : 'No photos yet. Tap Add photos.');
}
function shrink(bitmap, max) {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(new Error('Compression failed')), 'image/webp', 0.85));
}
async function add(files) {
  let added = 0, skipped = 0;
  say('Adding photos…');
  for (const file of files) {
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Unsupported');
      const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      const id = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
      if (await done(store('readonly').get(id))) throw new Error('Duplicate');
      const bitmap = await createImageBitmap(file);
      const blob = await shrink(bitmap, 2000), thumb = await shrink(bitmap, 500);
      bitmap.close();
      const tags = $('tags').value.split(',').map(t => t.trim()).filter(Boolean);
      await done(store('readwrite').add({ id, blob, thumb, tags, title: file.name.replace(/\.[^.]+$/, ''), category: $('cat').value, fav: false, added: Date.now() }));
      added++;
    } catch { skipped++; }
  }
  await load();
  say(`Added ${added}. Skipped ${skipped} (duplicate, unsupported or not saved).`);
}
function view(item) {
  current = item;
  URL.revokeObjectURL(bigUrl);
  bigUrl = URL.createObjectURL(item.blob);
  $('big').src = bigUrl;
  $('big').alt = item.title;
  $('big').className = '';
  $('caption').textContent = [item.title, item.category, ...item.tags].join(', ');
  $('fav').setAttribute('aria-pressed', item.fav);
  $('save').href = bigUrl;
  $('save').download = item.title + (item.blob.type === 'image/webp' ? '.webp' : '.png');
  if (!$('box').open) $('box').showModal();
}
function step(n) {
  if (!shown.length) return;
  const at = shown.findIndex(i => i.id === current.id);
  view(shown[(at + n + shown.length) % shown.length]);
}
$('add').onclick = () => $('upload').showModal();
$('cancel').onclick = () => $('upload').close();
$('files').onchange = async e => {
  const files = [...e.target.files];
  e.target.value = '';
  $('upload').close();
  await add(files);
};
ondragover = e => e.preventDefault();
ondrop = e => { e.preventDefault(); if (db) add([...e.dataTransfer.files]); };
$('q').oninput = $('filter').onchange = render;
$('favs').onclick = () => { onlyFavs = !onlyFavs; $('favs').setAttribute('aria-pressed', onlyFavs); render(); };
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('zoom').onclick = () => $('big').classList.toggle('zoomed');
$('close').onclick = () => $('box').close();
$('box').onkeydown = e => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); };
$('fav').onclick = async () => {
  current.fav = !current.fav;
  await done(store('readwrite').put(current));
  $('fav').setAttribute('aria-pressed', current.fav);
  render();
};
$('del').onclick = async () => {
  if (!confirm('Delete this photo from this device?')) return;
  await done(store('readwrite').delete(current.id));
  $('box').close();
  await load();
};
$('theme').onclick = () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
};
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; $('install').hidden = false; });
$('install').onclick = () => { installEvent.prompt(); $('install').hidden = true; };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
const request = indexedDB.open('lumen', 1);
request.onupgradeneeded = () => request.result.createObjectStore('img', { keyPath: 'id' });
done(request).then(result => { db = result; return load(); }).catch(() => say('This browser is blocking storage. Try a normal window, not a private one.'));
