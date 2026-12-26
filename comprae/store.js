(() => {
  'use strict';

  const container = document.getElementById('sellerProducts');
  const config = window.COMPRAE_CONFIG || {};
  let products = [];
  let filter = { category: 'Todos', query: '' };

  function showMessage(text) {
    container.textContent = text;
  }

  function imageUrls(product) {
    const urls = Array.isArray(product.image_urls) ? product.image_urls.filter(Boolean) : [];
    if (!urls.length && product.image_url) {
      urls.push(product.image_url);
    }
    return urls;
  }

  function render() {
    container.replaceChildren();
    const visible = products.filter(product =>
      (filter.category === 'Todos' || product.category === filter.category) &&
      product.name.toLocaleLowerCase('pt-BR').includes(filter.query)
    );
    if (!visible.length) {
      showMessage(products.length
        ? 'Nenhum produto encontrado. Tente outra busca ou categoria.'
        : 'Ainda não há produtos publicados por vendedores.');
      return;
    }

    for (const product of visible) {
      const card = document.createElement('a');
      card.className = 'card';
      card.href = './comprae/product.html?id=' + encodeURIComponent(product.id);
      const photo = document.createElement('div');
      photo.className = 'product-photo';
      const urls = imageUrls(product);
      if (urls.length) {
        try {
          const parsedUrl = new URL(urls[0]);
          if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
            const image = document.createElement('img');
            image.src = parsedUrl.href;
            image.alt = product.name;
            image.loading = 'lazy';
            photo.appendChild(image);
          }
        } catch (error) {
          console.error('URL de imagem inválida para o produto publicado.', error);
        }
      }
      if (!photo.childElementCount) {
        const placeholder = document.createElement('span');
        placeholder.className = 'placeholder';
        placeholder.setAttribute('aria-hidden', 'true');
        placeholder.textContent = '📦';
        photo.appendChild(placeholder);
      }

      const details = document.createElement('div');
      details.className = 'product-info';
      const category = document.createElement('span');
      category.className = 'product-category';
      category.textContent = product.category;
      const name = document.createElement('h3');
      name.className = 'product-name';
      name.textContent = product.name;
      const price = document.createElement('span');
      price.className = 'product-price';
      price.textContent = Number(product.price).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL'
      });
      details.append(category, name, price);
      card.append(photo, details);
      container.appendChild(card);
    }
  }

  async function loadProducts() {
    if (!window.COMPRAE_SUPABASE_CLIENT) {
      showMessage('Configure o Supabase para carregar os produtos dos vendedores.');
      return;
    }

    const { data, error } = await window.COMPRAE_SUPABASE_CLIENT
      .from('products')
      .select('id,name,category,price,image_url,image_urls')
      .eq('status', 'published')
      .gt('stock', 0)
      .order('created_at', { ascending: false });

    if (error) {
      showMessage('Não foi possível carregar os produtos: ' + error.message);
      return;
    }

    products = data || [];
    render();
  }

  if (!container) {
    return;
  }

  if (
    !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url || '') ||
    !config.publishableKey?.startsWith('sb_publishable_') ||
    !window.supabase?.createClient
  ) {
    showMessage('Configure o Supabase para carregar os produtos dos vendedores.');
    return;
  }

  if (!window.COMPRAE_SUPABASE_CLIENT) {
    window.COMPRAE_SUPABASE_CLIENT = window.supabase.createClient(
      config.url,
      config.publishableKey
    );
  }

  window.addEventListener('comprae-filter', event => {
    filter = event.detail;
    render();
  });

  if (window.BroadcastChannel) {
    const updates = new BroadcastChannel('comprae-products');
    updates.addEventListener('message', event => {
      if (event.data === 'updated') {
        loadProducts().catch(error => {
          showMessage('Não foi possível carregar os produtos: ' + error.message);
        });
      }
    });
  }

  loadProducts().catch(error => {
    showMessage('Não foi possível carregar os produtos: ' + error.message);
  });
})();
