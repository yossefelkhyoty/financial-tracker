// sync.js
const { ipcMain, BrowserWindow } = require('electron');
const { createClient } = require('@supabase/supabase-js');

class SyncManager {
  constructor() {
    this.supabase = null;
    this.isOnline = false;
    this.syncQueue = [];
    this.initSupabase();
    this.startSyncInterval();
  }

  initSupabase() {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      console.error("❌ Supabase credentials missing! Check your .env file.");
      return;
    }

    this.supabase = createClient(supabaseUrl, supabaseKey);

    // Check connection status
    this.checkConnection();
    setInterval(() => this.checkConnection(), 30000); // كل 30 ثانية
  }

  async checkConnection() {
    try {
      const { error } = await this.supabase.from('products').select('count').limit(1);
      this.isOnline = !error;

      // ابعت حالة الاتصال للـ Renderer
      BrowserWindow.getAllWindows().forEach(win => {
        win.webContents.send('connection-status', { online: this.isOnline });
      });

      if (this.isOnline && this.syncQueue.length > 0) {
        this.processSyncQueue();
      }
    } catch (err) {
      this.isOnline = false;
    }
  }

  async addToSyncQueue(table, record, operation) {
    const syncItem = {
      id: Date.now() + Math.random().toString(36).substr(2, 5),
      table,
      record,
      operation, // insert | update | delete
      timestamp: new Date().toISOString()
    };

    this.syncQueue.push(syncItem);

    // لو Online اعمل Sync فوري
    if (this.isOnline) {
      this.processSyncQueue();
    }
  }

  async processSyncQueue() {
    while (this.syncQueue.length > 0 && this.isOnline) {
      const item = this.syncQueue[0];

      try {
        switch (item.operation) {
          case 'insert':
            await this.supabase.from(item.table).insert(item.record);
            break;
          case 'update':
            await this.supabase.from(item.table)
              .update(item.record)
              .eq('id', item.record.id);
            break;
          case 'delete':
            await this.supabase.from(item.table)
              .delete()
              .eq('id', item.record.id);
            break;
        }

        console.log(`✅ Synced ${item.operation} on ${item.table}`, item.record);

        // لو نجح امسحه من الـ Queue
        this.syncQueue.shift();
      } catch (error) {
        console.error('❌ Sync error:', error.message || error);
        break; // لو في Error وقف وخليها تعيد المحاولة بعدين
      }
    }
  }

  startSyncInterval() {
    // كل دقيقتين حاول تعالج الطابور لو Online
    setInterval(() => {
      if (this.isOnline) {
        this.processSyncQueue();
      }
    }, 120000);
  }
}

module.exports = SyncManager;
