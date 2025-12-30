// products.js
const { ipcRenderer } = require('electron');

let products = [];
let editingProductId = null;
let categories = [];

// تمييز الزر النشط في شريط التنقل
function highlightActiveNavButton() {
  // الحصول على اسم الصفحة الحالية
  const currentPage = window.location.pathname.split('/').pop() || 'customers.html';
  
  // إزالة التمييز من جميع الأزرار
  const navButtons = document.querySelectorAll('nav button');
  navButtons.forEach(button => button.classList.remove('active'));
  
  // إضافة التمييز للزر المناسب
  const activeButton = document.querySelector(`nav button[onclick*="${currentPage}"]`);
  if (activeButton) {
    activeButton.classList.add('active');
  }

}

document.addEventListener('DOMContentLoaded', async () => {
  // لو في id في الرابط → حمّل المنتج للتعديل مباشرة
  const params = new URLSearchParams(window.location.search);
  const productId = params.get('id');
  if (productId) {
    await loadProductById(productId);
  }

  await loadProducts(); // تأكد من تحميل المنتجات أولاً
  highlightActiveNavButton();
  setupEventListeners();

  // إعداد الاقتراحات التلقائية للتصنيفات
  const categoryInput = document.getElementById('category');
  if (categoryInput) {
    const categoryDatalist = document.createElement('datalist');
    categoryDatalist.id = 'categorySuggestions';
    document.body.appendChild(categoryDatalist);
    categoryInput.setAttribute('list', 'categorySuggestions');

    const updateCategorySuggestions = () => {
      categoryDatalist.innerHTML = '';
      const uniqueCategories = [...new Set(categories)]; // إزالة التكرارات
      uniqueCategories.forEach(category => {
        const option = document.createElement('option');
        option.value = category;
        categoryDatalist.appendChild(option);
      });
    };

    updateCategorySuggestions();

    // تحديث تلقائي باستخدام setInterval (نسخة احتياطية)
    let lastCategories = JSON.stringify(categories);
    setInterval(() => {
      if (lastCategories !== JSON.stringify(categories)) {
        updateCategorySuggestions();
        lastCategories = JSON.stringify(categories);
      }
    }, 1000);

    // خيار أفضل: استخدام MutationObserver لو كانت العناصر ديناميكية
    // const observer = new MutationObserver(updateCategorySuggestions);
    // observer.observe(categoryDatalist, { childList: true });
  }
});



function setupEventListeners() {
  const form = document.getElementById('productForm');
  if (form) {
    form.addEventListener('submit', handleProductSubmit);
  }
}

// ✅ تحميل كل المنتجات
async function loadProducts() {
  try {
    const response = await ipcRenderer.invoke('get-products');
    products = response.products;
    

    
    // استخراج الفئات الفريدة
    categories = [...new Set(products.map(p => p.category).filter(Boolean))];
    populateCategoryFilter();
    
    renderProductsTable();
    checkLowStock();
  } catch (error) {
    console.error('Error loading products:', error);
  }
}

// ✅ تحميل منتج واحد للتعديل
async function loadProductById(id) {
  try {
    const product = await ipcRenderer.invoke('get-product-by-id', parseInt(id));
    if (product) {
      document.getElementById('serialNumber').value = product.serial_number;
      document.getElementById('productName').value = product.name;
      document.getElementById('price').value = product.price;
      document.getElementById('wholesalePrice').value = product.wholesale_price;
      document.getElementById('quantity').value = product.quantity;
      document.getElementById('minQuantity').value = product.min_quantity;
      document.getElementById('category').value = product.category;
      editingProductId = product.id;
    }
  } catch (err) {
    console.error('Error loading product by id:', err);
  }
}

// ✅ تحديث فلتر الفئات
function populateCategoryFilter() {
  const categoryFilter = document.getElementById('categoryFilter');
  if (!categoryFilter) return;

  categoryFilter.innerHTML = '<option value="">جميع الفئات</option>';
  
  categories.forEach(category => {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    categoryFilter.appendChild(option);
  });
}

