(() => {
  'use strict';

  const client = window.COMPRAE_SUPABASE_CLIENT;
  const loggedIn = document.getElementById('loggedIn');
  if (!client || !loggedIn) {
    return;
  }

  const panel = document.createElement('section');
  panel.className = 'box';
  panel.hidden = true;
  const title = document.createElement('h2');
  title.textContent = 'Meus produtos';
  const description = document.createElement('p');
  description.textContent =
    'Cadastre e edite seus produtos. Ao publicar, eles aparecem imediatamente na vitrine.';
  const formHeading = document.createElement('h3');
  formHeading.textContent = 'Cadastrar produto';
  const form = document.createElement('form');
  const message = document.createElement('p');
  message.className = 'msg';
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');
  const listHeading = document.createElement('h3');
  listHeading.textContent = 'Produtos publicados';
  const list = document.createElement('div');
  const cancelEdit = document.createElement('button');
  cancelEdit.type = 'button';
  cancelEdit.textContent = 'Cancelar edição';
  cancelEdit.hidden = true;

  function field(labelText, name, type, options) {
    const label = document.createElement('label');
    label.textContent = labelText;
    let control;
    if (type === 'select') {
      control = document.createElement('select');
      for (const option of options) {
        const item = document.createElement('option');
        item.value = option;
        item.textContent = option;
        control.appendChild(item);
      }
    } else if (type === 'file') {
      control = document.createElement('input');
      control.type = 'file';
      control.accept = 'image/jpeg,image/png,image/webp';
      control.multiple = true;
    } else if (type === 'textarea') {
      control = document.createElement('textarea');
      control.rows = name === 'image_urls_input' ? 3 : 4;
      control.maxLength = name === 'description' ? 2000 : 2000;
      control.required = name === 'description';
      control.placeholder = name === 'image_urls_input' ? 'https://... (uma foto por linha)' : '';
      control.style.cssText =
        'width:100%;padding:12px;border:1px solid #bdc9da;border-radius:8px;margin:6px 0 14px;font:inherit';
    } else if (type === 'checkbox') {
      control = document.createElement('input');
      control.type = 'checkbox';
      control.style.cssText = 'width:auto;margin:8px';
    } else {
      control = document.createElement('input');
      control.type = type;
      if (name === 'name') {
        control.minLength = 2;
        control.maxLength = 120;
        control.required = true;
      }
      if (type === 'number') {
        control.step = name === 'price' ? '0.01' : '1';
        control.min = name === 'price' ? '0.01' : '1';
        control.max = name === 'price' ? '999999999' : '100000';
        control.required = true;
      }
    }
    control.name = name;
    control.id = 'seller-product-' + name;
    label.htmlFor = control.id;
    label.appendChild(control);
    return label;
  }

  form.append(
    field('Nome do produto', 'name', 'text'),
    field('Categoria', 'category', 'select', [
      'Eletrônicos',
      'Moda',
      'Casa',
      'Beleza',
      'Esportes',
      'Outros'
    ]),
    field('Preço (R$)', 'price', 'number'),
    field('Quantidade em estoque', 'stock', 'number'),
    field('Descrição', 'description', 'textarea'),
    field('Enviar até 5 fotos (JPG, PNG ou WebP; máximo de 5 MB por foto)', 'image_files', 'file'),
    field('Links públicos das fotos (opcional; uma URL por linha, até 5)', 'image_urls_input', 'textarea'),
    field('Remover todas as fotos atuais ao salvar', 'remove_existing_images', 'checkbox')
  );

  const submit = document.createElement('button');
  submit.className = 'primary';
  submit.type = 'submit';
  submit.textContent = 'Publicar produto';
  form.append(submit, cancelEdit);
  panel.append(title, description, formHeading, form, message, listHeading, list);
  loggedIn.insertBefore(panel, document.getElementById('logout'));

  const oldWarning = loggedIn.querySelector('.warning');
  if (oldWarning) {
    oldWarning.textContent =
      'Sua conta está autenticada. Os produtos publicados aparecem na vitrine do Compraê.';
  }

  let user = null;
  let editingId = null;
  let editingProduct = null;
  let accessRequest = 0;

  function setMessage(text) {
    message.textContent = text;
  }

  function notifyStorefront() {
    if (window.BroadcastChannel) {
      const channel = new BroadcastChannel('comprae-products');
      channel.postMessage('updated');
      channel.close();
    }
  }

  function photoData(product) {
    let urls = Array.isArray(product.image_urls) ? product.image_urls.filter(Boolean) : [];
    let paths = Array.isArray(product.image_paths) ? product.image_paths.filter(Boolean) : [];
    if (!urls.length && product.image_url) {
      urls = [product.image_url];
    }
    if (!paths.length && product.image_path) {
      paths = [product.image_path];
    }
    return { urls, paths };
  }

  async function removeImages(paths) {
    if (!paths.length) {
      return null;
    }
    try {
      const { error } = await client.storage.from('product-images').remove(paths);
      return error?.message || null;
    } catch (error) {
      return error.message;
    }
  }

  function renderProducts(products) {
    list.replaceChildren();
    if (!products.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Você ainda não publicou produtos.';
      list.appendChild(empty);
      return;
    }

    for (const product of products) {
      const row = document.createElement('div');
      row.style.cssText =
        'display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #e5eaf3;padding:12px 0;flex-wrap:wrap';
      const details = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = product.name;
      const photos = photoData(product);
      const summary = document.createElement('p');
      summary.textContent =
        product.category +
        ' • ' +
        Number(product.price).toLocaleString('pt-BR', {
          style: 'currency',
          currency: 'BRL'
        }) +
        ' • Estoque: ' +
        product.stock +
        ' • ' +
        photos.urls.length +
        ' foto(s) • Publicado';
      details.append(name, summary);

      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:8px';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'Editar';
      edit.addEventListener('click', () => beginEdit(product));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Excluir';
      remove.addEventListener('click', () => {
        deleteProduct(product).catch(error => {
          setMessage('Não foi possível excluir o produto: ' + error.message);
        });
      });
      actions.append(edit, remove);
      row.append(details, actions);
      list.appendChild(row);
    }
  }

  async function loadProducts() {
    if (!user || panel.hidden) {
      return;
    }
    const { data, error } = await client
      .from('products')
      .select('id,name,category,description,price,stock,image_url,image_path,image_urls,image_paths')
      .eq('seller_id', user.id)
      .order('created_at', { ascending: false });
    if (error) {
      throw new Error(error.message);
    }
    renderProducts(data || []);
  }

  function beginEdit(product) {
    editingId = product.id;
    form.elements.namedItem('name').value = product.name;
    form.elements.namedItem('category').value = product.category;
    form.elements.namedItem('price').value = product.price;
    form.elements.namedItem('stock').value = product.stock;
    form.elements.namedItem('description').value = product.description;
    form.elements.namedItem('image_files').value = '';
    form.elements.namedItem('image_urls_input').value = '';
    form.elements.namedItem('remove_existing_images').checked = false;
    editingProduct = product;
    const current = photoData(product).urls.length;
    formHeading.textContent = 'Editar produto';
    submit.textContent = 'Salvar alterações';
    cancelEdit.hidden = false;
    setMessage(
      'Este produto tem ' +
        current +
        ' foto(s). Selecione novas fotos ou informe links para substituir as atuais.'
    );
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function clearForm() {
    form.reset();
    editingId = null;
    editingProduct = null;
    formHeading.textContent = 'Cadastrar produto';
    submit.textContent = 'Publicar produto';
    cancelEdit.hidden = true;
  }

  async function deleteProduct(product) {
    if (!window.confirm('Excluir o anúncio "' + product.name + '"?')) {
      return;
    }
    const { data, error } = await client
      .from('products')
      .delete()
      .eq('id', product.id)
      .eq('seller_id', user.id)
      .select('id');
    if (error) {
      throw new Error(error.message);
    }
    if (!data?.length) {
      throw new Error('O produto não foi encontrado ou você não tem permissão para excluí-lo.');
    }
    const imageError = await removeImages(photoData(product).paths);
    setMessage(imageError
      ? 'Produto excluído, mas não foi possível remover todas as fotos: ' + imageError
      : 'Produto excluído.');
    loadProducts().catch(error => {
      setMessage('Produto excluído, mas não foi possível atualizar a lista: ' + error.message);
    });
    notifyStorefront();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!user) {
      setMessage('Entre na sua conta para publicar produtos.');
      return;
    }

    const values = new FormData(form);
    const files = Array.from(form.elements.namedItem('image_files').files);
    const suppliedUrls = String(values.get('image_urls_input') || '')
      .split(/\r?\n/)
      .map(url => url.trim())
      .filter(Boolean);
    const removeExistingImages = form.elements.namedItem('remove_existing_images').checked;
    if (files.length > 5 || suppliedUrls.length > 5 || files.length + suppliedUrls.length > 5) {
      setMessage('Use no máximo 5 fotos, somando arquivos enviados e links.');
      return;
    }

    const fileExtensions = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp'
    };
    for (const file of files) {
      if (!fileExtensions[file.type]) {
        setMessage('Use imagens JPG, PNG ou WebP.');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setMessage('Cada foto deve ter no máximo 5 MB.');
        return;
      }
    }
    for (const url of suppliedUrls) {
      try {
        const parsedUrl = new URL(url);
        if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
          throw new Error();
        }
      } catch {
        setMessage('Informe links de foto válidos, começando com http:// ou https://.');
        return;
      }
    }

    const replacingPhotos = files.length > 0 || suppliedUrls.length > 0 || removeExistingImages;
    const previousPhotos = editingProduct ? photoData(editingProduct) : { urls: [], paths: [] };
    const photoUrls = replacingPhotos ? [...suppliedUrls] : [...previousPhotos.urls];
    const photoPaths = replacingPhotos ? [] : [...previousPhotos.paths];
    submit.disabled = true;
    setMessage('Salvando produto...');
    const uploadedPaths = [];
    let saved = false;
    let cleanupWarning = '';

    try {
      for (const file of files) {
        const path = user.id + '/' + crypto.randomUUID() + '.' + fileExtensions[file.type];
        const { error: uploadError } = await client.storage
          .from('product-images')
          .upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) {
          throw new Error('Não foi possível enviar uma foto: ' + uploadError.message);
        }
        uploadedPaths.push(path);
        photoPaths.push(path);
        photoUrls.push(client.storage.from('product-images').getPublicUrl(path).data.publicUrl);
      }

      const product = {
        seller_id: user.id,
        store_name: user.user_metadata?.loja || 'Minha loja',
        name: String(values.get('name')).trim(),
        category: String(values.get('category')),
        description: String(values.get('description')).trim(),
        price: Number(values.get('price')),
        stock: Number(values.get('stock')),
        image_url: photoUrls[0] || null,
        image_path: photoPaths[0] || null,
        image_urls: photoUrls,
        image_paths: photoPaths,
        status: 'published'
      };

      let result;
      if (editingId) {
        result = await client
          .from('products')
          .update(product)
          .eq('id', editingId)
          .eq('seller_id', user.id)
          .select('id');
        if (!result.error && !result.data?.length) {
          throw new Error('O produto não foi encontrado ou você não tem permissão para editá-lo.');
        }
      } else {
        result = await client.from('products').insert(product);
      }
      if (result.error) {
        throw new Error(result.error.message);
      }
      saved = true;

      if (replacingPhotos && previousPhotos.paths.length) {
        const cleanupError = await removeImages(previousPhotos.paths);
        if (cleanupError) {
          cleanupWarning = ' Não foi possível remover fotos antigas: ' + cleanupError;
        }
      }
      const successMessage = editingId
        ? 'Produto atualizado e publicado na vitrine.'
        : 'Produto publicado na vitrine.';
      clearForm();
      await loadProducts();
      setMessage(successMessage + cleanupWarning);
      notifyStorefront();
    } catch (error) {
      let cleanupMessage = '';
      if (!saved && uploadedPaths.length) {
        const cleanupError = await removeImages(uploadedPaths);
        if (cleanupError) {
          cleanupMessage = ' As fotos enviadas também não foram removidas: ' + cleanupError;
        }
      }
      setMessage(
        saved
          ? 'Produto salvo, mas houve um erro ao atualizar a vitrine: ' + error.message
          : 'Não foi possível salvar o produto: ' + error.message + cleanupMessage
      );
    } finally {
      submit.disabled = false;
    }
  });

  cancelEdit.addEventListener('click', () => {
    clearForm();
    setMessage('Edição cancelada.');
  });

  async function syncSellerAccess(session) {
    const request = ++accessRequest;
    user = session?.user || null;
    if (!user) {
      panel.hidden = true;
      list.replaceChildren();
      return;
    }

    const { data, error } = await client.rpc('has_seller_document_claim');
    if (error) {
      throw new Error(error.message);
    }
    if (request !== accessRequest) {
      return;
    }

    panel.hidden = data !== true;
    if (panel.hidden) {
      list.replaceChildren();
      return;
    }
    await loadProducts();
  }

  client.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => {
      syncSellerAccess(session).catch(error => {
        panel.hidden = true;
        setMessage('Não foi possível verificar o documento do vendedor: ' + error.message);
      });
    }, 0);
  });

  window.addEventListener('comprae:document-verified', () => {
    client.auth.getUser()
      .then(({ data, error }) => {
        if (error) {
          throw new Error(error.message);
        }
        return syncSellerAccess({ user: data.user });
      })
      .catch(error => {
        setMessage('Documento confirmado, mas não foi possível atualizar os produtos: ' + error.message);
      });
  });

  client.auth.getUser()
    .then(({ data, error }) => {
      if (error) {
        throw error;
      }
      return syncSellerAccess({ user: data.user });
    })
    .catch(error => {
      setMessage('Não foi possível verificar sua sessão: ' + error.message);
    });
})();
