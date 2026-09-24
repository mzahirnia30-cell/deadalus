const fs = require('fs');
const path = require('path');
const p = 'C:\\Users\\Mohammadamain\\Desktop\\deadalus\\apps\\daedalus-studio\\src\\renderer\\stores\\assetsStore.ts';
const t = fs.readFileSync(p, 'utf8');
const i = t.indexOf('interface AssetsState');
console.log(JSON.stringify(t.slice(i, i + 500)));
