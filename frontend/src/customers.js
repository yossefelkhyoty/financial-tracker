//customers.js

const { ipcRenderer } = require('electron');

// إضافة عميل
document.getElementById('customerForm').addEventListener('submit', (e) => {
  e.preventDefault();

  const customer = {
    name: document.getElementById('customerName').value,
    phone: document.getElementById('customerPhone').value,
    notes: document.getElementById('customerNotes').value,
    date: new Date().toISOString().split('T')[0]
  };

  ipcRenderer.send('add-customer', customer);
});

// تأكيد إضافة العميل
ipcRenderer.on('customer-added', (event, result) => {
  if (result.success) {
    showNotification('✅ تم إضافة العميل بنجاح');
    document.getElementById('customerForm').reset();
    loadCustomers();
  } else {
    showNotification('❌ فشل: ' + result.error);
  }
});

// تحميل العملاء
function loadCustomers(search = '', searchById = '', searchByPhone = '') {
  ipcRenderer.send('get-customers', { search, searchById, searchByPhone });
}

// البحث بالاسم
function searchCustomers() {
  const term = document.getElementById('searchCustomers').value.trim();
  document.getElementById('searchCustomerId').value = ''; // مسح البحث بالرقم
  document.getElementById('searchCustomerPhone').value = ''; // مسح البحث بالهاتف
  loadCustomers(term, '', '');
}

// البحث برقم العميل
function searchCustomersById() {
  const id = document.getElementById('searchCustomerId').value.trim();
  document.getElementById('searchCustomers').value = ''; // مسح البحث بالاسم
  document.getElementById('searchCustomerPhone').value = ''; // مسح البحث بالهاتف
  loadCustomers('', id, '');
}

// البحث برقم الهاتف
function searchCustomersByPhone() {
  const phone = document.getElementById('searchCustomerPhone').value.trim();
  document.getElementById('searchCustomers').value = ''; // مسح البحث بالاسم
  document.getElementById('searchCustomerId').value = ''; // مسح البحث بالرقم
  loadCustomers('', '', phone); // تمرير معامل الهاتف
}
// مسح البحث
function clearSearch() {
  document.getElementById('searchCustomers').value = '';
  document.getElementById('searchCustomerId').value = '';
  document.getElementById('searchCustomerPhone').value = '';
  loadCustomers();
}

// حذف عميل
function deleteCustomer(id) {
    ipcRenderer.send('delete-customer', id);
  
}

// معالج حذف العميل
ipcRenderer.on('customer-deleted', (event, result) => {
  if (result.success) {
    showNotification('✅ تم حذف العميل بنجاح');
    loadCustomers();
  } else {
    showNotification('❌ فشل في حذف العميل: ' + result.error);
  }
});

// استلام العملاء وعرضهم
ipcRenderer.on('customers-data', async (event, { customers }) => {
  const container = document.getElementById('customersList');
  container.innerHTML = '';

  if (customers.length === 0) {
    container.innerHTML = '<p class="no-customers">لا يوجد عملاء</p>';
    return;
  }

  // إنشاء شبكة للعملاء
  const grid = document.createElement('div');
  grid.className = 'customers-grid';

  for (const customer of customers) {
    try {
      // احصل على الرصيد الكلي للعميل
      const totalBalance = await ipcRenderer.invoke('get-customer-total-balance', customer.id);
      
      const customerCard = document.createElement('div');
      customerCard.className = 'customer-card';
      customerCard.innerHTML = `
  <div class="customer-id">رقم العميل: ${customer.id}</div>
  <div class="customer-name">${customer.name}</div>
  <div class="customer-phone">📱 ${customer.phone || 'غير محدد'}</div>
  <div class="customer-date">📅 ${customer.date}</div>
  <div class="customer-balance ${totalBalance > 0 ? 'text-danger' : ''}">
    الرصيد: ${Number(totalBalance).toFixed(2)} ج
  </div>
  <div class="customer-actions">
    <button onclick="openCustomerAccount(${customer.id})" class="btn-primary btn-small">
      فتح الحساب
    </button>
    <button onclick='openEditCustomer(${JSON.stringify(customer)})' class="btn-small">
      ✏️ تعديل
    </button>
    <button onclick="deleteCustomer(${customer.id})" class="btn-small btn-danger">
    🗑 حذف
  </button>
  </div>
`;

      
      customerCard.addEventListener('click', (e) => {
        // تجنب فتح الحساب عند النقر على الأزرار
        if (!e.target.matches('button')) {
          openCustomerAccount(customer.id);
        }
      });
      
      grid.appendChild(customerCard);
    } catch (err) {
      console.error('Error loading customer balance:', err);
      // في حالة الخطأ، اعرض العميل بدون رصيد
      const customerCard = document.createElement('div');
      customerCard.className = 'customer-card';
      customerCard.innerHTML = `
        <div class="customer-id">رقم العميل: ${customer.id}</div>
        <div class="customer-name">${customer.name}</div>
        <div class="customer-phone">📱 ${customer.phone || 'غير محدد'}</div>
        <div class="customer-date">📅 ${customer.date}</div>
        <div class="customer-balance">الرصيد: جاري التحميل...</div>
        <div class="customer-actions">
          <button onclick="openCustomerAccount(${customer.id})" class="btn-primary btn-small">
            فتح الحساب
          </button>
        </div>
      `;
      
      customerCard.addEventListener('click', (e) => {
        if (!e.target.matches('button')) {
          openCustomerAccount(customer.id);
        }
      });
      
      grid.appendChild(customerCard);
    }
  }

  container.appendChild(grid);
});

