(() => {
  'use strict';

  const client = window.COMPRAE_SUPABASE_CLIENT;
  const loggedIn = document.getElementById('loggedIn');
  if (!client || !loggedIn) {
    return;
  }

  const panel = document.createElement('section');
  panel.className = 'box';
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
    } else if (type === 'textarea') {
      control = document.createElement('textarea');
      control.rows = 4;
      control.maxLength = 2000;
      control.required = true;
      control.style.cssText =
        'width:100%;padding:12px;border:1px solid #bdc9da;border-radius:8px;margin:6px 0 14px;font:inherit';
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
      if (name === 'image_url') {
        control.placeholder = 'https://... (opcional)';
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
    field('Foto do produto (opcional, até 5 MB)', 'image_file', 'file'),
    field('Link público da foto (opcional)', 'image_url', 'url')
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

  async function removeImage(path) {
    try {
      const { error } = await client.storage.from('product-images').remove([path]);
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
        ' • Publicado';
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
    if (!user) {
      return;
    }
    const { data, error } = await client
      .from('products')
      .select('id,name,category,description,price,stock,image_url,image_path')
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
    form.elements.namedItem('image_file').value = '';
    form.elements.namedItem('image_url').value = product.image_path ? '' : product.image_url || '';
    editingProduct = product;
    formHeading.textContent = 'Editar produto';
    submit.textContent = 'Salvar alterações';
    cancelEdit.hidden = false;
    setMessage('Edite os dados e salve para atualizar o anúncio.');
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
    if (product.image_path) {
      const imageError = await removeImage(product.image_path);
      if (imageError) {
        setMessage('Produto excluído, mas não foi possível remover sua foto: ' + imageError);
      } else {
        setMessage('Produto excluído.');
      }
    } else {
      setMessage('Produto excluído.');
    }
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
    const file = form.elements.namedItem('image_file').files[0] || null;
    const suppliedImageUrl = String(values.get('image_url') || '').trim();
    let imageUrl = suppliedImageUrl || editingProduct?.image_url || null;
    let imagePath = suppliedImageUrl ? null : editingProduct?.image_path || null;
    const fileExtensions = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp'
    };
    if (file && !fileExtensions[file.type]) {
      setMessage('Use uma imagem JPG, PNG ou WebP.');
      return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      setMessage('A imagem deve ter no máximo 5 MB.');
      return;
    }
    if (suppliedImageUrl) {
      try {
        const parsedUrl = new URL(suppliedImageUrl);
        if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
          throw new Error('Use um endereço de imagem começando com http:// ou https://.');
        }
      } catch (error) {
        setMessage(error.message || 'Informe um endereço de imagem válido.');
        return;
      }
    }

    submit.disabled = true;
    setMessage('Salvando produto...');
    let uploadedPath = null;
    let saved = false;

    try {
      if (file) {
        uploadedPath = user.id + '/' + crypto.randomUUID() + '.' + fileExtensions[file.type];
        const { error: uploadError } = await client.storage
          .from('product-images')
          .upload(uploadedPath, file, { contentType: file.type, upsert: false });
        if (uploadError) {
          uploadedPath = null;
          throw new Error('Não foi possível enviar a foto: ' + uploadError.message);
        }
        imagePath = uploadedPath;
        imageUrl = client.storage.from('product-images').getPublicUrl(uploadedPath).data.publicUrl;
      }

      const product = {
        seller_id: user.id,
        store_name: user.user_metadata?.loja || 'Minha loja',
        name: String(values.get('name')).trim(),
        category: String(values.get('category')),
        description: String(values.get('description')).trim(),
        price: Number(values.get('price')),
        stock: Number(values.get('stock')),
        image_url: imageUrl,
        image_path: imagePath,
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
      uploadedPath = null;
      if (editingProduct?.image_path && editingProduct.image_path !== imagePath) {
        const oldImageError = await removeImage(editingProduct.image_path);
        if (oldImageError) {
          setMessage(
            'Produto atualizado, mas não foi possível remover a foto anterior: ' +
              oldImageError
          );
          clearForm();
          await loadProducts();
          notifyStorefront();
          return;
        }
      }
      setMessage(
        editingId
          ? 'Produto atualizado e publicado na vitrine.'
          : 'Produto publicado na vitrine.'
      );
      clearForm();
      await loadProducts();
      notifyStorefront();
    } catch (error) {
      let cleanupMessage = '';
      if (!saved && uploadedPath) {
        const cleanupError = await removeImage(uploadedPath);
        if (cleanupError) {
          cleanupMessage = ' A foto enviada também não foi removida: ' + cleanupError;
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

  client.auth.onAuthStateChange((_event, session) => {
    user = session?.user || null;
    if (user) {
      window.setTimeout(() => {
        loadProducts().catch(error => {
          setMessage('Não foi possível carregar seus produtos: ' + error.message);
        });
      }, 0);
    } else {
      list.replaceChildren();
    }
  });

  client.auth.getUser()
    .then(({ data, error }) => {
      if (error) {
        throw error;
      }
      user = data.user;
      if (user) {
        loadProducts().catch(loadError => {
          setMessage('Não foi possível carregar seus produtos: ' + loadError.message);
        });
      }
    })
    .catch(error => {
      setMessage('Não foi possível verificar sua sessão: ' + error.message);
    });
})();
