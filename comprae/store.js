(() => {
  'use strict';

  const container = document.getElementById('sellerProducts');
  const config = window.COMPRAE_CONFIG || {};

  function showMessage(text) {
    container.textContent = text;
  }

  function render(products) {
    container.replaceChildren();

    if (!products.length) {
      showMessage('Ainda não há produtos publicados por vendedores.');
      return;
    }

    for (const product of products) {
      const card = document.createElement('article');
      card.className = 'card';

      const photo = document.createElement('div');
      photo.className = 'photo';
      photo.setAttribute('aria-hidden', 'true');
      const imageUrl = product.image_url;
      if (imageUrl) {
        try {
          const parsedUrl = new URL(imageUrl);
          if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
            const image = document.createElement('img');
            image.src = parsedUrl.href;
            image.alt = product.name;
            image.loading = 'lazy';
            image.style.cssText = 'width:100%;height:100%;object-fit:contain';
            photo.appendChild(image);
          }
        } catch (error) {
          console.error('URL de imagem inválida para o produto publicado.', error);
        }
      }
      if (!photo.childElementCount) {
        photo.textContent = '📦';
      }

      const details = document.createElement('div');
      details.className = 'details';
      const seller = document.createElement('small');
      seller.textContent = product.store_name + ' • ' + product.category;
      const title = document.createElement('h3');
      title.textContent = product.name;
      const description = document.createElement('p');
      description.textContent = product.description;
      const price = document.createElement('div');
      price.className = 'price';
      price.textContent = Number(product.price).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL'
      });
      const stock = document.createElement('small');
      stock.textContent = 'Estoque: ' + product.stock;
      details.append(seller, title, description, price, stock);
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
      .select('id,store_name,name,category,description,price,stock,image_url')
      .eq('status', 'published')
      .gt('stock', 0)
      .order('created_at', { ascending: false });

    if (error) {
      showMessage('Não foi possível carregar os produtos: ' + error.message);
      return;
    }

    render(data || []);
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