// فتح حساب العميل
function openCustomerAccount(customerId) {
  window.location.href = `customer.html?id=${customerId}`;
}

// فتح نافذة تعديل
function openEditCustomer(customer) {
  document.getElementById('editCustomerId').value = customer.id;
  document.getElementById('editCustomerName').value = customer.name;
  document.getElementById('editCustomerPhone').value = customer.phone || '';
  document.getElementById('editCustomerNotes').value = customer.notes || '';
  document.getElementById('editCustomerModal').style.display = 'flex';
}

// غلق النافذة
function closeEditModal() {
  document.getElementById('editCustomerModal').style.display = 'none';
}

// حفظ التعديلات
function saveCustomerEdit() {
  const id = document.getElementById('editCustomerId').value;
  const updatedCustomer = {
    id,
    name: document.getElementById('editCustomerName').value,
    phone: document.getElementById('editCustomerPhone').value,
    notes: document.getElementById('editCustomerNotes').value
  };

  ipcRenderer.send('update-customer', updatedCustomer);
  closeEditModal();
}

// استلام تأكيد التحديث
ipcRenderer.on('customer-updated', (event, result) => {
  if (result.success) {
    showNotification('✅ تم تعديل العميل بنجاح');
    loadCustomers();
  } else {
    showNotification('❌ فشل التعديل: ' + result.error);
  }
});

// 🟢 دوال التنقل والإشعارات
function loadPage(page) {
  ipcRenderer.send('load-page', page);
}

async function updateNotificationBadge() {
  try {
    const lowStockProducts = await ipcRenderer.invoke('get-low-stock-products');
    const badge = document.getElementById('notificationBadge');
    if (badge) {
      if (lowStockProducts.length > 0) {
        badge.textContent = lowStockProducts.length;
        badge.style.display = 'inline-block';
      } else {
        badge.style.display = 'none';
      }
    }
  } catch (err) {
    console.error('Error updating badge:', err);
  }
}

function showNotification(message, type = "info") {
  const box = document.getElementById("globalNotification");
  if (!box) return;
  
  box.className = "notification-box";
  box.classList.add(type);
  box.textContent = message;
  box.style.display = "block";

  setTimeout(() => {
    box.style.display = "none";
  }, 5000);
}

function highlightActiveNavButton() {
  const currentPage = window.location.pathname.split('/').pop() || 'index.html';
  const navButtons = document.querySelectorAll('nav button');
  navButtons.forEach(button => button.classList.remove('active'));

  const activeButton = document.querySelector(`nav button[onclick*="${currentPage}"]`);
  if (activeButton) {
    activeButton.classList.add('active');
  }
}

// 🟢 عند تحميل الصفحة
window.addEventListener('load', () => {
  // تحميل العملاء
  loadCustomers();
  
  // تحديث الجرس وتفعيل الزر النشط
  updateNotificationBadge();
  highlightActiveNavButton();
});

// تحديث دوري للإشعارات
setInterval(updateNotificationBadge, 30000); // كل 30 ثانية