// ✅ رسم جدول المنتجات
function renderProductsTable() {
  const table = document.getElementById('productsTable');
  if (!table) return;

  table.innerHTML = '';
  
  products.forEach(product => {
    const row = document.createElement('tr');
    row.className = product.quantity <= product.min_quantity ? 'low-stock' : '';
    
    row.innerHTML = `
      <td>${product.serial_number}</td>
      <td>${product.name}</td>
      <td>${product.price.toFixed(2)}</td>
      <td>${product.wholesale_price.toFixed(2)}</td>
      <td>${product.purchase_price ? product.purchase_price.toFixed(2) : '-'}</td> <!-- ✅ هنا -->

      <td class="${product.quantity <= product.min_quantity ? 'text-danger' : ''}">
        ${product.quantity}
      </td>
      <td>${product.category}</td>
      <td>
        <button onclick="editProduct(${product.id})">تعديل</button>
        <button onclick="deleteProduct(${product.id})" class="danger">حذف</button>
      </td>
    `;
    
    table.appendChild(row);
  });
}

// ✅ عرض تحذير لو في مخزون قليل
function checkLowStock() {
  const lowStockProducts = products.filter(p => p.quantity <= p.min_quantity);
  const alert = document.getElementById('lowStockAlert');
  
  if (alert) {
    if (lowStockProducts.length > 0) {
      alert.classList.remove('hidden');
      alert.textContent = `⚠️ هناك ${lowStockProducts.length} منتج وصل للحد الأدنى من المخزون`;
    } else {
      alert.classList.add('hidden');
    }
  }
}

// ✅ إضافة أو تحديث منتج
async function handleProductSubmit(e) {
  e.preventDefault();
  
  const product = {
    serial_number: document.getElementById('serialNumber').value,
    name: document.getElementById('productName').value,
    price: parseFloat(document.getElementById('price').value),
    wholesale_price: parseFloat(document.getElementById('wholesalePrice').value),
    purchase_price: parseFloat(document.getElementById('purchasePrice').value), // ✅ الجديد
    quantity: parseInt(document.getElementById('quantity').value),
    min_quantity: parseInt(document.getElementById('minQuantity').value),
    category: document.getElementById('category').value
  };
  
  try {
    if (editingProductId) {
      product.id = editingProductId;
      const result = await ipcRenderer.invoke('update-product', product);
      if (result.success) {
        showNotification("✅ تم تحديث المنتج بنجاح", "success");
        editingProductId = null;
        
        // تحديث المنتج في القائمة مباشرة بدلاً من إعادة التحميل الكامل
        const index = products.findIndex(p => p.id === product.id);
        if (index !== -1) {
          products[index] = { ...products[index], ...product };
          renderProductsTable();
        }
      }
    } else {
      const result = await ipcRenderer.invoke('add-product', product);
      if (result.success) {
        showNotification("✅ تم إضافة المنتج بنجاح", "success");
        // إضافة المنتج الجديد إلى القائمة مباشرة
        product.id = result.id;
        products.push(product);
        renderProductsTable();
      }
    }

    document.getElementById('productForm').reset();
    checkLowStock();
  } catch (err) {
    showNotification('❌ خطأ: ' + err.error, "error");
  }
}

// ✅ تعبئة النموذج للتعديل
function editProduct(id) {
  const product = products.find(p => p.id === id);
  if (product) {
    document.getElementById('editProductId').value = product.id;
    document.getElementById('editSerialNumber').value = product.serial_number;
    document.getElementById('editProductName').value = product.name;
    document.getElementById('editPrice').value = product.price;
    document.getElementById('editWholesalePrice').value = product.wholesale_price;
    document.getElementById('editPurchasePrice').value = product.purchase_price;
    document.getElementById('editQuantity').value = product.quantity;
    document.getElementById('editMinQuantity').value = product.min_quantity;
    document.getElementById('editCategory').value = product.category || '';

    // إظهار النافذة
    document.getElementById('editModal').classList.remove('hidden');
  }
}


