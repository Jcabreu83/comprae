(() => {
  'use strict';

  const categories = [
    ['Todos', '🛒'],
    ['Eletrônicos', '📱'],
    ['Moda', '👕'],
    ['Casa', '🏠'],
    ['Beleza', '💄'],
    ['Esportes', '⚽']
  ];
  const products = window.COMPRAE_DEMO_PRODUCTS || [];
  const searchForm = document.getElementById('searchForm');
  const searchInput = document.getElementById('search');
  const productGrid = document.getElementById('products');
  const results = document.getElementById('results');
  const categoriesGrid = document.getElementById('categories');
  const cartDialog = document.getElementById('cartDialog');
  let category = 'Todos';
  let query = '';
  let cart = readCart();

  function readCart() {
    try {
      const saved = JSON.parse(localStorage.getItem('comprae-cart') || '[]');
      return Array.isArray(saved) ? saved.filter(id => products.some(product => product.id === id)) : [];
    } catch (error) {
      console.error('Não foi possível ler o carrinho salvo.', error);
      return [];
    }
  }

  function saveCart() {
    localStorage.setItem('comprae-cart', JSON.stringify(cart));
  }

  function money(value) {
    return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function createCard(product) {
    const card = document.createElement('a');
    card.className = 'card';
    card.href = './comprae/product.html?demo=' + encodeURIComponent(product.id);
    const photo = document.createElement('div');
    photo.className = 'product-photo';
    const icon = document.createElement('span');
    icon.className = 'placeholder';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = product.icon;
    photo.appendChild(icon);

    const info = document.createElement('div');
    info.className = 'product-info';
    const productCategory = document.createElement('span');
    productCategory.className = 'product-category';
    productCategory.textContent = product.category;
    const name = document.createElement('h3');
    name.className = 'product-name';
    name.textContent = product.name;
    const price = document.createElement('span');
    price.className = 'product-price';
    price.textContent = money(product.price);
    info.append(productCategory, name, price);
    card.append(photo, info);
    return card;
  }

  function renderCategories() {
    categoriesGrid.replaceChildren();
    for (const [name, icon] of categories) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cat' + (name === category ? ' active' : '');
      const emoji = document.createElement('span');
      emoji.textContent = icon;
      button.append(emoji, document.createTextNode(name));
      button.addEventListener('click', () => {
        category = name;
        renderCategories();
        renderProducts();
        notifyFilterChange();
      });
      categoriesGrid.appendChild(button);
    }
  }

  function renderProducts() {
    const found = products.filter(product =>
      (category === 'Todos' || product.category === category) &&
      product.name.toLocaleLowerCase('pt-BR').includes(query)
    );
    results.textContent = found.length + ' produtos';
    productGrid.replaceChildren();
    if (!found.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = 'Nenhum produto encontrado. Tente outra busca ou categoria.';
      productGrid.appendChild(empty);
      return;
    }
    for (const product of found) {
      productGrid.appendChild(createCard(product));
    }
  }

  function notifyFilterChange() {
    window.dispatchEvent(new CustomEvent('comprae-filter', {
      detail: { category, query }
    }));
  }

  function updateCart() {
    document.getElementById('cartCount').textContent = cart.length;
    const items = document.getElementById('cartItems');
    items.replaceChildren();
    if (!cart.length) {
      items.textContent = 'Seu carrinho está vazio.';
    }
    cart.forEach((id, index) => {
      const product = products.find(item => item.id === id);
      const row = document.createElement('div');
      row.className = 'cartline';
      const text = document.createElement('span');
      text.textContent = product.name + ' • ' + money(product.price);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remover';
      remove.addEventListener('click', () => {
        cart.splice(index, 1);
        saveCart();
        updateCart();
      });
      row.append(text, remove);
      items.appendChild(row);
    });
    const total = cart.reduce((sum, id) => sum + products.find(item => item.id === id).price, 0);
    document.getElementById('cartTotal').textContent = 'Total ilustrativo: ' + money(total);
  }

  searchForm.addEventListener('submit', event => {
    event.preventDefault();
    query = searchInput.value.trim().toLocaleLowerCase('pt-BR').slice(0, 100);
    renderProducts();
    notifyFilterChange();
  });
  document.getElementById('cartOpen').addEventListener('click', () => cartDialog.showModal());
  document.getElementById('cartClose').addEventListener('click', () => cartDialog.close());
  renderCategories();
  renderProducts();
  updateCart();
})();
