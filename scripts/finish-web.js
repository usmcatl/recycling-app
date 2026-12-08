// Post-processes one `expo export -p web` output folder for GitHub Pages:
//  - adds "Add to Home Screen" support for iPhone (apple-touch-icon, standalone mode)
//  - adds a web app manifest so Android/Chrome can install it too
// Usage: node scripts/finish-web.js <folder> <base path> <app name>
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

function finish(dist, base, name) {
  fs.copyFileSync(path.join(root, 'assets', 'icon.png'), path.join(dist, 'app-icon.png'));

  fs.writeFileSync(
    path.join(dist, 'manifest.json'),
    JSON.stringify(
      {
        name,
        short_name: name,
        start_url: `${base}/`,
        scope: `${base}/`,
        display: 'standalone',
        background_color: '#f8faf8',
        theme_color: '#004e49',
        icons: [{ src: `${base}/app-icon.png`, sizes: '1024x1024', type: 'image/png', purpose: 'any' }],
      },
      null,
      2,
    ),
  );

  const head = [
    `<link rel="manifest" href="${base}/manifest.json">`,
    `<link rel="apple-touch-icon" href="${base}/app-icon.png">`,
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
    `<meta name="apple-mobile-web-app-title" content="${name}">`,
    '<meta name="theme-color" content="#004e49">',
  ].join('\n');

  const indexPath = path.join(dist, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  if (!html.includes('rel="manifest"')) html = html.replace('</head>', `${head}\n</head>`);
  fs.writeFileSync(indexPath, html);
  return html;
}

module.exports = { finish };

if (require.main === module) {
  const [dir, base = '', name = 'Recycle Connect'] = process.argv.slice(2);
  finish(path.resolve(dir), base, name);
  console.log(`Web build ready in ${dir} (base ${base || '/'})`);
}
