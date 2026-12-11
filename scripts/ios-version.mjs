// Keeps the iPhone app's version in step with the game (v9.37.0):
//   MARKETING_VERSION (the version the App Store shows) = "version" in package.json, e.g. 9.37.0
//   CURRENT_PROJECT_VERSION (the build number)          = the number of commits on this branch, so every build from a
//                                                         newer commit has a higher number, with nothing to remember
// Writes both into ios/App/App.xcodeproj/project.pbxproj (Debug and Release). Run by `npm run ios:sync`.
//   node scripts/ios-version.mjs           write them
//   node scripts/ios-version.mjs --check   exit 1 if the project doesn't match package.json's version
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PBX = path.join(ROOT, 'ios/App/App.xcodeproj/project.pbxproj');
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
let build = 1;
try { build = parseInt(execSync('git rev-list --count HEAD', { cwd: ROOT }).toString().trim(), 10) || 1; } catch (e) {}
const s = fs.readFileSync(PBX, 'utf8');
if (process.argv.includes('--check')) {
  const ok = [...s.matchAll(/MARKETING_VERSION = ([^;]+);/g)].every(m => m[1] === version);
  console.log(ok ? `ios version ${version}` : `ios version doesn't match package.json (${version}): run node scripts/ios-version.mjs`);
  process.exit(ok ? 0 : 1);
}
const out = s.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`).replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${build};`);
fs.writeFileSync(PBX, out);
console.log(`ios: version ${version}, build ${build}`);
