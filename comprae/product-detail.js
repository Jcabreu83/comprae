(() => {
  'use strict';

  const container = document.getElementById('product');
  const params = new URLSearchParams(location.search);

  function money(value) {
    return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function render(product, demo) {
    container.className = 'panel';
    container.replaceChildren();
    const images = Array.isArray(product.image_urls) ? product.image_urls.filter(Boolean) : [];
    if (!images.length && product.image_url) {
      images.push(product.image_url);
    }
    const gallery = document.createElement('section');
    gallery.className = 'gallery';
    const mainPhoto = document.createElement('div');
    mainPhoto.className = 'main-photo';
    const thumbs = document.createElement('div');
    thumbs.className = 'thumbs';

    function showImage(url, label) {
      mainPhoto.replaceChildren();
      const image = document.createElement('img');
      image.src = url;
      image.alt = label;
      image.onerror = () => {
        mainPhoto.textContent = '📦';
      };
      mainPhoto.appendChild(image);
    }

    if (images.length) {
      showImage(images[0], product.name);
      images.forEach((url, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'thumb' + (index === 0 ? ' active' : '');
        button.setAttribute('aria-label', 'Ver foto ' + (index + 1));
        const image = document.createElement('img');
        image.src = url;
        image.alt = '';
        button.appendChild(image);
        button.addEventListener('click', () => {
          showImage(url, product.name + ' - foto ' + (index + 1));
          thumbs.querySelectorAll('.thumb').forEach(item => item.classList.remove('active'));
          button.classList.add('active');
        });
        thumbs.appendChild(button);
      });
    } else {
      mainPhoto.textContent = product.icon || '📦';
    }
    gallery.append(mainPhoto, thumbs);

    const info = document.createElement('section');
    info.className = 'info';
    const category = document.createElement('div');
    category.className = 'category';
    category.textContent = product.category || 'Outros';
    const name = document.createElement('h1');
    name.textContent = product.name;
    const price = document.createElement('div');
    price.className = 'price';
    price.textContent = money(product.price);
    const description = document.createElement('p');
    description.className = 'description';
    description.textContent = product.description || 'Descrição não informada.';
    const seller = document.createElement('p');
    seller.className = 'seller';
    seller.textContent = demo ? 'Produto ilustrativo' : 'Loja: ' + (product.store_name || 'Vendedor Compraê');
    const stock = document.createElement('p');
    stock.className = 'stock';
    stock.textContent = demo ? 'Disponibilidade ilustrativa' : 'Estoque: ' + product.stock;
    info.append(category, name, price, description, seller, stock);

    if (demo) {
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'primary';
      add.textContent = 'Adicionar ao carrinho';
      add.addEventListener('click', () => {
        let cart = [];
        try {
          const saved = JSON.parse(localStorage.getItem('comprae-cart') || '[]');
          cart = Array.isArray(saved) ? saved : [];
        } catch (error) {
          console.error('Não foi possível ler o carrinho salvo.', error);
        }
        cart.push(product.id);
        localStorage.setItem('comprae-cart', JSON.stringify(cart));
        add.textContent = 'Adicionado ao carrinho';
        add.disabled = true;
      });
      info.appendChild(add);
    }
    container.append(gallery, info);
  }

  async function loadSellerProduct(id) {
    const config = window.COMPRAE_CONFIG || {};
    if (
      !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(config.url || '') ||
      !config.publishableKey?.startsWith('sb_publishable_') ||
      !window.supabase?.createClient
    ) {
      throw new Error('Não foi possível carregar este produto.');
    }
    const client = window.supabase.createClient(config.url, config.publishableKey);
    const { data, error } = await client
      .from('products')
      .select('id,store_name,name,category,description,price,stock,image_url,image_urls')
      .eq('id', id)
      .eq('status', 'published')
      .maybeSingle();
    if (error) {
      throw new Error('Não foi possível carregar este produto: ' + error.message);
    }
    if (!data) {
      throw new Error('Este produto não está disponível.');
    }
    return data;
  }

  async function start() {
    try {
      if (params.has('demo')) {
        const id = Number(params.get('demo'));
        const product = (window.COMPRAE_DEMO_PRODUCTS || []).find(item => item.id === id);
        if (!product) {
          throw new Error('Este produto não está disponível.');
        }
        render(product, true);
        return;
      }
      const id = params.get('id');
      if (!id) {
        throw new Error('Este produto não está disponível.');
      }
      render(await loadSellerProduct(id), false);
    } catch (error) {
      container.className = 'message';
      container.textContent = error.message;
    }
  }

  start();
})();
