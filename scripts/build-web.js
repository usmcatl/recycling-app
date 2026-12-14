// Builds both web versions into dist/ for GitHub Pages:
//   dist/        the real app, connected to Supabase (keys from .env)
//   dist/demo/   the demo: same app with sample data stored on the device, no sign-up needed
// and a 404.html that loads the right one, so deep links and page reloads work in both.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { finish } = require('./finish-web');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const base = require(path.join(root, 'app.json')).expo.experiments.baseUrl || '';
const demoBase = `${base}/demo`;

const run = (cmd, env) => execSync(cmd, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });

fs.rmSync(dist, { recursive: true, force: true });
// --clear: the bundler caches the Supabase keys, so each build must start clean
run('npx expo export -p web --output-dir dist --clear');
// empty keys switch the app to demo mode
run('npx expo export -p web --output-dir dist/demo --clear', {
  RC_WEB_BASE: demoBase,
  EXPO_PUBLIC_SUPABASE_URL: '',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '',
});

const realHtml = finish(dist, base, 'Recycle Connect');
const demoHtml = finish(path.join(dist, 'demo'), demoBase, 'Recycle Connect Demo');

// GitHub Pages serves this one file for every unknown path in the site.
// "</script>" inside the string would end this script early, so escape the slash
const page = (html) => JSON.stringify(html).replace(/<\//g, '<\\/');
fs.writeFileSync(
  path.join(dist, '404.html'),
  `<!DOCTYPE html><script>
var demo = location.pathname.indexOf(${JSON.stringify(demoBase + '/')}) === 0;
document.open(); document.write(demo ? ${page(demoHtml)} : ${page(realHtml)}); document.close();
</script>`,
);
fs.writeFileSync(path.join(dist, '.nojekyll'), '');

console.log(`Web builds ready: dist/ (base ${base}) and dist/demo/ (base ${demoBase})`);
