/* Standalone art-direction study. Production storefront state is never written. */
(() => {
  'use strict';

  const $ = (selector, parent = document) => parent.querySelector(selector);
  const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
  const products = window.ADCatalog || [];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  const on = (element, type, callback, options = {}) => element?.addEventListener(type, callback, { ...options, signal: events.signal });
  const defaults = { angels: 'angels-heaven', demons: 'demons-fire' };
  const query = new URL(location.href).searchParams;
  const state = {
    realm: query.get('realm') === 'demons' ? 'demons' : 'angels',
    direction: ['wardrobe', 'threshold', 'archive'].includes(query.get('direction')) ? query.get('direction') : 'wardrobe',
    remembered: { ...defaults },
    bag: [],
    focused: null,
    size: null,
    view: 'front',
    origin: null,
    motion: true,
    neighbours: true,
  };
  const directions = {
    wardrobe: {
      scene: '#wardrobeScene', eyebrow: '01 / RECOMMENDED DIRECTION', title: 'The living wardrobe.',
      summary: 'A collection you move through. One garment comes forward; the rest give it space.',
      signature: 'Carry the same garment from its place in the collection into a quiet product view, then return it to that place.',
      fit: 'It translates the strongest recurring idea in all three videos into the actual Angels & Demons collection.',
      premium: 'Shallow perspective, legible artwork, deliberate lighting and confident space. The garments stay larger than the effects.',
      assets: 'The existing cutouts can support a convincing 2.5D composition. Real cloth simulation and free 360° viewing would need better garment assets.',
    },
    threshold: {
      scene: '#thresholdScene', eyebrow: '02 / THE CINEMATIC ALTERNATIVE', title: 'The threshold.',
      summary: 'An exhibition in light and shadow. Each collection feels like an adjoining room.',
      signature: 'The frame stays familiar while the light changes around the garment. Crossing worlds becomes the memorable moment.',
      fit: 'It gives the duality story its strongest campaign expression, with direct collection access from the opening screen.',
      premium: 'One carefully composed image, a deliberate boundary of light, very little copy and a short transition between atmospheres.',
      assets: 'This study uses the existing garments and simple light planes. Its fullest expression would require original environment photography or art-directed renders.',
    },
    archive: {
      scene: '#archiveScene', eyebrow: '03 / THE EDITORIAL ALTERNATIVE', title: 'The artwork archive.',
      summary: 'A graphic collection with a point of view. Close crops and complete garments read as one considered body of work.',
      signature: 'Move between an authentic artwork crop and the complete garment. Numbered entries make the collection easy to explore.',
      fit: 'The approved graphics already have strong motifs and typography. This direction gives them the most uninterrupted attention.',
      premium: 'Editorial proportion, carefully chosen crops, quiet rules, readable information and an almost still product stage.',
      assets: 'The most immediately achievable direction: the existing garment and artwork views are enough. Real campaign photography could be added later.',
    },
  };
  const escapeText = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const find = id => products.find(product => product.id === id);
  const collection = () => products.filter(product => product.realm === state.realm);
  const current = () => find(state.remembered[state.realm]) || find(defaults[state.realm]);
  const asset = path => '../dist/' + path;
  const imageFor = (product, view = 'front') => asset(view === 'detail' ? `${product.base}-detail.${product.extension}` : view === 'back' ? product.backCutout : product.frontCutout);
  const canMove = () => state.motion && !reducedMotion.matches && Boolean(window.gsap);
  const pieceDialog = $('#pieceDialog');
  const bagDialog = $('#studyBagDialog');
  const rail = $('#wardrobeRail');
  let focusTicket = 0;
  let statusTimer = 0;
  let drag = null;
  let suppressClickUntil = 0;
  let wheelSum = 0;
  let wheelLockUntil = 0;
  let canvasVisible = true;

  function updateReviewURL() {
    const url = new URL(location.href);
    url.searchParams.set('direction', state.direction);
    url.searchParams.set('realm', state.realm);
    history.replaceState(history.state, '', url);
  }

  function setDirection(direction, animate = true) {
    if (!directions[direction]) return;
    state.direction = direction;
    document.body.dataset.direction = direction;
    $$('.direction-scene').forEach(scene => { scene.hidden = scene.id !== directions[direction].scene.slice(1); });
    $$('[data-direction]', $('.direction-switch')).forEach(button => button.setAttribute('aria-pressed', String(button.dataset.direction === direction)));
    $('#directionSelect').value = direction;
    const text = directions[direction];
    for (const [selector, key] of Object.entries({ '#directionEyebrow': 'eyebrow', '#directionTitle': 'title', '#directionSummary': 'summary', '#directionSignature': 'signature', '#directionFit': 'fit', '#directionPremium': 'premium', '#directionAssets': 'assets' })) $(selector).textContent = text[key];
    if (animate && canMove()) gsap.fromTo($(text.scene), { opacity: .65 }, { opacity: 1, duration: .35, clearProps: 'opacity', overwrite: true });
    updateReviewURL();
  }

  function buildRail() {
    rail.innerHTML = collection().map(product => `<button class="rail-piece" data-piece="${product.id}" aria-label="Explore ${escapeText(product.title)}"><img src="${imageFor(product)}" alt="${escapeText(product.title)} garment concept" draggable="false" ${product.id === current().id ? 'fetchpriority="high"' : 'loading="lazy"'}></button>`).join('');
    positionRail();
  }

  function positionRail() {
    const list = collection();
    const active = list.findIndex(product => product.id === current().id);
    $$('.rail-piece', rail).forEach((button, index) => {
      let distance = (index - active + list.length) % list.length;
      if (distance > list.length / 2) distance -= list.length;
      const magnitude = Math.abs(distance);
      button.style.setProperty('--offset', distance);
      button.style.setProperty('--rise', `${-magnitude * 17}px`);
      button.style.setProperty('--scale', magnitude === 0 ? '1' : magnitude === 1 ? '.78' : '.6');
      button.style.setProperty('--yaw', `${-Math.sign(distance) * Math.min(magnitude * 6, 12)}deg`);
      button.style.setProperty('--opacity', magnitude === 0 ? '1' : magnitude === 1 ? '.73' : magnitude === 2 ? '.4' : '0');
      button.style.setProperty('--z', String(5 - magnitude));
      button.classList.toggle('current', magnitude === 0);
      button.classList.toggle('is-distant', magnitude > 2);
      button.setAttribute('aria-hidden', String(magnitude > 2));
      button.setAttribute('aria-current', String(magnitude === 0));
      button.tabIndex = magnitude === 0 ? 0 : -1;
    });
  }

  function selectPiece(id) {
    const product = find(id);
    if (!product || product.realm !== state.realm) return;
    state.remembered[state.realm] = id;
    positionRail();
    const list = collection();
    const position = `${String(list.indexOf(product) + 1).padStart(2, '0')} / ${String(list.length).padStart(2, '0')}`;
    $('#pieceLabel').textContent = product.label;
    $('#pieceName').textContent = product.title;
    $('#piecePosition').textContent = position;
    $('#explorePiece').innerHTML = `Explore ${escapeText(product.title)} <span>↗</span>`;
    for (const selector of ['#thresholdImage', '#archiveImage']) {
      $(selector).src = imageFor(product);
      $(selector).alt = product.title + ' garment concept';
    }
    $('#thresholdGarment').setAttribute('aria-label', 'Explore ' + product.title);
    $('#archiveGarment').setAttribute('aria-label', 'Explore ' + product.title);
    $('#archiveProductTitle').textContent = product.title;
    $('#archiveDescription').textContent = product.description + ' The graphic is the story.';
    $('#archiveArtwork').src = imageFor(product, 'detail');
    $('#archiveArtwork').alt = product.title + ' artwork concept detail';
    $('#archiveNumber').textContent = position;
  }

  function cyclePiece(step) {
    const list = collection();
    const index = list.findIndex(product => product.id === current().id);
    selectPiece(list[(index + step + list.length) % list.length].id);
  }

  function renderCollection() {
    const list = collection();
    $('#studyGrid').innerHTML = list.map(product => `<button class="study-product" data-piece="${product.id}" aria-label="Explore ${escapeText(product.title)}"><div><img src="${imageFor(product)}" alt="${escapeText(product.title)} front garment concept" loading="lazy"><span>${escapeText(product.label)}</span></div><h3>${escapeText(product.title)}</h3><p>${escapeText(product.slogan)}</p></button>`).join('');
    $('#collectionEdit').dataset.realm = state.realm;
    $('#collectionEditTitle').textContent = state.realm === 'angels' ? 'The Angels edit.' : 'The Demons edit.';
    $('#collectionEditDescription').textContent = `${state.realm === 'angels' ? 'Seven' : 'Six'} pieces. The spatial experience always has a straightforward collection alternative.`;
  }

  function setRealm(realm, animate = true) {
    if (!defaults[realm]) return;
    state.realm = realm;
    document.body.dataset.realm = realm;
    $$('[data-realm]', $('.realm-switch')).forEach(button => button.setAttribute('aria-pressed', String(button.dataset.realm === realm)));
    $('#sceneMark').src = `../dist/preview/brand/favicon-${realm}.svg`;
    $('#worldCaption').innerHTML = realm === 'angels' ? 'THE LIGHT WITHIN<br><span>ANGELS / SEVEN PIECES</span>' : 'THE FIRE WITHIN<br><span>DEMONS / SIX PIECES</span>';
    $('#atmosphereObject').src = `../dist/assets/${realm === 'angels' ? 'feather' : 'petal'}.webp`;
    $('#thresholdExplore').innerHTML = `Enter the ${realm === 'angels' ? 'Angels' : 'Demons'} collection <span>↗</span>`;
    buildRail();
    selectPiece(state.remembered[realm]);
    renderCollection();
    if (animate && canMove()) gsap.fromTo($('.direction-scene:not([hidden])'), { opacity: .35 }, { opacity: 1, duration: .65, clearProps: 'opacity', overwrite: true });
    updateReviewURL();
  }

  function clearTransition() {
    focusTicket++;
    $$('.transition-garment').forEach(image => { window.gsap?.killTweensOf(image); image.remove(); });
    $('#focusImage').style.opacity = '';
  }

  function floatGarment(source, target, sourceURL, complete) {
    if (!canMove() || !source || !target || !source.width || !target.width) { complete?.(); return; }
    const ghost = document.createElement('img');
    ghost.className = 'transition-garment';
    ghost.src = sourceURL;
    ghost.alt = '';
    Object.assign(ghost.style, { left: source.left + 'px', top: source.top + 'px', width: source.width + 'px', height: source.height + 'px' });
    // Dialog content belongs to the top layer, so the opening ghost is placed inside it.
    (pieceDialog.open ? pieceDialog : document.body).append(ghost);
    gsap.to(ghost, { left: target.left, top: target.top, width: target.width, height: target.height, duration: .48, ease: 'power3.inOut', onComplete: () => { ghost.remove(); complete?.(); } });
  }

  function lockScroll() { document.body.style.overflow = 'hidden'; }
  function unlockScroll() { if (!pieceDialog.open && !bagDialog.open) document.body.style.overflow = ''; }

  function selectSize(size) {
    state.size = ['S', 'M', 'L', 'XL', 'XXL'].includes(size) ? size : null;
    $$('[data-size]', $('#focusSizes')).forEach(button => button.setAttribute('aria-pressed', String(button.dataset.size === state.size)));
    $('#focusAdd').disabled = !state.size;
  }

  function setFocusView(view) {
    if (!state.focused || !['front', 'back', 'detail'].includes(view)) return;
    clearTransition();
    state.view = view;
    $('#focusImage').src = imageFor(state.focused, view);
    $('#focusImage').alt = state.focused.title + (view === 'detail' ? ' artwork concept detail' : ` ${view} garment view`);
    $('.focus-media').classList.toggle('is-artwork', view === 'detail');
    $$('[data-view]', pieceDialog).forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
  }

  function openPiece(id, sourceElement, view = 'front') {
    const product = find(id);
    if (!product) return;
    if (product.realm !== state.realm) setRealm(product.realm, false);
    selectPiece(product.id);
    clearTransition();
    state.origin = sourceElement || $(`.rail-piece[data-piece="${id}"] img`);
    const originRect = state.origin?.getBoundingClientRect();
    state.focused = product;
    state.size = null;
    $('#focusRealm').textContent = 'THE ' + product.realm.toUpperCase() + ' COLLECTION';
    $('#focusTitle').textContent = product.title;
    $('#focusSlogan').textContent = product.slogan;
    $('#focusDescription').textContent = product.description;
    $('#focusStatus').textContent = '';
    selectSize(null);
    setFocusView(view);
    pieceDialog.showModal();
    pieceDialog.scrollTop = 0;
    $('.focus-copy').scrollTop = 0;
    lockScroll();
    if (view === 'front' && originRect && canMove()) {
      const ticket = ++focusTicket;
      $('#focusImage').style.opacity = '0';
      floatGarment(originRect, $('#focusImage').getBoundingClientRect(), imageFor(product), () => { if (ticket === focusTicket) $('#focusImage').style.opacity = ''; });
      gsap.fromTo($('.focus-copy'), { opacity: .2 }, { opacity: 1, duration: .3, delay: .16, clearProps: 'opacity', overwrite: true });
    }
  }

  function closePiece() {
    if (!pieceDialog.open) return;
    const source = $('#focusImage').getBoundingClientRect();
    const target = state.origin?.isConnected ? state.origin.getBoundingClientRect() : null;
    const url = state.focused ? imageFor(state.focused, state.view) : null;
    const shouldMove = state.view === 'front' && target && target.bottom > 0 && target.top < innerHeight;
    clearTransition();
    pieceDialog.close();
    if (shouldMove && url) floatGarment(source, target, url);
  }

  function announce(message) {
    clearTimeout(statusTimer);
    $('#boardStatus').textContent = message;
    $('#boardStatus').hidden = false;
    statusTimer = setTimeout(() => { $('#boardStatus').hidden = true; }, 3500);
  }

  function renderBag() {
    $('#studyBagCount').textContent = String(state.bag.length);
    $('#openStudyBag').setAttribute('aria-label', `Open temporary concept bag, ${state.bag.length} pieces`);
    $('#studyBagItems').innerHTML = state.bag.length ? state.bag.map((item, index) => {
      const product = find(item.id);
      return `<div class="study-bag-row"><img src="${imageFor(product)}" alt="${escapeText(product.title)}"><div><h3>${escapeText(product.title)}</h3><p>${product.realm.toUpperCase()} / SIZE ${item.size}</p></div><button data-remove="${index}" aria-label="Remove ${escapeText(product.title)}">×</button></div>`;
    }).join('') : '<p>Your story is still unwritten.</p>';
  }

  function applyMotionPreference() {
    document.body.classList.toggle('no-motion', !state.motion || reducedMotion.matches);
    if (!canMove()) clearTransition();
  }

  on($('.direction-switch'), 'click', event => { const button = event.target.closest('[data-direction]'); if (button) setDirection(button.dataset.direction); });
  on($('.realm-switch'), 'click', event => { const button = event.target.closest('[data-realm]'); if (button) setRealm(button.dataset.realm); });
  on($('#directionSelect'), 'change', event => setDirection(event.target.value));
  on($('#motionToggle'), 'change', event => { state.motion = event.target.checked; applyMotionPreference(); });
  on($('#neighborsToggle'), 'change', event => { state.neighbours = event.target.checked; document.body.classList.toggle('hide-neighbours', !state.neighbours); });
  on(reducedMotion, 'change', applyMotionPreference);
  on($('#tweaksToggle'), 'click', () => { const panel = $('#tweaks'); panel.hidden = !panel.hidden; $('#tweaksToggle').setAttribute('aria-expanded', String(!panel.hidden)); });
  on($('#closeTweaks'), 'click', () => { $('#tweaks').hidden = true; $('#tweaksToggle').setAttribute('aria-expanded', 'false'); $('#tweaksToggle').focus(); });
  $$('[data-jump]').forEach(button => on(button, 'click', () => {
    const target = document.getElementById(button.dataset.jump);
    window.scrollTo({ top: target.getBoundingClientRect().top + scrollY - 84, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
  }));
  on(rail, 'click', event => {
    const button = event.target.closest('[data-piece]');
    if (!button || Date.now() < suppressClickUntil) return;
    if (button.dataset.piece === current().id) openPiece(current().id, $('img', button));
    else selectPiece(button.dataset.piece);
  });
  on($('#studyGrid'), 'click', event => { const button = event.target.closest('[data-piece]'); if (button) openPiece(button.dataset.piece, $('img', button)); });
  on($('#previousPiece'), 'click', () => cyclePiece(-1));
  on($('#nextPiece'), 'click', () => cyclePiece(1));
  on($('#explorePiece'), 'click', () => openPiece(current().id, $('.rail-piece.current img')));
  on($('#thresholdExplore'), 'click', () => openPiece(current().id, $('#thresholdImage')));
  on($('#thresholdGarment'), 'click', () => openPiece(current().id, $('#thresholdImage')));
  on($('#archiveGarment'), 'click', () => openPiece(current().id, $('#archiveImage')));
  on($('#archiveInspect'), 'click', () => openPiece(current().id, $('#archiveImage'), 'detail'));
  on($('#archiveDetail'), 'click', () => openPiece(current().id, $('#archiveImage'), 'detail'));
  on($('#wardrobeStage'), 'keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    cyclePiece(event.key === 'ArrowRight' ? 1 : -1);
    $('.rail-piece.current').focus({ preventScroll: true });
  });
  on($('#wardrobeStage'), 'pointerdown', event => {
    if (event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, engaged: false };
  });
  on($('#wardrobeStage'), 'pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.engaged && Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      drag.engaged = true;
      $('#wardrobeStage').setPointerCapture(event.pointerId);
      $('#wardrobeStage').classList.add('is-dragging');
    }
    if (drag.engaged) {
      if (event.cancelable) event.preventDefault();
      if (!reducedMotion.matches && state.motion) rail.style.translate = `${dx * .22}px 0`;
    }
  });
  function endDrag(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const previous = drag;
    drag = null;
    rail.style.translate = '';
    $('#wardrobeStage').classList.remove('is-dragging');
    if (previous.engaged) {
      suppressClickUntil = Date.now() + 400;
      if (event.type !== 'pointercancel' && Math.abs(event.clientX - previous.x) > 35) cyclePiece(event.clientX < previous.x ? 1 : -1);
    }
  }
  on($('#wardrobeStage'), 'pointerup', endDrag);
  on($('#wardrobeStage'), 'pointercancel', endDrag);
  on($('#wardrobeStage'), 'wheel', event => {
    if (Math.abs(event.deltaX) < Math.abs(event.deltaY) || Math.abs(event.deltaX) < 4) return;
    event.preventDefault();
    wheelSum += event.deltaX;
    if (Date.now() > wheelLockUntil && Math.abs(wheelSum) > 55) {
      cyclePiece(wheelSum > 0 ? 1 : -1);
      wheelSum = 0;
      wheelLockUntil = Date.now() + 450;
    }
  }, { passive: false });
  on($('.focus-views'), 'click', event => { const button = event.target.closest('[data-view]'); if (button) setFocusView(button.dataset.view); });
  on($('#focusSizes'), 'click', event => { const button = event.target.closest('[data-size]'); if (button) selectSize(button.dataset.size); });
  on($('#focusAdd'), 'click', () => {
    if (!state.focused || !state.size) return;
    if (state.bag.length >= 30) { $('#focusStatus').textContent = 'The concept bag is full. Remove a piece before adding another.'; return; }
    const message = `${state.focused.title} / ${state.size} added to the temporary concept bag.`;
    state.bag.push({ id: state.focused.id, size: state.size });
    renderBag();
    closePiece();
    announce(message);
  });
  on($('#openStudyBag'), 'click', () => { renderBag(); bagDialog.showModal(); lockScroll(); });
  on($('#studyBagItems'), 'click', event => { const button = event.target.closest('[data-remove]'); if (button) { state.bag.splice(Number(button.dataset.remove), 1); renderBag(); } });
  on($('[data-close]', pieceDialog), 'click', closePiece);
  on($('[data-close]', bagDialog), 'click', () => bagDialog.close());
  on(pieceDialog, 'close', () => { focusTicket++; $('#focusImage').style.opacity = ''; unlockScroll(); });
  on(pieceDialog, 'cancel', event => { event.preventDefault(); closePiece(); });
  on(bagDialog, 'close', unlockScroll);
  for (const dialog of [pieceDialog, bagDialog]) on(dialog, 'click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog === pieceDialog ? closePiece() : dialog.close();
  });
  on(document, 'keydown', event => {
    if (event.key !== 'Escape') return;
    if (bagDialog.open) { event.preventDefault(); bagDialog.close(); }
    else if (pieceDialog.open) { event.preventDefault(); closePiece(); }
    else if (!$('#tweaks').hidden) $('#closeTweaks').click();
  });
  $$('.frame-sheet-links').forEach(holder => {
    const clip = Number(holder.dataset.clip);
    const total = clip === 1 ? 531 : clip === 2 ? 690 : 368;
    holder.innerHTML = Array.from({ length: Number(holder.dataset.sheets) }, (_, index) => {
      const first = index * 100;
      const last = Math.min(total - 1, first + 99);
      return `<a href="references/clip-0${clip}-all-frames-${String(index + 1).padStart(2, '0')}.jpg" target="_blank" rel="noopener">Frames ${first}–${last} · ${(first / 30).toFixed(2)}–${(last / 30).toFixed(2)}s ↗</a>`;
    }).join('');
  });
  const visibility = () => document.body.classList.toggle('is-away', document.hidden || !canvasVisible);
  const observer = new IntersectionObserver(([entry]) => { canvasVisible = entry.isIntersecting; visibility(); }, { threshold: .05 });
  observer.observe($('#conceptCanvas'));
  on(document, 'visibilitychange', visibility);
  on(window, 'pagehide', event => { if (!event.persisted) { clearTransition(); clearTimeout(statusTimer); observer.disconnect(); events.abort(); } });

  if (products.length) {
    applyMotionPreference();
    setRealm(state.realm, false);
    setDirection(state.direction, false);
    renderBag();
    if (canMove()) {
      const scene = $('.direction-scene:not([hidden])');
      gsap.timeline({ defaults: { ease: 'power3.out' } })
        .fromTo($('h1', scene), { y: 8 }, { y: 0, duration: .55, clearProps: 'transform' })
        .fromTo($('.eyebrow', scene), { y: 5 }, { y: 0, duration: .4, clearProps: 'transform' }, .05);
    }
  }
  window.ADDesignReview = { getState: () => ({ direction: state.direction, realm: state.realm, garment: current()?.id, bagCount: state.bag.length }), setDirection, setRealm };
})();
