(() => {
  'use strict';

  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const controls = document.querySelector('.calc-controls');
  const byId = id => document.getElementById(id);
  const readNumber = id => {
    const input = byId(id);
    const value = Number(input.value);
    return Number.isFinite(value) ? Math.min(Number(input.max) || Infinity, Math.max(0, value)) : 0;
  };

  function updateCosts() {
    const core = byId('topology').value === '226' ? 226 : 127;
    const staging = byId('staging').checked ? 80.5 : 0;
    const media = Math.max(readNumber('storage') - 10, 0) * 0.015
      + Math.max(readNumber('writes') - 1, 0) * 4.5
      + Math.max(readNumber('reads') - 10, 0) * 0.36;
    const videoEnabled = byId('video').checked;
    const video = videoEnabled
      ? Math.ceil(readNumber('storedMinutes') / 1000) * 5 + readNumber('playedMinutes') * 0.001
      : 0;
    byId('videoFields').hidden = !videoEnabled;
    for (const [id, amount] of Object.entries({coreCost: core, stagingCost: staging, mediaCost: media, videoCost: video, costTotal: core + staging + media + video})) {
      byId(id).textContent = money.format(amount);
    }
  }

  controls.addEventListener('input', updateCosts);
  controls.addEventListener('change', updateCosts);
  controls.addEventListener('submit', event => event.preventDefault());
  updateCosts();

  document.querySelectorAll('.table-wrap').forEach(container => {
    container.tabIndex = 0;
    container.setAttribute('role', 'region');
    container.setAttribute('aria-label', container.querySelector('caption')?.textContent || 'Scrollable report table');
  });

  const printButton = document.querySelector('.print-button');
  printButton.hidden = false;
  printButton.addEventListener('click', () => window.print());

  // Closed disclosure bodies must also be included in printed and PDF copies.
  let closedBeforePrint = [];
  window.addEventListener('beforeprint', () => {
    closedBeforePrint = [...document.querySelectorAll('main details:not([open]):not(.mobile-toc)')];
    closedBeforePrint.forEach(detail => { detail.open = true; });
  });
  window.addEventListener('afterprint', () => {
    closedBeforePrint.forEach(detail => { detail.open = false; });
    closedBeforePrint = [];
  });

  const navLinks = [...document.querySelectorAll('.sidebar nav a')];
  const sections = navLinks.map(link => document.querySelector(link.hash));
  let scheduled = false;
  function updateNavigation() {
    scheduled = false;
    let current = sections[0];
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= 160) current = section;
    }
    navLinks.forEach(link => {
      const active = link.hash === `#${current.id}`;
      link.classList.toggle('active', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', () => {
    if (!scheduled) { scheduled = true; requestAnimationFrame(updateNavigation); }
  }, { passive: true });
  window.addEventListener('resize', updateNavigation);
  updateNavigation();

  document.querySelectorAll('.mobile-toc nav a').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      document.querySelector('.mobile-toc').open = false;
      location.hash = link.hash;
    });
  });
})();
