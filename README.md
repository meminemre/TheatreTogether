# TheatreTogether — 3D Multiplayer Social Cinema

**TheatreTogether** is a real-time 3D multiplayer social cinema web application. Walk through the grand entrance lobby, grab popcorn at the concession counter, customize your 3D avatar across archetypes and accessories, perform synchronized 60FPS procedural dances, chat via 3D WebRTC HRTF Spatial Proximity Voice, and watch synchronized YouTube videos with friends in a 6-tier stadium amphitheater.

---

## Key Features

### 1. Grand Cinema Lobby & 6-Tier Stadium Amphitheater
- **Unobstructed Central Red Velvet Aisle**: Walk straight from the lobby entrance through the `AUDITORIUM 1` velvet curtains down the central aisle flanked by left and right 6-tier stadium seating risers.
- **Side Concession & Ticket Stand**: Located on the left side of the lobby (`X = -9.2, Z = 12.5`) with a glowing glass popcorn machine and interactive popcorn bucket (`[E]`).
- **Proximity Theater Ambience**: Procedural projector hum and subtle auditorium room murmur loop that scales dynamically based on your distance to the screen.

### 2. Expanded 3D Avatar Creator & Procedural Dance Engine
- **Character Archetypes**: Human, Cyber-Robot, Cat-Ears (Neko), Popcorn Mascot, and Astro Helmet.
- **Outfit Styles**: Casual Hoodie, Cinema Tuxedo, Neon Cyber Jacket, and Varsity Jacket.
- **Headwear & Eyewear**: None, 3D Red/Cyan Glasses, Crown, Wizard Hat, Pro Gaming Headset, and Cowboy Hat.
- **Back Blings**: None, Neon Cyber Wings, Jetpack, Katana Dual Blades, and Classic Backpack.
- **Radial Emote & Dance Wheel (`[B]` Key & Mobile `💃` Button)**:
  1. `🕺 Hype Dance`
  2. `⚡ The Floss`
  3. `🤖 Robot Boogie`
  4. `🍿 Eat Popcorn`
  5. `👏 Applause`
  6. `👋 Friendly Wave`
  7. `🤣 Laugh Out Loud`
  8. `🧘 Floating Zen`
- **Auto Third-Person Preview**: Triggering an emote in First-Person mode smoothly pulls the camera back into Third-Person View; moving with WASD immediately cancels the emote and restores your previous view.
- **Depth-Tested 2D Sprite Nametags**: Clean transparent-background `<sprite>` nametags rendered within 16m of the camera that properly occlude behind walls and props.

### 3. Synchronized Video & Spatial Proximity Voice
- **Persistent 3D YouTube Screen**: Server-authoritative timestamp synchronization with automatic drift correction and zone-based audio attenuation between the Theater and Lobby.
- **3D WebRTC HRTF Spatial Voice**: Real-time proximity voice chat with hardware loopback mic testing and adjustable dB sensitivity gate.
- **100% Mobile Touch Support**: Virtual analog thumbstick (`bottom: 24px; left: 24px`), right-half touch camera look, ergonomic `>= 44x44px` action buttons, and automatic `wss://` reconnection.

---

## Controls & Shortcuts

| Key / Action | Function |
| :--- | :--- |
| **`W` `A` `S` `D` / Joystick** | Walk around the Lobby and Auditorium |
| **`Space`** | Jump |
| **`[E]`** | Sit in closest theater seat / Stand up / Grab Popcorn |
| **`[B]`** | Open **Radial Emote & Dance Wheel** (`1–8`) |
| **`[C]`** | Toggle **1st-Person** / **3rd-Person** Camera |
| **`[Z]`** | Toggle **Watch-Only Focus Mode** |
| **`[U]`** | Open **Video Queue** Modal |
| **`[T]`** | Toggle **Chat Drawer** |
| **`[O]`** | Open **Settings** (Avatar Studio & Audio) |
| **`[M]`** | Toggle Microphone Mute |
| **`[H]`** | Hide / Expand Bottom Control Dock |
| **`[F]`** | Toggle Fullscreen & PointerLock |

---

## Getting Started

```bash
npm install
npm run dev
```
