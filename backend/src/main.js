//main.js

const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

require('dotenv').config({ path: path.join(__dirname, '../../.env') });

const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

console.log("Supabase URL:", process.env.SUPABASE_URL);
console.log("Supabase Key:", process.env.SUPABASE_KEY ? "Loaded ✅" : "Missing ❌");

const SyncManager = require('./sync');
const BackupManager = require('./backup');

let syncManager;
let backupManager;
let db;
let isProcessing = false;
let mainWindow;

const menuTemplate = [
  {
    label: 'ملف',
    submenu: [
      {
        label: 'إنشاء نسخة احتياطية',
        click: () => backupManager.performBackup()
      },
      {
        label: 'استعادة من نسخة احتياطية',
        click: () => {
          dialog.showOpenDialog(mainWindow, {
            title: 'استعادة نسخة احتياطية',
            filters: [
              { name: 'SQLite Database', extensions: ['db'] }
            ],
            properties: ['openFile']
          }).then(result => {
            if (!result.canceled) {
              backupManager.restoreBackup(result.filePaths[0]);
            }
          });
        }
      },
      { type: 'separator' },
      { role: 'quit', label: 'خروج' }
    ]
  },
  {
    label: 'عرض',
    submenu: [
      { role: 'reload', label: 'إعادة تحميل' },
      { role: 'forcereload', label: 'إعادة تحميل قوة' },
      { type: 'separator' },
      { role: 'toggleDevTools', label: 'أدوات المطور' },
      { role: 'resetZoom', label: 'إعادة الضبط' },
      { role: 'zoomIn', label: 'تكبير' },
      { role: 'zoomOut', label: 'تصغير' },
      { role: 'togglefullscreen', label: 'ملء الشاشة' }
    ]
  },
  {
    label: 'المزامنة',
    submenu: [
      {
        label: 'مزامنة الآن',
        click: () => {
          if (syncManager.isOnline) {
            syncManager.processSyncQueue();
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'المزامنة',
              message: 'جاري مزامنة البيانات مع السحابة...'
            });
          } else {
            dialog.showMessageBox(mainWindow, {
              type: 'warning',
              title: 'غير متصل',
              message: 'لا يوجد اتصال بالإنترنت للمزامنة'
            });
          }
        }
      },
      {
        label: 'حالة الاتصال',
        click: () => {
          dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'حالة الاتصال',
            message: syncManager.isOnline ? 
              'متصل بالإنترنت - المزامنة نشطة' : 
              'غير متصل - العمل في وضع عدم الاتصال'
          });
        }
      }
    ]
  },
  {
    label: 'التواصل',
    submenu: [
      {
        label: 'تواصل مع يوسف الخيوطي (01015985881)',
        click: () => {
          shell.openExternal('https://wa.me/201015985881');
        }
      }
    ]
  }
];

const menu = Menu.buildFromTemplate(menuTemplate);
Menu.setApplicationMenu(menu);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    icon: path.join(__dirname, '../../frontend/assets/img/icon.ico'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../../frontend/src/index.html'));
  
  // إرسال حالة الاتصال عند تحميل النافذة
  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow.webContents.send('connection-status', { online: syncManager.isOnline });
  });
}

ipcMain.on('load-page', (event, page) => {
  if (mainWindow) {
    mainWindow.loadFile(path.join(__dirname, '../../frontend/src', page));
  }
});

// فتح صفحة تعديل منتج
ipcMain.on('open-product-edit', (event, productId) => {
  if (mainWindow) {
    mainWindow.loadFile(path.join(__dirname, '../../frontend/src/products.html')).then(() => {
      mainWindow.webContents.send('edit-product', productId);
    });
  }
});

// إنشاء رابط العميل
ipcMain.on('generate-customer-link', (event, customerId) => {
  // في التطبيق الحقيقي، سيتم إنشاء رابط فريد بناءً على معرف العميل
  const customerLink = `https://your-domain.vercel.app/customer/${customerId}`;
  event.reply('customer-link-generated', { link: customerLink });
});

