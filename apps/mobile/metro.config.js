// apps/mobile is not an npm workspace (RN + hoisting don't mix), so packages/core is
// pulled in through watchFolders + an explicit module alias instead of node_modules.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const coreRoot = path.resolve(projectRoot, '../../packages/core');

const config = getDefaultConfig(projectRoot);
config.watchFolders = [...(config.watchFolders ?? []), coreRoot];
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules ?? {}),
  '@areareport/core': coreRoot,
};
// If core ever imports a package, resolve it from the app's node_modules first.
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];

module.exports = config;
