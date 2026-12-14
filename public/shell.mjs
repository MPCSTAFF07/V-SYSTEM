const sidebar = document.getElementById('system-sidebar');

const pages = [
  { id: 'home', title: 'ホーム', href: '/' },
  { id: 'mapban', title: 'MAPBAN', href: '/mapban' },
];

const brand = document.createElement('a');
brand.className = 'brand';
brand.href = '/';
brand.innerHTML = '<span class="brand-icon" aria-hidden="true"><i></i><i></i><i></i></span><strong>V-SYSTEM</strong>';
brand.setAttribute('aria-label', 'V-SYSTEM ホーム');

const nav = document.createElement('nav');
nav.className = 'system-nav';
nav.setAttribute('aria-label', 'メインメニュー');

for (const page of pages) {
  const link = document.createElement('a');
  link.href = page.href;
  link.textContent = page.title;
  if (page.id === sidebar.dataset.page) link.setAttribute('aria-current', 'page');
  nav.append(link);
}

sidebar.append(brand, nav);