app.whenReady().then(() => {
  const dbPath = path.join(__dirname, '../../pos_system.db');
  db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
      console.error('Error opening database:', err);
      return;
    }

    // تحديث الجداول بإضافة حقول المزامنة
    db.serialize(() => {
      // جدول المنتجات مع حقول المزامنة
      db.run(`
        CREATE TABLE IF NOT EXISTS products (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          serial_number TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          price REAL NOT NULL,
          wholesale_price REAL NOT NULL,
          purchase_price REAL DEFAULT 0,
          quantity INTEGER NOT NULL,
          min_quantity INTEGER NOT NULL,
          category TEXT NOT NULL,
          last_modified TEXT,
          is_deleted INTEGER DEFAULT 0,
          sync_status TEXT DEFAULT 'pending',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      
      // جدول العملاء مع حقول المزامنة
      db.run(`
        CREATE TABLE IF NOT EXISTS customers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          phone TEXT,
          amount_due REAL DEFAULT 0,
          date TEXT NOT NULL,
          notes TEXT,
          last_modified TEXT,
          is_deleted INTEGER DEFAULT 0,
          sync_status TEXT DEFAULT 'pending',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      
      // جدول المبيعات مع حقول المزامنة
      db.run(`
        CREATE TABLE IF NOT EXISTS sales (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          customer_id INTEGER,
          product_id INTEGER,
          product_name TEXT NOT NULL,
          price REAL NOT NULL,
          quantity INTEGER NOT NULL,
          total REAL NOT NULL,
          date TEXT NOT NULL,
          last_modified TEXT,
          is_deleted INTEGER DEFAULT 0,
          sync_status TEXT DEFAULT 'pending',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (customer_id) REFERENCES customers (id),
          FOREIGN KEY (product_id) REFERENCES products (id)
        )
      `);

      // جدول المدفوعات مع حقول المزامنة
      db.run(`
        CREATE TABLE IF NOT EXISTS payments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          customer_id INTEGER NOT NULL,
          amount REAL NOT NULL,
          payment_method TEXT DEFAULT 'cash',
          date TEXT NOT NULL,
          time TEXT,
          notes TEXT,
          last_modified TEXT,
          is_deleted INTEGER DEFAULT 0,
          sync_status TEXT DEFAULT 'pending',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (customer_id) REFERENCES customers (id)
        )
      `);

      // إضافة عمود time إذا لم يكن موجوداً (للجداول القديمة)
      db.run(`ALTER TABLE payments ADD COLUMN time TEXT`, (err) => {
        // تجاهل الخطأ إذا كان العمود موجوداً بالفعل
        if (err && !err.message.includes('duplicate column name')) {
          console.error('Error adding time column:', err);
        }
      });

      // جدول المعاملات مع حقول المزامنة
      db.run(`
        CREATE TABLE IF NOT EXISTS transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          date TEXT NOT NULL,
          item TEXT,
          account REAL DEFAULT 0,
          withdraw REAL DEFAULT 0,
          notes TEXT,
          last_modified TEXT,
          is_deleted INTEGER DEFAULT 0,
          sync_status TEXT DEFAULT 'pending'
        )
      `);

      // جدول معاملات العملاء مع حقول المزامنة
      db.run(`
        CREATE TABLE IF NOT EXISTS customer_transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          customer_id INTEGER,
          date TEXT,
          item TEXT,
          price REAL,
          quantity INTEGER,
          total REAL,
          type TEXT DEFAULT 'sale',
          product_id INTEGER,
          notes TEXT,
          last_modified TEXT,
          is_deleted INTEGER DEFAULT 0,
          sync_status TEXT DEFAULT 'pending'
        )
      `);

      console.log('All tables created successfully');
    });

    createWindow();
    
    // تهيئة مدير المزامنة والنسخ الاحتياطي
    syncManager = new SyncManager(db);
    backupManager = new BackupManager(db);
    backupManager.startAutoBackup();

  });
});


// ========== معالجات أحداث نظام تتبع المال (الحالي) ==========
ipcMain.on('auto-save', (event, { date, data }) => {
  if (isProcessing) {
    event.reply('auto-save-response', {
      success: false,
      error: 'يتم معالجة طلب آخر حالياً'
    });
    return;
  }

  isProcessing = true;

  db.serialize(() => {
    db.run('BEGIN TRANSACTION', (beginErr) => {
      if (beginErr) {
        console.error('Begin transaction error:', beginErr);
        event.reply('auto-save-response', {
          success: false,
          error: 'فشل في بدء المعاملة: ' + beginErr.message
        });
        isProcessing = false;
        return;
      }

      const deleteStmt = db.prepare('DELETE FROM transactions WHERE date = ?');
      deleteStmt.run(date, (deleteErr) => {
        if (deleteErr) {
          console.error('Delete error:', deleteErr);
          db.run('ROLLBACK', (rollbackErr) => {
            if (rollbackErr) {
              console.error('Rollback error:', rollbackErr);
            }
            event.reply('auto-save-response', {
              success: false,
              error: 'فشل في حذف البيانات القديمة: ' + deleteErr.message
            });
            isProcessing = false;
          });
          return;
        }

        deleteStmt.finalize();

        const filteredData = data.filter(entry =>
          entry.item || entry.account || entry.withdraw || entry.notes
        );

        if (filteredData.length === 0) {
          db.run('COMMIT', (commitErr) => {
            if (commitErr) {
              console.error('Commit error:', commitErr);
              event.reply('auto-save-response', {
                success: false,
                error: 'فشل في حفظ التغييرات: ' + commitErr.message
              });
            } else {
              event.reply('auto-save-response', {
                success: true,
                message: 'تم الحفظ بنجاح (لا توجد بيانات جديدة)'
              });
            }
            isProcessing = false;
          });
          return;
        }

        const insertStmt = db.prepare(`
          INSERT INTO transactions (date, item, account, withdraw, notes, last_modified)
          VALUES (?, ?, ?, ?, ?, ?)
        `);

        let completed = 0;
        let hasError = false;
        const now = new Date().toISOString();

        filteredData.forEach((entry, index) => {
          insertStmt.run(
            [date, entry.item, entry.account, entry.withdraw, entry.notes, now],
            (insertErr) => {
              if (insertErr) {
                console.error('Insert error at index', index, ':', insertErr);
                hasError = true;
              } else {
                // إضافة إلى قائمة مزامنة السحابة
                syncManager.addToSyncQueue('transactions', { 
                  ...entry, 
                  date: date,
                  last_modified: now
                }, 'insert');
              }

              completed++;

              if (completed === filteredData.length) {
                insertStmt.finalize();

                if (hasError) {
                  db.run('ROLLBACK', (rollbackErr) => {
                    if (rollbackErr) {
                      console.error('Rollback error:', rollbackErr);
                    }
                    event.reply('auto-save-response', {
                      success: false,
                      error: 'فشل في إدراج بعض البيانات'
                    });
                    isProcessing = false;
                  });
                } else {
                  db.run('COMMIT', (commitErr) => {
                    if (commitErr) {
                      console.error('Commit error:', commitErr);
                      event.reply('auto-save-response', {
                        success: false,
                        error: 'فشل في حفظ التغييرات: ' + commitErr.message
                      });
                    } else {
                      event.reply('auto-save-response', {
                        success: true,
                        message: `تم حفظ ${filteredData.length} من العناصر بنجاح`
                      });
                    }
                    isProcessing = false;
                  });
                }
              }
            }
          );
        });
      });
    });
  });
});

