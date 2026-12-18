(() => {
  'use strict';

  const products = Array.isArray(window.MACACI_PRODUCTS) ? window.MACACI_PRODUCTS : [];
  const byId = new Map(products.map(product => [product.id, product]));
  const app = document.getElementById('app');
  const compositionDataUrl = new URL(
    './zlozenie.json',
    document.currentScript?.src || document.baseURI,
  );
  let compositionData = {};
  let compositionDataLoaded = false;
  let compositionDataError = false;
  const DELIVERY_PRICE = 3;
  const CART_KEY = 'macaci-raj-cart-v1';
  const categories = {
    dry: {
      title: 'Suché krmivo',
      description: 'Granuly pre každodenné misky, vyberané podľa značky, zloženia aj veľkosti balenia.',
      icon: '◌',
    },
    wet: {
      title: 'Mokré krmivo',
      description: 'Konzervy a kapsičky s prehľadom príchutí, hmotností a cien z produktového zošita.',
      icon: '◉',
    },
    treats: {
      title: 'Maškrty',
      description: 'Malá odmena, ktorá spraví obyčajný deň o kúsok lepším.',
      icon: '✳',
    },
    trial: {
      title: 'Skúšobné balenia',
      description: 'Menšie porcie pripravené na vyskúšanie z bežného produktového sortimentu.',
      icon: '✦',
    },
    feeders: {
      title: 'Smart kŕmidlá',
      description: 'Automatické kŕmidlá a dávkovače z produktového katalógu.',
      icon: '⌁',
    },
    toilets: {
      title: 'Smart toalety',
      description: 'Inteligentné riešenia pre pohodlnejšiu starostlivosť o mačaciu hygienu.',
      icon: '⌂',
    },
  };

  let storageAvailable = true;
  let cart = readCart();
  let toastTimer;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[character]);
  }

  function safeExternalUrl(value) {
    if (typeof value !== 'string') return '';
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
    } catch {
      return '';
    }
  }

  function money(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 'Cena nedostupná';
    return new Intl.NumberFormat('sk-SK', { style: 'currency', currency: 'EUR' }).format(value);
  }

  function readCart() {
    try {
      const saved = window.localStorage.getItem(CART_KEY);
      const parsed = saved ? JSON.parse(saved) : {};
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return Object.fromEntries(
        Object.entries(parsed).filter(([id, quantity]) =>
          byId.has(id)
          && Number.isInteger(quantity)
          && quantity > 0
          && isOrderable(byId.get(id)),
        ),
      );
    } catch {
      storageAvailable = false;
      return {};
    }
  }

  function saveCart() {
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
      storageAvailable = true;
    } catch {
      storageAvailable = false;
    }
  }

  function isOrderable(product) {
    return Boolean(product)
      && typeof product.price === 'number'
      && Number.isFinite(product.price)
      && product.price > 0;
  }

  function cartProducts() {
    return Object.entries(cart)
      .map(([id, quantity]) => ({ product: byId.get(id), quantity }))
      .filter(item => item.product && isOrderable(item.product));
  }

  function cartTotalQuantity() {
    return cartProducts().reduce((sum, item) => sum + item.quantity, 0);
  }

  function updateCartCount() {
    const badge = document.getElementById('cart-count');
    if (badge) badge.textContent = String(cartTotalQuantity());
  }

  function showToast(message) {
    document.querySelector('.toast')?.remove();
    window.clearTimeout(toastTimer);
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    document.body.append(toast);
    toastTimer = window.setTimeout(() => toast.remove(), 2600);
  }

  function addToCart(id, quantity = 1) {
    const product = byId.get(id);
    if (!isOrderable(product)) {
      showToast('Tento produkt nemá uvedenú cenu a nemožno ho vložiť do košíka.');
      return;
    }
    cart[id] = (cart[id] || 0) + quantity;
    saveCart();
    updateCartCount();
    showToast(`${product.name} je v košíku.`);
    render();
  }

  function changeQuantity(id, amount) {
    const next = (cart[id] || 0) + amount;
    if (next < 1) delete cart[id];
    else cart[id] = next;
    saveCart();
    render();
  }

  function removeFromCart(id) {
    delete cart[id];
    saveCart();
    render();
  }

  function getRoute() {
    const hash = window.location.hash || '#/';
    const value = hash.slice(1);
    const question = value.indexOf('?');
    const path = question < 0 ? value : value.slice(0, question);
    const query = question < 0 ? '' : value.slice(question + 1);
    return { path: path || '/', params: new URLSearchParams(query) };
  }

  function iconPaw() {
    return '<svg viewBox="0 0 64 64" aria-hidden="true"><ellipse cx="32" cy="42" rx="14" ry="11" fill="currentColor"/><ellipse cx="14" cy="27" rx="6" ry="8" fill="currentColor" transform="rotate(-25 14 27)"/><ellipse cx="27" cy="17" rx="6" ry="8" fill="currentColor" transform="rotate(-8 27 17)"/><ellipse cx="40" cy="17" rx="6" ry="8" fill="currentColor" transform="rotate(8 40 17)"/><ellipse cx="52" cy="27" rx="6" ry="8" fill="currentColor" transform="rotate(25 52 27)"/></svg>';
  }

  function productPhotoUrl(product) {
    if (!product) return '';
    if (product.isTrial && product.parentId) {
      const parent = byId.get(product.parentId);
      if (parent?.photoUrl) return parent.photoUrl.replace(/^\//, '');
    }
    if (product.photoUrl) return product.photoUrl.replace(/^\//, '');
    const id = String(product.id || '');
    const category = /^S\d{3}$/.test(id)
      ? 'suche-krmivo'
      : /^M\d{3}$/.test(id)
        ? 'mokre-krmivo'
        : /^P\d{3}$/.test(id)
          ? 'maskrty'
          : /^F\d{3}$/.test(id)
            ? 'smart-krmidla'
            : /^T\d{3}$/.test(id)
              ? 'smart-toalety'
              : '';
    return category ? `assets/Macaci_raj_foto_produktov/images/${category}/${id}.jpg` : '';
  }

  function productPhotoFallbackUrl(product) {
    if (!product) return '';
    const id = String(product.id || '');
    const category = product.category === 'dry'
      ? 'suche-krmivo'
      : product.category === 'wet'
        ? 'mokre-krmivo'
        : product.category === 'treats' || product.category === 'trial'
          ? 'maskrty'
          : product.category === 'feeders'
            ? 'smart-krmidla'
            : product.category === 'toilets'
              ? 'smart-toalety'
              : /^S\d{3}$/.test(id)
                ? 'suche-krmivo'
                : /^M\d{3}$/.test(id)
                  ? 'mokre-krmivo'
                  : /^P\d{3}$/.test(id)
                    ? 'maskrty'
                    : /^F\d{3}$/.test(id)
                      ? 'smart-krmidla'
                      : /^T\d{3}$/.test(id)
                        ? 'smart-toalety'
                        : '';
    return category ? `assets/Macaci_raj_foto_produktov/images/${category}/${id}.jpg` : '';
  }

  function productImageMarkup(product, detail = false) {
    const primary = productPhotoUrl(product);
    const fallback = productPhotoFallbackUrl(product);
    if (!primary) {
      return `<div class="visual-placeholder" role="img" aria-label="Fotografia produktu ${escapeHtml(product.name)} nie je k dispozícii">${iconPaw()}<span>Fotografia nie je k dispozícii</span></div>`;
    }
    const fallbackAttribute = fallback && fallback !== primary
      ? ` data-fallback="${escapeHtml(fallback)}"`
      : '';
    return `<img src="${escapeHtml(primary)}" alt="${escapeHtml(product.name)}" loading="${detail ? 'eager' : 'lazy'}" decoding="async"${fallbackAttribute} onerror="if(this.dataset.fallback){const fallback=this.dataset.fallback;this.removeAttribute('data-fallback');this.src=fallback}else{this.replaceWith(Object.assign(document.createElement('span'),{className:'photo-missing',textContent:'Fotografia sa nepodarilo načítať'}))}">`;
  }

  function productVisual(product, detail = false) {
    const status = productImageMarkup(product, detail);
    return detail
      ? `<div class="product-detail__visual">${status}</div>`
      : `<div class="product-card__visual">${status}${product.photoStatus === 'verified' ? '<span class="photo-status">Ilustrácia</span>' : '<span class="photo-status">Ilustrácia nie je k dispozícii</span>'}</div>`;
  }

  function formatPackage(product) {
    return product.package || (product.weightGrams ? `${product.weightGrams} g` : 'Balenie neuvedené');
  }

  function nonBreakingUnit(value) {
    return String(value ?? '')
      .replace(/\s+/g, ' ')
      .replace(/(\d(?:[.,]\d+)?)\s*(kg|g|l)\b/giu, '$1\u00a0$2');
  }

  function packageMatchesWeight(product) {
    if (product.weightGrams == null || !product.package) return false;
    const normalized = String(product.package).replace(/\s+/g, '').toLocaleLowerCase('sk');
    const match = normalized.match(/^(\d+(?:[.,]\d+)?)(g|kg)$/);
    if (!match) return false;
    const amount = Number(match[1].replace(',', '.'));
    const grams = match[2] === 'kg' ? amount * 1000 : amount;
    return grams === product.weightGrams;
  }

  function cartIconSvg() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 1.9-1.4L20 8H7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.5" cy="19" r="1.2" fill="currentColor"/><circle cx="17" cy="19" r="1.2" fill="currentColor"/></svg>';
  }

  function checkIconSvg() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4L19 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function animateCartButton(productId) {
    const button = document.querySelector(`[data-add="${CSS.escape(String(productId))}"]`);
    if (!button) return;
    button.classList.add('is-added');
    button.innerHTML = checkIconSvg();
    window.setTimeout(() => {
      button.classList.remove('is-added');
      button.innerHTML = cartIconSvg();
    }, 700);
  }

  function productCard(product) {
    const orderable = isOrderable(product);
    const isSmart = product.category === 'feeders' || product.category === 'toilets';
    let firstMeta = '';
    let secondMeta = '';
    let priceMeta = '';

    if (isSmart) {
      firstMeta = `<strong>Balenie:</strong> ${escapeHtml(nonBreakingUnit(formatPackage(product)))}`;
      if (product.volumeLitres != null) {
        const volume = `${String(product.volumeLitres).replace('.', ',')}\u00a0l`;
        secondMeta = `<strong>Objem:</strong> ${escapeHtml(volume)}`;
      } else if (product.parameters) {
        secondMeta = escapeHtml(String(product.parameters).replace(/\s+/g, ' '));
      } else if (product.type) {
        secondMeta = `<strong>Typ:</strong> ${escapeHtml(product.type)}`;
      }
    } else {
      const packageText = nonBreakingUnit(formatPackage(product));
      firstMeta = `<strong>Balenie:</strong> ${escapeHtml(packageText)}`;
      const flavorMeta = product.flavor ? `<strong>Príchuť:</strong> ${escapeHtml(product.flavor)}` : '';
      if (product.pricePerKg != null) {
        const pricePerKg = `${money(product.pricePerKg).replace(/\s/g, '\u00a0')}/kg`;
        priceMeta = `<strong>Cena za kg:</strong> <span class="nowrap">${escapeHtml(pricePerKg)}</span>`;
      }
      secondMeta = flavorMeta;
    }

    const safeId = encodeURIComponent(product.id);
    return `
      <article class="product-card">
        <a class="product-card__link" href="#/product/${safeId}" aria-label="Detail produktu ${escapeHtml(product.name)}">
          ${productVisual(product)}
        </a>
        <div class="product-card__body">
          <p class="product-brand">${escapeHtml(product.brand || 'Značka neuvedená')}</p>
          <a class="product-name" href="#/product/${safeId}">${escapeHtml(product.name)}</a>
          <div class="product-meta">
            <span class="product-meta__line">${firstMeta}</span>
            ${secondMeta ? `<span class="product-meta__line">${secondMeta}</span>` : ''}
            ${priceMeta ? `<span class="product-meta__line">${priceMeta}</span>` : ''}
          </div>
          <div class="product-bottom">
            <span class="product-price-wrap"><strong class="product-price ${orderable ? '' : 'product-price--missing'}">${escapeHtml(money(product.price).replace(/\s/g, '\u00a0'))}</strong>${product.priceNote ? '<small class="price-note">Orientačná</small>' : ''}</span>
            <button class="icon-button" type="button" data-add="${escapeHtml(product.id)}" ${orderable ? '' : 'disabled'} aria-label="${orderable ? `Pridať ${escapeHtml(product.name)} do košíka` : `Produkt ${escapeHtml(product.name)} nemá cenu`}" data-tooltip="${orderable ? 'Pridať do košíka' : 'Cena produktu nie je dostupná'}" title="${orderable ? 'Pridať do košíka' : 'Cena produktu nie je dostupná'}">${cartIconSvg()}</button>
          </div>
        </div>
      </article>`;
  }

  function cardGrid(items, className = '') {
    if (!items.length) return emptyState('Nenašli sme žiadne produkty', 'Skúste zmeniť filtre alebo hľadaný výraz.');
    return `<div class="product-grid ${className}">${items.map(productCard).join('')}</div>`;
  }

  function emptyState(title, message, action = '<a class="button" href="#/">Späť na úvod</a>') {
    return `<div class="empty-state"><span class="empty-state__symbol" aria-hidden="true">✦</span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(message)}</p>${action}</div>`;
  }

  function homePage() {
    const featured = products.filter(product => !product.isTrial && isOrderable(product)).slice(0, 4);
    const tiles = [
      ['dry', 'Suché krmivo', 'Kvalitné granuly pre každú misku.', 'assets/Macaci_raj_foto_produktov/images/suche-krmivo/S001.jpg'],
      ['wet', 'Mokré krmivo', 'Konzervy a kapsičky s chuťou.', 'assets/Macaci_raj_foto_produktov/images/mokre-krmivo/M001.jpg'],
      ['treats', 'Maškrty', 'Malá odmena, veľká radosť.', 'assets/Macaci_raj_foto_produktov/images/maskrty/P001.jpg'],
      ['feeders', 'Smart kŕmidlá', 'Pohodlnejšie dávkovanie krmiva.', 'assets/Macaci_raj_foto_produktov/images/smart-krmidla/F001.jpg'],
      ['toilets', 'Smart toalety', 'Čistota s inteligentným prístupom.', 'assets/Macaci_raj_foto_produktov/images/smart-toalety/T001.jpg'],
    ];
    return `
      <section class="hero">
        <div class="hero-copy">
          <div class="hero-title-row">
            <h1><span>Vitajte v Mačacom</span> <span>raji!</span></h1>
            <span class="hero-title-paw" aria-hidden="true">🐾</span>
          </div>
          <p>Od prvej maškrty po smart kŕmidlo.</p>
          <div class="hero-actions">
            <a class="button hero-cta" href="#categories">
              <svg class="hero-cta__paw" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="currentColor" d="M12 13.2c-3.15 0-5.7 2.25-5.7 5.02 0 1.08.74 1.78 1.75 1.78 1.12 0 2.05-.72 3.95-.72s2.83.72 3.95.72c1.01 0 1.75-.7 1.75-1.78 0-2.77-2.55-5.02-5.7-5.02ZM6.02 10.92c1.18.28 2.38-.58 2.69-1.91.31-1.34-.39-2.65-1.57-2.93-1.18-.28-2.38.58-2.69 1.91-.31 1.34.39 2.65 1.57 2.93Zm11.96 0c1.18-.28 1.88-1.59 1.57-2.93-.31-1.33-1.51-2.19-2.69-1.91-1.18.28-1.88 1.59-1.57 2.93.31 1.33 1.51 2.19 2.69 1.91ZM9.33 7.83c1.05-.13 1.76-1.3 1.58-2.61-.18-1.32-1.19-2.28-2.24-2.15-1.05.13-1.76 1.3-1.58 2.61.18 1.32 1.19 2.28 2.24 2.15Zm5.34 0c1.05.13 2.06-.83 2.24-2.15.18-1.31-.53-2.48-1.58-2.61-1.05-.13-2.06.83-2.24 2.15-.18 1.31.53 2.48 1.58 2.61Z"/>
              </svg>
              <span>Preskúmať ponuku</span>
              <svg class="hero-cta__arrow" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </a>
          </div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <span class="hero-art__halo"></span>
          <div class="hero-art__cat">
            <img src="assets/hero-macicka.jpg" alt="" loading="eager" decoding="async">
          </div>
        </div>
      </section>
      <section class="section category-section" id="categories">
        <div class="section-heading category-heading"><h2>Nakupujte podľa kategórie</h2></div>
        <div class="category-grid">${tiles.map(([slug, title, copy, image]) => `
          <a class="category-tile" href="#/category/${slug}">
            <span class="category-tile__icon" aria-hidden="true"><img src="${image}" alt="" loading="lazy" decoding="async"></span>
            <h3>${title}</h3>
          </a>`).join('')}
        </div>
      </section>
      <section class="section">
        <div class="section-heading category-heading"><h2>Odporúčame</h2></div>
        ${cardGrid(featured)}
      </section>`;
  }

  function categoryProducts(category) {
    if (category === 'trial') return products.filter(product => product.isTrial);
    return products.filter(product => !product.isTrial && product.category === category);
  }

  function catalogPage({ category, query = '', trialCategory = '' }) {
    const meta = categories[category];
    const isSearch = query.length > 0;
    const isTrialCatalog = category === 'trial' || Boolean(trialCategory);
    const title = isSearch
      ? `Výsledky pre „${query}“`
      : (isTrialCatalog ? 'Skúšobné balenia' : (meta?.title || 'Produkty'));
    const description = isSearch
      ? 'Vyhľadávanie prehľadáva názvy produktov, značky, príchute a balenia.'
      : (isTrialCatalog
        ? 'Vyberte skúšobné balenie podľa druhu produktu.'
        : (meta?.description || 'Prezrite si produkty z katalógu.'));
    const source = isTrialCatalog
      ? products.filter(product => product.isTrial)
      : (isSearch ? products : categoryProducts(category));
    const brands = [...new Set(source.map(product => product.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'sk'));
    const trialNotice = '';
    const trialCounts = isTrialCatalog
      ? source.reduce((counts, product) => {
          if (product.isTrial) counts[product.trialCategory] = (counts[product.trialCategory] || 0) + 1;
          return counts;
        }, {})
      : {};
    const allTrialCount = isTrialCatalog ? source.filter(product => product.isTrial).length : 220;
    const trialCategorySelect = isTrialCatalog
      ? `<div class="field filter-trial"><label for="filter-trial-category">Druh produktu</label><select id="filter-trial-category" data-filter="trial-category"><option value="" ${trialCategory ? '' : 'selected'}>Skúšobné balenia</option><option value="dry" ${trialCategory === 'dry' ? 'selected' : ''}>Suché krmivo</option><option value="wet" ${trialCategory === 'wet' ? 'selected' : ''}>Mokré krmivo</option><option value="treats" ${trialCategory === 'treats' ? 'selected' : ''}>Maškrty</option></select></div>`
      : '';
    const categorySelect = isSearch
      ? `<div class="field filter-category"><label for="filter-category">Kategória</label><select id="filter-category" data-filter="category"><option value="">Kategórie</option>${Object.entries(categories).map(([key, value]) => `<option value="${key}">${value.title}</option>`).join('')}</select></div>`
      : '';
    app.innerHTML = `
      <div class="breadcrumbs"><a href="#/">Domov</a><span aria-hidden="true">/</span><span>${escapeHtml(title)}</span></div>
      <header class="page-heading"><div><span class="eyebrow">${isSearch ? 'VÝSLEDKY V KATALÓGU' : 'MAČACÍ RAJ'}</span><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></div></header>
      ${trialNotice}
      <section class="catalog-tools" aria-label="Filtrovanie a zoradenie produktov">
        <div class="field filter-brand"><label for="filter-brand">Značka</label><select id="filter-brand" data-filter="brand"><option value="">Značky</option>${brands.map(brand => `<option value="${escapeHtml(brand)}">${escapeHtml(brand)}</option>`).join('')}</select></div>
        ${categorySelect}
        ${trialCategorySelect}
        <div class="field filter-weight"><label for="filter-weight">Balenie / hmotnosť</label><input id="filter-weight" data-filter="weight" type="search" value=""></div>
        <div class="price-filter">
          <div class="field filter-price"><label for="filter-min-price">Od (€)</label><input id="filter-min-price" data-filter="min-price" type="number" min="0" step="0.01" value=""></div>
          <div class="field filter-price"><label for="filter-max-price">Do (€)</label><input id="filter-max-price" data-filter="max-price" type="number" min="0" step="0.01" value=""></div>
        </div>
        <div class="field filter-sort"><label for="filter-sort">Zoradiť</label><select id="filter-sort" data-filter="sort"><option value="default">Odporúčané</option><option value="name">Názov A–Z</option><option value="price-low">Cena od najnižšej</option><option value="price-high">Cena od najvyššej</option><option value="weight">Hmotnosť</option></select></div>
      </section>
      <div class="catalog-meta"><span id="catalog-count"></span><button type="button" class="text-link" data-reset-filters>Zrušiť filtre</button></div>
      <div id="catalog-results"></div>`;
    updateCatalog(source, query, category, trialCategory);
  }

  function updateCatalog(source, query = '', category = '', trialCategory = '') {
    const results = document.getElementById('catalog-results');
    if (!results) return;
    const brand = document.getElementById('filter-brand')?.value || '';
    const weight = document.getElementById('filter-weight')?.value.trim().toLocaleLowerCase('sk') || '';
    const minPriceValue = document.getElementById('filter-min-price')?.value;
    const maxPriceValue = document.getElementById('filter-max-price')?.value;
    const minPrice = minPriceValue === '' || minPriceValue == null ? null : Number(minPriceValue);
    const maxPrice = maxPriceValue === '' || maxPriceValue == null ? null : Number(maxPriceValue);
    const sort = document.getElementById('filter-sort')?.value || 'default';
    const selectedCategory = document.getElementById('filter-category')?.value || '';
    const selectedTrialCategory = document.getElementById('filter-trial-category')?.value || trialCategory || '';
    let filtered = source.filter(product => {
      if (brand && product.brand !== brand) return false;
      if (weight && !`${product.package || ''} ${product.weightGrams || ''} ${product.volumeLitres || ''}`.toLocaleLowerCase('sk').includes(weight)) return false;
      if (minPrice != null && Number.isFinite(minPrice) && (product.price == null || product.price < minPrice)) return false;
      if (maxPrice != null && Number.isFinite(maxPrice) && (product.price == null || product.price > maxPrice)) return false;
      if (selectedTrialCategory) {
        if (!product.isTrial || product.trialCategory !== selectedTrialCategory) return false;
      }
      if (selectedCategory) {
        if (selectedCategory === 'trial' ? !product.isTrial : (product.isTrial || product.category !== selectedCategory)) return false;
      }
      if (query) {
        const searchable = [product.name, product.brand, product.flavor, product.package, product.type, product.description]
          .filter(Boolean).join(' ').toLocaleLowerCase('sk');
        if (!searchable.includes(query.toLocaleLowerCase('sk'))) return false;
      }
      return true;
    });
    const priceValue = product => product.price == null ? Number.POSITIVE_INFINITY : product.price;
    if (sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name, 'sk'));
    if (sort === 'price-low') filtered.sort((a, b) => priceValue(a) - priceValue(b));
    if (sort === 'price-high') filtered.sort((a, b) => priceValue(b) - priceValue(a));
    if (sort === 'weight') filtered.sort((a, b) => (a.weightGrams ?? Number.POSITIVE_INFINITY) - (b.weightGrams ?? Number.POSITIVE_INFINITY));
    document.getElementById('catalog-count').textContent = `${filtered.length} ${filtered.length === 1 ? 'produkt' : 'produktov'}`;
    results.innerHTML = cardGrid(filtered);
  }

  function productPage(id) {
    const product = byId.get(id);
    if (!product) {
      app.innerHTML = emptyState('Produkt sa nenašiel', 'Skontrolujte odkaz alebo pokračujte späť do obchodu.');
      return;
    }
    const specs = [
      ['Balenie', formatPackage(product)],
      ['Celková hmotnosť', product.weightGrams != null && !packageMatchesWeight(product) ? `${product.weightGrams} g` : null],
      ['Objem', product.volumeLitres != null ? `${product.volumeLitres} l` : null],
      ['Príchuť', product.flavor],
      ['Určenie', product.use],
      ['Typ', product.type],
    ].filter(([, value]) => value);
    const productData = compositionData[product.isTrial ? product.parentId : product.id];
    const mainIngredients = productData?.mainIngredients;
    const technicalParameters = productData?.technicalParameters;
    const orderable = isOrderable(product);
    const trialNotice = '';
    app.innerHTML = `
      <div class="breadcrumbs"><a href="#/">Domov</a><span aria-hidden="true">/</span><a href="#/category/${product.isTrial ? 'trial' : escapeHtml(product.category)}">${escapeHtml(product.categoryLabel)}</a><span aria-hidden="true">/</span><span>${escapeHtml(product.name)}</span></div>
      <section class="product-detail">
        ${productVisual(product, true)}
        <div class="product-detail__info">
          <span class="eyebrow">${escapeHtml(product.brand || 'Značka neuvedená')}</span>
          <h1>${escapeHtml(product.name)}</h1>
          ${product.flavor ? `<p>Príchuť: ${escapeHtml(product.flavor)}</p>` : ''}
          <div class="detail-price"><strong>${money(product.price)}</strong>${product.pricePerKg != null ? `<span class="nowrap">${money(product.pricePerKg).replace(/\s/g, '\u00a0')}/kg</span>` : ''}</div>
          ${product.priceNote ? `<p class="source-note">${escapeHtml(product.priceNote)}</p>` : ''}
          <p>${escapeHtml(product.description || 'Opis produktu nie je v produktových podkladoch uvedený.')}</p>
          ${trialNotice}
          <dl class="product-specs">${specs.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join('')}</dl>
          <div class="detail-actions">
            <div class="quantity-control" aria-label="Množstvo">
              <button type="button" data-detail-quantity="-1" aria-label="Znížiť počet">−</button>
              <span id="detail-quantity" aria-live="polite">1</span>
              <button type="button" data-detail-quantity="1" aria-label="Zvýšiť počet">＋</button>
            </div>
            <button class="button" type="button" data-add-detail="${escapeHtml(product.id)}" ${orderable ? '' : 'disabled'}>${orderable ? 'Pridať do košíka' : 'Objednanie nedostupné'}</button>
          </div>
          ${product.category === 'feeders' || product.category === 'toilets'
            ? `<details class="product-data-panel">
                <summary>Technické parametre</summary>
                ${technicalParameters
                  ? `<dl class="product-data-panel__specs">
                      ${technicalParameters.type ? `<dt>Typ</dt><dd>${escapeHtml(technicalParameters.type)}</dd>` : ''}
                      ${technicalParameters.capacityLitres != null ? `<dt>Objem zásobníka</dt><dd>${escapeHtml(String(technicalParameters.capacityLitres).replace('.', ','))} l</dd>` : ''}
                    </dl>`
                  : compositionDataError
                    ? '<p class="product-data-panel__message">Technické údaje sa nepodarilo načítať. Skúste stránku otvoriť cez lokálny webový server.</p>'
                    : compositionDataLoaded
                      ? '<p class="product-data-panel__message">Overené technické parametre nie sú k dispozícii.</p>'
                      : '<p class="product-data-panel__message">Načítava sa…</p>'}
              </details>`
            : `<details class="product-data-panel">
                <summary>Hlavné zložky</summary>
                ${mainIngredients
                  ? `<p class="product-data-panel__ingredients">${escapeHtml(mainIngredients)}</p>`
                  : compositionDataError
                    ? '<p class="product-data-panel__message">Zloženie sa nepodarilo načítať. Skúste stránku otvoriť cez lokálny webový server.</p>'
                    : compositionDataLoaded
                      ? '<p class="product-data-panel__message">Overené zloženie nie je k dispozícii.</p>'
                      : '<p class="product-data-panel__message">Načítava sa…</p>'}
              </details>`}
        </div>
      </section>
      <section class="section"><div class="section-heading"><div><span class="eyebrow">ĎALŠÍ OBJAV</span><h2>Podobné produkty</h2></div></div>${cardGrid(products.filter(item => item.id !== product.id && (item.isTrial ? item.trialCategory === product.category : item.category === product.category)).slice(0, 4))}</section>`;
  }

  function cartPage() {
    const items = cartProducts();
    if (!items.length) {
      app.innerHTML = `<div class="breadcrumbs"><a href="#/">Domov</a><span>/</span><span>Košík</span></div>${emptyState('Košík je zatiaľ prázdny', 'Vyberte niečo pre svojho chlpatého spoločníka a pridajte to do košíka.', '<a class="button" href="#/category/dry">Prejsť do obchodu</a>')}`;
      return;
    }
    const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
    app.innerHTML = `
      <div class="breadcrumbs"><a href="#/">Domov</a><span>/</span><span>Košík</span></div>
      <header class="page-heading"><div><span class="eyebrow">VÁŠ VÝBER</span><h1>Nákupný košík</h1><p>Objednávka je iba testovacia — údaje sa neposielajú na server.</p></div></header>
      ${storageAvailable ? '' : '<p class="storage-warning" role="status">Prehliadač nedovolil použiť localStorage. Košík zostane uložený iba počas otvorenia tejto stránky.</p>'}
      <div class="cart-layout">
        <div class="cart-list">${items.map(({ product, quantity }) => `
          <article class="cart-row">
            <a class="cart-row__image" href="#/product/${encodeURIComponent(product.id)}" aria-label="Detail produktu ${escapeHtml(product.name)}">
              ${productImageMarkup(product)}
            </a>
            <div class="cart-row__info"><strong><a href="#/product/${encodeURIComponent(product.id)}">${escapeHtml(product.name)}</a></strong><span>${escapeHtml(product.brand)} · ${escapeHtml(formatPackage(product))}</span></div>
            <div class="quantity-control" aria-label="Množstvo ${escapeHtml(product.name)}"><button type="button" data-cart-change="${escapeHtml(product.id)}" data-amount="-1" aria-label="Mínus">−</button><span>${quantity}</span><button type="button" data-cart-change="${escapeHtml(product.id)}" data-amount="1" aria-label="Plus">＋</button></div>
            <strong class="cart-row__price">${money(product.price * quantity)}</strong>
            <button class="remove-button" type="button" data-remove="${escapeHtml(product.id)}" aria-label="Odstrániť ${escapeHtml(product.name)}">×</button>
          </article>`).join('')}</div>
        <aside class="summary">
          <h2>Súhrn objednávky</h2>
          <div class="summary-line"><span>Medzisúčet</span><strong>${money(subtotal)}</strong></div>
          <div class="summary-line"><span>Doprava (testovacia)</span><strong>${money(DELIVERY_PRICE)}</strong></div>
          <div class="summary-total"><span>Spolu</span><strong>${money(subtotal + DELIVERY_PRICE)}</strong></div>
          <a class="button button--wide" href="#/checkout">Pokračovať k objednávke</a>
          <p class="form-note">Testovacia výška dopravy je 3,00 €.</p>
        </aside>
      </div>`;
  }

  function checkoutPage() {
    if (!cartProducts().length) {
      app.innerHTML = emptyState('Najskôr naplňte košík', 'K objednávkovému formuláru môžete pokračovať po výbere produktu.', '<a class="button" href="#/category/dry">Vybrať produkt</a>');
      return;
    }
    app.innerHTML = `
      <div class="breadcrumbs"><a href="#/">Domov</a><span>/</span><a href="#/cart">Košík</a><span>/</span><span>Objednávka</span></div>
      <header class="page-heading"><div><span class="eyebrow">POSLEDNÝ KROK</span><h1>Testovacia objednávka</h1><p>Vyplnenie formulára nič neodošle a nevytvorí skutočnú objednávku.</p></div></header>
      <div class="form-layout">
        <form class="form-card" id="checkout-form">
          <div class="field"><label for="checkout-name">Meno a priezvisko</label><input id="checkout-name" name="name" autocomplete="name" required></div>
          <div class="field"><label for="checkout-email">E-mail</label><input id="checkout-email" name="email" type="email" autocomplete="email" required></div>
          <div class="field"><label for="checkout-address">Adresa</label><input id="checkout-address" name="address" autocomplete="street-address" required></div>
          <div class="field"><label for="checkout-note">Poznámka (nepovinné)</label><textarea id="checkout-note" name="note"></textarea></div>
          <p class="notice">Testovací režim: osobné údaje zostávajú v tejto stránke a nikam sa neodosielajú.</p>
          <button class="button" type="submit">Dokončiť testovaciu objednávku</button>
        </form>
        <aside class="contact-aside"><span class="contact-aside__mark" aria-hidden="true">♡</span><h2>Bez platby a odoslania</h2><p>Formulár slúži iba na ukážku používateľskej cesty. Po odoslaní sa košík vymaže a zobrazí sa poďakovanie.</p><a class="text-link" href="#/cart">Späť do košíka</a></aside>
      </div>`;
  }

  function contactPage() {
    app.innerHTML = `
      <div class="breadcrumbs"><a href="#/">Domov</a><span>/</span><span>Kontakt</span></div>
      <header class="page-heading contact-heading"><div><span class="eyebrow">SPOJTE SA S NAMI</span><h1>Kontaktujte nás</h1></div></header>
      <div class="form-layout contact-layout">
        <form class="form-card" id="contact-form">
          <div class="contact-form__row">
            <div class="field"><label for="contact-name">Meno a priezvisko</label><input id="contact-name" name="name" autocomplete="name" required></div>
            <div class="field"><label for="contact-email">E-mail</label><input id="contact-email" name="email" type="email" autocomplete="email" required></div>
          </div>
          <div class="field"><label for="contact-order">Číslo objednávky <span class="field__optional">(nepovinné)</span></label><input id="contact-order" name="order"></div>
          <div class="field"><label for="contact-message">Vaša správa</label><textarea id="contact-message" name="message" required></textarea></div>
          <button class="button contact-form__button" type="submit">Odoslať správu</button>
        </form>
        <aside class="contact-aside" aria-labelledby="contact-card-title">
          <div class="contact-aside__title">
            <span class="contact-aside__mark" aria-hidden="true">✉</span>
            <h2 id="contact-card-title">Napíšte nám!</h2>
          </div>
          <p>Napíšte nám a my Vám s radosťou odpovieme na Vaše otázky.</p>
          <p class="contact-aside__thanks"><strong>Ďakujeme za Vaše podnety!</strong></p>
        </aside>
      </div>`;
  }

  function thankYouPage(params) {
    const contact = params.get('type') === 'contact';
    app.innerHTML = `<section class="thank-you"><div class="empty-state"><span class="empty-state__symbol" aria-hidden="true">${contact ? '♡' : '✓'}</span><span class="eyebrow">${contact ? 'SPRÁVA PRIPRAVENÁ' : 'TEST DOKONČENÝ'}</span><h2>${contact ? 'Ďakujeme za správu!' : 'Ďakujeme za skúšobnú objednávku!'}</h2><p>${contact ? 'Formulár bol otestovaný. Správa sa v testovacom režime nikam neodoslala.' : 'Objednávka bola iba simulovaná. Žiadne údaje sa neodoslali a platba sa neuskutočnila.'}</p><a class="button" href="#/">Späť na úvod</a></div></section>`;
  }

  function aboutPage() {
    const cards = [
      ['dry', 'Suché krmivo', 'Široký výber granúl pre rôzne vekové kategórie a potreby mačiek.', 'assets/Macaci_raj_foto_produktov/images/suche-krmivo/S001.jpg'],
      ['wet', 'Mokré krmivo', 'Kapsičky, konzervy a paštéty v rozmanitých príchutiach.', 'assets/Macaci_raj_foto_produktov/images/mokre-krmivo/M001.jpg'],
      ['treats', 'Maškrty', 'Malé odmeny pre veľkú radosť a potešenie po hre.', 'assets/Macaci_raj_foto_produktov/images/maskrty/P001.jpg'],
      ['trial', 'Skúšobné balenia', 'Nové značky a chute v menších množstvách.', 'assets/Macaci_raj_foto_produktov/images/suche-krmivo/S002.jpg'],
      ['feeders', 'Smart kŕmidlá', 'Moderní pomocníci na pravidelné kŕmenie aj mimo domova.', 'assets/Macaci_raj_foto_produktov/images/smart-krmidla/F001.jpg'],
      ['toilets', 'Smart toalety', 'Praktické riešenia pre jednoduchšiu údržbu a čistšiu domácnosť.', 'assets/Macaci_raj_foto_produktov/images/smart-toalety/T001.jpg'],
    ];

    app.innerHTML = `
      <div class="about-page">
        <div class="breadcrumbs"><a href="#/">Domov</a><span aria-hidden="true">/</span><span>O nás</span></div>

        <section class="about-hero" aria-labelledby="about-title">
          <div class="about-hero__copy">
            <span class="eyebrow">VITAJTE V MAČACOM RAJI</span>
            <h1 id="about-title">Vitajte v Mačacom raji!</h1>
            <p>Každá mačka je jedinečná. Jedna miluje chrumkavé granulky, druhá nedá dopustiť na šťavnaté kúsky mäsa a ďalšia je skutočnou gurmánkou, ktorej len tak niečo nezachutí.</p>
            <p>Práve preto vznikol <strong>Mačací raj – miesto, kde sa všetko točí okolo vašich štvornohých miláčikov.</strong></p>
          </div>
          <div class="about-hero__brand" aria-label="Logo Mačacieho raja">
            <span class="about-hero__halo" aria-hidden="true"></span>
            <img src="./assets/logo.png" alt="Mačací raj">
          </div>
        </section>

        <section class="about-intro about-section">
          <div class="about-section__heading">
            <span class="about-paw" aria-hidden="true">${iconPaw()}</span>
            <h2>Pre koho je Mačací raj určený?</h2>
          </div>
          <p>Náš internetový obchod je určený všetkým milovníkom mačiek, ktorí chcú svojim miláčikom dopriať kvalitnú stravu, pohodlie a každodennú spokojnosť.</p>
          <p>Či už ste sa práve stali majiteľom malého mačiatka, staráte sa o dospelú mačku, mačacieho seniora alebo máte doma hneď niekoľko chlpatých spoločníkov, u nás si môžete vybrať podľa ich individuálnych potrieb, veku aj chuťových preferencií.</p>
        </section>

        <section class="about-categories about-section" aria-labelledby="about-categories-title">
          <div class="about-section__heading about-section__heading--center">
            <span class="about-paw" aria-hidden="true">${iconPaw()}</span>
            <h2 id="about-categories-title">Čo u nás nájdete?</h2>
          </div>
          <div class="about-category-grid">
            ${cards.map(([slug, title, copy, image]) => `
              <a class="about-category-card" href="#/category/${slug}">
                <span class="about-category-card__image"><img src="${image}" alt="" loading="lazy" decoding="async"></span>
                <span class="about-category-card__body">
                  <span class="about-category-card__title">${title}</span>
                  <span class="about-category-card__copy">${copy}</span>
                  <span class="about-category-card__link">Preskúmať <span aria-hidden="true">→</span></span>
                </span>
              </a>`).join('')}
          </div>
        </section>

        <section class="about-trial about-section" aria-labelledby="about-trial-title">
          <div class="about-trial__art" aria-hidden="true">
            <span class="about-trial__orb"></span>
            <img src="./assets/Macaci_raj_foto_produktov/images/maskrty/P001.jpg" alt="" loading="lazy" decoding="async">
          </div>
          <div class="about-trial__copy">
            <span class="eyebrow">MENŠIE BALENIE, VIAC MOŽNOSTÍ</span>
            <h2 id="about-trial-title">Malé balenie, veľká radosť</h2>
            <p>Poznáte ten pocit, keď kúpite veľké balenie krmiva a vaša mačka nad ním iba ohrnie noštek? My na to máme riešenie!</p>
            <p>Vďaka našim skúšobným baleniam môžete objavovať nové značky a príchute v menších množstvách. Vyberte si z <strong>250 g balení suchého a mokrého krmiva alebo 40 g balení maškŕt</strong> a nechajte svojho mačacieho gurmána rozhodnúť, čo mu chutí najviac.</p>
            <a class="button" href="#/category/trial">Objaviť skúšobné balenia <span aria-hidden="true">→</span></a>
          </div>
        </section>

        <section class="about-smart about-section" aria-labelledby="about-smart-title">
          <div class="about-section__heading">
            <span class="about-paw" aria-hidden="true">${iconPaw()}</span>
            <h2 id="about-smart-title">Viac času na spoločné chvíle</h2>
          </div>
          <p class="about-smart__lead">Vieme, že každodenný život môže byť náročný. Preto v našej ponuke nájdete aj inteligentné zariadenia, ktoré vám pomôžu s každodennou starostlivosťou o mačku. Moderné technológie vám môžu ušetriť čas, ktorý môžete venovať spoločným hrám, maznaniu a oddychu.</p>
          <div class="about-smart-grid">
            <a class="about-smart-card" href="#/category/feeders">
              <span class="about-smart-card__image"><img src="./assets/Macaci_raj_foto_produktov/images/smart-krmidla/F001.jpg" alt="Smart kŕmidlo" loading="lazy" decoding="async"></span>
              <span class="about-smart-card__copy"><strong>Smart kŕmidlá</strong><span>Objavte praktické dávkovanie pre pravidelnú starostlivosť <b aria-hidden="true">→</b></span></span>
            </a>
            <a class="about-smart-card" href="#/category/toilets">
              <span class="about-smart-card__image"><img src="./assets/Macaci_raj_foto_produktov/images/smart-toalety/T001.jpg" alt="Smart toaleta" loading="lazy" decoding="async"></span>
              <span class="about-smart-card__copy"><strong>Smart toalety</strong><span>Vyberte riešenie pre pohodlnejšiu hygienu a čistejší domov <b aria-hidden="true">→</b></span></span>
            </a>
          </div>
        </section>

        <section class="about-mission about-section" aria-labelledby="about-mission-title">
          <div class="about-section__heading about-section__heading--center">
            <span class="about-paw" aria-hidden="true">${iconPaw()}</span>
            <h2 id="about-mission-title">Naše poslanie</h2>
          </div>
          <p>Náším cieľom je uľahčiť vám výber produktov a spríjemniť každodennú starostlivosť o vašich mačacích spoločníkov. Chceme, aby ste na jednom mieste našli všetko potrebné pre ich spokojný život.</p>
        </section>

        <section class="about-slogan" aria-label="Posolstvo Mačacieho raja">
          <div class="about-slogan__paw" aria-hidden="true">${iconPaw()}</div>
          <h2>Pretože spokojná mačka znamená spokojný domov.</h2>
          <a class="button button--light" href="#/category/dry">Prejsť do obchodu <span aria-hidden="true">→</span></a>
        </section>
      </div>`;
  }

  function infoPage(page) {
    if (page === 'about') {
      aboutPage();
      return;
    }
    const pages = {
      about: {
        title: 'O nás',
        eyebrow: 'VITAJ V MAČACOM RAJI',
        intro: 'Mačací raj je školský projekt v podobe prehľadného katalógu potrieb pre mačky. Pomáha objavovať produkty, porovnávať balenia a pohodlne si prezerať ponuku bez skutočného nákupu.',
        sections: [
          {
            icon: '🐾',
            title: 'Kto sme',
            paragraphs: ['Vytvorili sme ukážkový internetový obchod pre ľudí, ktorí chcú mať ponuku pre svojich mačacích spoločníkov na jednom mieste. Katalóg vychádza z pripravených produktových podkladov; nejde o aktívnu predajňu ani potvrdenie skladovej dostupnosti.'],
          },
          {
            icon: '💛',
            title: 'Naše poslanie a filozofia',
            paragraphs: ['Veríme, že starostlivosť o mačku sa začína pozornosťou k jej potrebám. Chceme uľahčiť orientáciu v ponuke a podporiť zodpovedný výber s ohľadom na zdravie, pohodlie a spokojnosť každého zvieraťa.', 'Informácie v katalógu nenahrádzajú odporúčanie veterinára. Pri zdravotných otázkach alebo výbere špeciálnej stravy sa obráťte na odborníka.'],
          },
          {
            icon: '🥣',
            title: 'Čo nájdete v katalógu',
            paragraphs: ['Ponuka zahŕňa suché a mokré krmivo, maškrty a smart zariadenia, napríklad kŕmidlá či toalety. Pri produktoch si môžete prezrieť dostupné údaje o balení, príchuti, určení a cene.'],
          },
          {
            icon: '🧪',
            title: 'Výhody skúšobných balení',
            paragraphs: ['Menšie balenia umožňujú jednoduchšie porovnať varianty a zistiť, čo môže Vašej mačke vyhovovať, bez potreby začínať veľkým balením. Skúšobné produkty sú v katalógu označené samostatne a pri nadväzujúcich produktoch uvádzajú súvis s pôvodným balením.'],
          },
          {
            icon: '✨',
            title: 'Prečo si vybrať Mačací raj',
            paragraphs: ['Kategórie, vyhľadávanie a filtre uľahčujú orientáciu v sortimente. Pri každej položke môžete skontrolovať zobrazené informácie a porovnať možnosti. Nákupný proces je iba simulácia, takže projekt môžete bezpečne preskúmať bez platby či odoslania objednávky.'],
          },
        ],
      },
      terms: {
        title: 'Obchodné podmienky',
        eyebrow: 'PRAVIDLÁ TESTOVACEJ UKÁŽKY',
        intro: 'Táto stránka je školský projekt a slúži na ukážku fungovania internetového obchodu. Nižšie uvedené informácie opisujú jej aktuálne funkcie; nejde o podmienky skutočného predaja.',
        sections: [
          {
            icon: '📘',
            title: 'Všeobecné ustanovenia',
            paragraphs: ['Web Mačací raj je demonštračný katalóg. Prevádzkovateľ tu neprijíma skutočné objednávky, nepredáva tovar a neposkytuje platobné ani doručovacie služby. Zobrazené produkty a ceny slúžia na prezentačné účely.'],
          },
          {
            icon: '🛒',
            title: 'Ako funguje objednávka',
            paragraphs: ['Produkty môžete pridať do košíka a upraviť ich množstvo. V testovacom formulári sa zadáva meno, e-mail a adresa; poznámka je nepovinná. Tlačidlo na dokončenie iba zobrazí potvrdenie simulácie a vymaže obsah košíka. Objednávka sa nikam neodošle a nevzniká skutočný nákup.'],
          },
          {
            icon: '🏷️',
            title: 'Ceny a dostupnosť',
            paragraphs: ['Ceny a údaje o produktoch pochádzajú z katalógových podkladov a nie sú aktualizované podľa reálneho skladu. Nejde o ponuku na uzavretie skutočnej kúpnej zmluvy. Pri produktoch bez ceny web objednanie deaktivuje. V košíku sa zobrazuje iba testovacia doprava 3,00 €.'],
          },
          {
            icon: '↩️',
            title: 'Potvrdenie, zrušenie a povinnosti',
            paragraphs: ['Po dokončení testovacieho formulára sa zobrazí stránka s poďakovaním; neprichádza e-mailové potvrdenie ani sa nevytvára reálna objednávka. Pred dokončením môžete produkty z košíka odobrať alebo stránku opustiť. Používajte formulár iba na testovacie údaje a neuvádzajte citlivé informácie.'],
          },
          {
            icon: '⚖️',
            title: 'Odstúpenie a práva zákazníka',
            paragraphs: ['Keďže web neuzatvára skutočnú kúpnu zmluvu, cez túto stránku nie je možné uplatniť odstúpenie od reálneho nákupu, vrátenie tovaru ani reklamáciu. Táto informácia neobmedzuje práva, ktoré by sa uplatňovali pri skutočnom nákupe u predajcu; reálny predaj by vyžadoval vlastné, úplné a aktuálne podmienky.'],
          },
          {
            icon: '🎓',
            title: 'Školský projekt',
            paragraphs: ['Všetky objednávkové kroky sú simulované. Žiadne peniaze sa nestrhnú, tovar sa neodosiela a zadané údaje sa cez formuláre neposielajú na server.'],
          },
        ],
      },
      delivery: {
        title: 'Doprava a platba',
        eyebrow: 'DORUČENIE V TESTOVACOM REŽIME',
        intro: 'V tomto školskom projekte sa objednávky iba simulujú. Spôsoby doručenia uvedené nižšie sú vysvetľujúce príklady, nie aktívne možnosti objednávky.',
        sections: [
          {
            icon: '🚚',
            title: 'Doručenie kuriérom',
            paragraphs: ['Pri skutočnom e-shope môže byť jednou z možností doručenie kuriérom na zadanú adresu. Tento web však kuriéra neobjednáva a žiadny balík neodosiela.'],
          },
          {
            icon: '📦',
            title: 'Výdajné miesto alebo box',
            paragraphs: ['Doručenie na výdajné miesto či do výdajného boxu je ďalší bežný spôsob, ktorý by reálny obchod mohol ponúknuť. V aktuálnom objednávkovom formulári sa miesto doručenia nevyberá a služba nie je zabezpečená.'],
          },
          {
            icon: '🕒',
            title: 'Predpokladaný čas doručenia',
            paragraphs: ['Projekt neuvádza dobu doručenia, pretože objednávky sa nespracúvajú a doprava neprebieha. Žiadny termín dodania nie je možné z tejto stránky potvrdiť.'],
          },
          {
            icon: '💶',
            title: 'Cena dopravy a platba',
            paragraphs: ['V súhrne košíka sa pre ukážku pripočíta pevná testovacia suma 3,00 €. Formulár neponúka výber platobnej metódy ani sa nepripája na platobnú bránu. Platba je simulovaná a zákazníkovi nebudú účtované žiadne peniaze.'],
          },
        ],
      },
      complaints: {
        title: 'Reklamácie',
        eyebrow: 'POMOC A POSTUP',
        intro: 'Mačací raj je školský projekt bez skutočného predaja, preto cezň nemožno vybaviť reklamáciu ani vrátenie. Nasledujúce kroky sú orientačným návodom, aké informácie si pripraviť pri kontakte so skutočným predajcom.',
        sections: [
          {
            icon: '📷',
            title: 'Poškodený alebo nesprávny produkt',
            paragraphs: ['Pri skutočnej zásielke si poznačte názov alebo kód produktu, číslo objednávky a stručný opis problému. Odfoťte poškodenie a obal, ak je to možné, a kontaktujte predajcu podľa jeho reklamačného postupu. Tento web nemá napojenie na objednávkový systém a nič z toho nevie spracovať.'],
          },
          {
            icon: '🔧',
            title: 'Smart zariadenia',
            paragraphs: ['Pri probléme s kŕmidlom alebo smart toaletou uveďte model, popis chyby a okolnosti, za ktorých sa prejavila. Pripravte aj doklad o kúpe, ak ho máte. Zariadenie nerozoberajte spôsobom, ktorý by mohol spôsobiť ďalšie poškodenie; riaďte sa pokynmi jeho výrobcu alebo predajcu.'],
          },
          {
            icon: '🧾',
            title: 'Údaje potrebné na vybavenie',
            paragraphs: ['Predajca môže potrebovať Vaše meno a kontaktný e-mail, číslo objednávky, identifikáciu produktu a zrozumiteľný opis požiadavky. Kontaktný formulár na tejto stránke obsahuje meno, e-mail, nepovinné číslo objednávky a správu, ale je iba ukážkový: neposiela ani neukladá údaje a neprijíma prílohy.'],
          },
          {
            icon: '📦',
            title: 'Vrátenie tovaru a potraviny',
            paragraphs: ['Pri reálnom nákupe si vždy najprv vyžiadajte pokyny predajcu a neposielajte tovar na neoverenú adresu. Pri krmive a maškrtách zohľadnite bezpečnosť potravín a stav obalu; otvorené alebo poškodené balenie môže mať osobitný postup. Pri smart zariadení pripravte aj príslušenstvo a obal, ak ich predajca požaduje. Tieto informácie nenahrádzajú podmienky konkrétneho predajcu.'],
          },
        ],
      },
      privacy: {
        title: 'Ochrana súkromia',
        eyebrow: 'AKO WEB NAKLADÁ S ÚDAJMI',
        intro: 'Táto stránka je statická ukážka školského projektu. Informácie nižšie opisujú správanie aktuálneho kódu a nie sú prísľubom spracovania údajov v prípadnej budúcej verzii.',
        sections: [
          {
            icon: '📝',
            title: 'Údaje vo formulároch',
            paragraphs: ['Testovacia objednávka obsahuje meno a priezvisko, e-mail, adresu a nepovinnú poznámku. Kontaktný formulár obsahuje meno, e-mail, nepovinné číslo objednávky a správu. Formuláre iba zobrazia potvrdenie v prehliadači; zadané údaje sa neodosielajú na server ani sa neukladajú do úložiska webu.'],
          },
          {
            icon: '🧺',
            title: 'Košík a lokálne úložisko',
            paragraphs: ['Ak to prehliadač povolí, obsah košíka — identifikátory produktov a ich množstvá — sa ukladá v lokálnom úložisku tohto prehliadača pod kľúčom macaci-raj-cart-v1. Účelom je zachovať košík pri prechádzaní medzi stránkami a po obnovení webu. Po dokončení simulovanej objednávky sa položky košíka vyprázdnia; lokálny záznam môže zostať uložený ako prázdny košík.'],
          },
          {
            icon: '🍪',
            title: 'Cookies',
            paragraphs: ['Web v aktuálnej implementácii cookies nevytvára ani nepoužíva analytické či reklamné cookies. Lokálne úložisko košíka je samostatná funkcia prehliadača, nie cookie.'],
          },
          {
            icon: '🧹',
            title: 'Ako odstrániť uložené údaje',
            paragraphs: ['Košík môžete vyprázdniť odstránením položiek alebo dokončením testovacieho procesu. Ak chcete odstrániť aj uloženú kópiu v prehliadači, vymažte údaje stránky v nastaveniach prehliadača alebo odstráňte konkrétny kľúč macaci-raj-cart-v1 z lokálneho úložiska pre túto stránku. Vymazanie údajov stránky môže odstrániť aj ďalšie lokálne nastavenia tejto stránky.'],
          },
        ],
      },
    };
    const content = pages[page];
    if (!content) {
      app.innerHTML = emptyState('Informácia sa nenašla', 'Vyberte jednu z položiek v pätičke alebo sa vráťte na úvod.');
      return;
    }
    app.innerHTML = `
      <div class="breadcrumbs"><a href="#/">Domov</a><span aria-hidden="true">/</span><span>${escapeHtml(content.title)}</span></div>
      <header class="page-heading"><div><span class="eyebrow">${escapeHtml(content.eyebrow)}</span><h1>${escapeHtml(content.title)}</h1><p>${escapeHtml(content.intro)}</p></div></header>
      <div class="info-grid">${content.sections.map(section => `
        <section class="info-card">
          <span class="info-card__icon" aria-hidden="true">${escapeHtml(section.icon)}</span>
          <div><h2>${escapeHtml(section.title)}</h2>${section.paragraphs.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join('')}</div>
        </section>`).join('')}
      </div>
      <div class="info-actions"><a class="button" href="#/">Späť na úvod</a><a class="text-link" href="#/contact">Kontakt</a></div>`;
  }

  function render() {
    if (!app) return;
    if (!products.length) {
      app.innerHTML = emptyState('Katalóg sa nenačítal', 'Skontrolujte, že products.js je vedľa index.html.');
      updateCartCount();
      return;
    }
    const { path, params } = getRoute();
    if (path === '/' || path === '') app.innerHTML = homePage();
    else if (path === '/cart') cartPage();
    else if (path === '/checkout') checkoutPage();
    else if (path === '/contact') contactPage();
    else if (path === '/thanks') thankYouPage(params);
    else if (path.startsWith('/info/')) infoPage(path.slice('/info/'.length));
    else if (path.startsWith('/product/')) productPage(decodeURIComponent(path.slice('/product/'.length)));
    else if (path.startsWith('/category/')) {
      const category = path.slice('/category/'.length);
      catalogPage({ category });
    } else if (path === '/search') {
      catalogPage({ query: params.get('q') || '', trialCategory: params.get('trialCategory') || '' });
    } else {
      app.innerHTML = emptyState('Túto stránku nepoznáme', 'Vráťte sa na úvod a pokračujte vo výbere.');
    }
    updateCartCount();
  }

  document.addEventListener('submit', event => {
    if (event.target.id === 'search-form') {
      event.preventDefault();
      const query = document.getElementById('site-search').value.trim();
      const route = getRoute();
      const trialSelect = document.getElementById('filter-trial-category');
      const trialCategory = trialSelect?.value
        || (route.path === '/search' ? route.params.get('trialCategory') || '' : '');
      if (!query) {
        window.location.hash = trialCategory ? `#/search?trialCategory=${encodeURIComponent(trialCategory)}` : (route.path.startsWith('/category/trial') ? '#/category/trial' : '#/');
        return;
      }
      window.location.hash = `#/search?q=${encodeURIComponent(query)}${trialCategory ? `&trialCategory=${encodeURIComponent(trialCategory)}` : ''}`;
      return;
    }
    if (event.target.id === 'checkout-form') {
      event.preventDefault();
      cart = {};
      saveCart();
      window.location.hash = '#/thanks?type=order';
      return;
    }
    if (event.target.id === 'contact-form') {
      event.preventDefault();
      window.location.hash = '#/thanks?type=contact';
    }
  });

  document.addEventListener('click', event => {
    const skipLink = event.target.closest('a[href="#app"]');
    if (skipLink) {
      event.preventDefault();
      document.getElementById('app')?.focus();
      document.getElementById('app')?.scrollIntoView({ block: 'start' });
      return;
    }
    const categoryLink = event.target.closest('a[href="#categories"]');
    if (categoryLink) {
      event.preventDefault();
      document.getElementById('categories')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const add = event.target.closest('[data-add]');
    if (add) {
      addToCart(add.dataset.add);
      animateCartButton(add.dataset.add);
      return;
    }
    const addDetail = event.target.closest('[data-add-detail]');
    if (addDetail) {
      const quantity = Number(document.getElementById('detail-quantity')?.textContent || 1);
      addToCart(addDetail.dataset.addDetail, quantity);
      return;
    }
    const cartChange = event.target.closest('[data-cart-change]');
    if (cartChange) {
      changeQuantity(cartChange.dataset.cartChange, Number(cartChange.dataset.amount));
      return;
    }
    const remove = event.target.closest('[data-remove]');
    if (remove) {
      removeFromCart(remove.dataset.remove);
      return;
    }
    const detailQuantity = event.target.closest('[data-detail-quantity]');
    if (detailQuantity) {
      const field = document.getElementById('detail-quantity');
      field.textContent = String(Math.max(1, Number(field.textContent) + Number(detailQuantity.dataset.detailQuantity)));
      return;
    }
    if (event.target.closest('[data-reset-filters]')) {
      document.querySelectorAll('[data-filter]').forEach(field => { field.value = ''; });
      const sort = document.getElementById('filter-sort');
      if (sort) sort.value = 'default';
      const route = getRoute();
      const category = route.path.startsWith('/category/') ? route.path.slice('/category/'.length) : '';
      const query = route.path === '/search' ? route.params.get('q') || '' : '';
      const isTrialSearch = route.path === '/search' && Boolean(route.params.get('trialCategory'));
      const source = category === 'trial' || isTrialSearch ? products.filter(product => product.isTrial) : (query ? products : categoryProducts(category));
      updateCatalog(source, query, category, '');
      if (isTrialSearch) {
        window.location.hash = query ? `#/search?q=${encodeURIComponent(query)}` : '#/search';
      }
    }
  });

  document.addEventListener('input', event => {
    if (!event.target.matches('[data-filter]')) return;
    const route = getRoute();
    const category = route.path.startsWith('/category/') ? route.path.slice('/category/'.length) : '';
    const query = route.path === '/search' ? route.params.get('q') || '' : '';
    const trialCategory = route.path === '/search' ? route.params.get('trialCategory') || '' : '';
    const source = category === 'trial' || trialCategory ? products.filter(product => product.isTrial) : (query ? products : categoryProducts(category));
    updateCatalog(source, query, category, trialCategory);
  });

  document.addEventListener('change', event => {
    if (!event.target.matches('[data-filter]')) return;
    const route = getRoute();
    const category = route.path.startsWith('/category/') ? route.path.slice('/category/'.length) : '';
    const query = route.path === '/search' ? route.params.get('q') || '' : '';
    const trialCategory = route.path === '/search' ? route.params.get('trialCategory') || '' : '';
    const source = category === 'trial' || trialCategory ? products.filter(product => product.isTrial) : (query ? products : categoryProducts(category));
    updateCatalog(source, query, category, trialCategory);
  });

  window.addEventListener('hashchange', render);
  render();
  fetch(compositionDataUrl)
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(data => {
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new TypeError('Neplatný formát súboru zlozenie.json');
      }
      compositionData = data;
      compositionDataLoaded = true;
      render();
    })
    .catch(error => {
      console.error('Nepodarilo sa načítať zlozenie.json:', error);
      compositionDataLoaded = true;
      compositionDataError = true;
      render();
    });
})();
