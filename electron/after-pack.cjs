// electron-builder afterPack: each OS's app keeps only its own steamworks.js binaries (the package ships all three).
const fs = require('node:fs');
const path = require('node:path');
const KEEP = { win32: 'win64', linux: 'linux64', darwin: 'osx' };
exports.default = async function (ctx) {
  const plat = ctx.electronPlatformName, keep = KEEP[plat];
  const res = plat === 'darwin' ? path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`, 'Contents', 'Resources') : path.join(ctx.appOutDir, 'resources');
  const dist = path.join(res, 'app.asar.unpacked', 'node_modules', 'steamworks.js', 'dist');
  if (!keep || !fs.existsSync(dist)) return;
  for (const d of fs.readdirSync(dist)) if (d !== keep) fs.rmSync(path.join(dist, d), { recursive: true, force: true });
};