// ========== إضافة معاملة للصفحة الرئيسية ==========
ipcMain.on('add-main-transaction', (event, transaction) => {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO transactions (date, item, account, withdraw, notes, last_modified)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    transaction.date,
    transaction.item,
    transaction.account || 0,
    transaction.withdraw || 0,
    transaction.notes || '',
    now,
    function (err) {
      if (err) {
        console.error('Error adding main transaction:', err);
      } else {
        console.log('Main transaction added successfully');
        // إضافة إلى قائمة مزامنة السحابة
        syncManager.addToSyncQueue('transactions', { 
          ...transaction, 
          id: this.lastID,
          last_modified: now
        }, 'insert');
      }
    }
  );

  stmt.finalize();
});

// =================== حفظ تلقائي لمعاملات العملاء ===================
ipcMain.handle('update-customer-transaction', async (event, transaction) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      UPDATE customer_transactions
      SET item = ?, price = ?, quantity = ?, total = ?, notes = ?, date = ?, type = ?, last_modified = ?
      WHERE id = ?
    `);

    stmt.run(
      transaction.item,
      transaction.price,
      transaction.quantity,
      transaction.total,
      transaction.notes,
      transaction.date,
      transaction.type,
      now,
      transaction.id,
      function (err) {
        if (err) {
          console.error('Error updating customer transaction:', err);
          reject({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          syncManager.addToSyncQueue('customer_transactions', { 
            ...transaction,
            last_modified: now
          }, 'update');
          resolve({ success: true });
        }
      }
    );

    stmt.finalize();
  });
});

ipcMain.on('load-data', (event, date) => {
  db.all(
    'SELECT * FROM transactions WHERE date = ? ORDER BY id ASC',
    [date],
    (err, rows) => {
      if (err) {
        console.error('Load error:', err);
        event.reply('load-data-response', []);
      } else {
        event.reply('load-data-response', rows);
      }
    }
  );
});

ipcMain.on('delete-all-data', (event) => {
  db.run('DELETE FROM transactions', [], (err) => {
    if (err) {
      console.error('Delete all error:', err.message);
      event.reply('delete-all-response', {
        success: false,
        error: err.message
      });
    } else {
      event.reply('delete-all-response', {
        success: true,
        message: 'تم حذف جميع البيانات بنجاح'
      });
      BrowserWindow.getAllWindows().forEach(win => {
        win.webContents.send('all-data-deleted');
      });
    }
  });
});

ipcMain.on('search-data', (event, { item, notes, filter }) => {
  let query = `SELECT * FROM transactions WHERE 1=1`;
  const params = [];

  if (item) {
    query += ` AND item LIKE ?`;
    params.push(`%${item}%`);
  }

  if (notes) {
    query += ` AND notes LIKE ?`;
    params.push(`%${notes}%`);
  }

  const { year, month, day } = filter || {};

  if (year && month && day) {
    query += ` AND date = ?`;
    params.push(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  } else if (year && month) {
    query += ` AND strftime('%Y-%m', date) = ?`;
    params.push(`${year}-${String(month).padStart(2, '0')}`);
  } else if (year) {
    query += ` AND strftime('%Y', date) = ?`;
    params.push(year);
  }

  query += ` ORDER BY date DESC, id ASC`;

  db.all(query, params, (err, rows) => {
    if (err) {
      console.error('Search error:', err.message);
      event.reply('search-results', []);
    } else {
      event.reply('search-results', rows);
    }
  });
});

// ========== معالجات أحداث نظام إدارة المنتجات ==========

// إحضار المنتجات
ipcMain.handle('get-products', async (event, filters = {}) => {
  return new Promise((resolve) => {
    let query = 'SELECT * FROM products WHERE is_deleted = 0';
    const params = [];

    if (filters.search) {
      query += ' AND (name LIKE ? OR serial_number LIKE ?)';
      params.push(`%${filters.search}%`, `%${filters.search}%`);
    }

    if (filters.minPrice !== undefined && filters.maxPrice !== undefined) {
      query += ' AND price BETWEEN ? AND ?';
      params.push(filters.minPrice, filters.maxPrice);
    }

    if (filters.category) {
      query += ' AND category = ?';
      params.push(filters.category);
    }

    query += ' ORDER BY name ASC';

    db.all(query, params, (err, products) => {
      if (err) {
        console.error('Error getting products:', err);
        resolve({ products: [], priceStats: {} });
        return;
      }

      db.get('SELECT MIN(price) as minPrice, MAX(price) as maxPrice FROM products WHERE is_deleted = 0', (err, priceStats) => {
        if (err) {
          console.error('Error getting price stats:', err);
          resolve({ products, priceStats: {} });
        } else {
          resolve({ products, priceStats: priceStats || {} });
        }
      });
    });
  });
});

// إضافة منتج
ipcMain.handle('add-product', async (event, product) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO products (serial_number, name, price, wholesale_price, purchase_price, quantity, min_quantity, category, last_modified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      product.serial_number,
      product.name,
      product.price,
      product.wholesale_price,
      product.purchase_price || 0,
      product.quantity,
      product.min_quantity,
      product.category,
      now,
      function (err) {
        if (err) {
          console.error('Error adding product:', err);
          reject({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          syncManager.addToSyncQueue('products', { 
            ...product, 
            id: this.lastID,
            last_modified: now
          }, 'insert');
          resolve({ success: true, id: this.lastID });
        }
      }
    );

    stmt.finalize();
  });
});

// تحديث منتج
ipcMain.handle('update-product', async (event, product) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      UPDATE products 
      SET name = ?, price = ?, wholesale_price = ?, purchase_price = ?, quantity = ?, min_quantity = ?, category = ?, last_modified = ?
      WHERE id = ?
    `);

    stmt.run(
      product.name,
      product.price,
      product.wholesale_price,
      product.purchase_price || 0,
      product.quantity,
      product.min_quantity,
      product.category,
      now,
      product.id,
      function (err) {
        if (err) {
          console.error('Error updating product:', err);
          reject({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          syncManager.addToSyncQueue('products', { 
            ...product,
            last_modified: now
          }, 'update');
          resolve({ success: true });
        }
      }
    );

    stmt.finalize();
  });
});