function closeEditModal() {
  document.getElementById('editModal').classList.add('hidden');
}

document.getElementById('editProductForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const product = {
    id: parseInt(document.getElementById('editProductId').value),
    serial_number: document.getElementById('editSerialNumber').value,
    name: document.getElementById('editProductName').value,
    price: parseFloat(document.getElementById('editPrice').value),
    wholesale_price: parseFloat(document.getElementById('editWholesalePrice').value),
    purchase_price: parseFloat(document.getElementById('editPurchasePrice').value),
    quantity: parseInt(document.getElementById('editQuantity').value),
    min_quantity: parseInt(document.getElementById('editMinQuantity').value),
    category: document.getElementById('editCategory').value
  };

  try {
    const result = await ipcRenderer.invoke('update-product', product);
    if (result.success) {
      closeEditModal();
      loadProducts();
      showNotification("✅ تم تحديث المنتج بنجاح");
    } else {
      showNotification("❌ فشل في تحديث المنتج");    }
  } catch (err) {
      showNotification("❌ خطأ: " + err.message);
  }
});


// ✅ حذف منتج بدون أي تحذير
async function deleteProduct(id) {
  try {
    await ipcRenderer.invoke('delete-product', id);
    loadProducts();
    showNotification("✅ تم حذف المنتج بنجاح", "success"); // خيار لإشعار خفيف بدل confirm
  } catch (error) {
    showNotification("❌ خطأ: " + error.message, "error");
  }
}


// ✅ بحث بالاسم أو السيريال
function searchProducts() {
  const searchTerm = document.getElementById('searchProducts').value.toLowerCase();
  const filteredProducts = products.filter(product => 
    product.name.toLowerCase().includes(searchTerm) || 
    product.serial_number.toLowerCase().includes(searchTerm)
  );
  renderFilteredProducts(filteredProducts);
}

// ✅ فلترة حسب الفئة
function filterProducts() {
  const category = document.getElementById('categoryFilter').value;

  const filteredProducts = products.filter(product => 
    category === '' || product.category === category
  );

  renderFilteredProducts(filteredProducts);
}

// ✅ عرض المنتجات المفلترة
function renderFilteredProducts(filteredProducts) {
  const table = document.getElementById('productsTable');
  if (!table) return;

  table.innerHTML = '';
  
  filteredProducts.forEach(product => {
    const row = document.createElement('tr');
    row.className = product.quantity <= product.min_quantity ? 'low-stock' : '';
    
    row.innerHTML = `
      <td>${product.serial_number}</td>
      <td>${product.name}</td>
      <td>${product.price.toFixed(2)}</td>
      <td>${product.wholesale_price.toFixed(2)}</td>
      <td>${product.purchase_price ? product.purchase_price.toFixed(2) : '-'}</td> <!-- ✅ -->
      <td class="${product.quantity <= product.min_quantity ? 'text-danger' : ''}">
        ${product.quantity}
      </td>
      <td>${product.category}</td>
      <td>
        <button onclick="editProduct(${product.id})">تعديل</button>
        <button onclick="deleteProduct(${product.id})" class="danger">حذف</button>
      </td>
    `;
    
    table.appendChild(row);
  });
}

// ✅ تحميل صفحة جديدة
function loadPage(page) {
  ipcRenderer.send('load-page', page);
}
// إضافة هذه الدالة إلى كل من products.js و customers.js
function showNotification(message, type = "info") {
  // إنصراف إذا لم يكن هناك عنصر للإشعارات
  if (!document.getElementById('globalNotification')) return;
  
  const notification = document.getElementById('globalNotification');
  notification.textContent = message;
  notification.className = `alert ${type}`;
  notification.style.display = 'block';
  
  setTimeout(() => {
    notification.style.display = 'none';
  }, 3000);
}