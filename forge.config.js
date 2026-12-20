module.exports = {
  packagerConfig: {
    icon: 'Piano.icns',
    asar: { unpack: '**/*.node' },
    appBundleId: 'com.thepianouncle.studio',
    ignore: [/^\/(?!build(?:\/|$)|node_modules(?:\/|$)|package\.json$)/],
  },
}