// إحضار منتج واحد للتعديل
ipcMain.handle('get-product-by-id', async (event, id) => {
  return new Promise((resolve) => {
    db.get('SELECT * FROM products WHERE id = ? AND is_deleted = 0', [id], (err, row) => {
      if (err) {
        console.error('Error fetching product by id:', err);
        resolve(null);
      } else {
        resolve(row);
      }
    });
  });
});

// حذف منتج (حذف ناعم)
ipcMain.handle('delete-product', async (event, id) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    db.run(
      'UPDATE products SET is_deleted = 1, last_modified = ? WHERE id = ?',
      [now, id],
      function (err) {
        if (err) {
          console.error('Error deleting product:', err);
          reject({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          db.get('SELECT * FROM products WHERE id = ?', [id], (err, row) => {
            if (!err && row) {
              syncManager.addToSyncQueue('products', row, 'delete');
            }
          });
          resolve({ success: true });
        }
      }
    );
  });
});

// المنتجات قليلة المخزون
ipcMain.handle('get-low-stock-products', async () => {
  return new Promise((resolve) => {
    db.all(`
      SELECT * FROM products 
      WHERE quantity <= min_quantity AND is_deleted = 0
      ORDER BY quantity ASC
    `, (err, products) => {
      if (err) {
        console.error('Error getting low stock products:', err);
        resolve([]);
      } else {
        resolve(products);
      }
    });
  });
});

ipcMain.handle('decrease-product-quantity', async (event, { id, amount }) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    db.run(
      `UPDATE products 
       SET quantity = quantity - ?, last_modified = ?
       WHERE id = ? AND quantity > 0`,
      [amount, now, id],
      function (err) {
        if (err) {
          console.error('Error decreasing quantity:', err);
          reject({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          db.get('SELECT * FROM products WHERE id = ?', [id], (err, row) => {
            if (!err && row) {
              syncManager.addToSyncQueue('products', row, 'update');
            }
          });
          resolve({ success: true });
        }
      }
    );
  });
});

ipcMain.handle('increase-product-quantity', async (event, { id, amount }) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    db.run(
      `UPDATE products 
       SET quantity = quantity + ?, last_modified = ?
       WHERE id = ?`,
      [amount, now, id],
      function (err) {
        if (err) {
          console.error('Error increasing quantity:', err);
          reject({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          db.get('SELECT * FROM products WHERE id = ?', [id], (err, row) => {
            if (!err && row) {
              syncManager.addToSyncQueue('products', row, 'update');
            }
          });
          resolve({ success: true });
        }
      }
    );
  });
});

// ========== معالجات أحداث نظام إدارة العملاء ==========
ipcMain.on('get-customers', (event, filters = {}) => {
  let query = 'SELECT * FROM customers WHERE is_deleted = 0';
  const params = [];

  if (filters.search) {
    query += ' AND name LIKE ?';
    params.push(`%${filters.search}%`);
  }

  if (filters.searchById) {
    query += ' AND id = ?';
    params.push(filters.searchById);
  }

  if (filters.searchByPhone) {
    query += ' AND phone LIKE ?';
    params.push(`%${filters.searchByPhone}%`);
  }

  if (filters.date) {
    query += ' AND date = ?';
    params.push(filters.date);
  }

  query += ' ORDER BY name ASC';

  db.all(query, params, (err, customers) => {
    if (err) {
      console.error('Error getting customers:', err);
      event.reply('customers-data', { customers: [] });
    } else {
      event.reply('customers-data', { customers });
    }
  });
});

