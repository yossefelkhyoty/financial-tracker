# 🚀 رفع المشروع على GitHub - دليل سريع

## الطريقة السريعة (3 خطوات)

### 1️⃣ إنشاء مستودع على GitHub

1. اذهب إلى https://github.com/new
2. أدخل اسم المستودع: `financial-tracker`
3. اختر **Public** أو **Private**
4. **لا** تضع علامة على "Initialize with README"
5. اضغط **Create repository**

### 2️⃣ تنفيذ الأوامر التالية

افتح Terminal في مجلد المشروع (`D:\0)Projects\app`) وقم بتنفيذ:

```bash
git init
git add .
git commit -m "Initial commit: Financial Tracker project"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/financial-tracker.git
git push -u origin main
```

**استبدل `YOUR_USERNAME` باسم المستخدم الخاص بك على GitHub**

### 3️⃣ إدخال بيانات المصادقة

عند طلب اسم المستخدم وكلمة المرور:
- **Username**: اسم المستخدم على GitHub
- **Password**: استخدم [Personal Access Token](https://github.com/settings/tokens) بدلاً من كلمة المرور

---

## الطريقة الأسهل (باستخدام GitHub CLI)

### تثبيت GitHub CLI

```bash
# Windows
winget install --id GitHub.cli
```

### استخدام GitHub CLI

```bash
# تسجيل الدخول
gh auth login

# إنشاء المستودع ورفع المشروع (كل شيء في أمر واحد!)
gh repo create financial-tracker --public --source=. --remote=origin --push
```

---

## ✅ التحقق من النجاح

بعد الرفع، افتح المستودع على GitHub وتأكد من:
- ✅ جميع الملفات موجودة
- ✅ README.md يظهر بشكل صحيح
- ✅ ملف `.env` غير موجود (محمي)
- ✅ `node_modules/` غير موجود

---

## 📝 تحديث المشروع لاحقاً

عندما تقوم بتعديلات:

```bash
git add .
git commit -m "Description of changes"
git push
```

---

## ⚠️ ملاحظات مهمة

1. **ملف `.env`**: لا ترفعه أبداً (محمي بواسطة .gitignore)
2. **قاعدة البيانات**: لا ترفع `pos_system.db`
3. **node_modules**: لا ترفعها (محمية بواسطة .gitignore)

---

## 🆘 حل المشاكل

### خطأ: "remote origin already exists"
```bash
git remote remove origin
git remote add origin https://github.com/YOUR_USERNAME/financial-tracker.git
```

### خطأ: "Authentication failed"
استخدم Personal Access Token بدلاً من كلمة المرور:
1. اذهب إلى: https://github.com/settings/tokens
2. اضغط "Generate new token"
3. اختر الصلاحيات: `repo`
4. استخدم الـ Token ككلمة مرور

---

**للمزيد من التفاصيل**: راجع `docs/GITHUB_SETUP.md`

