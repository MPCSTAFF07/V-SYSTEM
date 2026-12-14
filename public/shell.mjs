const sidebar = document.getElementById('system-sidebar');

const pages = [
  { id: 'home', title: 'ホーム', href: '/' },
  { id: 'mapban', title: 'MAPBAN', href: '/mapban' },
];

const brand = document.createElement('a');
brand.className = 'brand';
brand.href = '/';
brand.innerHTML = '<img src="/egk.svg" width="94" height="27" alt="EGK"><strong>V-SYSTEM</strong>';
brand.setAttribute('aria-label', 'V-SYSTEM ホーム');

const nav = document.createElement('nav');
nav.className = 'system-nav';
nav.setAttribute('aria-label', 'メインメニュー');

for (const page of pages) {
  const link = document.createElement('a');
  link.href = page.href;
  link.textContent = page.title;
  link.dataset.page = page.id;
  if (page.id === sidebar.dataset.page) link.setAttribute('aria-current', 'page');
  nav.append(link);
}

sidebar.append(brand, nav);

const signature = document.createElement('div');
signature.className = 'signature';
signature.textContent = 'EGG KINGDOM';
sidebar.append(signature);
