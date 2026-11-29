const path = require('node:path');
const {getDefaultConfig} = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.watchFolders = [...(config.watchFolders || []), path.resolve(__dirname,'../assets')];
config.resolver.sourceExts.push('maphtml');
config.transformer.babelTransformerPath = require.resolve('./metro-map-document');
module.exports = config;
