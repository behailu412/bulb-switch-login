# Lumen — Interactive Light Switch Auth

An interactive physics-driven Edison light bulb switch paired with a 3D circular sign-in and sign-up portal. When switched **ON**, the foreground filament ignites and illuminates a 3D circular dial emerging from a Midnight sky; when switched **OFF**, the filament cools and the portal disappears back into darkness.

## Features

- **Foreground Verlet Physics Bulb & Pull-Chain**: Drag or click the beaded brass pull-chain, click or swing the hanging ST64 bulb, use the top-right hardware switch, or press `Space` / `L` (`Escape` to switch off).
- **3D Circular Diameter Flip**: Sign In faces forward (`Welcome back`), and switching to Sign Up (`Make yourself at home`) rotates the machined brass-and-teal 3D disc 180° around its vertical diameter.
- **Dynamic Lighting & Procedural Audio**: Real-time volumetric spotlight cone, floating golden dust motes, bulb-reactive specular highlights, validation brownouts, and synthesized Web Audio clicks/hum (`src/audio.js`).
- **Responsive Across Devices**: Fluid circular chord geometry (`100svh`-stable on mobile keyboards), dedicated touch capture zone (`#bulb-touch-zone`) for pull-chain dragging, and responsive layouts from `320px` phones to widescreen desktops.
- **Client-Side Demo Persistence**: Accounts created via Sign Up are stored locally in `localStorage` with per-user salted SHA-256 password hashing (`crypto.subtle`). Replace the storage adapter in `src/auth.js` with your backend API for real authentication.

## Project Structure

```text
├── index.html          # Entry markup & metadata
├── favicon.svg         # SVG Edison bulb icon
├── vercel.json         # Static deployment & security headers for Vercel
├── server.js           # Hardened zero-dependency local dev server
├── styles/main.css     # Midnight & Aegean teal 3D styles + responsive rules
└── src/
    ├── main.js         # Animation loop & input coordination
    ├── physics.js      # Verlet cord, bulb, and pull-chain simulation
    ├── renderer.js     # Dual-canvas Midnight backdrop & foreground lighting
    ├── auth.js         # Sign In / Sign Up validation & salted SHA-256 storage
    └── audio.js        # Procedural Web Audio synthesizer
```

## Run Locally

Requires Node.js `>=18` (zero external npm dependencies):

```bash
node server.js
```

Or using a custom port in PowerShell:

```powershell
$env:PORT=4000; node server.js
```

Run syntax and config checks:

```bash
npm run check
```

Then open `http://127.0.0.1:3456` (or your chosen port).


