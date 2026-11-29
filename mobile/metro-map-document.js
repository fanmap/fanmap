const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const upstream = require(require.resolve('@expo/metro-config/babel-transformer', {paths: [require.resolve('expo')]}));

// Bundle the same reviewed Leaflet files as the website. A map in a signed-in
// session never needs to load executable code from a tile provider or CDN.
const vendor = path.join(__dirname, '../assets/vendor');
const replacements = {
  '/* LEAFLET_CSS */': fs.readFileSync(path.join(vendor, 'leaflet.css'), 'utf8'),
  '/* LEAFLET_JS */': fs.readFileSync(path.join(vendor, 'leaflet.js'), 'utf8'),
  '/* LEAFLET_LICENSE */': fs.readFileSync(path.join(vendor, 'leaflet.LICENSE.txt'), 'utf8'),
  '/* US_STATES */': fs.readFileSync(path.join(vendor, '../us-states.json'), 'utf8')
};
module.exports.getCacheKey = () => crypto.createHash('sha256').update(Object.values(replacements).join('')).digest('hex');
module.exports.transform = input => {
  if (!input.filename.endsWith('.maphtml')) return upstream.transform(input);
  const html = input.src.replace(/\/\* (?:LEAFLET_(?:CSS|JS|LICENSE)|US_STATES) \*\//g, token => replacements[token]);
  return upstream.transform({...input, src: 'module.exports = ' + JSON.stringify(html) + ';'});
};