// معالج إضافة العميل
ipcMain.on('add-customer', (event, customer) => {
  const now = new Date().toISOString();
  let query, params;

  if ('phone' in customer) {
    query = `INSERT INTO customers (name, amount_due, date, notes, phone, last_modified) VALUES (?, ?, ?, ?, ?, ?)`;
    params = [customer.name, customer.amount_due || 0, customer.date, customer.notes || '', customer.phone || '', now];
  } else {
    query = `INSERT INTO customers (name, amount_due, date, notes, last_modified) VALUES (?, ?, ?, ?, ?)`;
    params = [customer.name, customer.amount_due || 0, customer.date, customer.notes || '', now];
  }

  db.run(query, params, function (err) {
    if (err) {
      console.error('Error adding customer:', err);
      event.reply('customer-added', { success: false, error: err.message });
    } else {
      // إضافة إلى قائمة مزامنة السحابة
      syncManager.addToSyncQueue('customers', { 
        ...customer, 
        id: this.lastID,
        last_modified: now
      }, 'insert');
      createCustomerUser(this.lastID, customer.name);

      event.reply('customer-added', { success: true, id: this.lastID });
    }
  });
});



// بعد إضافة العميل بنجاح
const createCustomerUser = async (customerId, customerName) => {
  const email = `${customerId}@customer.com`;

  // حاول معرفة إذا المستخدم موجود
  const { data: existingUsers, error: fetchError } = await supabase.auth.admin.listUsers();
  if (fetchError) {
    console.error('Error fetching users:', fetchError);
    return;
  }

  const alreadyExists = existingUsers.users.some(u => u.email === email);
  if (alreadyExists) {
    console.log('User already exists:', email);
    return;
  }

  // إنشاء المستخدم الجديد
  const { user, error } = await supabase.auth.admin.createUser({
    email: email,
    password: 'yourStrongDefaultPassword123', // لازم string
    email_confirm: true,
    user_metadata: {
      name: customerName,
      role: 'customer'
    }
  });

  if (error) {
    console.error('Error creating customer user:', error);
  } else {
    console.log('Customer user created successfully:', user.id);
  }
};




ipcMain.on('update-customer', (event, customer) => {
  const now = new Date().toISOString();
  db.run(
    `UPDATE customers 
     SET name = ?, phone = ?, notes = ?, last_modified = ?
     WHERE id = ?`,
    [
      customer.name,
      customer.phone || '',
      customer.notes || '',
      now,
      customer.id
    ],
    function (err) {
      if (err) {
        console.error('Error updating customer:', err);
        event.reply('customer-updated', { success: false, error: err.message });
      } else {
        // إضافة إلى قائمة مزامنة السحابة
        syncManager.addToSyncQueue('customers', { 
          ...customer,
          last_modified: now
        }, 'update');
        event.reply('customer-updated', { success: true });
      }
    }
  );
});



ipcMain.on('delete-customer', (event, id) => {
  const now = new Date().toISOString();
  db.run(
    'UPDATE customers SET is_deleted = 1, last_modified = ? WHERE id = ?',
    [now, id],
    function (err) {
      if (err) {
        console.error('Error deleting customer:', err);
        event.reply('customer-deleted', { success: false, error: err.message });
      } else {
        // إضافة إلى قائمة مزامنة السحابة
        db.get('SELECT * FROM customers WHERE id = ?', [id], (err, row) => {
          if (!err && row) {
            syncManager.addToSyncQueue('customers', row, 'delete');
          }
        });
        event.reply('customer-deleted', { success: true });
      }
    }
  );
});

// البحث عن منتجات (بالسيريال أو الاسم)
ipcMain.handle('search-products', async (event, searchTerm) => {
  return new Promise((resolve) => {
    db.all(
      `SELECT * FROM products 
       WHERE (serial_number LIKE ? OR name LIKE ?) AND is_deleted = 0
       ORDER BY name LIMIT 10`,
      [`%${searchTerm}%`, `%${searchTerm}%`],
      (err, rows) => {
        if (err) {
          console.error('Error searching products:', err);
          resolve([]);
        } else {
          resolve(rows || []);
        }
      }
    );
  });
});

ipcMain.on('update-product-quantity', (event, { productId, change }) => {
  const now = new Date().toISOString();
  db.run(
    `UPDATE products SET quantity = quantity + ?, last_modified = ? WHERE id = ?`,
    [change, now, productId],
    function (err) {
      if (err) {
        event.reply('update-product-quantity-response', { success: false, error: err.message });
      } else {
        // إضافة إلى قائمة مزامنة السحابة
        db.get('SELECT * FROM products WHERE id = ?', [productId], (err, row) => {
          if (!err && row) {
            syncManager.addToSyncQueue('products', row, 'update');
          }
        });
        event.reply('update-product-quantity-response', { success: true });
      }
    }
  );
});

