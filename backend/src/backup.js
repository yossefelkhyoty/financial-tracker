// backup.js
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const cron = require('node-cron');

class BackupManager {
  constructor(db) {
    this.db = db;
    this.backupDir = path.join(app.getPath('userData'), 'backups');
    this.autoBackupTask = null;

    if (!fs.existsSync(this.backupDir)) {
      fs.mkdirSync(this.backupDir, { recursive: true });
      console.log("Created backup directory:", this.backupDir);
    }
  }

  // عمل نسخة احتياطية
  performBackup() {
    return new Promise((resolve, reject) => {
      try {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const backupFile = path.join(this.backupDir, `backup-${timestamp}.db`);

        const src = this.db.filename || 'pos_system.db';
        fs.copyFile(src, backupFile, (err) => {
          if (err) {
            console.error("Error creating backup:", err);
            reject(err);
          } else {
            console.log("Backup created successfully:", backupFile);
            resolve(backupFile);
          }
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  // استعادة نسخة احتياطية
  restoreBackup(filePath) {
    return new Promise((resolve, reject) => {
      try {
        const dest = this.db.filename || 'pos_system.db';
        fs.copyFile(filePath, dest, (err) => {
          if (err) {
            console.error("Error restoring backup:", err);
            reject(err);
          } else {
            console.log("Backup restored successfully:", filePath);
            resolve(true);
          }
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  // بدء النسخ الاحتياطي التلقائي
  startAutoBackup() {
    if (this.autoBackupTask) {
      console.log("Auto backup already running");
      return;
    }

    this.autoBackupTask = cron.schedule('0 0 * * *', () => {
      this.performBackup()
        .then(() => console.log("Auto backup done"))
        .catch((err) => console.error("Auto backup failed:", err));
    });

    console.log("Auto backup scheduled for daily at midnight");
  }

  // إيقاف النسخ الاحتياطي التلقائي
  stopAutoBackup() {
    if (this.autoBackupTask) {
      this.autoBackupTask.stop();
      this.autoBackupTask = null;
      console.log("Auto backup stopped");
    }
  }
}

module.exports = BackupManager;
