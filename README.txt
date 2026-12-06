Infinity Slot – Android অ্যাপ (প্রথম সংস্করণ 0.1.0)
=================================================
ভেতরে সাইটের ব্রাউজার (WebView) আছে এবং Infinity Slot এক্সটেনশনের কোড অপরিবর্তিত চলে।
এক্সটেনশনের Chrome-API-র অংশ (storage, বার্তা, ভয়েস, নোটিফিকেশন, নেটওয়ার্ক) অ্যাপ নিজে দেয় (app/src/main/assets/shim.js + MainActivity.kt)।

APK বানানো (GitHub):
1. নতুন repository-তে এই ফোল্ডারের সব ফাইল আপলোড করুন (app, gradle, tools, build.gradle.kts, settings.gradle.kts, gradle.properties)।
2. .github/workflows/build-apk.yml নিজে হাতে তৈরি করে ভেতরের লেখা বসান।
3. Actions -> Build APK -> Run workflow, শেষে Artifacts থেকে app-debug.apk নামিয়ে ফোনে ইনস্টল করুন।

ব্যবহার:
- অ্যাপ খুললে appointment.ivacbd.com খোলে ও প্যানেল আসে। ওপরের "∞" বাটনে প্যানেল দেখানো/লুকানো।
- প্রথমবার: Settings/License-এ লাইসেন্স দিন, প্রোফাইল যোগ করুন। ডেটা অ্যাপের ভেতরে থাকে (Chrome-এর সাথে মেলে না)।
- ফোনের OTP: আপাতত আগের Android OTP অ্যাপ + relay একইভাবে (OTP ট্যাবে Phone auto-OTP)। নিজস্ব SMS পড়া পরের ধাপে।
- পর্দা চালু রাখা হয় (অ্যাপ খোলা থাকলে)। অ্যাপ ব্যাকগ্রাউন্ডে গেলে অটো স্লট থেমে যেতে পারে।