// ========= المدفوعات =========
ipcMain.handle('add-payment', async (event, payment) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO payments (customer_id, amount, payment_method, date, time, notes, last_modified)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      payment.customer_id,
      payment.amount,
      payment.payment_method || 'cash',
      payment.date,
      payment.time || null,
      payment.notes,
      now,
      function (err) {
        if (err) {
          console.error('Error adding payment:', err);
          resolve({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          syncManager.addToSyncQueue('payments', { 
            ...payment, 
            id: this.lastID,
            last_modified: now
          }, 'insert');
          resolve({ success: true, id: this.lastID, payment });
        }
      }
    );

    stmt.finalize();
  });
});

// الحصول على مدفوعات العميل
ipcMain.handle('get-customer-payments', (event, customerId) => {
  return new Promise((resolve, reject) => {
    db.all(
      'SELECT * FROM payments WHERE customer_id = ? AND is_deleted = 0 ORDER BY date DESC, time DESC, id DESC',
      [customerId],
      (err, rows) => {
        if (err) reject(err);
        else resolve(rows || []);
      }
    );
  });
});

// الحصول على دفعة بواسطة ID
ipcMain.handle('get-payment-by-id', async (event, paymentId) => {
  return new Promise((resolve) => {
    db.get('SELECT * FROM payments WHERE id = ? AND is_deleted = 0', [paymentId], (err, row) => {
      if (err) {
        console.error('Error getting payment:', err);
        resolve(null);
      } else {
        resolve(row);
      }
    });
  });
});

// تحديث دفعة
ipcMain.handle('update-payment', async (event, payment) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    db.run(
      `UPDATE payments SET amount = ?, payment_method = ?, time = ?, notes = ?, last_modified = ? WHERE id = ?`,
      [payment.amount, payment.payment_method, payment.time || null, payment.notes, now, payment.id],
      function(err) {
        if (err) {
          console.error('Error updating payment:', err);
          reject({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          syncManager.addToSyncQueue('payments', { 
            ...payment,
            last_modified: now
          }, 'update');
          resolve({ success: true });
        }
      }
    );
  });
});

// حذف دفعة (حذف ناعم)
ipcMain.handle('delete-payment', async (event, paymentId) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    db.run(
      'UPDATE payments SET is_deleted = 1, last_modified = ? WHERE id = ?',
      [now, paymentId],
      function(err) {
        if (err) {
          console.error('Error deleting payment:', err);
          reject({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          db.get('SELECT * FROM payments WHERE id = ?', [paymentId], (err, row) => {
            if (!err && row) {
              syncManager.addToSyncQueue('payments', row, 'delete');
            }
          });
          resolve({ success: true });
        }
      }
    );
  });
});

// الحصول على مدفوعات العميل حسب الشهر
ipcMain.handle('get-customer-payments-by-month', async (event, { customerId, month, year }) => {
  return new Promise((resolve) => {
    const monthStr = String(month).padStart(2, '0');
    const yearStr = String(year);
    
    db.all(
      `SELECT * FROM payments 
       WHERE customer_id = ? AND is_deleted = 0
       AND strftime('%m', date) = ? 
       AND strftime('%Y', date) = ?
       ORDER BY date DESC, time DESC, id DESC`,
      [customerId, monthStr, yearStr],
      (err, rows) => {
        if (err) {
          console.error('Error getting payments by month:', err);
          resolve([]);
        } else {
          resolve(rows || []);
        }
      }
    );
  });
});


// ========== معالجات أحداث نظام الحسابات الجارية ==========
ipcMain.on('get-customer-account', async (event, customerId) => {
  // الحصول على معلومات العميل
  db.get('SELECT * FROM customers WHERE id = ? AND is_deleted = 0', [customerId], async (err, customer) => {
    if (err) {
      console.error('Error getting customer:', err);
      event.reply('customer-account-data', { customer: null, sales: [], payments: [] });
      return;
    }

    // احسب الرصيد الكلي للعميل
    const totalBalance = await new Promise((resolve) => {
      db.get(
        `SELECT 
          (SELECT IFNULL(SUM(total),0) FROM customer_transactions WHERE customer_id = ? AND is_deleted = 0) AS total_sales,
          (SELECT IFNULL(SUM(amount),0) FROM payments WHERE customer_id = ? AND is_deleted = 0) AS total_paid
        `,
        [customerId, customerId],
        (err, row) => {
          if (err) resolve(0);
          else resolve((Number(row?.total_sales) || 0) - (Number(row?.total_paid) || 0));
        }
      );
    });

    // الحصول على مبيعات العميل
    db.all('SELECT * FROM sales WHERE customer_id = ? AND is_deleted = 0 ORDER BY date DESC', [customerId], (err, sales) => {
      if (err) {
        console.error('Error getting customer sales:', err);
        event.reply('customer-account-data', { customer, sales: [], payments: [] });
        return;
      }

      // الحصول على مدفوعات العميل
      db.all('SELECT * FROM payments WHERE customer_id = ? AND is_deleted = 0 ORDER BY date DESC', [customerId], (err, payments) => {
        if (err) {
          console.error('Error getting customer payments:', err);
          event.reply('customer-account-data', { customer, sales, payments });
        } else {
          // أضف الرصيد الكلي للعميل في الكائن المرسل
          event.reply('customer-account-data', { customer: { ...customer, total_balance: totalBalance }, sales, payments });
        }
      });
    });
  });
});

