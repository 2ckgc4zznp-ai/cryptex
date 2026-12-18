# CRYPTEX

A responsive Russian-language demonstration interface for learning the basics of digital assets and currency conversion.

## Run locally

Open `index.html` in a modern browser. No build step, package manager, server, or external runtime dependency is required.

## Included

- Responsive landing page with navigation, asset overview, converter, guide, and FAQ.
- Client-side demo converter for BTC, ETH, USDT, and SOL.
- Input validation, quick amount presets, and asset-direction swap.
- Accessible labels, keyboard-operable controls, visible focus states, and reduced-motion support.

## Important limitations

This repository contains a **front-end demo only**.

- Asset prices and portfolio values are illustrative static examples.
- Values are hard-coded in `script.js`; there is no live market-data feed.
- There is no account system, login, wallet connection, payment processing, custody, backend, or real transaction execution.
- The converter performs a local mathematical calculation using the illustrative values only.
- Do not enter passwords, seed phrases, private keys, payment details, or other sensitive information.

A production financial service would require a separately designed and reviewed backend, reliable data providers, security controls, legal/compliance review, monitoring, and independent testing.

## Project files

- `index.html` — semantic page structure and content.
- `style.css` — responsive visual design and accessibility states.
- `script.js` — demo conversion logic, input validation, and navigation behavior.
