<div align="center">

# King of Tokyo: Godzilla

### Tokyo Showdown — a 3D fan-made board game you can play right in your browser.

![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-f7df1e?logo=javascript&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-3D%20tabletop-000000?logo=threedotjs&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white)
![Languages](https://img.shields.io/badge/Languages-VI%20%7C%20EN-d4a24e)
![Status](https://img.shields.io/badge/Status-Playable%20Prototype-b4533a)

<img src="assets/landing/screenshots/landing.png" alt="King of Tokyo: Godzilla — landing page with 3D tabletop preview" width="100%">

</div>

---

## Overview

Step into the shoes of towering kaiju fighting for control of Tokyo. Roll dice, strike your rivals, evolve your powers, and become the undisputed king of the city — or be the last monster standing.

**King of Tokyo: Godzilla** is a fan-made digital tabletop experience with a fully realized 3D board, physical dice, cards, and monster standees, built for hot-seat play on one device or private online rooms with friends.

## Highlights

| | Feature | Description |
|---|---|---|
| **3D Tabletop** | Cinematic board | A physical-style table with 3D dice, cards, standees, monster boards, and a living Tokyo skyline. |
| **Six Kaiju** | Choose your monster | Godzilla, Mechagodzilla, Mothra, Rodan, Ghidorah, and Hedorah — each with its own standee and monster board. |
| **2–6 Players** | Play your way | Pass-and-play hot-seat on one screen, or create a private room and battle across devices. |
| **Two Rule Sets** | Quick or Classic | *Quick Play* — 12 HP with automatic starting evolutions. *Official Rules* — 10 HP with manual evolution choices. |
| **Bilingual** | Vietnamese & English | Full UI, cards, and the 3D rulebook available in both languages. |
| **3D Rulebook** | Learn as you play | An interactive two-page 3D rulebook with page turning, zoom, and downloadable VI/EN PDFs. |

<div align="center">
  <img src="assets/landing/screenshots/tabletop.png" alt="3D game table with dice, cards, standees and monster boards" width="100%">
  <sub><em>The 3D tabletop in play — monsters, dice tray, power cards and monster boards.</em></sub>
</div>

---

## How to Play

1. **Set the table** — pick 2–6 players and choose Quick Play or Official Rules.
2. **Roll the dice** — on your turn roll 6 dice and keep the faces you want across up to 3 rolls.
3. **Take actions** — use the results to attack, heal, charge energy, or score victory points.
4. **Evolve** — spend energy to buy power cards and upgrade your monster.
5. **Win** — reach 20 victory points, defeat every rival, or hold Tokyo until the end.

## Game Modes

- **Hot-seat** — players take turns on the same device, passing control around the table.
- **Online Room** — create a room with an 8-character code, invite friends, and control your monsters together on a shared table. Rooms are managed by the included Node.js server.

<div align="center">
  <img src="assets/landing/screenshots/rulebook.png" alt="Interactive 3D rulebook with illustrated pages" width="100%">
  <sub><em>The interactive 3D rulebook — flip through illustrated pages or open the printable PDFs.</em></sub>
</div>

---

## Quick Start

> Requires **Node.js 22.12+** (`.nvmrc` selects Node 24) and **Git LFS** for game media.

```bash
git lfs install
git clone https://github.com/DB-Ducbao113/King-of-Tokyo.git
cd King-of-Tokyo
git lfs pull
npm run serve:online
```

Open **http://127.0.0.1:4179** — serves both the game and the online room API.

<details>
<summary>Other ways to run</summary>

**Hot-seat only (Python 3.10+ static server)**

```bash
npm run serve
# open http://127.0.0.1:4173
```

**Desktop app (Electron, dev mode)**

```bash
npm install
npm run desktop:dev
```

Do not open `index.html` directly via `file://`.

</details>

---

## License & Fan Project Notice

This is a non-commercial **fan-made project**. *King of Tokyo* and the Godzilla characters and artwork belong to their respective rights holders. Game assets are included for personal, non-commercial use only — see [`THIRD_PARTY_NOTICES.txt`](THIRD_PARTY_NOTICES.txt) for details.
