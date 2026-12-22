# OrbBinder

**OrbBinder** is an elemental alchemy turn-based auto-runner built with **Phaser 3** and **Vite**. Guide your hero through nocturnal ruins, craft elemental beams from Cores and Particles within a 15-second turn timer, and defeat waves of elemental enemies across a 10-level Campaign or an Endless Mode.

---

## 🎮 Game Overview

1. **Auto-Run Traversal:** Your hero automatically runs forward toward the next enemy—no manual movement or jump controls are needed.
2. **Combat Encounters:** Approaching an enemy locks the camera into the encounter view and opens the **Beam Maker** tray.
3. **Beam Crafting (Core + Particle):** Tap/click an option once to preview its stats and effects, tap/click again to buy and slot it, then press **FIRE** (or let the 15s turn timer expire with a Core slotted).
4. **Reroll & Charge:** Use **Reroll** (up to 3 times per turn) to cycle shop options, or **CHARGE** to skip your attack, power up your next beam, soften incoming damage, and raise your coin cap.
5. **Dormant Element & Legacy:** One element is excluded from the first roll each turn (`NOT IN 1ST`, with the next dormant element previewed). Repeatedly firing Cores of an element builds its **Legacy** bonus multiplier.
6. **Last Stance:** Once per campaign fight (and refreshed after Endless bosses), taking lethal damage triggers **Last Stance**, keeping you alive with bonus shield and temporary buffs.

---

## 🕹️ Controls & Mobile Support

### Controls
| Action | Desktop | Touch / Mobile |
| :--- | :--- | :--- |
| **Movement** | Automatic (auto-run) | Automatic (auto-run) |
| **Preview / Buy Part** | Hover or click once to preview, click again to buy | Tap once to preview, tap again to buy |
| **Tooltips (Legacy / Dormant / Variant)** | Hover | Tap to open, tap again or elsewhere to close |
| **Pause** | `ESC`, `P`, or Pause button (top-center) | Pause button (top-center) |
| **Fullscreen** | — | Fullscreen button on main menu (when supported) |

- **Auto-Pause:** Switching tabs or hiding the page (`visibilitychange`) automatically opens the pause menu.
- **Mobile & Touch Support:** Landscape-only play with a full-screen "Rotate your device" portrait overlay (which also pauses an active fight), enlarged touch hit areas and bottom tray layout, safe-area inset handling, disabled pinch-zoom/text selection/context menu, and `visualViewport` resize tracking.

---

## ⚔️ Modes & Progression

- **Campaign (10 Levels):** Progress through 10 handcrafted levels, earning 1–3 stars per clear based on remaining HP%. Earned stars are displayed under each unlocked level tile.
- **Endless Mode:** Fight procedurally generated enemies scaling across cycles, with local save/continue support and optional online ranked sync.
- **Leaderboard & Personal Records:**
  - **Leaderboard:** View top ranked Endless Mode runs and submit your score with a nickname after a ranked run.
  - **Records:** Track per-level stars, fastest active clear time (`m:ss`), fewest turns, and best remaining HP%, along with total wins, defeats, Endless best kills/cycle, and highest Legacy per element. You can clear all local progress and records from **Settings**.

---

## 🧪 Elemental System

- **Elemental Cycle:** **Fire** beats **Wind**, **Wind** beats **Earth**, **Earth** beats **Water**, and **Water** beats **Fire**.
- **Resonance:** Matching your Core and Particle elements grants a Resonance damage bonus.
- **Effects:** Cores and Particles can apply **Burn**, **Poison**, **Heal**, **SP Gain**, **Shield Break**, **Attack Up**, **Attack Down**, and **Cleanse**.

---

## 🚀 Running Locally

### Prerequisites
- [Node.js](https://nodejs.org/) (version 18+ recommended)
- `npm` (bundled with Node.js)

### Installation & Launch

1. **Clone the repository:**
   ```bash
   git clone https://github.com/rajeshmohanty007-ui/OrbBinder.git
   cd OrbBinder
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Start the local development server:**
   ```bash
   npm run dev
   ```
   To test on a phone over your local network:
   ```bash
   npm run dev -- --host
   ```

### Production Build
```bash
npm run build
```
Preview the production build:
```bash
npm run preview
```

---

## 🛠️ Built With
- **[Phaser 3](https://phaser.io/)** (`^3.90.0`) - 2D HTML5 game framework.
- **[Vite](https://vitejs.dev/)** (`^7.3.0`) - Frontend build tooling and dev server.

---

## 🔊 Audio Credits
Full details are in [`public/assets/audio/CREDITS.txt`](public/assets/audio/CREDITS.txt):

- **Music** ([Pixabay Content License](https://pixabay.com/service/license-summary/)):
  - `menu_theme`: *"The Happy Whistler (1 min edit)"* by **kaazoom**
  - `battle_theme`: *"RPG Battle | Chiptune Video Game Music"* by **NickPanek**
  - `boss_theme`: *"the bale begins"* by **RibhavAgrawal**
- **Sound Effects**:
  - `charge`, `beam_fire`, `enemy_attack`, `hit_*`: *"8 Magic Attacks"* by **leohpaz**, **CC-BY 4.0** ([OpenGameArt](https://opengameart.org/content/8-magic-attacks)) — converted to MP3, trimmed, and volume adjusted
  - `heal`: healing spell by **chisper** (Pixabay Content License)
  - `ui_*`, `option_*`, `timer_tick`, `victory`, `defeat`, `shield_*`, `enemy_death`: **Kenney** ([kenney.nl](https://kenney.nl)), **CC0**