ipcMain.on('add-sale', (event, saleData) => {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO sales (customer_id, product_id, product_name, price, quantity, total, date, last_modified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    saleData.customer_id,
    saleData.product_id,
    saleData.product_name,
    saleData.price,
    saleData.quantity,
    saleData.total,
    saleData.date,
    now,
    function (err) {
      if (err) {
        console.error('Error adding sale:', err);
        event.reply('sale-added', { success: false, error: err.message });
      } else {
        // تحديث كمية المنتج
        db.run('UPDATE products SET quantity = quantity - ?, last_modified = ? WHERE id = ?',
          [saleData.quantity, now, saleData.product_id],
          (err) => {
            if (err) {
              console.error('Error updating product quantity:', err);
            }
          }
        );

        // تحديث مديونية العميل
        db.run('UPDATE customers SET amount_due = amount_due + ?, last_modified = ? WHERE id = ?',
          [saleData.total, now, saleData.customer_id],
          (err) => {
            if (err) {
              console.error('Error updating customer amount:', err);
            }
          }
        );

        // إضافة إلى قائمة مزامنة السحابة
        syncManager.addToSyncQueue('sales', { 
          ...saleData, 
          id: this.lastID,
          last_modified: now
        }, 'insert');

        event.reply('sale-added', { success: true, id: this.lastID });
      }
    }
  );

  stmt.finalize();
});

ipcMain.on('add-payment', (event, paymentData) => {
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO payments (customer_id, amount, payment_method, date, time, notes, last_modified)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    paymentData.customer_id,
    paymentData.amount,
    paymentData.payment_method || 'cash',
    paymentData.date,
    paymentData.time || null,
    paymentData.notes,
    now,
    function (err) {
      if (err) {
        console.error('Error adding payment:', err);
        event.reply('payment-added', { success: false, error: err.message });
      } else {
        // تحديث مديونية العميل
        db.run('UPDATE customers SET amount_due = amount_due - ?, last_modified = ? WHERE id = ?',
          [paymentData.amount, now, paymentData.customer_id],
          (err) => {
            if (err) {
              console.error('Error updating customer amount:', err);
            }
          }
        );

        // إضافة إلى قائمة مزامنة السحابة
        syncManager.addToSyncQueue('payments', { 
          ...paymentData, 
          id: this.lastID,
          last_modified: now
        }, 'insert');

        event.reply('payment-added', { success: true, id: this.lastID });
      }
    }
  );

  stmt.finalize();
});

// الحصول على معاملات العميل بالشهر
ipcMain.on('get-customer-transactions-by-month', (event, { customerId, month, year }) => {
  const sql = `
    SELECT * FROM customer_transactions
    WHERE customer_id = ? AND is_deleted = 0
    AND strftime('%m', date) = ? 
    AND strftime('%Y', date) = ?
    ORDER BY date ASC, id ASC
  `;
  
  const monthStr = String(month).padStart(2, '0');
  const yearStr = String(year);
  
  db.all(sql, [customerId, monthStr, yearStr], (err, rows) => {
    if (err) {
      console.error("Error fetching transactions by month:", err);
      event.reply('customer-transactions-month-data', { transactions: [] });
    } else {
      event.reply('customer-transactions-month-data', { transactions: rows });
    }
  });
});

// الحصول على معاملات العميل
ipcMain.on('get-customer-transactions', (event, { customerId, date }) => {
  const sql = `
    SELECT * FROM customer_transactions
    WHERE customer_id = ? AND date = ? AND is_deleted = 0
    ORDER BY id ASC
  `;
  db.all(sql, [customerId, date], (err, rows) => {
    if (err) {
      console.error("Error fetching transactions:", err);
      event.reply('customer-transactions-data', { transactions: [] });
    } else {
      event.reply('customer-transactions-data', { transactions: rows });
    }
  });
});

// إضافة معاملة للعميل
ipcMain.handle('add-customer-transaction', async (event, transaction) => {
  return new Promise((resolve, reject) => {
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO customer_transactions (customer_id, date, item, price, quantity, total, type, product_id, notes, last_modified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      transaction.customer_id,
      transaction.date,
      transaction.item,
      transaction.price,
      transaction.quantity,
      transaction.total,
      transaction.type || 'sale',
      transaction.product_id || null,
      transaction.notes,
      now,
      function (err) {
        if (err) {
          console.error('Error adding customer transaction:', err);
          reject({ success: false, error: err.message });
        } else {
          // إضافة إلى قائمة مزامنة السحابة
          syncManager.addToSyncQueue('customer_transactions', { 
            ...transaction, 
            id: this.lastID,
            last_modified: now
          }, 'insert');
          resolve({ success: true, id: this.lastID });
        }
      }
    );

    stmt.finalize();
  });
});

