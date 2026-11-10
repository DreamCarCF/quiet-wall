const fs = require('node:fs');
const path = require('node:path');
const {version} = require('../package.json');
const dir = path.join(__dirname, '..', 'dist');
fs.mkdirSync(dir, {recursive: true});
fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify({version, notes: ''}, null, 2));
console.log(version);
