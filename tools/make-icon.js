// Draws the app icon: an ink tile, a cream file card and a mint arc arrow.
const path = require('path');
const sharp = require('sharp');

const svg = `<svg width="1024" height="1024" xmlns="http://www.w3.org/2000/svg">
<rect x="40" y="40" width="944" height="944" rx="220" fill="#17181B"/>
<rect x="240" y="400" width="360" height="440" rx="56" fill="#F5F1EA"/>
<rect x="310" y="520" width="220" height="44" rx="22" fill="#17181B"/><rect x="310" y="620" width="160" height="44" rx="22" fill="#17181B"/>
<path d="M 330 290 C 450 130, 720 150, 780 420" fill="none" stroke="#5ED3A3" stroke-width="86" stroke-linecap="round"/>
<path d="M 675 400 L 800 540 L 885 370" fill="none" stroke="#5ED3A3" stroke-width="86" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
(async () => {
  const root = path.join(__dirname, '..');
  await sharp(Buffer.from(svg)).png().toFile(path.join(root, 'build/icon.png'));
  await sharp(Buffer.from(svg)).resize(64, 64).png().toFile(path.join(root, 'app/assets/tray.png'));
})();