// حذف معاملة العميل (حذف ناعم)
ipcMain.on('delete-customer-transaction', (event, transactionId) => {
  const now = new Date().toISOString();
  db.run(
    'UPDATE customer_transactions SET is_deleted = 1, last_modified = ? WHERE id = ?',
    [now, transactionId],
    function (err) {
      if (err) {
        console.error('Error deleting customer transaction:', err);
        event.reply('customer-transaction-deleted', { success: false, error: err.message });
      } else {
        // إضافة إلى قائمة مزامنة السحابة
        db.get('SELECT * FROM customer_transactions WHERE id = ?', [transactionId], (err, row) => {
          if (!err && row) {
            syncManager.addToSyncQueue('customer_transactions', row, 'delete');
          }
        });
        event.reply('customer-transaction-deleted', { success: true });
      }
    }
  );
});

// تحديث رصيد العميل
ipcMain.on('update-customer-balance', (event, { id, amount_due }) => {
  const now = new Date().toISOString();
  db.run(
    'UPDATE customers SET amount_due = ?, last_modified = ? WHERE id = ?',
    [amount_due, now, id],
    function (err) {
      if (err) {
        console.error('Error updating customer balance:', err);
      } else {
        // إضافة إلى قائمة مزامنة السحابة
        db.get('SELECT * FROM customers WHERE id = ?', [id], (err, row) => {
          if (!err && row) {
            syncManager.addToSyncQueue('customers', row, 'update');
          }
        });
      }
    }
  );
});

// إحضار رصيد العميل الحالي (amount_due)
ipcMain.handle('get-customer-previous-balance', async (event, customerId) => {
  return new Promise((resolve, reject) => {
    db.get(
      `SELECT amount_due FROM customers WHERE id = ? AND is_deleted = 0`,
      [customerId],
      (err, row) => {
        if (err) reject(err);
        else resolve(row ? row.amount_due : 0);
      }
    );
  });
});

// إحضار مجموع المدفوعات لعميل في يوم محدد
ipcMain.handle('get-customer-paid-today', async (event, { customerId, date }) => {
  return new Promise((resolve, reject) => {
    db.get(
      `SELECT SUM(amount) as totalPaid 
       FROM payments 
       WHERE customer_id = ? AND date = ? AND is_deleted = 0`,
      [customerId, date],
      (err, row) => {
        if (err) {
          console.error("Error fetching customer payments today:", err);
          resolve(0);
        } else {
          resolve(Number(row?.totalPaid) || 0);
        }
      }
    );
  });
});

// إحضار الرصيد الكلي للعميل (إجمالي المبيعات - إجمالي المدفوعات)
ipcMain.handle('get-customer-total-balance', async (event, customerId) => {
  return new Promise((resolve, reject) => {
    db.get(
      `SELECT 
        (SELECT IFNULL(SUM(total),0) FROM customer_transactions WHERE customer_id = ? AND is_deleted = 0) AS total_sales,
        (SELECT IFNULL(SUM(amount),0) FROM payments WHERE customer_id = ? AND is_deleted = 0) AS total_paid
      `,
      [customerId, customerId],
      (err, row) => {
        if (err) {
          console.error('Error calculating total balance:', err);
          resolve(0);
        } else {
          const total_sales = Number(row?.total_sales) || 0;
          const total_paid = Number(row?.total_paid) || 0;
          resolve(total_sales - total_paid);
        }
      }
    );
  });
});

// إلغاء آخر دفعة (حذف ناعم)
ipcMain.on('cancel-last-payment', (event, { customerId, amount }) => {
  const now = new Date().toISOString();
  db.get(
    'SELECT * FROM payments WHERE customer_id = ? AND amount = ? AND is_deleted = 0 ORDER BY id DESC LIMIT 1',
    [customerId, amount],
    (err, payment) => {
      if (err || !payment) {
        console.error('Error finding payment to cancel:', err);
        return;
      }

      db.run('UPDATE payments SET is_deleted = 1, last_modified = ? WHERE id = ?', [now, payment.id], (err) => {
        if (err) {
          console.error('Error canceling payment:', err);
        } else {
          console.log('Payment canceled successfully');
          // إضافة إلى قائمة مزامنة السحابة
          syncManager.addToSyncQueue('payments', payment, 'delete');
          // إشعار العميل بالإلغاء
          event.reply('payment-canceled', { success: true });
        }
      });
    }
  );
});

// ========== معالجات أحداث الصفحة الرئيسية ==========
ipcMain.on('search-products-main', (event, searchTerm) => {
  console.log("Search term received:", searchTerm);

  db.all(
    'SELECT id, serial_number, name, price, wholesale_price, quantity FROM products WHERE (name LIKE ? OR serial_number LIKE ?) AND is_deleted = 0',
    [`%${searchTerm}%`, `%${searchTerm}%`],
    (err, products) => {
      if (err) {
        console.error('Error searching products:', err);
        event.reply('search-products-results', []);
      } else {
        console.log("Products found:", products);
        event.reply('search-products-results', products);
      }
    }
  );
});

// إغلاق قاعدة البيانات عند إغلاق التطبيق
app.on('before-quit', () => {
  console.log('Closing database connection');
  if (db) {
    db.close((err) => {
      if (err) {
        console.error('Error closing database:', err.message);
      } else {
        console.log('Database connection closed');
      }
    });
  }
});