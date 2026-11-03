# 🎬 TheatreTogether — 3D Multiplayer Social Cinema & Lounge

[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)](./LICENSE)
[![Three.js](https://img.shields.io/badge/Three.js-r186%20%7C%20R3F-black?logo=threedotjs)](https://threejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Socket.io](https://img.shields.io/badge/Socket.io-4.8-010101?logo=socketdotio)](https://socket.io/)
[![WebRTC](https://img.shields.io/badge/WebRTC-Spatial%20Voice-333333?logo=webrtc)](https://webrtc.org/)
[![Mobile Ready](https://img.shields.io/badge/Mobile-Touch%20%2B%20iOS%2FAndroid-10B981)](https://developer.mozilla.org/en-US/docs/Web/API/Touch_events)

> **🌐 Languages / Diller:** [🇬🇧 English](#-english-documentation) | [🇹🇷 Türkçe](#-türkçe-dokümantasyon)

---

# 🇬🇧 English Documentation

**TheatreTogether** is an open-source, browser-based **3D Multiplayer Virtual Cinema, Social Lounge & Turkish Okey 101 Tabletop Club** built with **React 19**, **Three.js (`@react-three/fiber`)**, **Socket.io**, **WebRTC Spatial Voice**, and **Firebase Firestore**.

Walk around a grand two-zone cinema lobby and curved IMAX auditorium with friends, watch synchronized YouTube or direct stream movies on a giant 3D screen with dynamic screen-sampled Global Illumination, hang out in the Open-Front VIP Control Balcony, or sit down at the Lobby Café Table for an authentic 4-player game of **Turkish Okey 101 (Yüzbir Okey)**.

---

## ✨ Core Features

### 🏛️ 1. Curved IMAX 3D Auditorium & 7.1 Spatial Surround
- **Curved IMAX Screen & Dynamic LTCGI / Quest GI:** Real-time Linearly Transformed Cosines (LTCGI) and multi-zone screen-sampled global illumination bounce authentic screen colors onto the seats, walls, steps, and avatars.
- **7.1 Virtual Surround Sound & Acoustic Zones:** Multi-speaker theater array with acoustic separation between the soundproofed Lobby (`Z > 0`) and the Main Auditorium (`Z < 0`).
- **Open-Front VIP Control Balcony:** Walk up the grand staircases to the elevated mezzanine balcony (`Y = 3.8m`) featuring an open front vista toward the IMAX screen, luxury stadium recliners, and an interactive **3D Diegetic Projection Console** to control room lighting (`Auto`, `Dim`, `Intermission`, `Bright`), LTCGI bounce intensity, double doors, and queue playback.
- **Plush Auditorium Seating & Front-Row Cinema Beds:** Sit in tiered stadium seats or stretch out on double-wide front-row lounge beds (`[E]` to sit/lie down).

### 📽️ 2. Smart Multi-Stage Chromeless Video Engine
- **True 3D WebGL `<videoTexture>` + Resilient YouTube IFrame Fallback:**
  - Automatically resolves direct streams via multi-node **Piped / Invidious** instances or direct `.mp4`/`.m3u8` URLs to render inside a native Three.js `<videoTexture>` locked onto the 3D screen mesh (zero DOM floating over menus or Fullscreen).
  - Seamlessly falls back to a chromeless YouTube IFrame (`youtube-nocookie.com`) with automatic error recovery (`101/150` embed restriction bypass) when needed.
- **Interactive Synchronized Seek Bar & Live Timestamp (`[U]` Media Menu):**
  - Real-time `MM:SS / HH:MM:SS` timestamp polling, draggable range scrubber, `[-10s]` / `[+10s]` quick step buttons, and direct `MM:SS` jump input.
  - Emits `media:seek` over Socket.io so the entire room jumps to the exact same second without server overhead.
  - Includes a one-click **Resync** button (`[R]` or in-menu) that snaps lagging viewers directly to the live server playback timestamp (`Date.now() - startedAt`).
- **Subtitles & Multi-Audio Track Switcher:** Toggle closed captions (`TR`, `EN`, `DE`, `ES`, `FR`, `JA`, `Off`) and dubbing/audio tracks directly from the Media Queue modal.

### 🎲 3. Lobby Turkish "Okey 101" (Yüzbir Okey) 4-Player Tabletop Game
- **Authentic Café Table in the Entrance Lobby:** Located directly across from the Popcorn Concession Stand (`X = 10.4, Z = 13.5`) under warm pendant café lighting.
- **Full 106-Tile Deck & True Yüzbir Okey Rules:**
  - 4 colors (Red, Yellow, Blue, Black `1–13` × 2 copies) + 2 False Jokers (`Sahte Okey`), automatic Indicator (`Gösterge`) and Wildcard (`Okey`) calculation.
  - **101 Opening Threshold (`Baraj`):** Validate standard runs (`Per`, e.g., `7-8-9` same color) and sets (`7-7-7` distinct colors) totaling `>= 101` points, or open via **5 Pairs (`Çift Açma`)**.
  - **Interactive 28-Slot 2-Tier Wooden Rack (`Istaka`):** Drag-and-drop tiles, click to select for melds, auto-sort by runs (`Seri Diz`) or pairs (`Çift Diz`), lay down (`Per Aç`), or add single tiles to existing table melds (`İşlek Taş Ekle`).
- **Visible 3D Tiles for Spectators & Strict Anti-Griefing Lock:**
  - Bystanders standing around the table see all 3D racks, discard piles, indicator tile, and melded sets on the green baize felt in real time, while server validation strictly prevents non-seated players from touching or disrupting the game.
  - Supports **AI Bots (`Bot Ekle`)** to fill empty seats immediately.
- **Procedural Web Audio Melamine Tile Sound Synthesizer:** Zero external MP3 dependencies — synthesizes crisp melamine clacks, wood rack slides, meld fanfares, and penalty buzzers natively via Web Audio API.

### 🧑‍🎨 4. Stylized Custom Avatars & Iconic Voxel Presets
- **2 Custom Stylized Gender Rigs (Male & Female):** Full customization of skin tone, hair style, clothing archetype (`Street Hoodie`, `Varsity Jacket`, `Cinema Suit`, `Cozy Oversized`, `Techwear Vest`), primary/secondary colors, headwear, eyewear, and back bling.
- **6 Locked Iconic Voxel Presets:** Choose classic blocky/arcade tributes (`Blocky Builder`, `Blocky Explorer`, `Brick Classic`, `Cyber Runner`, `Star Plumber`, `Tomb Raider`).
- **Concession Stand Props & Reactions:** Grab 3D Popcorn & Soda combos at the Lobby Stand (`[E]`) or trigger live floating reactions & emotes (`[Q]` or `[1]–[5]`).

### 🎙️ 5. WebRTC Spatial Voice Chat & Mobile Touch Support
- **Hardware-Accelerated Browser Noise Suppression:** Uses native `echoCancellation`, `noiseSuppression`, and `autoGainControl` with distance-attenuated 3D spatial audio and anti-troll peak limiting.
- **Mobile & Tablet Ready:** Dual virtual touch joysticks, pinch-to-zoom seated camera, and responsive HUD controls for iOS Safari and Android Chrome.

---

## 🚀 Local Quick Start

### Prerequisites
- **Node.js** `v18+` (recommended `v20+`)
- **npm** `v9+`

### Installation & Running Locally
```bash
# 1. Clone the repository
git clone https://github.com/your-username/theatretogether.git
cd theatretogether

# 2. Install dependencies
npm install

# 3. Copy the example environment file (optional for local dev)
cp .env.example .env

# 4. Start the full-stack development server (Express + Socket.io + Vite on port 3000)
npm run dev
```
Open **`http://localhost:3000`** in two browser tabs to test real-time multiplayer movement, synchronized video playback, and Okey 101 immediately!

---

## ☁️ Step-by-Step Multiplayer Cloud Deployment Guide
### *(How to Play Together Online for Free with Vercel + Render + Firebase)*

Because **Vercel** is optimized for serverless static/frontend hosting and does not keep long-lived stateful WebSocket / WebRTC signaling rooms alive, **TheatreTogether** supports a clean **Split Deployment Architecture**:
1. **Firebase Firestore (Free Tier):** Stores persistent user profiles, roles, and room playlists.
2. **Render (Free Web Service):** Runs `server.ts` (Express + Socket.io + WebRTC signaling + Okey 101 room state).
3. **Vercel (Free Frontend Hosting):** Serves the fast Vite + Three.js 3D WebGL client globally.

---

### Step 1 — Firebase Firestore Setup (Room Persistence, Playlists & Profiles)
1. Go to the [Firebase Console](https://console.firebase.google.com/) and click **Create a project**.
2. In your project sidebar, navigate to **Build → Authentication** → click **Get started** → enable **Google** sign-in provider.
   - Under **Authentication → Settings → Authorized domains**, add your future Vercel domain (e.g., `your-vercel-app.vercel.app`) and `localhost`.
3. In the sidebar, navigate to **Build → Firestore Database** → click **Create database**:
   - Choose a location close to your players and start in **Production mode**.
   - Publish the repository's `firestore.rules` in the **Rules** tab.
4. Go to **Project Settings (⚙️) → General → Your apps** → click the **Web (`</>`)** icon to register a web app.
5. Copy the generated `firebaseConfig` values (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`) — you will paste these as `VITE_FIREBASE_*` environment variables in Step 3.

---

### Step 2 — Render Deployment (Backend WebSocket & WebRTC Signaling Server)
1. Push your fork/repository to **GitHub**.
2. Log in to [Render.com](https://render.com/) and click **New + → Web Service**.
3. Connect your GitHub repository and configure the service:
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npx tsx server.ts` *(or `npm start`)*
   - **Instance Type:** `Free`
4. Open the **Environment Variables** section in Render and add:
   ```env
   NODE_ENV=production
   PORT=3000
   CORS_ORIGIN=https://your-vercel-app.vercel.app
   ```
   *(Tip: You can set `CORS_ORIGIN=*` initially while testing, then lock it to your exact Vercel URL once deployed.)*
5. Click **Create Web Service**. Once live, copy your Render service URL (e.g., `https://theatretogether-backend.onrender.com`).

---

### Step 3 — Vercel Deployment (Frontend 3D WebGL Client)
1. Log in to [Vercel.com](https://vercel.com/) and click **Add New… → Project**.
2. Import your GitHub repository and configure the build settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Open **Environment Variables** in Vercel and add both your **Render Backend URL** (from Step 2) and your **Firebase Config** (from Step 1):
   ```env
   VITE_SOCKET_SERVER_URL=https://theatretogether-backend.onrender.com
   VITE_FIREBASE_API_KEY=your_api_key
   VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your_project_id
   VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
   VITE_FIREBASE_APP_ID=your_app_id
   ```
4. Click **Deploy**! Once Vercel finishes building, share your `https://your-vercel-app.vercel.app` link with friends to join the same 3D theater and Okey 101 lobby from anywhere.

---

## 🎮 Controls Cheat Sheet

| Key / Input | Action |
| :--- | :--- |
| **`W` `A` `S` `D`** or **Arrow Keys** | Walk / Move around the Lobby, Auditorium & VIP Balcony |
| **`Shift` (Hold)** | Sprint / Walk faster |
| **`Space`** | Jump |
| **`Mouse Drag` / `Pointer Lock`** | Look around / Rotate camera |
| **`E`** | Interact (Sit in Cinema Seat / Bed, Sit at **Okey 101 Table**, Grab Popcorn, Use VIP Console) |
| **`C`** | Toggle Camera View (`1st Person` ↔ `3rd Person`) |
| **`Z`** | Toggle Cinema Focus / Fullscreen Watch Mode (when seated) |
| **`U`** | Open **Media Queue, Seek Bar & Subtitles/Audio Modal** |
| **`R`** | **Resync Video** to live room timestamp |
| **`V`** | Toggle Microphone Mute / Unmute (Spatial Voice Chat) |
| **`Enter`** | Focus / Send Text Chat Message |
| **`Q`** or **`1` – `5`** | Open Emote Radial Wheel / Trigger Quick Reaction |
| **`P`** | Open In-Game Audio, Graphics & Avatar Settings |
| **`M`** | Open Admin / Moderator Dashboard *(Staff only)* |
| **Mobile Touch** | Left Virtual Joystick to walk, Right Drag to look, Action Buttons on HUD |

---
---

# 🇹🇷 Türkçe Dokümantasyon

**TheatreTogether**, **React 19**, **Three.js (`@react-three/fiber`)**, **Socket.io**, **WebRTC Uzamsal Ses (Spatial Voice)** ve **Firebase Firestore** ile geliştirilmiş açık kaynaklı, tarayıcı tabanlı **3B Çok Oyunculu Sanal Sinema, Sosyal Lobi ve Okey 101 Kulübü** uygulamasıdır.

Arkadaşlarınızla iki bölgeli geniş sinema lobisinde ve kavisli IMAX salonunda özgürce dolaşabilir, gerçek zamanlı ekran ışığı yansımaları (LTCGI / Quest GI) eşliğinde dev perdede senkronize film/video izleyebilir, önü açık VIP Kontrol Balkonundan salon ışıklarını yönetebilir veya lobideki kafe masasına oturup **4 kişilik gerçek zamanlı Yüzbir Okey (Okey 101)** oynayabilirsiniz.

---

## ✨ Temel Özellikler

### 🏛️ 1. Kavisli IMAX 3B Sinema Salonu & 7.1 Uzamsal Ses
- **Kavisli IMAX Perde & Dinamik LTCGI / Quest GI Aydınlatma:** Perdedeki görüntünün renkleri gerçek zamanlı olarak koltuklara, basamaklara, duvarlara ve oyuncu karakterlerine yansır.
- **7.1 Sanal Surround Ses & Akustik İzolasyon:** Ses yalıtımlı Giriş Lobisi (`Z > 0`) ile Ana Sinema Salonu (`Z < 0`) arasında gerçekçi akustik geçiş ve mesafeye duyarlı ses dağılımı.
- **Önü Açık VIP Kontrol Balkonu:** Merdivenlerden çıkarak ulaşabileceğiniz üst kat VIP terasında (`Y = 3.8m`) lüks stadyum koltuklarında oturabilir veya **3B Projeksiyon Konsolu** üzerinden salon ışıklarını (`Otomatik`, `Loş`, `Ara/Intermission`, `Aydınlık`), LTCGI yansıma şiddetini ve kapıları tüm oyuncular için senkronize yönetebilirsiniz.
- **Kademeli Sinema Koltukları & Ön Sıra Yatakları:** Standart koltuklara veya ön sıradaki çift kişilik sinema yataklarına `[E]` tuşuyla oturup uzanabilirsiniz.

### 📽️ 2. Çok Katmanlı Akıllı Video Motoru & Senkronize Zaman Çubuğu
- **Gerçek 3B WebGL `<videoTexture>` + Kesintisiz YouTube IFrame Desteği:**
  - Çoklu **Piped / Invidious** sunucuları veya doğrudan `.mp4`/`.m3u8` akışları üzerinden çözümlenen videoları doğrudan 3B perde geometrisine (`<videoTexture>`) işler; böylece tam ekranda (`[Z]`) veya menüler açıldığında video asla arayüzün üstüne taşmaz.
  - Gerekli durumlarda otomatik olarak çerçevesiz YouTube IFrame (`youtube-nocookie.com`) moduna geçer.
- **Canlı Dakika Göstergesi & Etkileşimli İlerletme Çubuğu (`[U]` Medya Menüsü):**
  - **Now Playing** başlığının hemen altında `DD:SS / SS:DD:SS` canlı süre göstergesi, sürüklenebilir zaman çubuğu (seek bar), `[-10s]` / `[+10s]` hızlı sarma butonları ve doğrudan dakika/saniye (`MM:SS`) yazarak atlama alanı bulunur.
  - Bir oyuncu videoyu ileri/geri sardığında `media:seek` olayı ile salondaki herkes aynı saniyeye senkronize olur.
  - **Resync (`[R]`)** butonu, yayından geri kalan oyuncuyu eski sarılan dakikaya değil, sunucudaki **canlı/güncel oynatma süresine** (`Date.now() - startedAt`) anında taşır.
- **Altyazı ve Seslendirme (Dublaj) Seçimi:** Medya menüsünden altyazı dilini (`TR`, `EN`, `DE`, `ES`, `FR`, `JA`, `Kapalı`) ve ses izini değiştirebilirsiniz.

### 🎲 3. Lobide 4 Kişilik "Okey 101" (Yüzbir Okey) Masa Oyunu
- **Mısır Standının Karşısında Geleneksel Kafe Masası:** Lobide (`X = 10.4, Z = 13.5`) sıcak sarkıt lamba aydınlatması altında, ince belli çay bardakları ve 4 ahşap ıstakasıyla yer alır.
- **Tam 106 Taş & Gerçek Yüzbir Okey Kuralları:**
  - 4 renk (`1–13` × 2'şer adet) + 2 **Sahte Okey**, otomatik **Gösterge** ve **Okey (Joker)** belirleme.
  - **101 Barajı & Çift Açma:** Toplamı en az `101` sayı eden seri (`7-8-9`) veya grup (`7-7-7`) perlerle el açma ya da en az **5 Çift** ile açma.
  - **28 Yuvalı Çift Katlı Ahşap Istaka HUD:** Sürükle-bırak taş dizme, **Seri Diz** / **Çift Diz** kısayolları, **Per Aç** ve masadaki açılmış perlere **İşlek Taş Ekle** desteği.
- **Dışarıdan İzleyenler İçin 3B Görünürlük & Korumalı Masa Kilidi:**
  - Masanın etrafında duran izleyiciler ıstakalardaki ve yeşil çuha üzerindeki tüm 3B taşları gerçek zamanlı görebilir; ancak sunucu doğrulaması sayesinde masada oturmayan oyuncular taşlara müdahale edemez.
  - Boş koltuklara tek tıkla **Yapay Zeka Bot (`Bot Ekle`)** eklenebilir.
- **Prosedürel Web Audio Melamin Taş Sesi Sentezleyici:** Harici ses dosyası gerektirmeden gerçekçi melamin taş şıkırtısı, ahşap ıstaka sürtünmesi ve el açma seslerini tarayıcıda üretir.

### 🧑‍🎨 4. Özelleştirilebilir Karakterler & İkonik Voxel Kostümler
- **2 Özelleştirilebilir Stilize Karakter (Erkek & Kadın):** Ten rengi, saç modeli, kıyafet tarzı (`Street Hoodie`, `Varsity Jacket`, `Cinema Suit`, `Cozy Oversized`, `Techwear Vest`), renkler, şapka, gözlük ve sırt aksesuarları.
- **6 İkonik Voxel Hazır Karakter:** Klasik blok ve retro oyun karakterleri (`Blocky Builder`, `Blocky Explorer`, `Brick Classic`, `Cyber Runner`, `Star Plumber`, `Tomb Raider`).

---

## 🚀 Yerel Kurulum (Local Quick Start)

```bash
# 1. Depoyu klonlayın
git clone https://github.com/kullanici-adiniz/theatretogether.git
cd theatretogether

# 2. Bağımlılıkları yükleyin
npm install

# 3. Ortam değişkenleri şablonunu kopyalayın
cp .env.example .env

# 4. Geliştirme sunucusunu başlatın (Port 3000)
npm run dev
```
Tarayıcınızda **`http://localhost:3000`** adresini açarak hemen test edebilirsiniz.

---

## ☁️ Adım Adım Ücretsiz Bulut Kurulum Rehberi (Vercel + Render + Firebase)

**Vercel** sunucusuz (serverless) yapıda çalıştığı için sürekli açık kalan WebSocket / WebRTC odalarını tek başına barındırmaz. Bu nedenle **TheatreTogether**, ücretsiz ve kesintisiz çok oyunculu deneyim için **Ayrık Dağıtım (Split Deployment)** mimarisini destekler:

### 1. Adım — Firebase Firestore Kurulumu (Veritabanı ve Profiller)
1. [Firebase Console](https://console.firebase.google.com/) üzerinden yeni bir proje oluşturun.
2. **Authentication → Sign-in method** bölümünden **Google** ile girişi etkinleştirin ve **Authorized domains** kısmına Vercel alan adınızı ekleyin.
3. **Firestore Database** oluşturun ve `firestore.rules` dosyasındaki güvenlik kurallarını yayınlayın.
4. **Proje Ayarları → Web Uygulaması (`</>`)** bölümünden `firebaseConfig` anahtarlarınızı kopyalayın.

### 2. Adım — Render Kurulumu (Backend Socket.io & WebRTC Sunucusu)
1. [Render.com](https://render.com/) üzerinde **New + → Web Service** seçin ve GitHub deponuzu bağlayın.
2. Ayarları şu şekilde girin:
   - **Build Command:** `npm install`
   - **Start Command:** `npx tsx server.ts`
3. **Environment Variables** bölümüne şunları ekleyin:
   ```env
   NODE_ENV=production
   PORT=3000
   CORS_ORIGIN=https://uygulamaniz.vercel.app
   ```
4. Servis yayına girdiğinde Render URL'nizi (ör. `https://theatretogether-backend.onrender.com`) kopyalayın.

### 3. Adım — Vercel Kurulumu (Frontend 3B İstemci)
1. [Vercel.com](https://vercel.com/) üzerinde **Add New → Project** ile GitHub deponuzu seçin (`Framework Preset: Vite`, `Output Directory: dist`).
2. **Environment Variables** bölümüne Render URL'nizi ve Firebase anahtarlarınızı ekleyin:
   ```env
   VITE_SOCKET_SERVER_URL=https://theatretogether-backend.onrender.com
   VITE_FIREBASE_API_KEY=your_api_key
   VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your_project_id
   VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
   VITE_FIREBASE_APP_ID=your_app_id
   ```
3. **Deploy** butonuna basın! Artık Vercel bağlantınızı arkadaşlarınızla paylaşarak aynı 3B sinema salonunda film izleyebilir ve lobide Okey 101 oynayabilirsiniz.

---

## 🎮 Kontroller Tablosu

| Tuş / Girdi | İşlev |
| :--- | :--- |
| **`W` `A` `S` `D`** veya **Ok Tuşları** | Lobi, Sinema Salonu ve VIP Balkonda yürüme |
| **`Shift` (Basılı Tut)** | Koşma / Hızlı yürüme |
| **`Space`** | Zıplama |
| **`Fare Hareketi`** | Etrafa bakma / Kamera açısını döndürme |
| **`E`** | Etkileşim (Koltuk/Yatağa oturma, **Okey 101 Masasına** oturma, Mısır alma, VIP Konsol) |
| **`C`** | Kamera Modu Değiştirme (`1. Şahıs` ↔ `3. Şahıs`) |
| **`Z`** | Sinema Odak / Tam Ekran İzleme Modu (Koltukta otururken) |
| **`U`** | **Medya Kuyruğu, Dakika Sarma Çubuğu & Altyazı Menüsü** |
| **`R`** | **Videoyu Senkronize Et (Resync)** — Canlı sunucu süresine yaklaştırır |
| **`V`** | Mikrofon Aç / Kapat (Uzamsal Sesli Sohbet) |
| **`Enter`** | Yazılı Sohbet (Chat) penceresini açma / mesaj gönderme |
| **`Q`** veya **`1` – `5`** | İfade (Emote) Çarkı / Hızlı Tepkiler |
| **`P`** | Oyun İçi Ses, Grafik ve Karakter Ayarları |
| **`M`** | Yönetici / Moderatör Paneli *(Yetkili kullanıcılar)* |

---

## 📄 License / Lisans

Distributed under the **MIT License**. See [`LICENSE`](./LICENSE) for full details.  
Bu proje **MIT Lisansı** altında açık kaynak olarak sunulmuştur. Detaylar için [`LICENSE`](./LICENSE) dosyasına göz atabilirsiniz.
