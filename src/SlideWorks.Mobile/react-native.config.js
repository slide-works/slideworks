// react-native-sherpa-onnx lists a background downloader as a peer, but only its download helpers import it. The app
// downloads models with expo-file-system, so keep the package out of the native build: autolinking would add its
// foreground-service, wake-lock and job permissions and services.
module.exports = {
  dependencies: {
    '@kesha-antonov/react-native-background-downloader': {
      platforms: { android: null, ios: null },
    },
  },
};
