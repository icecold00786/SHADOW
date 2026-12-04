# SHADOW — Recovery Guide

## 1. GitHub से प्रोजेक्ट वापस लाना

GitHub Repository:
https://github.com/icecold00786/SHADOW

Recovery Branch:
recovery-20261204

Termux में ये कमांड चलाएँ:

```bash
pkg update
pkg install git nodejs
mkdir -p ~/SHADOW-RECOVERED
cd ~/SHADOW-RECOVERED
git clone -b recovery-20261204 https://github.com/icecold00786/SHADOW.git SHADOW
cd ~/SHADOW
npm install
npm start
```

गेम सर्वर सामान्य रूप से port 3000 पर शुरू होना चाहिए।

## 2. Google Drive ZIP से प्रोजेक्ट वापस लाना

Google Drive के निजी SHADOW RECOVERY फ़ोल्डर से यह ZIP डाउनलोड करें:

SHADOW-RECOVERY-BACKUP-20261204.zip

ZIP को Termux के Downloads फ़ोल्डर में रखें। फिर:

```bash
termux-setup-storage
pkg install unzip
mkdir -p ~/SHADOW-RECOVERED
unzip ~/storage/downloads/SHADOW-RECOVERY-BACKUP-20261204.zip -d ~/SHADOW-RECOVERED/SHADOW
cd ~/SHADOW-RECOVERED/SHADOW
npm install
npm start
```

## 3. जरूरी बातें

- GitHub का Recovery Branch: recovery-20261204
- मूल GitHub main branch को बिना जरूरत न बदलें।
- GitHub Token या कोई निजी API Key किसी के साथ साझा न करें।
- .env जैसी निजी configuration फाइलें GitHub बैकअप में शामिल नहीं हैं। जरूरत पड़ने पर अपनी सुरक्षित कॉपी से वापस रखें।
- node_modules GitHub बैकअप में शामिल नहीं है। npm install इसे दोबारा बनाएगा।
- Google Drive ZIP और GitHub दोनों बैकअप सुरक्षित रखें।
- यह 4 दिसंबर 2026 का Recovery Snapshot है। इसके बाद के बदलाव इसमें अपने-आप शामिल नहीं होंगे।
